import { stripInlineMarkdownFormatting } from "./headings";

export interface TaskRecord {
  checked: boolean;
  marker: " " | "x" | "X";
  text: string;
  displayText: string;
  indentationColumns: number;
  nestingDepth: number;
  line: number;
  column: number;
  sourceFrom: number;
  sourceTo: number;
  markerFrom: number;
  markerTo: number;
  textFrom: number;
  textTo: number;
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
const TASK_LINE_RE = /^( *)([-*+])([ \t]+)\[([ xX])\](?:([ \t]+)(.*)|())$/;

function indentationColumnsOf(leading: string): number {
  return leading.length;
}

function buildNestingDepths(indentationColumns: number[]): number[] {
  const stack: number[] = [];
  return indentationColumns.map((columns) => {
    while (stack.length > 0 && stack[stack.length - 1] >= columns) stack.pop();
    const depth = stack.length;
    stack.push(columns);
    return depth;
  });
}

export function scanTasks(content: string): TaskRecord[] {
  const lines = splitLines(content);

  interface RawTask {
    checked: boolean;
    marker: " " | "x" | "X";
    text: string;
    indentationColumns: number;
    line: number;
    column: number;
    sourceFrom: number;
    sourceTo: number;
    markerFrom: number;
    markerTo: number;
    textFrom: number;
    textTo: number;
  }
  const raw: RawTask[] = [];
  const openIndentLevels: number[] = [];

  let inFence = false;
  let fenceChar = "";
  let fenceLength = 0;
  let inComment = false;

  for (const line of lines) {
    if (inFence) {
      const close = FENCE_RE.exec(line.text);
      if (
        close &&
        close[1][0] === fenceChar &&
        close[1].length >= fenceLength &&
        line.text.trim() === close[1]
      ) {
        inFence = false;
      }
      continue;
    }
    const fenceOpen = FENCE_RE.exec(line.text);
    if (fenceOpen) {
      inFence = true;
      fenceChar = fenceOpen[1][0];
      fenceLength = fenceOpen[1].length;
      continue;
    }

    if (inComment) {
      if (line.text.includes("-->")) inComment = false;
      continue;
    }
    const commentStartMatch = COMMENT_START_RE.exec(line.text);
    if (commentStartMatch) {
      const closeOnSameLine = line.text.indexOf(
        "-->",
        commentStartMatch[0].length,
      );
      if (closeOnSameLine === -1) inComment = true;
      continue;
    }

    const match = TASK_LINE_RE.exec(line.text);
    if (!match) continue;

    const [, leading, , afterBullet, markerChar, gapWhitespace, textBody] =
      match;
    const indentationColumns = indentationColumnsOf(leading);
    const isTopLevelIndentedCodeBlock =
      indentationColumns >= 4 && openIndentLevels.length === 0;
    if (isTopLevelIndentedCodeBlock) continue;

    while (
      openIndentLevels.length > 0 &&
      openIndentLevels[openIndentLevels.length - 1] >= indentationColumns
    ) {
      openIndentLevels.pop();
    }
    openIndentLevels.push(indentationColumns);

    const bulletOffset = line.start + leading.length;
    const bracketOpenOffset = bulletOffset + 1 + afterBullet.length;
    const markerFrom = bracketOpenOffset + 1;
    const markerTo = markerFrom + 1;
    const afterBracketOffset = markerTo + 1;
    let textFrom = afterBracketOffset + (gapWhitespace?.length ?? 0);
    let text = textBody ?? "";
    let textTo = textFrom + text.length;
    const trailingMatch = /[ \t]*$/.exec(text);
    if (trailingMatch && trailingMatch[0].length > 0) {
      text = text.slice(0, text.length - trailingMatch[0].length);
      textTo = textFrom + text.length;
    }
    if (text.length === 0) textFrom = textTo;

    raw.push({
      checked: markerChar === "x" || markerChar === "X",
      marker: markerChar as " " | "x" | "X",
      text,
      indentationColumns,
      line: line.lineNumber,
      column: leading.length + 1,
      sourceFrom: line.start,
      sourceTo: line.end,
      markerFrom,
      markerTo,
      textFrom,
      textTo,
    });
  }

  const depths = buildNestingDepths(raw.map((t) => t.indentationColumns));

  return raw.map((t, index) => ({
    checked: t.checked,
    marker: t.marker,
    text: t.text,
    displayText: stripInlineMarkdownFormatting(t.text).trim(),
    indentationColumns: t.indentationColumns,
    nestingDepth: depths[index],
    line: t.line,
    column: t.column,
    sourceFrom: t.sourceFrom,
    sourceTo: t.sourceTo,
    markerFrom: t.markerFrom,
    markerTo: t.markerTo,
    textFrom: t.textFrom,
    textTo: t.textTo,
  }));
}
