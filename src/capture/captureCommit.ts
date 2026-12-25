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
import {
  dirname,
  relativePathBetween,
  resolvePathWithinWorkspace,
} from "../workspace/paths";
import {
  PendingAttachment,
  sanitizeAttachmentFilename,
} from "./pendingCaptures";
import { stagedReadPath } from "./stagedFiles";
import { encodeLinkDestination } from "../editor/attachments";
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

export interface CaptureCommitResult {
  path: string;
  name: string;
  failedAttachments?: PendingAttachment[];
}

export class NothingAttachedError extends Error {}

export async function appendToInboxNote(
  options: CaptureAppendOptions,
): Promise<CaptureCommitResult> {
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

  const { links: attachmentLinks, failed } = await copyAttachmentsToWorkspace(
    attachments,
    workspaceRoot || dirname(inboxNotePath),
    dirname(inboxNotePath),
    attachmentsFolder,
  );
  requireSomethingToWrite(content, attachments, attachmentLinks);

  const formattedContent = verbatim
    ? formatVerbatimContent(content, attachmentLinks)
    : formatCaptureContent(content, title, sourceUrl, attachmentLinks);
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

  return {
    path: inboxNotePath,
    name: inboxNotePath.split("/").pop() || "",
    ...(failed.length > 0 && { failedAttachments: failed }),
  };
}

function requireSomethingToWrite(
  content: string,
  attachments: PendingAttachment[],
  links: string[],
): void {
  if (content.trim() === "" && attachments.length > 0 && links.length === 0) {
    throw new NothingAttachedError("No attachment could be saved");
  }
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

function splitAttachmentName(safeName: string): [string, string] {
  const lastDot = safeName.lastIndexOf(".");
  return lastDot > 0
    ? [safeName.substring(0, lastDot), safeName.substring(lastDot)]
    : [safeName, ".jpg"];
}

function generateAttachmentFilename(safeName: string): string {
  const now = new Date();
  const pad = (n: number) => n.toString().padStart(2, "0");
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  const randomId = Math.random().toString(36).substring(2, 8);

  const [baseName, extension] = splitAttachmentName(safeName);
  return `capture-${date}-${randomId}-${baseName}${extension}`;
}

async function copyAttachmentsToWorkspace(
  attachments: PendingAttachment[],
  workspaceRoot: string,
  noteDir: string,
  attachmentsFolder?: string,
): Promise<{ links: string[]; failed: PendingAttachment[] }> {
  const links: string[] = [];
  const failed: PendingAttachment[] = [];

  const attachmentFolder = attachmentsFolder
    ? resolvePathWithinWorkspace(
        workspaceRoot,
        workspaceRoot,
        attachmentsFolder,
      ) || workspaceRoot
    : workspaceRoot;

  for (const attachment of attachments) {
    try {
      const sourcePath = stagedReadPath(attachment.filePath);
      const source = await readBinaryFile(sourcePath);
      const uniqueFilename = generateAttachmentFilename(attachment.fileName);
      const destinationPath = `${attachmentFolder}/${uniqueFilename}`;
      const existingFiles = await listAttachmentFolder(
        workspaceRoot,
        attachmentFolder,
      );

      let finalPath = await findIdenticalFile(
        existingFiles,
        `-${splitAttachmentName(attachment.fileName).join("")}`,
        source,
      );

      if (!finalPath) {
        finalPath = destinationPath;
        let collisionSuffix = 2;
        while (existingFiles.some((f) => f.path === finalPath)) {
          const lastDot = uniqueFilename.lastIndexOf(".");
          const base =
            lastDot > 0 ? uniqueFilename.substring(0, lastDot) : uniqueFilename;
          const ext = lastDot > 0 ? uniqueFilename.substring(lastDot) : "";
          finalPath = `${attachmentFolder}/${base}-${collisionSuffix}${ext}`;
          collisionSuffix++;
        }

        await copyFile(
          sourcePath,
          workspaceRoot,
          relativePath(workspaceRoot, finalPath),
        );

        const written = await readBackIfPossible(finalPath);
        if (written && !sameBytes(source, written)) {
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
          failed.push(attachment);
          continue;
        }
      }

      links.push(attachmentLink(attachment, workspaceRoot, noteDir, finalPath));
    } catch (error) {
      void error;
      console.error("F05: Failed to copy attachment to workspace");
      failed.push(attachment);
    }
  }

  return { links, failed };
}

function attachmentLink(
  attachment: PendingAttachment,
  workspaceRoot: string,
  noteDir: string,
  path: string,
): string {
  if (attachment.mimeType?.startsWith("image/")) {
    return `![](${encodeLinkDestination(relativePathBetween(noteDir, path))})`;
  }
  return `![[${relativePath(workspaceRoot, path)}]]`;
}

async function listAttachmentFolder(
  workspaceRoot: string,
  folder: string,
): Promise<{ path: string; isDir?: boolean }[]> {
  try {
    return await listDir(workspaceRoot, folder);
  } catch {
    return [];
  }
}

async function findIdenticalFile(
  files: { path: string; isDir?: boolean }[],
  nameEnd: string,
  source: Uint8Array,
): Promise<string | null> {
  for (const file of files) {
    if (file.isDir || !file.path.endsWith(nameEnd)) continue;
    const bytes = await readBackIfPossible(file.path);
    if (bytes && sameBytes(source, bytes)) return file.path;
  }
  return null;
}

async function readBackIfPossible(path: string): Promise<Uint8Array | null> {
  try {
    return await readBinaryFile(path);
  } catch {
    return null;
  }
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return (
    left.length === right.length &&
    left.every((byte, index) => byte === right[index])
  );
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

export async function createNoteWithTitle(
  dirPath: string,
  content: string,
  title?: string,
  workspaceRoot?: string,
  attachments?: PendingAttachment[],
  attachmentsFolder?: string,
  options: { verbatim?: boolean } = {},
): Promise<CaptureCommitResult> {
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

  baseName = sanitizeAttachmentFilename(baseName.replace(/\.md$/i, ""));

  let name = `${baseName}.md`;
  let n = 2;
  while (existingNames.has(name)) {
    name = `${baseName} ${n}.md`;
    n++;
  }

  const path = `${dirPath}/${name}`;
  const relative = relativePath(root, path);

  const { links: attachmentLinks, failed } = await copyAttachmentsToWorkspace(
    attachments ?? [],
    root,
    dirname(path),
    attachmentsFolder,
  );
  requireSomethingToWrite(content, attachments ?? [], attachmentLinks);

  const formattedContent = options.verbatim
    ? formatVerbatimContent(content, attachmentLinks)
    : formatNewNoteContent(content, title, attachmentLinks);

  await createWorkspaceTextFileNew(root, relative, formattedContent);

  return {
    path,
    name,
    ...(failed.length > 0 && { failedAttachments: failed }),
  };
}

function formatCaptureContent(
  content: string,
  title?: string,
  sourceUrl?: string,
  attachmentLinks?: string[],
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

  if (attachmentLinks && attachmentLinks.length > 0) {
    contentLines.push("");
    for (const link of attachmentLinks) {
      contentLines.push(link);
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
  attachmentLinks?: string[],
): string {
  const contentLines = [];

  if (title && title.trim()) {
    contentLines.push(`# ${title.trim()}`);
    contentLines.push("");
  }

  contentLines.push(content.trim());

  if (attachmentLinks && attachmentLinks.length > 0) {
    contentLines.push("");
    for (const link of attachmentLinks) {
      contentLines.push(link);
    }
  }

  return contentLines.join("\n");
}

function formatVerbatimContent(
  content: string,
  attachmentLinks?: string[],
): string {
  const lines = [trimTrailingNewlines(content)];
  if (attachmentLinks && attachmentLinks.length > 0) {
    lines.push("");
    for (const link of attachmentLinks) {
      lines.push(link);
    }
  }
  return lines.join("\n");
}
