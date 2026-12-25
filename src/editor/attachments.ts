import { dirname, relativePathBetween } from "../workspace/paths";
import { minimalChange } from "./textDiff";
import { writeWorkspaceBinaryFile } from "../workspace/tauriBridge";

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/bmp": "bmp",
  "image/svg+xml": "svg",
};

const UNSAFE_NAME_CHARS = /[\\/:*?"<>|]/g;
const GENERIC_IMAGE_EXTENSION = /^\w+$/;
const UNSAFE_DESTINATION_CHARS = /[\s\p{Cc}()<>%#\\]/gu;

function isGenericImageName(name: string): boolean {
  const lower = name.toLowerCase();
  if (lower === "image") return true;
  return (
    lower.startsWith("image.") && GENERIC_IMAGE_EXTENSION.test(lower.slice(6))
  );
}

function randomSuffix(): string {
  return Math.random().toString(36).slice(2, 8);
}

function withSuffix(name: string, suffix: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0
    ? `${name.slice(0, dot)}-${suffix}${name.slice(dot)}`
    : `${name}-${suffix}`;
}

export function encodeLinkDestination(path: string): string {
  return path.replace(UNSAFE_DESTINATION_CHARS, (char) => {
    if (char === "(") return "%28";
    if (char === ")") return "%29";
    return encodeURIComponent(char);
  });
}

export function attachmentFileName(
  mimeType: string,
  now: number,
  originalName?: string,
): string {
  const suffix = randomSuffix();
  const cleanOriginal = originalName?.trim().replace(UNSAFE_NAME_CHARS, "-");
  const hasRealName = cleanOriginal && !isGenericImageName(cleanOriginal);
  if (hasRealName) return withSuffix(cleanOriginal, suffix);

  const ext = EXTENSION_BY_MIME[mimeType] ?? "png";
  return `Pasted image ${now}-${suffix}.${ext}`;
}

export function attachmentSaveDir(
  workspaceRoot: string,
  notePath: string,
  attachmentsFolder: string,
): string {
  const trimmed = attachmentsFolder.trim().replace(/^\/+|\/+$/g, "");
  return trimmed ? `${workspaceRoot}/${trimmed}` : dirname(notePath);
}

export interface SaveAttachmentOptions {
  bytes: Uint8Array;
  mimeType: string;
  notePath: string;
  workspaceRoot: string;
  attachmentsFolder: string;
  now: number;
  originalName?: string;
}

export async function saveAttachment(
  options: SaveAttachmentOptions,
): Promise<string> {
  const {
    bytes,
    mimeType,
    notePath,
    workspaceRoot,
    attachmentsFolder,
    now,
    originalName,
  } = options;
  const dir = attachmentSaveDir(workspaceRoot, notePath, attachmentsFolder);
  const name = attachmentFileName(mimeType, now, originalName);
  const fullPath = `${dir}/${name}`;
  await writeWorkspaceBinaryFile(
    workspaceRoot,
    relativePathBetween(workspaceRoot, fullPath),
    bytes,
  );
  return relativePathBetween(dirname(notePath), fullPath);
}

export interface PastedOrDroppedFile {
  bytes: Uint8Array;
  mimeType: string;
  originalName?: string;
}

export interface InsertAttachmentsContext {
  notePath: string;
  workspaceRoot: string;
  attachmentsFolder: string;
  now: number;
}

export async function attachmentsInsertText(
  files: PastedOrDroppedFile[],
  context: InsertAttachmentsContext,
): Promise<string> {
  const relativeLinks: string[] = [];
  for (const file of files) {
    const relative = await saveAttachment({
      bytes: file.bytes,
      mimeType: file.mimeType,
      originalName: file.originalName,
      notePath: context.notePath,
      workspaceRoot: context.workspaceRoot,
      attachmentsFolder: context.attachmentsFolder,
      now: context.now,
    });
    relativeLinks.push(relative);
  }
  return relativeLinks
    .map((link) => `![](${encodeLinkDestination(link)})`)
    .join("\n");
}

export function positionAfterEdits(
  before: string,
  after: string,
  position: number,
): number {
  const { from, to, insert } = minimalChange(before, after);
  if (position <= from) return position;
  if (position >= to) return position + insert.length - (to - from);
  return from + insert.length;
}
