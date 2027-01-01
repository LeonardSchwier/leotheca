const FRONTMATTER_BLOCK = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

function stripQuotes(value: string): string {
  const trimmed = value.trim();
  const isDoubleQuoted =
    trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2;
  if (isDoubleQuoted) {
    return trimmed.slice(1, -1).replace(/\\(["\\])/g, "$1");
  }
  const isSingleQuoted =
    trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2;
  if (isSingleQuoted) return trimmed.slice(1, -1);
  return trimmed;
}

function parseInlineList(inline: string): string[] {
  if (inline.startsWith("[") && inline.endsWith("]")) {
    return inline.slice(1, -1).split(",").map(stripQuotes).filter(Boolean);
  }
  const single = stripQuotes(inline);
  return single ? [single] : [];
}

function parseBlockList(lines: string[], startIndex: number): string[] {
  const items: string[] = [];
  for (let i = startIndex; i < lines.length; i++) {
    const match = /^\s*-\s*(.*)$/.exec(lines[i]);
    if (!match) break;
    const item = stripQuotes(match[1]);
    if (item) items.push(item);
  }
  return items;
}

const LIST_FIELD_PATTERNS = {
  aliases: /^aliases:\s*(.*)$/,
  tags: /^tags:\s*(.*)$/,
} as const;

function extractListField(
  source: string,
  key: keyof typeof LIST_FIELD_PATTERNS,
): string[] {
  const block = FRONTMATTER_BLOCK.exec(source);
  if (!block) return [];

  const lines = block[1].split(/\r?\n/);
  const pattern = LIST_FIELD_PATTERNS[key];
  for (let i = 0; i < lines.length; i++) {
    const match = pattern.exec(lines[i]);
    if (!match) continue;
    const inline = match[1].trim();
    return inline ? parseInlineList(inline) : parseBlockList(lines, i + 1);
  }
  return [];
}

export function extractAliases(source: string): string[] {
  return extractListField(source, "aliases");
}

export function extractFrontmatterTags(source: string): string[] {
  return extractListField(source, "tags");
}

export function stripFrontmatterBlock(source: string): string {
  const block = FRONTMATTER_BLOCK.exec(source);
  return block ? source.slice(block[0].length) : source;
}

export interface ScalarFrontmatterField {
  kind: "scalar";
  key: string;
  value: string;
}

export interface ListFrontmatterField {
  kind: "list";
  key: string;
  value: string[];
}

export type FrontmatterField = ScalarFrontmatterField | ListFrontmatterField;

export interface ParsedFrontmatter {
  fields: FrontmatterField[];
  rawLines: string[];
}

const TOP_LEVEL_KEY = /^([A-Za-z0-9_.-]+):\s*(.*)$/;
const INDENTED_NONBLANK = /^\s+\S/;

export function parseFrontmatterFields(source: string): ParsedFrontmatter {
  const block = FRONTMATTER_BLOCK.exec(source);
  if (!block) return { fields: [], rawLines: [] };

  const lines = block[1].split(/\r?\n/);
  const fields: FrontmatterField[] = [];
  const rawLines: string[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const match = TOP_LEVEL_KEY.exec(line);
    if (!match) {
      rawLines.push(line);
      i++;
      continue;
    }

    const key = match[1];
    const inline = match[2].trim();
    if (inline.startsWith("[") && inline.endsWith("]")) {
      fields.push({ kind: "list", key, value: parseInlineList(inline) });
      i++;
      continue;
    }
    if (inline) {
      fields.push({ kind: "scalar", key, value: stripQuotes(inline) });
      i++;
      continue;
    }

    const listItems = parseBlockList(lines, i + 1);
    const consumedAsList = i + 1 + listItems.length;
    if (listItems.length > 0) {
      fields.push({ kind: "list", key, value: listItems });
      i = consumedAsList;
      continue;
    }
    if (i + 1 < lines.length && INDENTED_NONBLANK.test(lines[i + 1])) {
      rawLines.push(line);
      i++;
      while (i < lines.length && INDENTED_NONBLANK.test(lines[i])) {
        rawLines.push(lines[i]);
        i++;
      }
      continue;
    }
    fields.push({ kind: "scalar", key, value: "" });
    i++;
  }

  return { fields, rawLines };
}

function quoteScalar(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function serializeField(field: FrontmatterField): string {
  if (field.kind === "scalar")
    return `${field.key}: ${quoteScalar(field.value)}`;
  return `${field.key}: [${field.value.map(quoteScalar).join(", ")}]`;
}

export function applyFrontmatterFields(
  source: string,
  fields: FrontmatterField[],
  rawLines: string[],
): string {
  const existing = FRONTMATTER_BLOCK.exec(source);
  const body = existing ? source.slice(existing[0].length) : source;

  if (fields.length === 0 && rawLines.length === 0) return body;

  const lines = [...fields.map(serializeField), ...rawLines];
  return `---\n${lines.join("\n")}\n---\n${body}`;
}
