import { addPendingCapture, type PendingAttachment } from "./pendingCaptures";

export interface CaptureRequest {
  text: string;
  title?: string;
  sourceUrl?: string;
  mode: "append" | "new" | "date";
  targetProfileId?: string;
  openAfterCommit: boolean;
  attachments?: PendingAttachment[];
}

export function queueCaptureIfNoWorkspace(
  capture: CaptureRequest,
  workspacePath: string | null | undefined,
  source: "in-app" | "deep-link" | "android-share" = "in-app",
): boolean {
  if (!workspacePath) {
    addPendingCapture({
      source,
      text: capture.text,
      title: capture.title,
      sourceUrl: capture.sourceUrl,
      mode: capture.mode,
      targetProfileId: capture.targetProfileId,
      openAfterCommit: capture.openAfterCommit,
      attachments: capture.attachments || [],
    });
    return true;
  }
  return false;
}
