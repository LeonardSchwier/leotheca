import { signal } from "@preact/signals";

export interface PendingAttachment {
  id: string;
  filePath: string;
  fileName: string;
  fileSize: number;
  fingerprint: string;
  mimeType: string;
}

export interface PendingCapture {
  id: string;
  receivedAt: string;
  source: "in-app" | "deep-link" | "android-share";
  text: string;
  title?: string;
  sourceUrl?: string;
  mode: "append" | "new" | "date";
  targetNote?: string;
  targetFolder?: string;
  targetProfileId?: string;
  openAfterCommit?: boolean;
  status: "pending" | "retrying" | "failed";
  lastError?: string;
  attachments?: PendingAttachment[];
}

export const MAX_PENDING_CAPTURES = 50;

export const MAX_PENDING_TEXT_SIZE = 2.5 * 1024 * 1024;

export const MAX_INDIVIDUAL_CAPTURE_SIZE = 512 * 1024;

export const MAX_ATTACHMENTS_PER_CAPTURE = 10;
export const MAX_ATTACHMENT_SIZE = 25 * 1024 * 1024;
export const MAX_CAPTURE_ATTACHMENTS_SIZE = 100 * 1024 * 1024;
export const MAX_TOTAL_PENDING_ATTACHMENT_SIZE = 250 * 1024 * 1024;

const PENDING_CAPTURES_STORAGE_KEY = "leotheca-pending-captures";

export const pendingCapturesStore = signal<PendingCapture[]>([]);

let storeChanged = false;

pendingCapturesStore.subscribe(() => {
  if (storeChanged) savePendingCapturesToStorage();
  storeChanged = true;
});

export function initPendingCaptures(): void {
  if (pendingCapturesStore.value.length > 0) {
    return;
  }
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const saved = window.localStorage.getItem(PENDING_CAPTURES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as PendingCapture[];
        if (Array.isArray(parsed)) {
          pendingCapturesStore.value = parsed;
          return;
        }
      }
    }
  } catch (error) {
    console.warn("Failed to load pending captures from storage:", error);
  }
}

function savePendingCapturesToStorage(): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const captures = pendingCapturesStore.value;
      window.localStorage.setItem(
        PENDING_CAPTURES_STORAGE_KEY,
        JSON.stringify(captures),
      );
    }
  } catch (error) {
    console.warn("Failed to save pending captures to storage:", error);
  }
}

export function clearPendingCaptures(): void {
  pendingCapturesStore.value = [];
}

export function getPendingCaptures(): PendingCapture[] {
  return [...pendingCapturesStore.value];
}

export function hasRoomForCapture(): boolean {
  const captures = pendingCapturesStore.value;
  const text = captures.reduce((sum, c) => sum + c.text.length, 0);
  const attachments = captures
    .flatMap((c) => c.attachments ?? [])
    .reduce((sum, a) => sum + a.fileSize, 0);
  return (
    captures.length < MAX_PENDING_CAPTURES &&
    attachments + MAX_CAPTURE_ATTACHMENTS_SIZE <=
      MAX_TOTAL_PENDING_ATTACHMENT_SIZE &&
    text + MAX_INDIVIDUAL_CAPTURE_SIZE <= MAX_PENDING_TEXT_SIZE
  );
}

export function addPendingCapture(
  capture: Omit<PendingCapture, "id" | "receivedAt" | "status">,
): PendingCapture {
  let captures = pendingCapturesStore.value;

  while (captures.length >= MAX_PENDING_CAPTURES) {
    const oldest = captures.reduce((oldest, current) =>
      current.receivedAt < oldest.receivedAt ? current : oldest,
    );
    removePendingCapture(oldest.id);
    captures = pendingCapturesStore.value;
  }

  if (capture.text.length > MAX_INDIVIDUAL_CAPTURE_SIZE) {
    console.warn(
      `F05: Individual capture text size (${capture.text.length}) exceeds ${MAX_INDIVIDUAL_CAPTURE_SIZE} character limit`,
    );
    throw new Error(
      `Capture text exceeds maximum size of ${MAX_INDIVIDUAL_CAPTURE_SIZE} characters`,
    );
  }

  if (
    capture.attachments &&
    capture.attachments.length > MAX_ATTACHMENTS_PER_CAPTURE
  ) {
    console.warn(
      `F05: Attachment count (${capture.attachments.length}) exceeds ${MAX_ATTACHMENTS_PER_CAPTURE} limit`,
    );
    throw new Error(
      `Capture attachments exceed maximum count of ${MAX_ATTACHMENTS_PER_CAPTURE}`,
    );
  }

  if (capture.attachments) {
    for (const attachment of capture.attachments) {
      if (attachment.fileSize > MAX_ATTACHMENT_SIZE) {
        console.warn(
          `F05: Individual attachment size (${attachment.fileSize}) exceeds ${MAX_ATTACHMENT_SIZE} byte limit`,
        );
        throw new Error(
          `Attachment exceeds maximum size of ${MAX_ATTACHMENT_SIZE} bytes`,
        );
      }
    }
  }

  let totalTextSize = captures.reduce((sum, c) => sum + c.text.length, 0);
  while (
    totalTextSize + capture.text.length > MAX_PENDING_TEXT_SIZE &&
    captures.length > 0
  ) {
    const sorted = [...captures].sort(
      (a, b) =>
        new Date(a.receivedAt).getTime() - new Date(b.receivedAt).getTime(),
    );
    const oldest = sorted[0];
    removePendingCapture(oldest.id);
    captures = pendingCapturesStore.value;
    totalTextSize = captures.reduce((sum, c) => sum + c.text.length, 0);
  }

  const captureAttachmentsSize =
    capture.attachments?.reduce((sum, a) => sum + a.fileSize, 0) || 0;
  let totalAttachmentsSize = captures.reduce(
    (sum, c) =>
      sum + (c.attachments?.reduce((attSum, a) => attSum + a.fileSize, 0) || 0),
    0,
  );

  while (
    totalAttachmentsSize + captureAttachmentsSize >
      MAX_TOTAL_PENDING_ATTACHMENT_SIZE &&
    captures.length > 0
  ) {
    const sorted = [...captures].sort(
      (a, b) =>
        new Date(a.receivedAt).getTime() - new Date(b.receivedAt).getTime(),
    );
    const oldest = sorted[0];
    removePendingCapture(oldest.id);
    captures = pendingCapturesStore.value;
    totalAttachmentsSize = captures.reduce(
      (sum, c) =>
        sum +
        (c.attachments?.reduce((attSum, a) => attSum + a.fileSize, 0) || 0),
      0,
    );
  }

  if (captureAttachmentsSize > MAX_CAPTURE_ATTACHMENTS_SIZE) {
    console.warn(
      `F05: Capture attachment size (${captureAttachmentsSize}) exceeds ${MAX_CAPTURE_ATTACHMENTS_SIZE} byte limit`,
    );
    throw new Error(
      `Capture attachments exceed maximum size of ${MAX_CAPTURE_ATTACHMENTS_SIZE} bytes`,
    );
  }

  const newCapture: PendingCapture = {
    id: generateCaptureId(),
    receivedAt: new Date().toISOString(),
    source: capture.source,
    text: capture.text,
    title: capture.title,
    sourceUrl: capture.sourceUrl,
    mode: capture.mode,
    targetNote: capture.targetNote,
    targetFolder: capture.targetFolder,
    targetProfileId: capture.targetProfileId,
    openAfterCommit: capture.openAfterCommit ?? false,
    status: "pending",
    attachments: capture.attachments?.map((attachment) => ({
      ...attachment,
      fileName: sanitizeAttachmentFilename(attachment.fileName),
    })),
  };

  pendingCapturesStore.value = [...captures, newCapture];

  return newCapture;
}

export function removePendingCapture(captureId: string): boolean {
  const captures = pendingCapturesStore.value;
  const index = captures.findIndex((c) => c.id === captureId);

  if (index !== -1) {
    const newCaptures = [...captures];
    newCaptures.splice(index, 1);
    pendingCapturesStore.value = newCaptures;
    return true;
  }

  return false;
}

export function updatePendingCaptureStatus(
  captureId: string,
  status: PendingCapture["status"],
  error?: string,
): boolean {
  const captures = pendingCapturesStore.value;
  const index = captures.findIndex((c) => c.id === captureId);

  if (index !== -1) {
    const newCaptures = [...captures];
    newCaptures[index] = {
      ...newCaptures[index],
      status,
      ...(error && { lastError: error }),
    };
    pendingCapturesStore.value = newCaptures;
    return true;
  }

  return false;
}

export function keepFailedAttachments(
  captureId: string,
  attachments: PendingAttachment[],
  error: string,
): void {
  pendingCapturesStore.value = pendingCapturesStore.value.map((capture) =>
    capture.id === captureId
      ? {
          ...capture,
          text: "",
          sourceUrl: undefined,
          attachments,
          status: "failed",
          lastError: error,
        }
      : capture,
  );
}

export function getPendingCaptureCount(): number {
  return pendingCapturesStore.value.length;
}

export function hasPendingCaptures(): boolean {
  return pendingCapturesStore.value.length > 0;
}

export function sanitizeAttachmentFilename(filename: string): string {
  if (!filename || filename.trim() === "") {
    return "capture";
  }

  let sanitized = filename
    .replace(/[/\\:*?"<>|]/g, "_")
    .split("")
    .filter((c) => c.charCodeAt(0) >= 32 || c.charCodeAt(0) === 9)
    .join("");

  sanitized = sanitized.replace(/[\u202A-\u202E\u2066-\u2069]/g, "");

  const reservedNames = [
    "CON",
    "PRN",
    "AUX",
    "NUL",
    "COM1",
    "COM2",
    "COM3",
    "COM4",
    "COM5",
    "COM6",
    "COM7",
    "COM8",
    "COM9",
    "LPT1",
    "LPT2",
    "LPT3",
    "LPT4",
    "LPT5",
    "LPT6",
    "LPT7",
    "LPT8",
    "LPT9",
  ];
  for (const reserved of reservedNames) {
    if (sanitized.toUpperCase() === reserved) {
      sanitized = "_" + sanitized;
    }
  }

  sanitized = sanitized.replace(/^[.\s]+/, "").replace(/[.\s]+$/, "");

  if (!sanitized || sanitized.trim() === "") {
    sanitized = "capture";
  }

  if (sanitized.length > 128) {
    sanitized = sanitized.substring(0, 128);
  }

  return sanitized;
}

export async function generateAttachmentFingerprint(
  filePath: string,
  bridgeReadFile: (path: string) => Promise<Uint8Array>,
): Promise<string> {
  try {
    const content = await bridgeReadFile(filePath);
    const size = content.length;

    const header = content.slice(0, 16);
    const headerHex = Array.from(header)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    return `${size}-${headerHex}`;
  } catch (error) {
    void error;
    console.warn("F05: Failed to generate attachment fingerprint");
    return `unknown-${Date.now()}`;
  }
}

function generateCaptureId(): string {
  return `capture-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}
