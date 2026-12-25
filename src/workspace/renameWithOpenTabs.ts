import { workspaceSession } from "../settings/store";
import { renameEntry } from "./fileTreeStore";
import { getActiveSaveCoordinator } from "./saveCoordinator";
import { renameOpenTab } from "./store";

export async function renameWithOpenTabs(
  oldPath: string,
  newName: string,
): Promise<void> {
  const releaseSaves = getActiveSaveCoordinator()?.holdPath(
    workspaceSession.value,
    oldPath,
  );
  let renamedPath: string | null = null;
  try {
    renamedPath = await renameEntry(oldPath, newName);
    renameOpenTab(oldPath, renamedPath, newName);
  } finally {
    releaseSaves?.(renamedPath);
  }
}
