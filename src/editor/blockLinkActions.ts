import {
  findBlockAtOffset,
  scanBlockIds,
  type ScannedBlock,
} from "../markdown/blocks";
import { serializeWikiLink } from "../linking/wikiSyntax";

export function generateBlockId(): string {
  return `b-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

const MAX_ID_GENERATION_ATTEMPTS = 25;

export function uniqueBlockId(existingKeys: ReadonlySet<string>): string {
  for (let attempt = 0; attempt < MAX_ID_GENERATION_ATTEMPTS; attempt++) {
    const id = generateBlockId();
    if (!existingKeys.has(id.toLowerCase())) return id;
  }
  return `b-${crypto.randomUUID().replace(/-/g, "")}`;
}

export function blockLinkText(id: string): string {
  return serializeWikiLink({
    noteTarget: "",
    fragment: { kind: "block", value: id },
  });
}

function markerInsertionText(block: ScannedBlock, id: string): string {
  return block.kind === "fenced-code" ? `\n^${id}` : ` ^${id}`;
}

export interface BlockLinkResolution {
  linkText: string;
  insertion?: { from: number; text: string };
}

export function resolveBlockLinkAtCursor(
  content: string,
  cursorOffset: number,
): BlockLinkResolution | undefined {
  const block = findBlockAtOffset(content, cursorOffset);
  if (!block) return undefined;

  const keyOccurrences = new Map<string, number>();
  for (const existing of scanBlockIds(content)) {
    keyOccurrences.set(
      existing.key,
      (keyOccurrences.get(existing.key) ?? 0) + 1,
    );
  }

  if (block.marker) {
    const key = block.marker.id.toLowerCase();
    if ((keyOccurrences.get(key) ?? 0) !== 1) return undefined;
    return { linkText: blockLinkText(block.marker.id) };
  }

  const id = uniqueBlockId(new Set(keyOccurrences.keys()));
  return {
    linkText: blockLinkText(id),
    insertion: { from: block.contentTo, text: markerInsertionText(block, id) },
  };
}
