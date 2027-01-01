import { normalizeHeadingKey, type HeadingRecord } from "../markdown/headings";
import type { BlockRecord } from "../markdown/blocks";
import { linkIndex, resolveWikilink } from "./store";
import type { WikiLinkRecord } from "./wikiSyntax";

export interface ResolvedWikiTarget {
  status:
    | "resolved"
    | "missing-note"
    | "ambiguous-note"
    | "missing-fragment"
    | "ambiguous-fragment"
    | "malformed";
  notePath?: string;
  heading?: HeadingRecord;
  candidateHeadings?: HeadingRecord[];
  block?: BlockRecord;
  candidateBlocks?: BlockRecord[];
  legacyFallback?: boolean;
}

export function resolveHeadingFragment(
  headings: HeadingRecord[],
  fragmentValue: string,
):
  | { status: "resolved"; heading: HeadingRecord }
  | { status: "missing-fragment" }
  | { status: "ambiguous-fragment"; candidates: HeadingRecord[] } {
  const key = normalizeHeadingKey(fragmentValue);
  const matches = headings.filter((heading) => heading.key === key);
  if (matches.length === 0) return { status: "missing-fragment" };
  if (matches.length > 1)
    return { status: "ambiguous-fragment", candidates: matches };
  return { status: "resolved", heading: matches[0] };
}

export function resolveBlockFragment(
  blocks: BlockRecord[],
  fragmentValue: string,
):
  | { status: "resolved"; block: BlockRecord }
  | { status: "missing-fragment" }
  | { status: "ambiguous-fragment"; candidates: BlockRecord[] } {
  const key = fragmentValue.toLowerCase();
  const matches = blocks.filter((block) => block.key === key);
  if (matches.length === 0) return { status: "missing-fragment" };
  if (matches.length > 1)
    return { status: "ambiguous-fragment", candidates: matches };
  return { status: "resolved", block: matches[0] };
}

export function crossNoteHeadingsFor(
  record: WikiLinkRecord,
): HeadingRecord[] | undefined {
  if (
    record.noteTarget === "" ||
    !record.fragment ||
    record.fragment.kind !== "heading"
  )
    return undefined;
  const notePath = resolveWikilink(record.noteTarget);
  if (!notePath) return undefined;
  return linkIndex.value.headingsByPath?.get(notePath) ?? [];
}

export function crossNoteBlocksFor(
  record: WikiLinkRecord,
): BlockRecord[] | undefined {
  if (
    record.noteTarget === "" ||
    !record.fragment ||
    record.fragment.kind !== "block"
  )
    return undefined;
  const notePath = resolveWikilink(record.noteTarget);
  if (!notePath) return undefined;
  return linkIndex.value.blocksByPath?.get(notePath) ?? [];
}

export interface WikiResolutionContext {
  currentNotePath?: string;
  targetHeadings?: HeadingRecord[];
  targetBlocks?: BlockRecord[];
}

export function resolveWikiLinkTarget(
  record: WikiLinkRecord,
  context: WikiResolutionContext,
): ResolvedWikiTarget {
  if (record.parseStatus === "malformed") return { status: "malformed" };

  const sameNote = record.noteTarget === "";
  const notePath = sameNote
    ? context.currentNotePath
    : (resolveWikilink(record.noteTarget) ?? undefined);

  if (!notePath) {
    if (!sameNote && (record.fragment || record.label)) {
      const legacyPath = resolveWikilink(record.legacyRaw);
      if (legacyPath)
        return {
          status: "resolved",
          notePath: legacyPath,
          legacyFallback: true,
        };
    }
    return { status: "missing-note" };
  }

  if (!record.fragment) return { status: "resolved", notePath };

  if (record.fragment.kind === "block") {
    if (!context.targetBlocks) {
      return { status: "resolved", notePath };
    }
    const blockResult = resolveBlockFragment(
      context.targetBlocks,
      record.fragment.value,
    );
    if (blockResult.status === "resolved") {
      return { status: "resolved", notePath, block: blockResult.block };
    }
    if (blockResult.status === "ambiguous-fragment") {
      return {
        status: "ambiguous-fragment",
        notePath,
        candidateBlocks: blockResult.candidates,
      };
    }
    return { status: "missing-fragment", notePath };
  }

  if (!context.targetHeadings) {
    return { status: "resolved", notePath };
  }

  const fragmentResult = resolveHeadingFragment(
    context.targetHeadings,
    record.fragment.value,
  );
  if (fragmentResult.status === "resolved") {
    return { status: "resolved", notePath, heading: fragmentResult.heading };
  }
  if (fragmentResult.status === "ambiguous-fragment") {
    return {
      status: "ambiguous-fragment",
      notePath,
      candidateHeadings: fragmentResult.candidates,
    };
  }
  return { status: "missing-fragment", notePath };
}
