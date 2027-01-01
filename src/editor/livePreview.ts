import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type {
  DelimiterType,
  InlineContext,
  MarkdownConfig,
} from "@lezer/markdown";
import { resolveWikilink } from "../linking/store";
import { parseWikiLinks, type WikiLinkRecord } from "../linking/wikiSyntax";
import {
  crossNoteBlocksFor,
  crossNoteHeadingsFor,
  resolveBlockFragment,
  resolveHeadingFragment,
  resolveWikiLinkTarget,
} from "../linking/wikiResolver";
import { scanHeadings, type HeadingRecord } from "../markdown/headings";
import { scanBlockIds, type BlockRecord } from "../markdown/blocks";
import {
  detectHighlightColor,
  highlightClassName,
} from "../markdown/highlight";

const WIKILINK_PATTERN = /\[\[([^[\]\n]+)\]\]/g;

const CODE_NODE_TYPES = new Set(["InlineCode", "FencedCode", "CodeBlock"]);

const HighlightDelim: DelimiterType = {
  resolve: "Highlight",
  mark: "HighlightMark",
};

export const highlightMarkdownExtension: MarkdownConfig = {
  defineNodes: [
    {
      name: "Highlight",
      style: { "Highlight/...": tags.special(tags.content) },
    },
    { name: "HighlightMark", style: tags.processingInstruction },
  ],
  parseInline: [
    {
      name: "Highlight",
      parse(cx: InlineContext, next: number, pos: number): number {
        if (next !== 61 || cx.char(pos + 1) !== 61 || cx.char(pos + 2) === 61)
          return -1;
        const before = cx.slice(pos - 1, pos);
        const after = cx.slice(pos + 2, pos + 3);
        const spaceBefore = before === "" || /\s/.test(before);
        const spaceAfter = after === "" || /\s/.test(after);
        return cx.addDelimiter(
          HighlightDelim,
          pos,
          pos + 2,
          !spaceAfter,
          !spaceBefore,
        );
      },
      after: "Emphasis",
    },
  ],
};

class BulletWidget extends WidgetType {
  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-live-list-bullet";
    span.textContent = "• ";
    return span;
  }

  eq(other: WidgetType): boolean {
    return other instanceof BulletWidget;
  }
}

const HEADING_NODE_CLASS: Record<string, string> = {
  ATXHeading1: "cm-live-heading-1",
  ATXHeading2: "cm-live-heading-2",
  ATXHeading3: "cm-live-heading-3",
  ATXHeading4: "cm-live-heading-4",
  ATXHeading5: "cm-live-heading-5",
  ATXHeading6: "cm-live-heading-6",
};

type HeadingLinkStatus = "resolved" | "missing" | "ambiguous" | "broken";

const HEADING_LINK_CLASS: Record<HeadingLinkStatus, string> = {
  resolved: "cm-live-wikilink-resolved",
  missing: "cm-live-wikilink-heading-missing",
  ambiguous: "cm-live-wikilink-heading-ambiguous",
  broken: "cm-live-wikilink-broken",
};

function classifyHeadingLink(
  record: WikiLinkRecord,
  currentHeadingsRef: { value: HeadingRecord[] | null },
  docText: string,
): HeadingLinkStatus {
  if (record.noteTarget === "") {
    if (currentHeadingsRef.value === null)
      currentHeadingsRef.value = scanHeadings(docText);
    const result = resolveHeadingFragment(
      currentHeadingsRef.value,
      record.fragment!.value,
    );
    if (result.status === "resolved") return "resolved";
    if (result.status === "ambiguous-fragment") return "ambiguous";
    return "missing";
  }

  const target = resolveWikiLinkTarget(record, {
    currentNotePath: undefined,
    targetHeadings: crossNoteHeadingsFor(record),
  });
  if (target.status === "resolved") return "resolved";
  if (target.status === "missing-fragment") return "missing";
  if (target.status === "ambiguous-fragment") return "ambiguous";
  return "broken";
}

type BlockLinkStatus = "resolved" | "missing" | "ambiguous" | "broken";

const BLOCK_LINK_CLASS: Record<BlockLinkStatus, string> = {
  resolved: "cm-live-wikilink-resolved",
  missing: "cm-live-wikilink-block-missing",
  ambiguous: "cm-live-wikilink-block-ambiguous",
  broken: "cm-live-wikilink-broken",
};

function classifyBlockLink(
  record: WikiLinkRecord,
  currentBlocksRef: { value: BlockRecord[] | null },
  docText: string,
): BlockLinkStatus {
  if (record.noteTarget === "") {
    if (currentBlocksRef.value === null)
      currentBlocksRef.value = scanBlockIds(docText);
    const result = resolveBlockFragment(
      currentBlocksRef.value,
      record.fragment!.value,
    );
    if (result.status === "resolved") return "resolved";
    if (result.status === "ambiguous-fragment") return "ambiguous";
    return "missing";
  }

  const target = resolveWikiLinkTarget(record, {
    currentNotePath: undefined,
    targetBlocks: crossNoteBlocksFor(record),
  });
  if (target.status === "resolved") return "resolved";
  if (target.status === "missing-fragment") return "missing";
  if (target.status === "ambiguous-fragment") return "ambiguous";
  return "broken";
}

function embedLinkClass(
  record: WikiLinkRecord,
  currentHeadingsRef: { value: HeadingRecord[] | null },
  currentBlocksRef: { value: BlockRecord[] | null },
  docText: string,
): string {
  if (!record.fragment) {
    const target = resolveWikiLinkTarget(record, {
      currentNotePath: undefined,
    });
    return target.status === "resolved"
      ? "cm-live-embed-resolved"
      : "cm-live-embed-broken";
  }
  if (record.fragment.kind === "heading") {
    const status = classifyHeadingLink(record, currentHeadingsRef, docText);
    if (status === "resolved") return "cm-live-embed-resolved";
    if (status === "broken") return "cm-live-embed-broken";
    return HEADING_LINK_CLASS[status];
  }
  const status = classifyBlockLink(record, currentBlocksRef, docText);
  if (status === "resolved") return "cm-live-embed-resolved";
  if (status === "broken") return "cm-live-embed-broken";
  return BLOCK_LINK_CLASS[status];
}

interface SimpleRange {
  from: number;
  to: number;
}

export function overlapsSelectedLines(
  doc: EditorState["doc"],
  selectionRanges: readonly SimpleRange[],
  from: number,
  to: number,
): boolean {
  const startLine = doc.lineAt(from).number;
  const endLine = doc.lineAt(Math.max(from, to - 1)).number;
  for (const range of selectionRanges) {
    const selStartLine = doc.lineAt(range.from).number;
    const selEndLine = doc.lineAt(range.to).number;
    if (selEndLine >= startLine && selStartLine <= endLine) return true;
  }
  return false;
}

function hide(ranges: SimpleRange[], from: number, to: number): void {
  if (to > from) ranges.push({ from, to });
}

function visibleLineRanges(
  doc: EditorState["doc"],
  visibleRanges: readonly SimpleRange[],
): SimpleRange[] {
  if (visibleRanges.length === 0) return [];

  const ranges = visibleRanges.map(({ from, to }) => {
    const start = doc.lineAt(from).from;
    const end = doc.lineAt(Math.max(from, to - 1)).to;
    return { from: start, to: end };
  });
  ranges.sort((a, b) => a.from - b.from);

  const merged: SimpleRange[] = [];
  for (const range of ranges) {
    const previous = merged[merged.length - 1];
    if (previous && range.from <= previous.to + 1) {
      previous.to = Math.max(previous.to, range.to);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

export function buildLiveDecorations(
  state: EditorState,
  visibleRanges: readonly SimpleRange[] = [{ from: 0, to: state.doc.length }],
): DecorationSet {
  const tree = syntaxTree(state);
  const selectionRanges = state.selection.ranges;
  const scanRanges = visibleLineRanges(state.doc, visibleRanges);
  const marks: { from: number; to: number; class: string }[] = [];
  const hidden: SimpleRange[] = [];
  const codeRanges: SimpleRange[] = [];
  const widgetReplacements: { from: number; to: number; widget: WidgetType }[] =
    [];

  for (const range of scanRanges) {
    tree.iterate({
      from: range.from,
      to: range.to,
      enter: (node) => {
        const type = node.type.name;
        const headingClass = HEADING_NODE_CLASS[type];

        if (CODE_NODE_TYPES.has(type)) {
          codeRanges.push({ from: node.from, to: node.to });
        }

        if (headingClass) {
          const active = overlapsSelectedLines(
            state.doc,
            selectionRanges,
            node.from,
            node.to,
          );
          marks.push({ from: node.from, to: node.to, class: headingClass });
          if (!active) {
            const mark = node.node.getChild("HeaderMark");
            if (mark) {
              let end = mark.to;
              if (state.doc.sliceString(end, end + 1) === " ") end += 1;
              hide(hidden, mark.from, end);
            }
          }
          return;
        }

        if (type === "StrongEmphasis" || type === "Emphasis") {
          const active = overlapsSelectedLines(
            state.doc,
            selectionRanges,
            node.from,
            node.to,
          );
          marks.push({
            from: node.from,
            to: node.to,
            class: type === "StrongEmphasis" ? "cm-live-strong" : "cm-live-em",
          });
          if (!active) {
            for (const mark of node.node.getChildren("EmphasisMark"))
              hide(hidden, mark.from, mark.to);
          }
          return;
        }

        if (type === "Highlight") {
          const active = overlapsSelectedLines(
            state.doc,
            selectionRanges,
            node.from,
            node.to,
          );
          const marksInNode = node.node.getChildren("HighlightMark");
          const openMark = marksInNode[0];
          const closeMark = marksInNode[marksInNode.length - 1];
          const contentFrom = openMark ? openMark.to : node.from;
          const contentTo =
            closeMark && closeMark !== openMark ? closeMark.from : node.to;
          const { color } = detectHighlightColor(
            state.doc.sliceString(contentFrom, contentTo),
          );
          marks.push({
            from: node.from,
            to: node.to,
            class: highlightClassName("cm-live-highlight", color),
          });
          if (!active) {
            for (const mark of marksInNode) hide(hidden, mark.from, mark.to);
          }
          return;
        }

        if (type === "InlineCode") {
          const active = overlapsSelectedLines(
            state.doc,
            selectionRanges,
            node.from,
            node.to,
          );
          marks.push({ from: node.from, to: node.to, class: "cm-live-code" });
          if (!active) {
            for (const mark of node.node.getChildren("CodeMark"))
              hide(hidden, mark.from, mark.to);
          }
          return;
        }

        if (type === "ListMark") {
          const listType = node.node.parent?.parent?.type.name;
          if (listType !== "BulletList") return;

          const active = overlapsSelectedLines(
            state.doc,
            selectionRanges,
            node.from,
            node.to,
          );
          if (!active) {
            let end = node.to;
            if (state.doc.sliceString(end, end + 1) === " ") end += 1;
            widgetReplacements.push({
              from: node.from,
              to: end,
              widget: new BulletWidget(),
            });
          }
        }
      },
    });
  }

  const docText = state.doc.toString();

  const fragmentLinkRanges = new Set<string>();
  const currentHeadingsRef: { value: HeadingRecord[] | null } = { value: null };
  for (const range of scanRanges) {
    const text = docText.slice(range.from, range.to);
    for (const record of parseWikiLinks(text)) {
      if (
        record.parseStatus !== "valid" ||
        record.fragment?.kind !== "heading" ||
        record.kind === "embed"
      )
        continue;
      const from = range.from + record.sourceFrom;
      const to = range.from + record.sourceTo;
      if (fragmentLinkRanges.has(`${from}:${to}`)) continue;
      fragmentLinkRanges.add(`${from}:${to}`);
      if (
        codeRanges.some(
          (codeRange) => from < codeRange.to && to > codeRange.from,
        )
      )
        continue;

      const status = classifyHeadingLink(record, currentHeadingsRef, docText);
      marks.push({ from, to, class: HEADING_LINK_CLASS[status] });

      if (!overlapsSelectedLines(state.doc, selectionRanges, from, to)) {
        hide(hidden, from, from + 2);
        hide(hidden, to - 2, to);
      }
    }
  }

  const currentBlocksRef: { value: BlockRecord[] | null } = { value: null };
  for (const range of scanRanges) {
    const text = docText.slice(range.from, range.to);
    for (const record of parseWikiLinks(text)) {
      if (
        record.parseStatus !== "valid" ||
        record.fragment?.kind !== "block" ||
        record.kind === "embed"
      )
        continue;
      const from = range.from + record.sourceFrom;
      const to = range.from + record.sourceTo;
      if (fragmentLinkRanges.has(`${from}:${to}`)) continue;
      fragmentLinkRanges.add(`${from}:${to}`);
      if (
        codeRanges.some(
          (codeRange) => from < codeRange.to && to > codeRange.from,
        )
      )
        continue;

      const status = classifyBlockLink(record, currentBlocksRef, docText);
      marks.push({ from, to, class: BLOCK_LINK_CLASS[status] });

      if (!overlapsSelectedLines(state.doc, selectionRanges, from, to)) {
        hide(hidden, from, from + 2);
        hide(hidden, to - 2, to);
      }
    }
  }

  for (const range of scanRanges) {
    const text = docText.slice(range.from, range.to);
    for (const record of parseWikiLinks(text)) {
      if (record.parseStatus !== "valid" || record.kind !== "embed") continue;
      const from = range.from + record.sourceFrom;
      const to = range.from + record.sourceTo;
      if (fragmentLinkRanges.has(`${from}:${to}`)) continue;
      fragmentLinkRanges.add(`${from}:${to}`);
      fragmentLinkRanges.add(`${from + 1}:${to}`);
      if (
        codeRanges.some(
          (codeRange) => from < codeRange.to && to > codeRange.from,
        )
      )
        continue;

      const cls = embedLinkClass(
        record,
        currentHeadingsRef,
        currentBlocksRef,
        docText,
      );
      marks.push({ from, to, class: cls });

      if (!overlapsSelectedLines(state.doc, selectionRanges, from, to)) {
        hide(hidden, from + 1, from + 3);
        hide(hidden, to - 2, to);
      }
    }
  }

  const matchedWikilinks = new Set<number>();
  for (const range of scanRanges) {
    WIKILINK_PATTERN.lastIndex = 0;
    const text = docText.slice(range.from, range.to);
    let match: RegExpExecArray | null;
    while ((match = WIKILINK_PATTERN.exec(text))) {
      const from = range.from + match.index;
      const to = from + match[0].length;
      if (matchedWikilinks.has(from)) continue;
      matchedWikilinks.add(from);
      if (fragmentLinkRanges.has(`${from}:${to}`)) continue;
      if (
        codeRanges.some(
          (codeRange) => from < codeRange.to && to > codeRange.from,
        )
      )
        continue;

      const target = match[1];
      const resolved = resolveWikilink(target) !== null;
      marks.push({
        from,
        to,
        class: resolved
          ? "cm-live-wikilink-resolved"
          : "cm-live-wikilink-broken",
      });

      if (!overlapsSelectedLines(state.doc, selectionRanges, from, to)) {
        hide(hidden, from, from + 2);
        hide(hidden, to - 2, to);
      }
    }
  }

  const ranges = [
    ...marks.map(({ from, to, class: cls }) =>
      Decoration.mark({ class: cls }).range(from, to),
    ),
    ...hidden.map(({ from, to }) => Decoration.replace({}).range(from, to)),
    ...widgetReplacements.map(({ from, to, widget }) =>
      Decoration.replace({ widget }).range(from, to),
    ),
  ];
  return Decoration.set(ranges, true);
}

export const livePreviewExtension = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildLiveDecorations(view.state, view.visibleRanges);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet || update.viewportChanged) {
        this.decorations = buildLiveDecorations(
          update.view.state,
          update.view.visibleRanges,
        );
      }
    }
  },
  { decorations: (instance) => instance.decorations },
);
