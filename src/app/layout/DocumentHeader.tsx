import { useEffect, useRef, useState } from "preact/hooks";
import type { ViewMode } from "../../settings/workspaceSettings";
import {
  Button,
  Icon as RegistryIcon,
  IconButton,
  Menu,
  SegmentedControl,
  StatusIndicator,
  type IconName,
} from "@leonardschwier/leoforma";

const VIEW_MODE_ICONS: Record<ViewMode, IconName> = {
  source: "code",
  split: "columns",
  preview: "eye",
};

const VIEW_MODES: ViewMode[] = ["source", "split", "preview"];

const SAVED_PULSE_MS = 1500;

export interface DocumentHeaderProps {
  workspaceRelativePath: string;
  notePath: string;
  viewMode: ViewMode;
  onSetViewMode: (mode: ViewMode) => void;
  bookmarked: boolean;
  onToggleBookmark: () => void;
  dirty: boolean;
  saving: boolean;
  saveError: string | null;
  onRetrySave: () => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onRename: () => void;
  onCopyRelativePath: () => void;
  onDelete: () => void;
  onShowHelp: () => void;
}

export function DocumentHeader({
  workspaceRelativePath,
  notePath,
  viewMode,
  onSetViewMode,
  bookmarked,
  onToggleBookmark,
  dirty,
  saving,
  saveError,
  onRetrySave,
  inspectorOpen,
  onToggleInspector,
  onRename,
  onCopyRelativePath,
  onDelete,
  onShowHelp,
}: DocumentHeaderProps) {
  const [showSavedPulse, setShowSavedPulse] = useState(false);
  const wasSaving = useRef(saving);
  useEffect(() => {
    if (wasSaving.current && !saving && !saveError) {
      setShowSavedPulse(true);
      const timer = setTimeout(() => setShowSavedPulse(false), SAVED_PULSE_MS);
      wasSaving.current = saving;
      return () => clearTimeout(timer);
    }
    wasSaving.current = saving;
  }, [saving, saveError]);

  const saveState: "error" | "saving" | "saved" | "dirty" | "clean" = saveError
    ? "error"
    : saving
      ? "saving"
      : showSavedPulse
        ? "saved"
        : dirty
          ? "dirty"
          : "clean";

  return (
    <div class="document-header">
      <div class="document-header-title">
        {workspaceRelativePath && (
          <span class="document-header-path" title={notePath}>
            <RegistryIcon
              name="folder"
              size={16}
              className="document-header-icon"
            />
            <span class="document-header-path-text">
              {workspaceRelativePath}
            </span>
          </span>
        )}
        <span class="document-header-savestate-wrapper" aria-hidden="true">
          {saveState === "dirty" && (
            <span class="document-header-dirty-dot" title="Unsaved changes" />
          )}
        </span>
      </div>
      <div
        class={`document-header-savestate document-header-savestate-${saveState}`}
      >
        {saveState === "error" && (
          <StatusIndicator variant="danger" size="sm" live="assertive">
            Save failed
            <Button
              variant="ghost"
              size="sm"
              className="document-header-savestate-retry"
              onClick={onRetrySave}
            >
              Retry
            </Button>
          </StatusIndicator>
        )}
        {saveState === "saving" && (
          <StatusIndicator variant="progress" size="sm" live="polite">
            Saving
          </StatusIndicator>
        )}
        {saveState === "saved" && (
          <StatusIndicator variant="success" size="sm" live="polite">
            Saved
          </StatusIndicator>
        )}
        {saveState === "dirty" && (
          <span role="group" aria-label="Unsaved changes">
            <StatusIndicator size="sm" icon={false}>
              <span aria-hidden="true">•</span> Unsaved
            </StatusIndicator>
          </span>
        )}
      </div>
      <div class="document-header-actions">
        <SegmentedControl
          label="View mode"
          value={viewMode}
          onChange={onSetViewMode}
          options={VIEW_MODES.map((mode) => ({
            value: mode,
            label: (
              <>
                <RegistryIcon name={VIEW_MODE_ICONS[mode]} size={16} />
                {mode[0].toUpperCase() + mode.slice(1)}
              </>
            ),
          }))}
          className="document-header-viewmode"
        />
        <IconButton
          icon={
            <RegistryIcon
              name={bookmarked ? "bookmarkFilled" : "bookmark"}
              size={16}
            />
          }
          label={bookmarked ? "Remove bookmark" : "Bookmark this note"}
          active={bookmarked}
          onClick={onToggleBookmark}
        />
        <IconButton
          icon={<RegistryIcon name="panelRight" size={16} />}
          label="Inspector"
          active={inspectorOpen}
          onClick={onToggleInspector}
        />
        <Menu
          label="More note actions"
          title="More note actions"
          triggerClassName="icon-button"
          trigger={<RegistryIcon name="moreHorizontal" size={16} />}
          items={[
            { id: "rename", label: "Rename", onSelect: onRename },
            {
              id: "copy-relative-path",
              label: "Copy Relative Path",
              onSelect: onCopyRelativePath,
            },
            {
              id: "delete",
              label: "Delete",
              icon: <RegistryIcon name="warningTriangle" size={16} />,
              variant: "danger",
              onSelect: onDelete,
            },
            {
              id: "help",
              label: "Markdown Help",
              icon: <RegistryIcon name="helpCircle" size={16} />,
              onSelect: onShowHelp,
            },
          ]}
        />
      </div>
    </div>
  );
}
