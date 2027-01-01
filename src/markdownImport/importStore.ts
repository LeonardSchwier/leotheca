import { signal } from "@preact/signals";
import {
  cancelMarkdownImport,
  importMarkdownVault,
  type MarkdownImportProgress,
  type MarkdownImportReport,
} from "./markdownImport";

export const IMPORT_TARGET_FOLDER = "Imported";

export type MarkdownImportUiState =
  | { phase: "idle" }
  | {
      phase: "running";
      progress: MarkdownImportProgress | null;
      cancelling: boolean;
    }
  | { phase: "done"; report: MarkdownImportReport }
  | { phase: "error"; message: string };

export const markdownImportState = signal<MarkdownImportUiState>({
  phase: "idle",
});

export function dismissMarkdownImport(): void {
  if (markdownImportState.value.phase === "running") return;
  markdownImportState.value = { phase: "idle" };
}

export async function requestCancelMarkdownImport(): Promise<void> {
  const state = markdownImportState.value;
  if (state.phase !== "running" || state.cancelling) return;
  markdownImportState.value = { ...state, cancelling: true };
  try {
    await cancelMarkdownImport();
  } catch {
    const current = markdownImportState.value;
    if (current.phase === "running")
      markdownImportState.value = { ...current, cancelling: false };
  }
}

export async function startMarkdownImport(
  onChanged: () => Promise<void> | void,
): Promise<boolean> {
  if (markdownImportState.value.phase === "running") return false;
  markdownImportState.value = {
    phase: "running",
    progress: null,
    cancelling: false,
  };
  try {
    const outcome = await importMarkdownVault(
      IMPORT_TARGET_FOLDER,
      (progress) => {
        const current = markdownImportState.value;
        if (current.phase === "running")
          markdownImportState.value = { ...current, progress };
      },
    );
    if (outcome.status !== "finished") {
      markdownImportState.value = { phase: "idle" };
      return false;
    }
    markdownImportState.value = { phase: "done", report: outcome.report };
    if (outcome.report.notesCopied + outcome.report.otherFilesCopied > 0) {
      try {
        await onChanged();
      } catch {}
    }
    return true;
  } catch (error) {
    markdownImportState.value = {
      phase: "error",
      message: error instanceof Error ? error.message : String(error),
    };
    return false;
  }
}
