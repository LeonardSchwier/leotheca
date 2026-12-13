import { useState } from "preact/hooks";
import { t, type MessageKey } from "../i18n";
import { linkIndex, fileNameFromPath } from "../linking/store";
import { requestOutlineReveal } from "../outline/outlineNavigation";
import {
  computeWorkspaceLinkDiagnostics,
  type WorkspaceLinkDiagnostic,
} from "./diagnostics";
import "./diagnostics.css";

interface DiagnosticsPanelProps {
  onOpenFile: (path: string, name: string) => void | Promise<void>;
  onNavigated?: () => void;
}

function noteTitleFromPath(path: string): string {
  return fileNameFromPath(path).replace(/\.md$/i, "");
}

const STATUS_LABEL: Record<WorkspaceLinkDiagnostic["status"], MessageKey> = {
  broken: "diagnostics.status.broken",
  "missing-heading": "diagnostics.status.missingHeading",
  "ambiguous-heading": "diagnostics.status.ambiguousHeading",
};

export function DiagnosticsPanel({
  onOpenFile,
  onNavigated,
}: DiagnosticsPanelProps) {
  const diagnostics = computeWorkspaceLinkDiagnostics(linkIndex.value);
  const [openErrorId, setOpenErrorId] = useState<string | null>(null);

  async function handleSelect(diagnostic: WorkspaceLinkDiagnostic) {
    setOpenErrorId(null);
    const title = noteTitleFromPath(diagnostic.sourcePath);
    try {
      await onOpenFile(diagnostic.sourcePath, title);
    } catch {
      setOpenErrorId(diagnostic.id);
      return;
    }
    requestOutlineReveal(diagnostic.sourceFrom, diagnostic.sourceTo);
    onNavigated?.();
  }

  return (
    <section class="diagnostics-panel" aria-label={t("diagnostics.heading")}>
      <div class="diagnostics-header">
        <h2 class="diagnostics-heading">{t("diagnostics.heading")}</h2>
        <span class="diagnostics-count">{diagnostics.length}</span>
      </div>
      {diagnostics.length === 0 ? (
        <p class="empty-hint">{t("diagnostics.empty")}</p>
      ) : (
        <ul class="diagnostics-list" aria-label={t("diagnostics.listLabel")}>
          {diagnostics.map((diagnostic) => {
            const sourceTitle = noteTitleFromPath(diagnostic.sourcePath);
            const statusLabel = t(STATUS_LABEL[diagnostic.status]);
            const candidateNote =
              diagnostic.status === "ambiguous-heading" &&
              diagnostic.candidateHeadings
                ? ` ${t("diagnostics.candidates", { count: diagnostic.candidateHeadings.length })}`
                : "";
            return (
              <li key={diagnostic.id} class="diagnostics-item">
                <button
                  class="diagnostics-row"
                  onClick={() => void handleSelect(diagnostic)}
                  aria-label={t("diagnostics.rowLabel", {
                    status: statusLabel,
                    link: diagnostic.linkText,
                    note: sourceTitle,
                  })}
                >
                  <span
                    class={`diagnostics-badge diagnostics-badge-${diagnostic.status}`}
                  >
                    {statusLabel}
                    {candidateNote}
                  </span>
                  <span class="diagnostics-link-text">
                    {diagnostic.linkText}
                  </span>
                  <span class="diagnostics-note">{sourceTitle}</span>
                </button>
                {openErrorId === diagnostic.id && (
                  <p class="diagnostics-error-message" role="alert">
                    {t("sidebar.openFailed", { name: sourceTitle })}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
