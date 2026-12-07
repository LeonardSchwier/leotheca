import type { HeadingRecord } from "../markdown/headings";
import { useNoteHeadings } from "./useNoteHeadings";
import { activeHeadingIndex, breadcrumbChain } from "./outlineActiveSection";
import { computeDuplicateFlags } from "./OutlinePanel";
import { HeadingLinkActions } from "./HeadingLinkActions";
import "./outline.css";

export type HeadingBreadcrumbsActiveSource =
  | { kind: "cursor"; offset: number }
  | { kind: "previewIndex"; index: number }
  | { kind: "none" };

interface HeadingBreadcrumbsProps {
  noteTitle: string;
  content: string;
  activeSource: HeadingBreadcrumbsActiveSource;
  onSelectRoot: () => void;
  onSelectHeading: (heading: HeadingRecord) => void;
  canInsertLink?: boolean;
}

export function HeadingBreadcrumbs({
  noteTitle,
  content,
  activeSource,
  onSelectRoot,
  onSelectHeading,
  canInsertLink = true,
}: HeadingBreadcrumbsProps) {
  const headings = useNoteHeadings(content);
  const activeIndex =
    activeSource.kind === "cursor"
      ? activeHeadingIndex(headings, activeSource.offset)
      : activeSource.kind === "previewIndex"
        ? activeSource.index
        : undefined;
  const chain = breadcrumbChain(headings, activeIndex);
  const activeHeading = chain.length > 0 ? chain[chain.length - 1] : undefined;
  const activeDuplicate =
    activeIndex !== undefined
      ? computeDuplicateFlags(headings)[activeIndex]
      : false;
  const ariaLabel =
    activeSource.kind === "cursor"
      ? "Breadcrumb (following Source)"
      : activeSource.kind === "previewIndex"
        ? "Breadcrumb (following Preview)"
        : "Breadcrumb";

  return (
    <div class="heading-breadcrumbs-bar">
      <nav class="heading-breadcrumbs" aria-label={ariaLabel}>
        <ol class="heading-breadcrumbs-list">
          <li>
            <button
              class="heading-breadcrumb-segment"
              aria-current={chain.length === 0 ? "location" : undefined}
              onClick={onSelectRoot}
            >
              {noteTitle}
            </button>
          </li>
          {chain.map((heading, index) => (
            <li key={`${heading.key} ${heading.occurrence}`}>
              <span class="heading-breadcrumb-separator" aria-hidden="true">
                {"›"}
              </span>
              <button
                class="heading-breadcrumb-segment"
                aria-current={
                  index === chain.length - 1 ? "location" : undefined
                }
                onClick={() => onSelectHeading(heading)}
              >
                {heading.displayText || "(Untitled heading)"}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      {activeHeading && (
        <HeadingLinkActions
          heading={activeHeading}
          noteTitle={noteTitle}
          duplicate={activeDuplicate}
          canInsertLink={canInsertLink}
        />
      )}
    </div>
  );
}
