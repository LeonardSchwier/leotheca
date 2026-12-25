import { workspaceSession } from "../settings/store";
import { getActiveSaveCoordinator } from "./saveCoordinator";
import { openDocuments } from "./store";
import { readTextFile } from "./tauriBridge";

export async function latestNoteContent(path: string): Promise<string> {
  const open = openDocuments.value.find((document) => document.path === path);
  if (open) return open.content;
  await getActiveSaveCoordinator()?.flush(workspaceSession.value, path);
  return readTextFile(path);
}
