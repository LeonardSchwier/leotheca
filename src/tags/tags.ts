import {
  extractFrontmatterTags,
  stripFrontmatterBlock,
} from "../linking/frontmatter";

const FENCE_LINE = /^\s*(```|~~~)/;
const INLINE_CODE_SPAN = /`[^`\n]*`/g;
const INLINE_TAG_CANDIDATE = /#([\p{L}\p{N}_/-]+)/gu;
const TAG_SEGMENT = /^[\p{L}\p{N}_][\p{L}\p{N}_-]*$/u;

function validTagPrefix(candidate: string): string {
  const segments: string[] = [];
  for (const segment of candidate.split("/")) {
    if (!TAG_SEGMENT.test(segment)) break;
    segments.push(segment);
  }
  return segments.join("/");
}

function isTagBoundary(char: string | undefined): boolean {
  return char === undefined || !/[\p{L}\p{N}_#/]/u.test(char);
}

export function extractInlineTags(body: string): string[] {
  const tags: string[] = [];
  let inFence = false;

  for (const rawLine of body.split(/\r?\n/)) {
    if (FENCE_LINE.test(rawLine)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const line = rawLine.replace(INLINE_CODE_SPAN, (span) =>
      " ".repeat(span.length),
    );
    INLINE_TAG_CANDIDATE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = INLINE_TAG_CANDIDATE.exec(line))) {
      const tag = validTagPrefix(match[1]);
      INLINE_TAG_CANDIDATE.lastIndex = match.index + 1 + tag.length;
      if (!tag) continue;
      const before = match.index > 0 ? line[match.index - 1] : undefined;
      if (isTagBoundary(before)) tags.push(tag);
    }
  }

  return tags;
}

export function extractTags(source: string): string[] {
  const body = stripFrontmatterBlock(source);
  const raw = [...extractFrontmatterTags(source), ...extractInlineTags(body)];
  return Array.from(new Set(raw.map((tag) => tag.toLocaleLowerCase())));
}

export interface TagTreeNode {
  segment: string;
  fullTag: string;
  paths: string[];
  allPaths: string[];
  children: TagTreeNode[];
}

function collectAllPaths(node: TagTreeNode): string[] {
  const seen = new Set(node.paths);
  for (const child of node.children) {
    for (const path of collectAllPaths(child)) seen.add(path);
  }
  return Array.from(seen);
}

export function buildTagTree(pathsByTag: Map<string, string[]>): TagTreeNode[] {
  const roots: TagTreeNode[] = [];
  const nodesByFullTag = new Map<string, TagTreeNode>();

  function getOrCreate(segments: string[]): TagTreeNode {
    const fullTag = segments.join("/");
    const existing = nodesByFullTag.get(fullTag);
    if (existing) return existing;

    const node: TagTreeNode = {
      segment: segments[segments.length - 1],
      fullTag,
      paths: [],
      allPaths: [],
      children: [],
    };
    nodesByFullTag.set(fullTag, node);
    if (segments.length === 1) {
      roots.push(node);
    } else {
      getOrCreate(segments.slice(0, -1)).children.push(node);
    }
    return node;
  }

  for (const tag of Array.from(pathsByTag.keys()).sort()) {
    getOrCreate(tag.split("/")).paths = pathsByTag.get(tag) ?? [];
  }

  function finalize(nodes: TagTreeNode[]): void {
    nodes.sort((a, b) => a.segment.localeCompare(b.segment));
    for (const node of nodes) {
      finalize(node.children);
      node.allPaths = collectAllPaths(node);
    }
  }
  finalize(roots);

  return roots;
}
