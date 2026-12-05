import { useCallback, useRef, useState } from "preact/hooks";
import { linkIndex } from "../linking/store";
import { openDocuments } from "../workspace/store";
import { dirname } from "../workspace/paths";
import { readTextFile, writeTextFile } from "../workspace/tauriBridge";
import { planNoteRename, type RenamePlan } from "./renamePlan";
import { applyRenamePlan } from "./renameExecutor";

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
  ) => Promise<boolean>;
  continueRename: () => void;
  cancelRename: () => void;
}

function readFreshestNote(path: string): Promise<string> {
  const open = openDocuments.value.find((document) => document.path === path);
  return open ? Promise.resolve(open.content) : readTextFile(path);
}

export function useRenamePreview(): RenamePreviewController {
  const [preview, setPreview] = useState<RenamePreviewState | null>(null);
  const resolverRef = useRef<((proceed: boolean) => void) | null>(null);

  const confirmRenameWithPreview = useCallback(
    async (oldPath: string, newName: string): Promise<boolean> => {
      if (!oldPath.toLowerCase().endsWith(".md")) return true;

      const newPath = `${dirname(oldPath)}/${newName}`;
      const plan = await planNoteRename(
        oldPath,
        newPath,
        linkIndex.value,
        readFreshestNote,
      );
      const hasNothingToReview =
        plan.edits.length === 0 &&
        plan.blocked.length === 0 &&
        (plan.markdownEdits?.length ?? 0) === 0 &&
        (plan.markdownBlocked?.length ?? 0) === 0;
      if (hasNothingToReview) return true;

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
        const result = await applyRenamePlan(current.plan, {
          readNote: readFreshestNote,
          writeNote: (path: string, content: string) =>
            writeTextFile(path, content),
        });
        if (result.success) {
          setPreview(null);
          resolverRef.current?.(true);
        } else {
          setPreview((prev) =>
            prev ? { ...prev, applyError: result.error } : null,
          );
          resolverRef.current?.(false);
        }
        resolverRef.current = null;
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
