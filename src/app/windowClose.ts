import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { t } from "../i18n";
import type { SaveCoordinator } from "../workspace/saveCoordinator";
import { confirmAction } from "./confirmDialog";

export const CLOSE_SAVE_LIMIT_MS = 5000;

export function confirmLosingChanges(paths: string[]): Promise<boolean> {
  const names = paths.map((path) => path.slice(path.lastIndexOf("/") + 1));
  return confirmAction({
    title: t("unsaved.title"),
    message: t("unsaved.message", { names: names.join(", ") }),
    confirmLabel: t("unsaved.close"),
    cancelLabel: t("unsaved.keepOpen"),
    danger: true,
  });
}

export async function mayCloseWindow(
  saves: Pick<SaveCoordinator, "flushAll" | "unsavedPaths">,
  session: string | number | null,
): Promise<boolean> {
  const saved = saves.flushAll(session);
  if (typeof AbortSignal.timeout === "function") {
    const limit = AbortSignal.timeout(CLOSE_SAVE_LIMIT_MS);
    const limitReached = new Promise<void>((resolve) => {
      limit.addEventListener("abort", () => resolve(), { once: true });
    });
    await Promise.race([saved, limitReached]);
  } else {
    await saved;
  }
  const unsaved = saves.unsavedPaths(session);
  return unsaved.length === 0 || confirmLosingChanges(unsaved);
}

export function guardWindowClose(mayClose: () => Promise<boolean>): () => void {
  if (!isTauri()) return () => {};
  let deciding = false;
  const listening = getCurrentWindow().onCloseRequested(async (event) => {
    if (deciding) {
      event.preventDefault();
      return;
    }
    deciding = true;
    try {
      if (!(await mayClose())) event.preventDefault();
    } finally {
      deciding = false;
    }
  });
  return () => void listening.then((stop) => stop());
}
