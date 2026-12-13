import type { LinkIndex } from "../linking/store";
import { resolveWikiLinkTarget } from "../linking/wikiResolver";
import {
  parseWikiLinks,
  serializeWikiLink,
  type WikiLinkRecord,
} from "../linking/wikiSyntax";

function noteBasename(path: string): string {
  return path.split("/").pop()?.replace(/\.md$/i, "") ?? path;
}

function dirname(path: string): string {
  const parts = path.split("/");
  return parts.slice(0, -1).join("/");
}

export interface PlannedWikiLinkEdit {
  path: string;
  from: number;
  to: number;
  oldText: string;
  newText: string;
}

export interface BlockedWikiLinkEdit {
  path: string;
  from: number;
  to: number;
  oldText: string;
  reason: string;
}

export interface PlannedMarkdownLinkEdit {
  path: string;
  from: number;
  to: number;
  oldText: string;
  newText: string;
  isImage: boolean;
}

export interface BlockedMarkdownLinkEdit {
  path: string;
  from: number;
  to: number;
  oldText: string;
  reason: string;
  isImage: boolean;
}

export interface RenamePlan {
  oldPath: string;
  newPath: string;
  edits: PlannedWikiLinkEdit[];
  blocked: BlockedWikiLinkEdit[];
  markdownEdits?: PlannedMarkdownLinkEdit[];
  markdownBlocked?: BlockedMarkdownLinkEdit[];
}

function wouldBeAmbiguousAfterRename(
  oldPath: string,
  newBasenameKey: string,
  index: LinkIndex,
): boolean {
  const existing = index.pathsByNoteName.get(newBasenameKey) ?? [];
  return existing.some((path) => path !== oldPath);
}

function markdownLinkTargetsPath(target: string, oldPath: string): boolean {
  const oldBasenameKey = noteBasename(oldPath).toLocaleLowerCase();
  const targetBasenameKey = noteBasename(target).toLocaleLowerCase();
  return targetBasenameKey === oldBasenameKey;
}

function rewriteMarkdownLinkTarget(
  fullMatch: string,
  newTarget: string,
): string {
  const labelEnd = fullMatch.indexOf("](");
  const targetStart = fullMatch.indexOf("(", labelEnd) + 1;
  const targetEnd = fullMatch.indexOf(")", targetStart);

  if (labelEnd === -1 || targetStart === 0 || targetEnd === -1) {
    return fullMatch;
  }

  const labelPart = fullMatch.slice(0, labelEnd + 2);
  const afterTarget = fullMatch.slice(targetEnd);

  return `${labelPart}${newTarget}${afterTarget}`;
}

interface MarkdownLinkMatch {
  index: number;
  text: string;
  linkPart: string;
  target: string;
}

const MARKDOWN_LINK_HEAD = /(!\[[^\]]*\]|\[[^\]]*\])\(([^)\s]+)/g;
const WHITESPACE = /\s/;

function markdownLinkEnd(content: string, from: number): number {
  if (content[from] === ")") return from + 1;
  let quote = from;
  while (quote < content.length && WHITESPACE.test(content[quote])) quote += 1;
  if (quote === from || content[quote] !== '"') return -1;
  const close = content.indexOf('"', quote + 1);
  return close !== -1 && content[close + 1] === ")" ? close + 2 : -1;
}

function findMarkdownLinks(content: string): MarkdownLinkMatch[] {
  const links: MarkdownLinkMatch[] = [];
  MARKDOWN_LINK_HEAD.lastIndex = 0;
  let head: RegExpExecArray | null;
  while ((head = MARKDOWN_LINK_HEAD.exec(content)) !== null) {
    const end = markdownLinkEnd(content, head.index + head[0].length);
    if (end === -1) {
      MARKDOWN_LINK_HEAD.lastIndex = head.index + 1;
      continue;
    }
    links.push({
      index: head.index,
      text: content.slice(head.index, end),
      linkPart: head[1],
      target: head[2],
    });
    MARKDOWN_LINK_HEAD.lastIndex = end;
  }
  return links;
}

function planMarkdownLinks(
  content: string,
  path: string,
  oldPath: string,
  newPath: string,
  plan: RenamePlan,
): void {
  for (const match of findMarkdownLinks(content)) {
    const fullMatch = match.text;
    const linkPart = match.linkPart;
    const target = match.target;
    const isImage = linkPart.startsWith("!");

    if (!markdownLinkTargetsPath(target, oldPath)) continue;

    const relativeNewPath = computeRelativePath(path, newPath);

    if (relativeNewPath === null) {
      plan.markdownBlocked!.push({
        path,
        from: match.index,
        to: match.index + fullMatch.length,
        oldText: fullMatch,
        reason: "Cannot compute relative path to new location",
        isImage,
      });
      continue;
    }

    const newText = rewriteMarkdownLinkTarget(fullMatch, relativeNewPath);

    plan.markdownEdits!.push({
      path,
      from: match.index,
      to: match.index + fullMatch.length,
      oldText: fullMatch,
      newText,
      isImage,
    });
  }
}

function pathSegments(dir: string): string[] {
  return dir === "" ? [] : dir.split("/");
}

function computeRelativePath(fromPath: string, toPath: string): string | null {
  const fromParts = pathSegments(dirname(fromPath));
  const toParts = pathSegments(dirname(toPath));
  const toFileName = toPath.split("/").pop() ?? toPath;

  let commonLength = 0;
  while (
    commonLength < fromParts.length &&
    commonLength < toParts.length &&
    fromParts[commonLength] === toParts[commonLength]
  ) {
    commonLength++;
  }

  const upCount = fromParts.length - commonLength;
  const downPath = [...toParts.slice(commonLength), toFileName].join("/");

  return upCount > 0 ? "../".repeat(upCount) + downPath : downPath;
}

export async function planNoteRename(
  oldPath: string,
  newPath: string,
  index: LinkIndex,
  readNote: (path: string) => Promise<string>,
): Promise<RenamePlan> {
  const plan: RenamePlan = {
    oldPath,
    newPath,
    edits: [],
    blocked: [],
    markdownEdits: [],
    markdownBlocked: [],
  };
  if (oldPath === newPath) return plan;

  const oldBasenameKey = noteBasename(oldPath).toLocaleLowerCase();
  const newBasename = noteBasename(newPath);
  const ambiguousAfterRename = wouldBeAmbiguousAfterRename(
    oldPath,
    newBasename.toLocaleLowerCase(),
    index,
  );

  const candidates: Map<string, WikiLinkRecord[]> =
    index.wikiLinksByPath ?? new Map();
  for (const [path, records] of candidates) {
    if (path === oldPath) continue;
    const mightReference = records.some(
      (record) =>
        record.noteTarget.trim().toLocaleLowerCase() === oldBasenameKey,
    );
    if (!mightReference) continue;

    let freshContent: string;
    try {
      freshContent = await readNote(path);
    } catch {
      continue;
    }

    for (const record of parseWikiLinks(freshContent)) {
      if (record.noteTarget.trim().toLocaleLowerCase() !== oldBasenameKey)
        continue;
      const resolved = resolveWikiLinkTarget(record, { currentNotePath: path });
      if (resolved.notePath !== oldPath) continue;

      const from = record.sourceFrom;
      const to = record.sourceTo;
      const oldText = freshContent.slice(from, to);

      if (ambiguousAfterRename) {
        plan.blocked.push({
          path,
          from,
          to,
          oldText,
          reason: `Renaming to "${newBasename}" would make this reference ambiguous with another note that already has that name, and this workspace's wikilink resolver cannot yet target a specific note by its full path to disambiguate. Rename the other note first, or edit this reference by hand.`,
        });
        continue;
      }

      const newText = serializeWikiLink({
        noteTarget: newBasename,
        fragment: record.fragment,
        label: record.label,
      });
      plan.edits.push({ path, from, to, oldText, newText });
    }
  }

  for (const path of candidates.keys()) {
    if (path === oldPath) continue;

    let freshContent: string;
    try {
      freshContent = await readNote(path);
    } catch {
      continue;
    }

    planMarkdownLinks(freshContent, path, oldPath, newPath, plan);
  }

  return plan;
}
