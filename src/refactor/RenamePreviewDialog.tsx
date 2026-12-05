import type { RenamePlan } from "./renamePlan";
import "./renamePreview.css";

interface RenamePreviewDialogProps {
  oldPath: string;
  newPath: string;
  plan: RenamePlan;
  applyError?: string;
  onContinue: () => void;
  onCancel: () => void;
}

export function RenamePreviewDialog({
  oldPath,
  newPath,
  plan,
  applyError,
  onContinue,
  onCancel,
}: RenamePreviewDialogProps) {
  return (
    <div class="modal-overlay" onClick={onCancel}>
      <div
        class="modal rename-preview-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>Review rename</h2>
        <p class="rename-preview-summary">
          Renaming <code>{oldPath}</code> to <code>{newPath}</code>.
        </p>
        {applyError && (
          <div class="rename-preview-section rename-preview-error">
            <h3>Something went wrong</h3>
            <p>{applyError}</p>
            <p class="rename-preview-hint">
              The rename was not applied. You can try again or cancel.
            </p>
          </div>
        )}
        {plan.edits.length > 0 && (
          <div class="rename-preview-section">
            <h3>
              {plan.edits.length} link{plan.edits.length === 1 ? "" : "s"}{" "}
              elsewhere will be updated
            </h3>
            <p class="rename-preview-hint">
              These references will be rewritten automatically when you
              continue.
            </p>
            <ul class="rename-preview-list">
              {plan.edits.map((edit, index) => (
                <li key={`${edit.path}-${index}`}>
                  <span class="rename-preview-path">{edit.path}</span>:{" "}
                  <code>{edit.oldText}</code> → <code>{edit.newText}</code>
                </li>
              ))}
            </ul>
          </div>
        )}
        {plan.blocked.length > 0 && (
          <div class="rename-preview-section">
            <h3>
              {plan.blocked.length} link{plan.blocked.length === 1 ? "" : "s"}{" "}
              cannot be safely updated automatically
            </h3>
            <ul class="rename-preview-list">
              {plan.blocked.map((blocked, index) => (
                <li key={`${blocked.path}-${index}`}>
                  <span class="rename-preview-path">{blocked.path}</span>:{" "}
                  <code>{blocked.oldText}</code>
                  <p class="rename-preview-reason">{blocked.reason}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
        {(plan.markdownEdits?.length ?? 0) > 0 && (
          <div class="rename-preview-section">
            <h3>
              {plan.markdownEdits!.length} Markdown link
              {plan.markdownEdits!.length === 1 ? "" : "s"} elsewhere will be
              updated
            </h3>
            <p class="rename-preview-hint">
              These references will be rewritten automatically when you
              continue.
            </p>
            <ul class="rename-preview-list">
              {plan.markdownEdits!.map((edit, index) => (
                <li key={`md-${edit.path}-${index}`}>
                  <span class="rename-preview-path">{edit.path}</span>:{" "}
                  <code>{edit.oldText}</code> → <code>{edit.newText}</code>
                  {edit.isImage && (
                    <span class="rename-preview-image-badge" title="Image link">
                      🖼️
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {(plan.markdownBlocked?.length ?? 0) > 0 && (
          <div class="rename-preview-section">
            <h3>
              {plan.markdownBlocked!.length} Markdown link
              {plan.markdownBlocked!.length === 1 ? "" : "s"} cannot be safely
              updated automatically
            </h3>
            <ul class="rename-preview-list">
              {plan.markdownBlocked!.map((blocked, index) => (
                <li key={`md-blocked-${blocked.path}-${index}`}>
                  <span class="rename-preview-path">{blocked.path}</span>:{" "}
                  <code>{blocked.oldText}</code>
                  <p class="rename-preview-reason">{blocked.reason}</p>
                  {blocked.isImage && (
                    <span class="rename-preview-image-badge" title="Image link">
                      🖼️
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div class="rename-preview-actions">
          <button onClick={onCancel}>Cancel</button>
          <button onClick={onContinue}>Continue</button>
        </div>
      </div>
    </div>
  );
}
