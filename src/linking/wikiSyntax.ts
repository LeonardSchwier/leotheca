export type WikiLinkFragment =
  { kind: "heading"; value: string } | { kind: "block"; value: string };

export interface WikiLinkRecord {
  kind: "link" | "embed";
  raw: string;
  noteTarget: string;
  fragment?: WikiLinkFragment;
  label?: string;
  sourceFrom: number;
  sourceTo: number;
  targetFrom: number;
  targetTo: number;
  fragmentFrom?: number;
  fragmentTo?: number;
  labelFrom?: number;
  labelTo?: number;
  parseStatus: "valid" | "malformed" | "legacy-fallback";
  legacyRaw: string;
}

const ESCAPABLE = new Set(["\\", "#", "|", "[", "]"]);

export function unescapeWikiLinkText(text: string): string {
  let result = "";
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\" && i + 1 < text.length && ESCAPABLE.has(text[i + 1])) {
      result += text[i + 1];
      i += 1;
    } else {
      result += text[i];
    }
  }
  return result;
}

export function escapeWikiLinkText(text: string): string {
  return text.replace(/[\\#|[\]]/g, "\\$&");
}

export interface WikiLinkTarget {
  noteTarget: string;
  fragment?: WikiLinkFragment;
  label?: string;
}

export function serializeWikiLink(target: WikiLinkTarget): string {
  let inner = escapeWikiLinkText(target.noteTarget);
  if (target.fragment) {
    const fragmentRaw =
      target.fragment.kind === "block"
        ? `^${target.fragment.value}`
        : target.fragment.value;
    inner += `#${escapeWikiLinkText(fragmentRaw)}`;
  }
  if (target.label !== undefined)
    inner += `|${escapeWikiLinkText(target.label)}`;
  return `[[${inner}]]`;
}

export function parseWikiLinks(source: string): WikiLinkRecord[] {
  const records: WikiLinkRecord[] = [];
  let i = 0;
  while (i < source.length - 1) {
    if (source[i] !== "[" || source[i + 1] !== "[") {
      i += 1;
      continue;
    }
    const isEmbed = i > 0 && source[i - 1] === "!";
    const sourceFrom = isEmbed ? i - 1 : i;
    const contentStart = i + 2;
    let j = contentStart;
    let barIndex = -1;
    let hashIndex = -1;
    let closeIndex = -1;
    while (j < source.length) {
      const ch = source[j];
      if (ch === "\\" && j + 1 < source.length) {
        j += 2;
        continue;
      }
      if (ch === "]" && source[j + 1] === "]") {
        closeIndex = j;
        break;
      }
      if (ch === "|" && barIndex === -1) barIndex = j;
      if (ch === "#" && hashIndex === -1 && barIndex === -1) hashIndex = j;
      j += 1;
    }

    if (closeIndex === -1) {
      i += 1;
      continue;
    }

    if (closeIndex === contentStart) {
      i = closeIndex + 2;
      continue;
    }

    const sourceTo = closeIndex + 2;
    const targetExprEnd = barIndex !== -1 ? barIndex : closeIndex;
    const targetTo = hashIndex !== -1 ? hashIndex : targetExprEnd;
    const targetRaw = source.slice(contentStart, targetTo);
    const noteTarget = unescapeWikiLinkText(targetRaw).trim();
    const legacyRaw = source.slice(contentStart, closeIndex).trim();

    let fragment: WikiLinkFragment | undefined;
    let fragmentFrom: number | undefined;
    let fragmentTo: number | undefined;
    let malformed = false;

    if (hashIndex !== -1) {
      fragmentFrom = hashIndex + 1;
      fragmentTo = targetExprEnd;
      const fragmentRaw = unescapeWikiLinkText(
        source.slice(fragmentFrom, fragmentTo),
      ).trim();
      if (fragmentRaw.startsWith("^")) {
        const blockValue = fragmentRaw.slice(1).trim();
        if (blockValue === "") malformed = true;
        else fragment = { kind: "block", value: blockValue };
      } else if (fragmentRaw === "") {
        malformed = true;
      } else {
        fragment = { kind: "heading", value: fragmentRaw };
      }
    }

    let label: string | undefined;
    let labelFrom: number | undefined;
    let labelTo: number | undefined;
    if (barIndex !== -1) {
      labelFrom = barIndex + 1;
      labelTo = closeIndex;
      label = unescapeWikiLinkText(source.slice(labelFrom, labelTo));
    }

    records.push({
      kind: isEmbed ? "embed" : "link",
      raw: source.slice(sourceFrom, sourceTo),
      noteTarget,
      fragment,
      label,
      sourceFrom,
      sourceTo,
      targetFrom: contentStart,
      targetTo,
      fragmentFrom,
      fragmentTo,
      labelFrom,
      labelTo,
      parseStatus: malformed ? "malformed" : "valid",
      legacyRaw,
    });

    i = sourceTo;
  }
  return records;
}
