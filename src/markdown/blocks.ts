import { scanHeadings } from "./headings";

export interface BlockRecord {
  id: string;
  key: string;
  occurrence: number;
  kind: "paragraph" | "list-item" | "blockquote" | "fenced-code" | "heading";
  sourceFrom: number;
  sourceTo: number;
  contentFrom: number;
  contentTo: number;
  idFrom: number;
  idTo: number;
  line: number;
  column: number;
}

export interface ScannedBlock {
  kind: BlockRecord["kind"];
  sourceFrom: number;
  sourceTo: number;
  contentFrom: number;
  contentTo: number;
  line: number;
  column: number;
  marker?: { id: string; idFrom: number; idTo: number };
}

interface LineInfo {
  text: string;
  start: number;
  end: number;
  lineNumber: number;
}

function splitLines(content: string): LineInfo[] {
  if (content.length === 0) {
    return [{ text: "", start: 0, end: 0, lineNumber: 1 }];
  }
  const lines: LineInfo[] = [];
  let pos = 0;
  let lineNumber = 1;
  while (pos < content.length) {
    const newlineIndex = content.indexOf("\n", pos);
    if (newlineIndex === -1) {
      lines.push({
        text: content.slice(pos),
        start: pos,
        end: content.length,
        lineNumber,
      });
      break;
    }
    let lineEnd = newlineIndex;
    if (lineEnd > pos && content[lineEnd - 1] === "\r") lineEnd -= 1;
    lines.push({
      text: content.slice(pos, lineEnd),
      start: pos,
      end: lineEnd,
      lineNumber,
    });
    pos = newlineIndex + 1;
    lineNumber += 1;
  }
  return lines;
}

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;
const COMMENT_START_RE = /^ {0,3}<!--/;
const ATX_RE = /^ {0,3}#{1,6}(?:[ \t]|$)/;
const SETEXT_RE = /^ {0,3}(=+|-+)[ \t]*$/;
const BLOCKQUOTE_RE = /^ {0,3}>/;
const BLOCKQUOTE_PREFIX_RE = /^ {0,3}>[ \t]?/;
const LIST_ITEM_RE = /^ {0,3}(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)/;
const LIST_ITEM_PREFIX_RE = /^ {0,3}(?:[-*+]|\d{1,9}[.)])[ \t]*/;
const BLOCK_ID_RE = /[ \t]+\^([A-Za-z0-9][A-Za-z0-9-]{0,63})[ \t]*$/;
const STANDALONE_BLOCK_ID_RE =
  /^ {0,3}\^([A-Za-z0-9][A-Za-z0-9-]{0,63})[ \t]*$/;

export function scanBlocks(content: string): ScannedBlock[] {
  const lines = splitLines(content);
  const blocks: ScannedBlock[] = [];

  function recordInline(
    kind: "paragraph" | "list-item" | "blockquote",
    sourceFrom: number,
    contentFrom: number,
    last: LineInfo,
  ): void {
    const match = BLOCK_ID_RE.exec(last.text);
    if (match) {
      const contentTo = last.start + match.index;
      if (contentTo >= contentFrom) {
        const id = match[1];
        const caretOffset = match.index + match[0].indexOf("^");
        const idFrom = last.start + caretOffset;
        blocks.push({
          kind,
          sourceFrom,
          sourceTo: last.end,
          contentFrom,
          contentTo,
          line: last.lineNumber,
          column: 1,
          marker: { id, idFrom, idTo: idFrom + 1 + id.length },
        });
        return;
      }
    }
    blocks.push({
      kind,
      sourceFrom,
      sourceTo: last.end,
      contentFrom,
      contentTo: last.end,
      line: last.lineNumber,
      column: 1,
    });
  }

  function recordFencedCode(
    blockFrom: number,
    blockTo: number,
    closeLine: LineInfo,
    markerLine?: LineInfo,
  ): void {
    if (markerLine) {
      const idMatch = STANDALONE_BLOCK_ID_RE.exec(markerLine.text);
      if (idMatch) {
        const id = idMatch[1];
        const caretOffset = idMatch.index + idMatch[0].indexOf("^");
        const idFrom = markerLine.start + caretOffset;
        blocks.push({
          kind: "fenced-code",
          sourceFrom: blockFrom,
          sourceTo: markerLine.end,
          contentFrom: blockFrom,
          contentTo: blockTo,
          line: markerLine.lineNumber,
          column: 1,
          marker: { id, idFrom, idTo: idFrom + 1 + id.length },
        });
        return;
      }
    }
    blocks.push({
      kind: "fenced-code",
      sourceFrom: blockFrom,
      sourceTo: blockTo,
      contentFrom: blockFrom,
      contentTo: blockTo,
      line: closeLine.lineNumber,
      column: 1,
    });
  }

  interface OpenBlock {
    kind: "list-item" | "blockquote";
    contentFrom: number;
    indentWidth: number;
    lines: LineInfo[];
  }
  let openBlock: OpenBlock | null = null;

  function isContinuationLine(line: LineInfo, block: OpenBlock): boolean {
    if (line.text.trim() === "") return false;
    if (FENCE_RE.test(line.text)) return false;
    if (COMMENT_START_RE.test(line.text)) return false;
    if (ATX_RE.test(line.text)) return false;
    if (LIST_ITEM_RE.test(line.text)) return false;
    if (block.kind === "blockquote") {
      return true;
    }
    const leadingSpaces = /^ */.exec(line.text)![0].length;
    if (leadingSpaces < block.indentWidth) return false;
    if (BLOCKQUOTE_RE.test(line.text)) return false;
    return true;
  }

  function flushOpenBlock(): void {
    if (!openBlock) return;
    const { kind, contentFrom, lines } = openBlock;
    openBlock = null;
    recordInline(kind, lines[0].start, contentFrom, lines[lines.length - 1]);
  }

  let inFence = false;
  let fenceChar = "";
  let fenceLength = 0;
  let fenceStartLine: LineInfo | null = null;
  let pendingFencedCode: {
    blockFrom: number;
    blockTo: number;
    closeLine: LineInfo;
  } | null = null;

  function flushPendingFencedCode(markerLine?: LineInfo): void {
    if (!pendingFencedCode) return;
    const { blockFrom, blockTo, closeLine } = pendingFencedCode;
    pendingFencedCode = null;
    recordFencedCode(blockFrom, blockTo, closeLine, markerLine);
  }

  let inComment = false;
  let paragraphLines: LineInfo[] = [];

  function flushParagraph(): void {
    if (paragraphLines.length === 0) return;
    const first = paragraphLines[0];
    const last = paragraphLines[paragraphLines.length - 1];
    recordInline("paragraph", first.start, first.start, last);
    paragraphLines = [];
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (inFence) {
      flushParagraph();
      const close = FENCE_RE.exec(line.text);
      if (
        close &&
        close[1][0] === fenceChar &&
        close[1].length >= fenceLength &&
        line.text.trim() === close[1]
      ) {
        inFence = false;
        pendingFencedCode = {
          blockFrom: fenceStartLine!.start,
          blockTo: line.end,
          closeLine: line,
        };
      }
      continue;
    }
    const fenceOpen = FENCE_RE.exec(line.text);
    if (fenceOpen) {
      flushParagraph();
      flushOpenBlock();
      flushPendingFencedCode();
      inFence = true;
      fenceChar = fenceOpen[1][0];
      fenceLength = fenceOpen[1].length;
      fenceStartLine = line;
      continue;
    }

    if (openBlock !== null) {
      if (isContinuationLine(line, openBlock)) {
        openBlock.lines.push(line);
        continue;
      }
      flushOpenBlock();
    }

    if (pendingFencedCode !== null) {
      const idMatch = STANDALONE_BLOCK_ID_RE.test(line.text);
      flushPendingFencedCode(idMatch ? line : undefined);
      if (idMatch) continue;
    }

    if (inComment) {
      flushParagraph();
      if (line.text.includes("-->")) inComment = false;
      continue;
    }
    const commentStartMatch = COMMENT_START_RE.exec(line.text);
    if (commentStartMatch) {
      flushParagraph();
      const closeOnSameLine = line.text.indexOf(
        "-->",
        commentStartMatch[0].length,
      );
      if (closeOnSameLine === -1) inComment = true;
      continue;
    }

    if (line.text.trim() === "") {
      flushParagraph();
      continue;
    }

    if (ATX_RE.test(line.text)) {
      flushParagraph();
      continue;
    }

    if (SETEXT_RE.test(line.text)) {
      if (paragraphLines.length > 0) {
        paragraphLines.pop();
        flushParagraph();
      }
      continue;
    }

    if (BLOCKQUOTE_RE.test(line.text)) {
      flushParagraph();
      const prefixMatch = BLOCKQUOTE_PREFIX_RE.exec(line.text)!;
      openBlock = {
        kind: "blockquote",
        contentFrom: line.start + prefixMatch[0].length,
        indentWidth: 0,
        lines: [line],
      };
      continue;
    }

    if (LIST_ITEM_RE.test(line.text)) {
      flushParagraph();
      const prefixMatch = LIST_ITEM_PREFIX_RE.exec(line.text)!;
      openBlock = {
        kind: "list-item",
        contentFrom: line.start + prefixMatch[0].length,
        indentWidth: prefixMatch[0].length,
        lines: [line],
      };
      continue;
    }

    paragraphLines.push(line);
  }
  flushPendingFencedCode();
  flushParagraph();
  flushOpenBlock();

  for (const heading of scanHeadings(content)) {
    blocks.push({
      kind: "heading",
      sourceFrom: heading.sourceFrom,
      sourceTo: heading.sourceTo,
      contentFrom: heading.contentFrom,
      contentTo: heading.contentTo,
      line: heading.line,
      column: heading.column,
      marker: heading.blockId
        ? {
            id: heading.blockId.id,
            idFrom: heading.blockId.idFrom,
            idTo: heading.blockId.idTo,
          }
        : undefined,
    });
  }
  blocks.sort((a, b) => a.sourceFrom - b.sourceFrom);

  return blocks;
}

export function scanBlockIds(content: string): BlockRecord[] {
  const records: BlockRecord[] = [];
  const keyOccurrences = new Map<string, number>();
  for (const block of scanBlocks(content)) {
    if (!block.marker) continue;
    const key = block.marker.id.toLowerCase();
    const occurrence = (keyOccurrences.get(key) ?? 0) + 1;
    keyOccurrences.set(key, occurrence);
    records.push({
      id: block.marker.id,
      key,
      occurrence,
      kind: block.kind,
      sourceFrom: block.sourceFrom,
      sourceTo: block.sourceTo,
      contentFrom: block.contentFrom,
      contentTo: block.contentTo,
      idFrom: block.marker.idFrom,
      idTo: block.marker.idTo,
      line: block.line,
      column: block.column,
    });
  }
  return records;
}

export function findBlockAtOffset(
  content: string,
  offset: number,
): ScannedBlock | undefined {
  return scanBlocks(content).find(
    (block) => offset >= block.sourceFrom && offset <= block.sourceTo,
  );
}
