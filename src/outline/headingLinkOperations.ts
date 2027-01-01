import type { HeadingRecord } from "../markdown/headings";
import { serializeWikiLink } from "../linking/wikiSyntax";
import { requestOutlineInsert } from "./outlineNavigation";

export function headingLinkText(
  heading: HeadingRecord,
  noteTitle?: string,
): string {
  return serializeWikiLink({
    noteTarget: noteTitle ?? "",
    fragment: { kind: "heading", value: heading.displayText },
  });
}

export async function copyHeadingLink(
  heading: HeadingRecord,
  noteTitle: string,
): Promise<void> {
  await navigator.clipboard.writeText(headingLinkText(heading, noteTitle));
}

export function insertHeadingLink(heading: HeadingRecord): void {
  requestOutlineInsert(headingLinkText(heading));
}

export function headingLinkDisabledReason(
  heading: HeadingRecord,
  duplicate: boolean,
): string | undefined {
  if (!heading.displayText.trim()) {
    return "This heading has no text to link to.";
  }
  if (duplicate) {
    return "This heading's text repeats elsewhere in the note, so a link to it would be ambiguous.";
  }
  return undefined;
}
