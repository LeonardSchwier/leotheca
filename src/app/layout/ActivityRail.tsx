import type { ComponentChildren } from "preact";
import { Icon as RegistryIcon } from "@leonardschwier/leoforma";
import { Tooltip } from "@leonardschwier/leoforma";

export interface ActivityRailProps {
  activeDestination: "files" | "bookmarks" | "tags" | null;
  graphActive: boolean;
  tagsEnabled: boolean;
  onSelectFiles: () => void;
  onSelectBookmarks: () => void;
  onSelectTags: () => void;
  onOpenGraph: () => void;
  onOpenSettings: () => void;
}

function RailButton({
  active,
  label,
  onClick,
  children,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  children: ComponentChildren;
}) {
  return (
    <Tooltip content={label} placement="right">
      <button
        class={`activity-rail-button ${active ? "active" : ""}`}
        aria-label={label}
        aria-current={active ? "true" : undefined}
        onClick={onClick}
      >
        {children}
      </button>
    </Tooltip>
  );
}

export function ActivityRail({
  activeDestination,
  graphActive,
  tagsEnabled,
  onSelectFiles,
  onSelectBookmarks,
  onSelectTags,
  onOpenGraph,
  onOpenSettings,
}: ActivityRailProps) {
  return (
    <nav class="activity-rail" aria-label="Primary navigation">
      <div class="activity-rail-primary">
        <RailButton
          active={activeDestination === "files"}
          label="Files"
          onClick={onSelectFiles}
        >
          <RegistryIcon name="folder" size={16} />
        </RailButton>
        <RailButton
          active={activeDestination === "bookmarks"}
          label="Bookmarks"
          onClick={onSelectBookmarks}
        >
          <RegistryIcon name="bookmark" size={16} />
        </RailButton>
        {tagsEnabled && (
          <RailButton
            active={activeDestination === "tags"}
            label="Tags"
            onClick={onSelectTags}
          >
            <RegistryIcon name="tag" size={16} />
          </RailButton>
        )}
        <RailButton
          active={graphActive}
          label="Graph view"
          onClick={onOpenGraph}
        >
          <RegistryIcon name="graph" size={16} />
        </RailButton>
      </div>
      <div class="activity-rail-bottom">
        <RailButton active={false} label="Settings" onClick={onOpenSettings}>
          <RegistryIcon name="settings" size={16} />
        </RailButton>
      </div>
    </nav>
  );
}
