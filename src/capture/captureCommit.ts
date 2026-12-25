import {
  readTextFile,
  writeTextFile,
  listDir,
  createWorkspaceTextFileNew,
  writeWorkspaceBinaryFile,
  readBinaryFile,
  deleteWorkspacePathPermanent,
} from "../workspace/tauriBridge";
import { trimTrailingNewlines } from "../lib/trimTrailingNewlines";
import { resolvePathWithinWorkspace } from "../workspace/paths";
import { PendingAttachment } from "./pendingCaptures";
import { rebuildLinkIndex } from "../linking/store";
import { isMissingFileError } from "../settings/globalConfig";

const PROHIBITED_PATH_PREFIX = ".leotheca/";

function validatePathNotInLeotheca(path: string, workspaceRoot: string): void {
  const relativePath = path.startsWith(workspaceRoot)
    ? path.slice(workspaceRoot.length)
    : path;

  if (
    relativePath.startsWith(PROHIBITED_PATH_PREFIX) ||
    relativePath.includes("/" + PROHIBITED_PATH_PREFIX)
  ) {
    throw new Error(
      `Capture destination cannot be under .leotheca/ directory: ${path}`,
    );
  }
}

export interface CaptureAppendOptions {
  inboxNotePath: string;
  content: string;
  title?: string;
  sourceUrl?: string;
  workspaceRoot?: string;
  attachments?: PendingAttachment[];
  attachmentsFolder?: string;
  verbatim?: boolean;
}

export async function appendToInboxNote(
  options: CaptureAppendOptions,
): Promise<{ path: string; name: string }> {
  const {
    inboxNotePath,
    content,
    title,
    sourceUrl,
    workspaceRoot,
    attachments = [],
    attachmentsFolder,
    verbatim = false,
  } = options;

  if (workspaceRoot) {
    validatePathNotInLeotheca(inboxNotePath, workspaceRoot);
  }

  const existingContent = await readNoteUnlessMissing(inboxNotePath);

  const attachmentPaths = await copyAttachmentsToWorkspace(
    attachments,
    workspaceRoot || inboxNotePath.split("/").slice(0, -1).join("/"),
    attachmentsFolder,
  );

  const formattedContent = verbatim
    ? formatVerbatimContent(content, attachmentPaths)
    : formatCaptureContent(content, title, sourceUrl, attachmentPaths);
  let newContent: string;
  if (existingContent !== null) {
    const hasCRLF = existingContent.includes("\r\n");
    const hasLF = existingContent.includes("\n") && !hasCRLF;
    const lineEnding = hasCRLF ? "\r\n" : hasLF ? "\n" : "\n";

    const separator =
      existingContent.trim() === "" ? "" : lineEnding + lineEnding;
    newContent = existingContent + separator + formattedContent;
  } else {
    newContent = formattedContent;
  }

  await writeTextFile(inboxNotePath, newContent);

  if (workspaceRoot) {
    try {
      setTimeout(() => {
        rebuildLinkIndex(workspaceRoot).catch(console.warn);
      }, 50);
    } catch (refreshError) {
      console.warn(
        "F05-FR-22: Failed to refresh workspace metadata:",
        refreshError,
      );
    }
  }

  return { path: inboxNotePath, name: inboxNotePath.split("/").pop() || "" };
}

async function readNoteUnlessMissing(path: string): Promise<string | null> {
  try {
    return await readTextFile(path);
  } catch (error) {
    if (isMissingFileError(error)) return null;
    throw error;
  }
}

function relativePath(rootPath: string, path: string): string {
  return path.startsWith(rootPath)
    ? path.slice(rootPath.length).replace(/^\//, "")
    : path;
}

function generateAttachmentFilename(safeName: string): string {
  const now = new Date();
  const pad = (n: number) => n.toString().padStart(2, "0");
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  const randomId = Math.random().toString(36).substring(2, 8);

  const lastDot = safeName.lastIndexOf(".");
  const baseName = lastDot > 0 ? safeName.substring(0, lastDot) : safeName;
  const extension = lastDot > 0 ? safeName.substring(lastDot) : ".jpg";

  return `capture-${date}-${randomId}-${baseName}${extension}`;
}

async function copyAttachmentsToWorkspace(
  attachments: PendingAttachment[],
  workspaceRoot: string,
  attachmentsFolder?: string,
): Promise<string[]> {
  const attachmentPaths: string[] = [];

  const attachmentFolder = attachmentsFolder
    ? resolvePathWithinWorkspace(
        workspaceRoot,
        workspaceRoot,
        attachmentsFolder,
      ) || workspaceRoot
    : workspaceRoot;

  for (const attachment of attachments) {
    try {
      const uniqueFilename = generateAttachmentFilename(attachment.fileName);
      const destinationPath = `${attachmentFolder}/${uniqueFilename}`;

      let finalPath = destinationPath;

      try {
        const sourceFingerprint = await generateFingerprintForFile(
          attachment.filePath,
        );
        const existingFiles = await listDir(workspaceRoot, attachmentFolder);

        let existingMatch: { path: string } | undefined;

        for (const f of existingFiles) {
          if (f.path === destinationPath) continue;

          try {
            const existingFingerprint = await generateFingerprintForFile(
              f.path,
            );
            if (existingFingerprint === sourceFingerprint) {
              existingMatch = f;
              break;
            }
          } catch {
            continue;
          }
        }

        if (existingMatch) {
          finalPath = existingMatch.path;
        }
      } catch (fingerprintError) {
        void fingerprintError;
        console.warn(
          "F05-FR-17: Could not check for existing fingerprint match",
        );
      }

      try {
        const existingFiles = await listDir(workspaceRoot, attachmentFolder);
        const destinationExists = existingFiles.some(
          (f) => f.path === destinationPath,
        );

        if (destinationExists) {
          let collisionSuffix = 2;
          let newPath: string;
          do {
            const lastDot = uniqueFilename.lastIndexOf(".");
            const base =
              lastDot > 0
                ? uniqueFilename.substring(0, lastDot)
                : uniqueFilename;
            const ext = lastDot > 0 ? uniqueFilename.substring(lastDot) : "";
            newPath = `${attachmentFolder}/${base}-${collisionSuffix}${ext}`;
            collisionSuffix++;
          } while (existingFiles.some((f) => f.path === newPath));
          finalPath = newPath;
        }
      } catch (error) {
        void error;
        console.warn("F05: Could not check for existing attachments");
      }

      await copyFile(
        attachment.filePath,
        workspaceRoot,
        relativePath(workspaceRoot, finalPath),
      );

      const sourceFingerprint = await generateFingerprintForFile(
        attachment.filePath,
      );
      const destFingerprint = await generateFingerprintForFile(finalPath);

      if (sourceFingerprint !== destFingerprint) {
        console.warn("F05: Attachment fingerprint mismatch after copy");
        try {
          await deleteWorkspacePathPermanent(
            workspaceRoot,
            relativePath(workspaceRoot, finalPath),
          );
        } catch (cleanupError) {
          void cleanupError;
          console.error("F05: Failed to cleanup mismatched attachment");
        }
        continue;
      }

      const relativeFromNote = relativePath(workspaceRoot, finalPath);
      attachmentPaths.push(relativeFromNote);
    } catch (error) {
      void error;
      console.error("F05: Failed to copy attachment to workspace");
    }
  }

  return attachmentPaths;
}

async function copyFile(
  sourcePath: string,
  workspaceRoot: string,
  relativeDestPath: string,
): Promise<void> {
  try {
    const bytes = await readBinaryFile(sourcePath);
    await writeWorkspaceBinaryFile(workspaceRoot, relativeDestPath, bytes);
  } catch (error) {
    console.error("F05: Failed to copy file");
    throw error;
  }
}

async function generateFingerprintForFile(filePath: string): Promise<string> {
  try {
    const bytes = await readBinaryFile(filePath);
    const size = bytes.length;
    const header = bytes.subarray(0, 16);
    const headerHex = Array.from(header)
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    return `${size}-${headerHex}`;
  } catch (error) {
    void error;
    console.warn("F05: Failed to generate fingerprint");
    return `unknown-${Date.now()}`;
  }
}

export async function createNoteWithTitle(
  dirPath: string,
  content: string,
  title?: string,
  workspaceRoot?: string,
  attachments?: PendingAttachment[],
  attachmentsFolder?: string,
  options: { verbatim?: boolean } = {},
): Promise<{ path: string; name: string }> {
  const root = workspaceRoot;
  if (!root) {
    throw new Error("No workspace is open.");
  }

  validatePathNotInLeotheca(dirPath, root);

  const existing = await listDir(root, dirPath);
  const existingNames = new Set(existing.map((e) => e.name));

  let baseName: string;
  if (title && title.trim()) {
    baseName = title.trim();
  } else {
    const now = new Date();
    const pad = (n: number) => n.toString().padStart(2, "0");
    const timestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
    baseName = timestamp;
  }

  baseName = baseName.replace(/\.md$/i, "");

  let name = `${baseName}.md`;
  let n = 2;
  while (existingNames.has(name)) {
    name = `${baseName} ${n}.md`;
    n++;
  }

  const path = `${dirPath}/${name}`;
  const relative = relativePath(root, path);

  const attachmentPaths =
    attachments && attachments.length > 0
      ? await copyAttachmentsToWorkspace(
          attachments,
          root || dirPath,
          attachmentsFolder,
        )
      : [];

  const formattedContent = options.verbatim
    ? formatVerbatimContent(content, attachmentPaths)
    : formatNewNoteContent(content, title, attachmentPaths);

  await createWorkspaceTextFileNew(root, relative, formattedContent);

  return { path, name };
}

function formatCaptureContent(
  content: string,
  title?: string,
  sourceUrl?: string,
  attachmentPaths?: string[],
): string {
  const timestamp = new Date().toISOString().replace("T", " ").slice(0, 19);
  const datePart = timestamp.split(" ")[0];
  const timePart = timestamp.split(" ")[1];

  const header = title ? `# ${title}` : `### ${datePart} ${timePart}`;

  const contentLines = [header];

  if (title) {
    contentLines.push(`*${datePart} ${timePart}*`);
  }

  contentLines.push("");

  contentLines.push(content.trim());

  if (attachmentPaths && attachmentPaths.length > 0) {
    contentLines.push("");
    for (const attachmentPath of attachmentPaths) {
      contentLines.push(`![[${attachmentPath}]]`);
    }
  }

  if (sourceUrl) {
    contentLines.push("");
    contentLines.push(`Source: <${sourceUrl}>`);
  }

  return contentLines.join("\n");
}

function formatNewNoteContent(
  content: string,
  title?: string,
  attachmentPaths?: string[],
): string {
  const contentLines = [];

  if (title && title.trim()) {
    contentLines.push(`# ${title.trim()}`);
    contentLines.push("");
  }

  contentLines.push(content.trim());

  if (attachmentPaths && attachmentPaths.length > 0) {
    contentLines.push("");
    for (const attachmentPath of attachmentPaths) {
      contentLines.push(`![[${attachmentPath}]]`);
    }
  }

  return contentLines.join("\n");
}

function formatVerbatimContent(
  content: string,
  attachmentPaths?: string[],
): string {
  const lines = [trimTrailingNewlines(content)];
  if (attachmentPaths && attachmentPaths.length > 0) {
    lines.push("");
    for (const attachmentPath of attachmentPaths) {
      lines.push(`![[${attachmentPath}]]`);
    }
  }
  return lines.join("\n");
}
