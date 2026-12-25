import { Capacitor } from "@capacitor/core";
import { getPendingShareData, onShareReceived } from "../workspace/tauriBridge";
import {
  addPendingCapture,
  hasRoomForCapture,
  MAX_PENDING_CAPTURES,
  type PendingAttachment,
} from "./pendingCaptures";
import type { AndroidStagedAttachment } from "../workspace/capacitorBridgeImpl";

function mapAndroidAttachment(
  androidAtt: AndroidStagedAttachment,
): PendingAttachment | null {
  if (!androidAtt.filePath || androidAtt.filePath.trim() === "") {
    console.warn("F05: Skipping Android attachment with empty filePath");
    return null;
  }

  if (!androidAtt.fileName || androidAtt.fileName.trim() === "") {
    console.warn("F05: Skipping Android attachment with empty fileName");
    return null;
  }

  if (typeof androidAtt.fileSize !== "number" || androidAtt.fileSize <= 0) {
    console.warn("F05: Skipping Android attachment with invalid fileSize");
    return null;
  }

  return {
    id: `android-att-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    filePath: androidAtt.filePath,
    fileName: androidAtt.fileName,
    fileSize: androidAtt.fileSize,
    fingerprint: androidAtt.fingerprint || "unknown",
    mimeType: androidAtt.mimeType || "application/octet-stream",
  };
}

const MAX_DRAINED_SHARES = MAX_PENDING_CAPTURES;

async function takeOnePendingShare(): Promise<number> {
  const result = await getPendingShareData();

  if (result.data && result.timestamp > 0) {
    const attachments =
      result.data.attachments && result.data.attachments.length > 0
        ? result.data.attachments
            .map(mapAndroidAttachment)
            .filter((a): a is PendingAttachment => a !== null)
        : undefined;

    try {
      addPendingCapture({
        source: "android-share",
        text: result.data.text || "",
        title: result.data.title || undefined,
        sourceUrl: undefined,
        mode: "new",
        openAfterCommit: true,
        attachments,
      });
    } catch (error) {
      console.warn("F05: Error processing Android pending share data:", error);
    }
  }
  return result.remaining ?? 0;
}

let draining: Promise<void> = Promise.resolve();

export function processAndroidPendingShareData(): Promise<void> {
  draining = draining.then(drainPendingShares);
  return draining;
}

async function drainPendingShares(): Promise<void> {
  try {
    let remaining = 1;
    for (
      let taken = 0;
      remaining > 0 && taken < MAX_DRAINED_SHARES && hasRoomForCapture();
      taken++
    ) {
      remaining = await takeOnePendingShare();
    }
  } catch (error) {
    if (!String(error).includes("getPendingShareData is not a function")) {
      console.warn("F05: Error processing Android pending share data:", error);
    }
  }
}

export function watchAndroidShares(): () => void {
  void processAndroidPendingShareData();
  if (!Capacitor.isNativePlatform()) return () => {};
  return onShareReceived(() => void processAndroidPendingShareData());
}
