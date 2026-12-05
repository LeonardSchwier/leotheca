export interface HeadingRecord {
  key: string;
  occurrence: number;
  blockId?: { id: string; idFrom: number; idTo: number };
  level: 1 | 2 | 3 | 4 | 5 | 6;
  rawText: string;
  displayText: string;
  sourceFrom: number;
  sourceTo: number;
  contentFrom: number;
  contentTo: number;
  line: number;
  column: number;
  sectionFrom: number;
  sectionTo: number;
  parentIndex?: number;
  childIndexes: number[];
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
const ATX_OPEN_RE = /^ {0,3}(#{1,6})/;
const SETEXT_RE = /^ {0,3}(=+|-+)[ \t]*$/;
const CLOSING_HASH_RE = /[ \t]+#+$/;
const HEADING_BLOCK_ID_RE = /[ \t]+\^([A-Za-z0-9][A-Za-z0-9-]{0,63})[ \t]*$/;

const HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
};

function decodeEntitiesAndEscapes(text: string): string {
  return text
    .replace(/\\([\\`*_{}[\]()#+.!~>|"'-])/g, "$1")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return _;
      }
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      try {
        return String.fromCodePoint(parseInt(dec, 10));
      } catch {
        return _;
      }
    })
    .replace(/&([a-zA-Z]+);/g, (full: string, name: string) =>
      Object.prototype.hasOwnProperty.call(HTML_ENTITIES, name)
        ? HTML_ENTITIES[name]
        : full,
    );
}

export function stripInlineMarkdownFormatting(text: string): string {
  let result = decodeEntitiesAndEscapes(text);
  result = result.replace(
    /(`+)([\s\S]*?)\1/g,
    (_, _ticks: string, inner: string) => inner.trim(),
  );
  result = result.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  result = result.replace(/\[\[([^[\]|]+)\|([^[\]]+)\]\]/g, "$2");
  result = result.replace(/\[\[([^[\]]+)\]\]/g, "$1");
  result = result.replace(/\[([^[\]]*)\]\([^)]*\)/g, "$1");
  result = result.replace(/\[([^[\]]*)\]\[[^[\]]*\]/g, "$1");
  result = result.replace(/<((?:https?|mailto):[^>\s]+)>/g, "$1");
  for (let i = 0; i < 3; i++) {
    result = result
      .replace(/\*\*\*([^*]+?)\*\*\*/g, "$1")
      .replace(/___([^_]+?)___/g, "$1")
      .replace(/\*\*([^*]+?)\*\*/g, "$1")
      .replace(/__([^_]+?)__/g, "$1")
      .replace(/~~([^~]+?)~~/g, "$1")
      .replace(/\*([^*]+?)\*/g, "$1")
      .replace(/_([^_]+?)_/g, "$1");
  }
  return result;
}

export function normalizeHeadingKey(displayText: string): string {
  return displayText.trim().replace(/\s+/g, " ").toLowerCase();
}

function collapseWhitespace(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

interface RawHeading {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  rawText: string;
  sourceFrom: number;
  sourceTo: number;
  contentFrom: number;
  contentTo: number;
  line: number;
  column: number;
  blockId?: { id: string; idFrom: number; idTo: number };
}

function extractHeadingBlockId(
  rawText: string,
  absoluteContentStart: number,
): {
  rawText: string;
  contentTo: number;
  blockId?: { id: string; idFrom: number; idTo: number };
} {
  const match = HEADING_BLOCK_ID_RE.exec(rawText);
  if (!match)
    return { rawText, contentTo: absoluteContentStart + rawText.length };
  const id = match[1];
  const idFrom = absoluteContentStart + match.index + match[0].indexOf("^");
  return {
    rawText: rawText.slice(0, match.index),
    contentTo: absoluteContentStart + match.index,
    blockId: { id, idFrom, idTo: idFrom + 1 + id.length },
  };
}

function tryParseAtx(line: LineInfo): RawHeading | null {
  const open = ATX_OPEN_RE.exec(line.text);
  if (!open) return null;
  const hashes = open[1];
  const afterHashes = open[0].length;
  if (afterHashes === line.text.length) {
    return {
      level: hashes.length as RawHeading["level"],
      rawText: "",
      sourceFrom: line.start,
      sourceTo: line.end,
      contentFrom: line.start + afterHashes,
      contentTo: line.start + afterHashes,
      line: line.lineNumber,
      column: 1,
    };
  }
  const sep = line.text[afterHashes];
  if (sep !== " " && sep !== "\t") return null;
  let contentStart = afterHashes;
  while (
    contentStart < line.text.length &&
    (line.text[contentStart] === " " || line.text[contentStart] === "\t")
  ) {
    contentStart += 1;
  }
  let contentEnd = line.text.length;
  while (
    contentEnd > contentStart &&
    (line.text[contentEnd - 1] === " " || line.text[contentEnd - 1] === "\t")
  ) {
    contentEnd -= 1;
  }
  let raw = line.text.slice(contentStart, contentEnd);
  const closing = CLOSING_HASH_RE.exec(raw);
  if (closing) {
    raw = raw.slice(0, raw.length - closing[0].length);
  }
  const parsedBlockId = extractHeadingBlockId(raw, line.start + contentStart);
  raw = parsedBlockId.rawText;
  contentEnd = parsedBlockId.contentTo - line.start;
  return {
    level: hashes.length as RawHeading["level"],
    rawText: raw,
    sourceFrom: line.start,
    sourceTo: line.end,
    contentFrom: line.start + contentStart,
    contentTo: line.start + contentEnd,
    line: line.lineNumber,
    column: 1,
    blockId: parsedBlockId.blockId,
  };
}

function trySetextLevel(underline: LineInfo): 1 | 2 | null {
  const match = SETEXT_RE.exec(underline.text);
  if (!match) return null;
  return match[1][0] === "=" ? 1 : 2;
}

export function scanHeadings(content: string): HeadingRecord[] {
  const lines = splitLines(content);
  const raw: RawHeading[] = [];
  const consumedLines = new Set<number>();

  let inFence = false;
  let fenceChar = "";
  let fenceLength = 0;
  let inComment = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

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

    if (consumedLines.has(i)) continue;

    const atx = tryParseAtx(line);
    if (atx) {
      raw.push(atx);
      consumedLines.add(i);
      continue;
    }

    const setextLevel = trySetextLevel(line);
    if (setextLevel !== null) {
      const textLine = lines[i - 1];
      const textIsUsable =
        textLine !== undefined &&
        textLine.text.trim() !== "" &&
        !consumedLines.has(i - 1);
      if (textIsUsable) {
        let contentStart = 0;
        while (
          contentStart < textLine.text.length &&
          (textLine.text[contentStart] === " " ||
            textLine.text[contentStart] === "\t")
        ) {
          contentStart += 1;
        }
        let contentEnd = textLine.text.length;
        while (
          contentEnd > contentStart &&
          (textLine.text[contentEnd - 1] === " " ||
            textLine.text[contentEnd - 1] === "\t")
        ) {
          contentEnd -= 1;
        }
        const parsedBlockId = extractHeadingBlockId(
          textLine.text.slice(contentStart, contentEnd),
          textLine.start + contentStart,
        );
        contentEnd = parsedBlockId.contentTo - textLine.start;
        consumedLines.add(i - 1);
        consumedLines.add(i);
        raw.push({
          level: setextLevel,
          rawText: parsedBlockId.rawText,
          sourceFrom: textLine.start,
          sourceTo: line.end,
          contentFrom: textLine.start + contentStart,
          contentTo: textLine.start + contentEnd,
          line: textLine.lineNumber,
          column: 1,
          blockId: parsedBlockId.blockId,
        });
      }
    }
  }

  const keyOccurrences = new Map<string, number>();
  const headings: HeadingRecord[] = raw.map((h) => {
    const stripped = stripInlineMarkdownFormatting(h.rawText);
    const displayText = collapseWhitespace(stripped);
    const key = normalizeHeadingKey(displayText);
    const occurrence = (keyOccurrences.get(key) ?? 0) + 1;
    keyOccurrences.set(key, occurrence);
    return {
      key,
      occurrence,
      blockId: h.blockId,
      level: h.level,
      rawText: h.rawText.trim(),
      displayText,
      sourceFrom: h.sourceFrom,
      sourceTo: h.sourceTo,
      contentFrom: h.contentFrom,
      contentTo: h.contentTo,
      line: h.line,
      column: h.column,
      sectionFrom: h.sourceFrom,
      sectionTo: content.length,
      childIndexes: [],
    };
  });

  const stack: number[] = [];
  for (let i = 0; i < headings.length; i++) {
    while (
      stack.length > 0 &&
      headings[stack[stack.length - 1]].level >= headings[i].level
    ) {
      stack.pop();
    }
    if (stack.length > 0) {
      const parent = stack[stack.length - 1];
      headings[i].parentIndex = parent;
      headings[parent].childIndexes.push(i);
    }
    stack.push(i);
  }

  for (let i = 0; i < headings.length; i++) {
    let sectionTo = content.length;
    for (let j = i + 1; j < headings.length; j++) {
      if (headings[j].level <= headings[i].level) {
        sectionTo = headings[j].sourceFrom;
        break;
      }
    }
    headings[i].sectionTo = sectionTo;
  }

  return headings;
}
