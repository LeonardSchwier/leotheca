import { moveBookmarkPaths } from "../bookmarks/store";
import { moveCollectionPaths } from "../collections/collectionStore";
import { t } from "../i18n";
import { takeRewriteUndo } from "../refactor/renameExecutor";
import { workspacePath, workspaceSession } from "../settings/store";
import { renameEntry } from "./fileTreeStore";
import { dirname } from "./paths";
import { getActiveSaveCoordinator } from "./saveCoordinator";
import { openDocuments, renameOpenTab } from "./store";

async function renameWhileSavesAreHeld(
  oldPath: string,
  newName: string,
): Promise<string> {
  const session = workspaceSession.value;
  const save = getActiveSaveCoordinator();
  const releaseSaves = save?.holdPath(session, oldPath);
  let renamedPath: string | null = null;
  try {
    if (save) {
      await Promise.all(
        openDocuments.value
          .filter((document) => document.path.startsWith(`${oldPath}/`))
          .map((document) => save.waitForInflight(session, document.path)),
      );
    }
    renamedPath = await renameEntry(oldPath, newName);
    renameOpenTab(oldPath, renamedPath, newName);
    return renamedPath;
  } finally {
    releaseSaves?.(renamedPath);
  }
}

async function moveStoredPaths(
  root: string,
  oldPath: string,
  newPath: string,
): Promise<void> {
  const stores = [
    { file: ".leotheca/bookmarks.json", move: moveBookmarkPaths },
    { file: ".leotheca/collections.json", move: moveCollectionPaths },
  ];
  const results = await Promise.allSettled(
    stores.map((store) => store.move(root, oldPath, newPath)),
  );
  const failed = stores
    .filter((_, index) => results[index].status === "rejected")
    .map((store) => store.file);
  if (failed.length > 0) {
    window.alert(t("rename.storedPathsNotMoved", { files: failed.join(", ") }));
  }
}

export async function renameWithOpenTabs(
  oldPath: string,
  newName: string,
): Promise<void> {
  const root = workspacePath.value;
  const undoLinkRewrites = takeRewriteUndo(
    oldPath,
    `${dirname(oldPath)}/${newName}`,
  );
  let renamedPath: string;
  try {
    renamedPath = await renameWhileSavesAreHeld(oldPath, newName);
  } catch (error) {
    const unrestored = (await undoLinkRewrites?.()) ?? [];
    if (unrestored.length === 0) throw error;
    throw new Error(
      t("rename.linksNotRestored", {
        error: error instanceof Error ? error.message : String(error),
        notes: unrestored.join(", "),
      }),
      { cause: error },
    );
  }
  if (root) await moveStoredPaths(root, oldPath, renamedPath);
}
