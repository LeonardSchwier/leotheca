import type { HeadingRecord } from "../markdown/headings";
import { HeadingLinkActions } from "./HeadingLinkActions";

interface OutlineRowContentProps {
  heading: HeadingRecord;
  depth: number;
  hasChildren: boolean;
  collapsed: boolean;
  duplicate: boolean;
  noteTitle: string;
  canInsertLink: boolean;
  onToggleCollapse: () => void;
  onSelect: () => void;
  onInserted?: () => void;
}

export function OutlineRowContent({
  heading,
  depth,
  hasChildren,
  collapsed,
  duplicate,
  noteTitle,
  canInsertLink,
  onToggleCollapse,
  onSelect,
  onInserted,
}: OutlineRowContentProps) {
  return (
    <div class="outline-row" style={{ paddingLeft: `${depth * 16}px` }}>
      <button
        class="outline-chevron"
        aria-label={
          hasChildren
            ? `${collapsed ? "Expand" : "Collapse"} ${heading.displayText || "heading"}`
            : undefined
        }
        disabled={!hasChildren}
        onClick={onToggleCollapse}
      >
        {hasChildren ? (collapsed ? "▸" : "▾") : ""}
      </button>
      <button
        class="outline-label"
        title={heading.displayText || "(Untitled heading)"}
        onClick={onSelect}
      >
        <span class="outline-text">
          {heading.displayText || "(Untitled heading)"}
        </span>
        {duplicate && (
          <span
            class="outline-duplicate-marker"
            aria-label="Duplicate heading text"
            title="Duplicate heading text"
          >
            ⚠
          </span>
        )}
      </button>
      <HeadingLinkActions
        heading={heading}
        noteTitle={noteTitle}
        duplicate={duplicate}
        canInsertLink={canInsertLink}
        onInserted={onInserted}
      />
    </div>
  );
}
