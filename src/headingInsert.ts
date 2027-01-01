export interface InsertHeadingResult {
  content: string;
  inserted: "prepend" | "append";
}

export interface InsertHeadingOptions {
  document: string;
  heading: string;
  content: string;
  position?: "prepend" | "append";
  exactLevel?: number;
}

function findHeadingLine(
  lines: string[],
  headingText: string,
  exactLevel?: number,
): number {
  const target = headingText.trim().toLowerCase();
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^(#{1,6})\s+(.*)/);
    if (!match) continue;
    if (exactLevel !== undefined && match[1].length !== exactLevel) continue;
    if (match[2].trim().toLowerCase() === target) return i;
  }
  return -1;
}

function sectionEndLine(lines: string[], headingLineIdx: number): number {
  for (let i = headingLineIdx + 1; i < lines.length; i++) {
    if (/^#{1,6}\s+/.test(lines[i])) return i;
  }
  return lines.length;
}

function detectLineEnding(document: string): string {
  if (document.includes("\r\n")) return "\r\n";
  return "\n";
}

export function insertUnderHeading(
  options: InsertHeadingOptions,
): InsertHeadingResult {
  const {
    document,
    heading,
    content,
    position = "append",
    exactLevel,
  } = options;

  const headingText = heading.trim();
  if (!headingText) {
    throw new Error("insertUnderHeading: heading text must be non-empty");
  }
  if (!content) {
    throw new Error("insertUnderHeading: content must be non-empty");
  }

  const lineEnding = detectLineEnding(document);
  const lines = document.split(/\r?\n/);

  const headingIdx = findHeadingLine(lines, headingText, exactLevel);
  if (headingIdx === -1) {
    throw new Error(
      `insertUnderHeading: no heading matching "${headingText}" found`,
    );
  }

  const trimmedContent = content.replace(/\r?\n$/, "");
  const contentLines = trimmedContent.split("\n");

  if (position === "prepend") {
    const newLines = [
      ...lines.slice(0, headingIdx + 1),
      "",
      ...contentLines,
      "",
      ...lines.slice(headingIdx + 1),
    ];
    return { content: newLines.join(lineEnding), inserted: "prepend" };
  }

  const endIdx = sectionEndLine(lines, headingIdx);
  let lastBodyIdx = endIdx - 1;
  while (lastBodyIdx > headingIdx && lines[lastBodyIdx].trim() === "") {
    lastBodyIdx--;
  }
  const insertAt = lastBodyIdx + 1;
  const newLines = [
    ...lines.slice(0, insertAt),
    lines[insertAt - 1]?.trim() === "" ? "" : "",
    ...contentLines,
    ...lines.slice(insertAt),
  ];
  return { content: newLines.join(lineEnding), inserted: "append" };
}
