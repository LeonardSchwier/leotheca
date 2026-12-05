import { useState } from "preact/hooks";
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

const STATUS_LABEL: Record<WorkspaceLinkDiagnostic["status"], string> = {
  broken: "Broken link",
  "missing-heading": "Missing heading",
  "ambiguous-heading": "Ambiguous heading",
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
    <section class="diagnostics-panel" aria-label="Link Diagnostics">
      <div class="diagnostics-header">
        <h2 class="diagnostics-heading">Link Diagnostics</h2>
        <span class="diagnostics-count">{diagnostics.length}</span>
      </div>
      {diagnostics.length === 0 ? (
        <p class="empty-hint">
          No broken or ambiguous links found in this workspace.
        </p>
      ) : (
        <ul class="diagnostics-list" aria-label="Link diagnostics">
          {diagnostics.map((diagnostic) => {
            const sourceTitle = noteTitleFromPath(diagnostic.sourcePath);
            const statusLabel = STATUS_LABEL[diagnostic.status];
            const candidateNote =
              diagnostic.status === "ambiguous-heading" &&
              diagnostic.candidateHeadings
                ? ` (${diagnostic.candidateHeadings.length} candidates)`
                : "";
            return (
              <li key={diagnostic.id} class="diagnostics-item">
                <button
                  class="diagnostics-row"
                  onClick={() => void handleSelect(diagnostic)}
                  aria-label={`${statusLabel}: ${diagnostic.linkText}, in ${sourceTitle}`}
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
                    Couldn't open "{sourceTitle}": it may have been moved,
                    renamed, or deleted.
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
