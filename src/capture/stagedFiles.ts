import { Directory, Filesystem } from "@capacitor/filesystem";
import type { PendingAttachment } from "./pendingCaptures";

const STAGING_DIR = "capture-staging";
const STAGED_PATH = /\/capture-staging\/([^/]+)$/;

function stagedRelativePath(filePath: string): string | null {
  const name = STAGED_PATH.exec(filePath)?.[1];
  return name && name !== ".." ? `${STAGING_DIR}/${name}` : null;
}

export function stagedReadPath(filePath: string): string {
  const relative = stagedRelativePath(filePath);
  return relative ? `/leotheca-appdata/${relative}` : filePath;
}

export async function removeStagedFiles(
  attachments: PendingAttachment[],
): Promise<void> {
  for (const attachment of attachments) {
    const path = stagedRelativePath(attachment.filePath);
    if (!path) continue;
    try {
      await Filesystem.deleteFile({ path, directory: Directory.Data });
    } catch {
      console.warn("F05: Could not remove a staged attachment");
    }
  }
}
