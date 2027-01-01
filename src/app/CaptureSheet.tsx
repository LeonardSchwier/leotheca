import { useState, useRef, useEffect, useCallback } from "preact/hooks";
import { signal } from "@preact/signals";
import { workspacePath, workspaceSettings } from "../settings/store";
import { resolvePathWithinWorkspace } from "../workspace/paths";
import {
  appendToInboxNote,
  createNoteWithTitle,
} from "../capture/captureCommit";
import {
  resolveDatePattern,
  DestinationMode,
  buildCaptureTargetOptions,
  resolveCaptureTargetPath,
  CaptureTargetOption,
} from "../capture/captureDestinations";
import { bookmarks } from "../bookmarks/store";
import { findAllFiles } from "../workspace/tauriBridge";
import {
  relativePath,
  listTemplates,
  type NoteTemplate,
} from "../workspace/fileTreeStore";
import { Sheet } from "@leonardschwier/leoforma";
import "../ui/overlayBackButton";
import {
  loadCaptureTemplate,
  renderCaptureTemplate,
} from "../capture/captureTemplate";

export const captureAnnouncement = signal("");

export const captureSheetOpen = signal(false);
export const captureContent = signal("");
export const captureTitle = signal("");
export const captureSourceUrl = signal("");
export const captureDestinationMode = signal<DestinationMode>("new");
export const captureOpenAfterCapture = signal(true);
export const captureTargetProfileId = signal<string | undefined>(undefined);

export const captureTargetKind = signal<"inbox" | "daily" | "specific">(
  "inbox",
);
export const captureTargetPath = signal("");
export const captureTargetOptions = signal<CaptureTargetOption[]>([]);
export const captureNoteList = signal<Array<{ label: string; path: string }>>(
  [],
);
export const captureNoteListLoading = signal(false);

export const captureTemplatePath = signal("");
export const captureTemplateList = signal<NoteTemplate[]>([]);

export type OnCaptureCreated = (path: string, name: string) => void;

interface CaptureSheetProps {
  onCreated?: OnCaptureCreated;
}

export function announceCaptureMessage(message: string) {
  captureAnnouncement.value = message;
  setTimeout(() => {
    captureAnnouncement.value = "";
  }, 1000);
}

export function CaptureSheet({ onCreated }: CaptureSheetProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);

  const content = captureContent.value;
  const title = captureTitle.value;
  const sourceUrl = captureSourceUrl.value;
  const openAfterCapture = captureOpenAfterCapture.value;
  const targetKind = captureTargetKind.value;
  const targetPath = captureTargetPath.value;

  useEffect(() => {
    if (captureSheetOpen.value) {
      const fileBookmarks = bookmarks.value
        .filter(
          (b): b is Extract<typeof b, { kind: "file" }> => b.kind === "file",
        )
        .map((b) => ({ id: b.id, label: b.label, path: b.path }));
      captureTargetOptions.value = buildCaptureTargetOptions(
        {
          captureInboxNote: workspaceSettings.value.captureInboxNote,
          captureDatePattern: workspaceSettings.value.captureDatePattern,
        },
        fileBookmarks,
        workspacePath.value ?? undefined,
      );
    }
  }, [captureSheetOpen.value]);

  useEffect(() => {
    if (
      captureSheetOpen.value &&
      captureTargetKind.value === "specific" &&
      captureNoteList.value.length === 0 &&
      workspacePath.value
    ) {
      captureNoteListLoading.value = true;
      findAllFiles(workspacePath.value)
        .then((files) => {
          const root = workspacePath.value;
          if (!root) return;
          captureNoteList.value = files
            .filter((f) => !f.isDir && f.name.toLowerCase().endsWith(".md"))
            .map((f) => ({
              label: relativePath(root, f.path),
              path: f.path,
            }))
            .sort((a, b) => a.label.localeCompare(b.label));
        })
        .catch(() => {
          captureNoteList.value = [];
        })
        .finally(() => {
          captureNoteListLoading.value = false;
        });
    }
  }, [captureSheetOpen.value, captureTargetKind.value]);

  useEffect(() => {
    if (!captureSheetOpen.value) return;
    const root = workspacePath.value;
    if (!workspaceSettings.value.templatesEnabled || !root) {
      captureTemplateList.value = [];
      return;
    }
    let cancelled = false;
    listTemplates(root)
      .then((templates) => {
        if (cancelled) return;
        captureTemplateList.value = templates;
        if (
          captureTemplatePath.value &&
          !templates.some((t) => t.path === captureTemplatePath.value)
        ) {
          captureTemplatePath.value = "";
        }
      })
      .catch(() => {
        if (!cancelled) captureTemplateList.value = [];
      });
    return () => {
      cancelled = true;
    };
  }, [
    captureSheetOpen.value,
    workspacePath.value,
    workspaceSettings.value.templatesEnabled,
    workspaceSettings.value.templatesFolder,
  ]);

  useEffect(() => {
    const kindNames = {
      inbox: "Inbox (append)",
      daily: "Daily note",
      specific: "Specific note",
    };
    if (content || title || sourceUrl) {
      announceCaptureMessage(
        `Destination changed to: ${kindNames[targetKind] || targetKind}`,
      );
    }
  }, [targetKind, content, title, sourceUrl]);

  useEffect(() => {
    if (captureSheetOpen.value) {
      if (textareaRef.current && content) {
        textareaRef.current.select();
      }
      announceCaptureMessage("Quick Capture sheet opened");
    }
  }, [content]);

  const handleSubmit = useCallback(async () => {
    if (!workspacePath.value || isSubmitting) return;

    if (content.trim() === "") {
      setSubmitError("Capture content is required");
      if (textareaRef.current) {
        textareaRef.current.focus();
      }
      announceCaptureMessage("Capture content is required");
      return;
    }

    if (targetKind === "specific" && !targetPath.trim()) {
      setSubmitError("Please select a note to capture into");
      announceCaptureMessage("Please select a note to capture into");
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      let resultPath = "";
      let resultName = "";

      const option = captureTargetOptions.value.find(
        (o) => o.kind === targetKind,
      ) ?? { kind: targetKind, label: targetKind };

      const effectiveOption: CaptureTargetOption =
        targetKind === "specific"
          ? { kind: "specific", label: targetPath, path: targetPath }
          : option;

      const resolvedPath = resolveCaptureTargetPath(
        effectiveOption,
        workspacePath.value,
      );

      if (!resolvedPath) {
        setSubmitError("Could not resolve the capture destination");
        announceCaptureMessage("Could not resolve the capture destination");
        return;
      }

      let shaped: string | null = null;
      const chosenTemplate = captureTemplateList.value.find(
        (t) => t.path === captureTemplatePath.value,
      );
      if (chosenTemplate && workspaceSettings.value.templatesEnabled) {
        try {
          const templateText = await loadCaptureTemplate(
            workspacePath.value,
            workspaceSettings.value.templatesFolder,
            chosenTemplate.path,
          );
          shaped = renderCaptureTemplate(templateText, {
            content,
            title: title || undefined,
            url: sourceUrl || undefined,
          });
        } catch (templateError) {
          const reason =
            templateError instanceof Error
              ? templateError.message
              : "Template could not be read";
          setSubmitError(
            `${reason}. Choose "None" under Template to capture without it.`,
          );
          announceCaptureMessage(`Capture not saved: ${reason}`);
          return;
        }
      }

      if (targetKind === "daily") {
        const datePattern =
          workspaceSettings.value.captureDatePattern ||
          "Daily/{{date:YYYY-MM-DD}}.md";
        const resolvedPattern = resolveDatePattern(datePattern);

        const lastSlashIndex = resolvedPattern.path.lastIndexOf("/");
        const targetDir =
          lastSlashIndex > 0
            ? resolvedPattern.path.substring(0, lastSlashIndex)
            : workspacePath.value;
        const fileName =
          lastSlashIndex > 0
            ? resolvedPattern.path.substring(lastSlashIndex + 1)
            : resolvedPattern.path;

        const { path, name } = await createNoteWithTitle(
          targetDir,
          shaped ?? content,
          title || fileName.replace(".md", ""),
          workspacePath.value,
          undefined,
          undefined,
          shaped !== null ? { verbatim: true } : undefined,
        );
        resultPath = path;
        resultName = name;
        announceCaptureMessage(`Created note: ${name}`);
      } else {
        const notePath = resolvePathWithinWorkspace(
          workspacePath.value,
          workspacePath.value,
          resolvedPath.startsWith(workspacePath.value + "/")
            ? resolvedPath.slice(workspacePath.value.length + 1)
            : resolvedPath,
        );
        const finalPath = notePath ?? resolvedPath;

        const { path, name } = await appendToInboxNote({
          inboxNotePath: finalPath,
          content: shaped ?? content,
          title: shaped === null ? title || undefined : undefined,
          sourceUrl: shaped === null ? sourceUrl || undefined : undefined,
          workspaceRoot: workspacePath.value,
          verbatim: shaped !== null,
        });
        resultPath = path;
        resultName = name;
        announceCaptureMessage(`Captured to ${name}`);
      }

      if (openAfterCapture && resultPath && resultName) {
        onCreated?.(resultPath, resultName);
      }

      closeCaptureSheet();
    } catch (error) {
      setSubmitError(
        `Failed to capture: ${error instanceof Error ? error.message : String(error)}`,
      );
      announceCaptureMessage(
        `Capture failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      setIsSubmitting(false);
    }
  }, [
    content,
    targetKind,
    targetPath,
    openAfterCapture,
    isSubmitting,
    onCreated,
    title,
    sourceUrl,
  ]);

  const handleCancel = useCallback(() => {
    closeCaptureSheet();
  }, []);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        handleSubmit();
        e.preventDefault();
      }
    },
    [handleSubmit],
  );

  if (!captureSheetOpen.value) return null;

  return (
    <Sheet
      title="Quick Capture"
      className="capture-sheet"
      initialFocusRef={textareaRef}
      onDismiss={handleCancel}
      actions={
        <>
          <button onClick={handleCancel} disabled={isSubmitting}>
            Cancel
          </button>
          <button
            class="primary"
            onClick={handleSubmit}
            disabled={isSubmitting || content.trim() === ""}
            aria-label={isSubmitting ? "Saving capture" : "Capture note"}
          >
            {isSubmitting ? "Saving..." : "Capture"}
          </button>
        </>
      }
    >
      <p class="sr-only">
        Use this form to quickly capture notes, URLs, and other content. All
        fields except the capture body are optional.
      </p>

      {captureAnnouncement.value && (
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          class="sr-only"
        >
          {captureAnnouncement.value}
        </div>
      )}

      {submitError && (
        <div role="alert" aria-live="assertive" class="capture-sheet-error">
          {submitError}
        </div>
      )}

      <div
        class="capture-sheet-fields"
        role="form"
        aria-label="Quick Capture Form"
      >
        <div class="capture-sheet-field">
          <label for="capture-title">
            Title <span class="sr-only">(optional)</span>
          </label>
          <input
            id="capture-title"
            ref={titleRef}
            type="text"
            class="capture-sheet-input"
            value={title}
            onChange={(e) => {
              captureTitle.value = e.currentTarget.value;
            }}
            placeholder="Note title..."
            disabled={isSubmitting}
            aria-describedby="title-hint"
          />
          <span id="title-hint" class="sr-only">
            Optional note title
          </span>
        </div>

        <div class="capture-sheet-field">
          <label for="capture-url">
            Source URL <span class="sr-only">(optional)</span>
          </label>
          <input
            id="capture-url"
            ref={urlRef}
            type="url"
            class="capture-sheet-input"
            value={sourceUrl}
            onChange={(e) => {
              captureSourceUrl.value = e.currentTarget.value;
            }}
            placeholder="https://example.com"
            disabled={isSubmitting}
            aria-describedby="url-hint"
          />
          <span id="url-hint" class="sr-only">
            Optional source URL, will be recorded but never fetched
          </span>
        </div>

        <div class="capture-sheet-field">
          <label for="capture-target">
            Capture into <span class="sr-only">(required)</span>
          </label>
          <select
            id="capture-target"
            class="capture-sheet-input capture-sheet-select"
            value={targetKind}
            onChange={(e) => {
              captureTargetKind.value = e.currentTarget.value as
                "inbox" | "daily" | "specific";
              if (e.currentTarget.value !== "specific") {
                captureTargetPath.value = "";
              }
            }}
            disabled={isSubmitting}
            aria-describedby="target-hint"
          >
            <option value="inbox">Inbox (append)</option>
            <option value="daily">Daily note</option>
            <option value="specific">Specific note…</option>
          </select>
          <span id="target-hint" class="sr-only">
            Choose where the capture should be saved
          </span>
        </div>

        {targetKind === "specific" && (
          <div class="capture-sheet-field capture-sheet-specific">
            <label for="capture-target-note">
              Note <span class="sr-only">(required)</span>
            </label>
            {captureNoteListLoading.value ? (
              <span class="capture-sheet-loading" role="status">
                Loading notes…
              </span>
            ) : (
              <select
                id="capture-target-note"
                class="capture-sheet-input capture-sheet-select"
                value={captureTargetPath.value}
                onChange={(e) => {
                  captureTargetPath.value = e.currentTarget.value;
                }}
                disabled={isSubmitting}
                aria-describedby="target-note-hint"
              >
                <option value="">Select a note…</option>
                {captureNoteList.value.map((n) => (
                  <option value={n.path}>{n.label}</option>
                ))}
              </select>
            )}
            <span id="target-note-hint" class="sr-only">
              Choose an existing note to append to
            </span>
          </div>
        )}

        {captureTemplateList.value.length > 0 && (
          <div class="capture-sheet-field">
            <label for="capture-template">Template</label>
            <select
              id="capture-template"
              class="capture-sheet-input capture-sheet-select"
              value={captureTemplatePath.value}
              onChange={(e) => {
                captureTemplatePath.value = e.currentTarget.value;
              }}
              disabled={isSubmitting}
              aria-describedby="template-hint"
            >
              <option value="">None (plain capture)</option>
              {captureTemplateList.value.map((t) => (
                <option value={t.path}>{t.name.replace(/\.md$/i, "")}</option>
              ))}
            </select>
            <span id="template-hint" class="sr-only">
              Optional. Shapes this capture with a template from the templates
              folder.
            </span>
          </div>
        )}

        <div class="capture-sheet-field">
          <label class="capture-sheet-checkbox">
            <input
              type="checkbox"
              checked={openAfterCapture}
              onChange={(e) => {
                captureOpenAfterCapture.value = e.currentTarget.checked;
              }}
              disabled={isSubmitting}
            />
            Open after capture
          </label>
        </div>

        <div class="capture-sheet-preview" aria-live="polite">
          {targetKind === "inbox" && (
            <span>
              Destination:{" "}
              <strong>
                {workspaceSettings.value.captureInboxNote || "Inbox.md"}
              </strong>
            </span>
          )}
          {targetKind === "daily" && (
            <span>
              Destination:{" "}
              <strong>
                {workspaceSettings.value.captureDatePattern ||
                  "Daily/YYYY-MM-DD.md"}
              </strong>
            </span>
          )}
          {targetKind === "specific" && (
            <span>
              Destination:{" "}
              <strong>{captureTargetPath.value || "Select a note…"}</strong>
            </span>
          )}
        </div>
      </div>

      <textarea
        ref={textareaRef}
        id="capture-content"
        class="capture-sheet-textarea"
        value={content}
        onChange={(e) => {
          captureContent.value = e.currentTarget.value;
        }}
        onKeyDown={handleKeyDown}
        placeholder="Type your note here..."
        disabled={isSubmitting}
        rows={6}
        aria-label="Capture content"
        aria-describedby="content-hint content-error"
        aria-required="true"
      />
      <span id="content-hint" class="sr-only">
        Main capture content - required field
      </span>
      <div class="capture-sheet-hint" aria-hidden="true">
        Press <kbd>Cmd/Ctrl+Enter</kbd> to capture, <kbd>Escape</kbd> to cancel
      </div>
    </Sheet>
  );
}

export function openCaptureSheet(content?: string) {
  captureContent.value = content ?? "";
  captureSheetOpen.value = true;
}

export function openCaptureSheetWithData(data: {
  content?: string;
  title?: string;
  sourceUrl?: string;
  mode?: DestinationMode;
  targetProfileId?: string;
  openAfterCapture?: boolean;
}) {
  captureContent.value = data.content ?? "";
  captureTitle.value = data.title ?? "";
  captureSourceUrl.value = data.sourceUrl ?? "";
  captureDestinationMode.value = data.mode ?? "new";
  captureTargetProfileId.value = data.targetProfileId;
  captureOpenAfterCapture.value = data.openAfterCapture ?? true;
  captureSheetOpen.value = true;
}

export function closeCaptureSheet() {
  captureSheetOpen.value = false;
  captureContent.value = "";
  captureTitle.value = "";
  captureSourceUrl.value = "";
  captureDestinationMode.value = "new";
  captureOpenAfterCapture.value = true;
  captureTargetKind.value = "inbox";
  captureTargetPath.value = "";
  captureNoteList.value = [];
  captureTemplateList.value = [];
  captureAnnouncement.value = "";
}

export function toggleCaptureSheet(content?: string) {
  if (captureSheetOpen.value) {
    closeCaptureSheet();
  } else {
    openCaptureSheet(content);
  }
}
