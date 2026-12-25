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

const URI_SCHEME = /^[a-z][a-z\d+.-]*:/i;

interface MarkdownTarget {
  linkedPath: string;
  suffix: string;
  rootRelative: boolean;
}

function decodeLinkPath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function encodeLinkPath(path: string): string {
  return path.replace(/[\s()<>#?%]/g, (character) => {
    if (character === "(") return "%28";
    if (character === ")") return "%29";
    return encodeURIComponent(character);
  });
}

function joinLinkPath(base: string, relative: string): string {
  const segments = base.split("/");
  for (const segment of relative.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") segments.pop();
    else segments.push(segment);
  }
  return segments.join("/");
}

function parseMarkdownTarget(target: string): MarkdownTarget | null {
  if (URI_SCHEME.test(target) || target.startsWith("//")) return null;
  const suffixAt = target.search(/[#?]/);
  const pathEnd = suffixAt === -1 ? target.length : suffixAt;
  const linkedPath = decodeLinkPath(target.slice(0, pathEnd));
  if (linkedPath === "") return null;
  return {
    linkedPath,
    suffix: target.slice(pathEnd),
    rootRelative: linkedPath.startsWith("/"),
  };
}

function noteKey(path: string): string {
  return path.replace(/\.md$/i, "").toLocaleLowerCase();
}

function markdownTargetResolvesTo(
  target: MarkdownTarget,
  linkingPath: string,
  notePath: string,
  workspaceRoot: string,
): boolean {
  const base = target.rootRelative ? workspaceRoot : dirname(linkingPath);
  return noteKey(joinLinkPath(base, target.linkedPath)) === noteKey(notePath);
}

function rewriteMarkdownLinkTarget(
  match: MarkdownLinkMatch,
  newTarget: string,
): string {
  const targetStart = match.linkPart.length + 1;
  return (
    match.text.slice(0, targetStart) +
    newTarget +
    match.text.slice(targetStart + match.target.length)
  );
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
  workspaceRoot: string,
  plan: RenamePlan,
): void {
  for (const match of findMarkdownLinks(content)) {
    const target = parseMarkdownTarget(match.target);
    if (!target) continue;
    if (!markdownTargetResolvesTo(target, path, oldPath, workspaceRoot))
      continue;

    const linkedPath = target.rootRelative
      ? newPath.slice(workspaceRoot.length)
      : computeRelativePath(path, newPath);

    plan.markdownEdits!.push({
      path,
      from: match.index,
      to: match.index + match.text.length,
      oldText: match.text,
      newText: rewriteMarkdownLinkTarget(
        match,
        encodeLinkPath(linkedPath) + target.suffix,
      ),
      isImage: match.linkPart.startsWith("!"),
    });
  }
}

function pathSegments(dir: string): string[] {
  return dir === "" ? [] : dir.split("/");
}

function computeRelativePath(fromPath: string, toPath: string): string {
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
  workspaceRoot = "",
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

    planMarkdownLinks(
      freshContent,
      path,
      oldPath,
      newPath,
      workspaceRoot,
      plan,
    );
  }

  return plan;
}
