import { useEffect, useRef, useState } from "preact/hooks";
import type { HeadingRecord } from "../markdown/headings";
import {
  copyHeadingLink,
  headingLinkDisabledReason,
  insertHeadingLink,
} from "./headingLinkOperations";
import { announceOutline } from "./outlineAnnouncements";

interface HeadingLinkActionsProps {
  heading: HeadingRecord;
  noteTitle: string;
  duplicate: boolean;
  canInsertLink: boolean;
  onInserted?: () => void;
}

const COPY_CONFIRMATION_MS = 1500;

export function HeadingLinkActions({
  heading,
  noteTitle,
  duplicate,
  canInsertLink,
  onInserted,
}: HeadingLinkActionsProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const disabledReason = headingLinkDisabledReason(heading, duplicate);
  const headingLabel = heading.displayText || "heading";

  async function handleCopy() {
    try {
      await copyHeadingLink(heading, noteTitle);
    } catch {
      announceOutline(`Couldn't copy link to ${headingLabel}.`);
      return;
    }
    setCopied(true);
    announceOutline(`Copied link to ${headingLabel}.`);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(false), COPY_CONFIRMATION_MS);
  }

  function handleInsert() {
    insertHeadingLink(heading);
    onInserted?.();
  }

  return (
    <div class="heading-link-actions">
      <button
        type="button"
        class="heading-link-action"
        disabled={!!disabledReason}
        title={disabledReason ?? `Copy link to "${headingLabel}"`}
        aria-label={disabledReason ?? `Copy link to ${headingLabel}`}
        onClick={() => void handleCopy()}
      >
        {copied ? "Copied" : "Copy link"}
      </button>
      <button
        type="button"
        class="heading-link-action"
        disabled={!!disabledReason || !canInsertLink}
        title={
          disabledReason ??
          (canInsertLink
            ? `Insert link to "${headingLabel}" at the cursor`
            : "Open this note in Source or Split view to insert a link here.")
        }
        aria-label={
          disabledReason ??
          (canInsertLink
            ? `Insert link to ${headingLabel} at the cursor`
            : `Insert link to ${headingLabel} (unavailable: no editor open)`)
        }
        onClick={handleInsert}
      >
        Insert link
      </button>
    </div>
  );
}
