import { useCallback, useRef, useState } from "preact/hooks";
import { linkIndex } from "../linking/store";
import { openDocuments, updateTabContent } from "../workspace/store";
import { workspacePath, workspaceSession } from "../settings/store";
import { getActiveSaveCoordinator } from "../workspace/saveCoordinator";
import { assertRenameAllowed } from "../workspace/entryNames";
import { dirname } from "../workspace/paths";
import { readTextFile, writeTextFile } from "../workspace/tauriBridge";
import {
  planFolderRename,
  planNoteRename,
  type RenamePlan,
} from "./renamePlan";
import { applyRenamePlan, resetRenameExecutor } from "./renameExecutor";

export interface RenamePreviewState {
  oldPath: string;
  newPath: string;
  plan: RenamePlan;
  applied: boolean;
  applyError?: string;
}

export interface RenamePreviewController {
  preview: RenamePreviewState | null;
  confirmRenameWithPreview: (
    oldPath: string,
    newName: string,
    isDirectory?: boolean,
  ) => Promise<boolean>;
  continueRename: () => void;
  cancelRename: () => void;
}

function readFreshestNote(path: string): Promise<string> {
  const open = openDocuments.value.find((document) => document.path === path);
  return open ? Promise.resolve(open.content) : readTextFile(path);
}

async function writeRewrittenNote(
  path: string,
  content: string,
): Promise<void> {
  const isOpen = openDocuments.value.some((document) => document.path === path);
  const save = getActiveSaveCoordinator();
  if (isOpen) updateTabContent(path, content);
  if (!isOpen || !save) return writeTextFile(path, content);

  const session = workspaceSession.value;
  save.change(session, path, content);
  await save.flush(session, path);
  const error = save.getError(session, path);
  if (error) throw new Error(error);
}

async function assertRenameTargetFree(
  oldPath: string,
  newPath: string,
): Promise<void> {
  const root = workspacePath.value;
  if (!root) return;
  const newName = newPath.slice(dirname(oldPath).length + 1);
  await assertRenameAllowed(root, oldPath, newName);
}

export function useRenamePreview(): RenamePreviewController {
  const [preview, setPreview] = useState<RenamePreviewState | null>(null);
  const resolverRef = useRef<((proceed: boolean) => void) | null>(null);

  const confirmRenameWithPreview = useCallback(
    async (
      oldPath: string,
      newName: string,
      isDirectory = false,
    ): Promise<boolean> => {
      resetRenameExecutor();
      if (!isDirectory && !oldPath.toLowerCase().endsWith(".md")) return true;

      const newPath = `${dirname(oldPath)}/${newName}`;
      const planRename = isDirectory ? planFolderRename : planNoteRename;
      const plan = await planRename(
        oldPath,
        newPath,
        linkIndex.value,
        readFreshestNote,
        workspacePath.value ?? "",
      );
      const hasNothingToReview =
        plan.edits.length === 0 &&
        plan.blocked.length === 0 &&
        (plan.markdownEdits?.length ?? 0) === 0 &&
        (plan.markdownBlocked?.length ?? 0) === 0;
      if (hasNothingToReview) return true;
      await assertRenameTargetFree(oldPath, newPath);

      return new Promise<boolean>((resolve) => {
        resolverRef.current = resolve;
        setPreview({ oldPath, newPath, plan, applied: false });
      });
    },
    [],
  );

  const continueRename = useCallback(() => {
    const current = preview;
    if (current) {
      void (async () => {
        const result = await assertRenameTargetFree(
          current.oldPath,
          current.newPath,
        ).then(
          () =>
            applyRenamePlan(current.plan, {
              readNote: readFreshestNote,
              writeNote: writeRewrittenNote,
            }),
          (error: unknown) => ({
            success: false,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
        if (result.success) {
          setPreview(null);
          resolverRef.current?.(true);
          resolverRef.current = null;
        } else {
          setPreview((prev) =>
            prev ? { ...prev, applyError: result.error } : null,
          );
        }
      })();
    } else {
      resolverRef.current?.(true);
      resolverRef.current = null;
      setPreview(null);
    }
  }, [preview]);

  const cancelRename = useCallback(() => {
    resolverRef.current?.(false);
    resolverRef.current = null;
    setPreview(null);
  }, []);

  return { preview, confirmRenameWithPreview, continueRename, cancelRename };
}
