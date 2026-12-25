import type { LinkIndex } from "../linking/store";
import { resolveWikiLinkTarget } from "../linking/wikiResolver";
import {
  parseWikiLinks,
  serializeWikiLink,
  type WikiLinkRecord,
} from "../linking/wikiSyntax";
import {
  encodeLinkPath,
  findMarkdownLinks,
  joinLinkPath,
  parseMarkdownTarget,
  type MarkdownLinkMatch,
} from "../linking/markdownLinks";
import { movedPath } from "../workspace/paths";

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

interface Move {
  oldPath: string;
  newPath: string;
  isFolder: boolean;
}

interface PlanContext {
  move: Move;
  index: LinkIndex;
  workspaceRoot: string;
}

interface LinkingNote {
  path: string;
  movedTo: string;
}

function isNote(path: string): boolean {
  return /\.md$/i.test(path);
}

function noteKey(path: string): string {
  return path.replace(/\.md$/i, "").toLocaleLowerCase();
}

function isIndexedNote(path: string, index: LinkIndex): boolean {
  const known = index.pathsByNoteName.get(
    noteBasename(path).toLocaleLowerCase(),
  );
  return !!known && (known.includes(path) || known.includes(`${path}.md`));
}

function movedTarget(resolved: string, context: PlanContext): string | null {
  const { oldPath, newPath, isFolder } = context.move;
  if (!isFolder) {
    const isTarget = isNote(oldPath)
      ? noteKey(resolved) === noteKey(oldPath)
      : resolved === oldPath;
    return isTarget ? newPath : null;
  }
  const exact = movedPath(resolved, oldPath, newPath);
  if (exact !== null || isIndexedNote(resolved, context.index)) return exact;
  const lower = resolved.toLocaleLowerCase();
  const folder = oldPath.toLocaleLowerCase();
  return lower === folder || lower.startsWith(`${folder}/`)
    ? newPath + resolved.slice(oldPath.length)
    : null;
}

function markdownReplacement(
  target: string,
  note: LinkingNote,
  context: PlanContext,
): string | null {
  const parsed = parseMarkdownTarget(target);
  if (!parsed) return null;
  const { linkedPath, rootRelative, suffix } = parsed;
  const { workspaceRoot } = context;
  const base = rootRelative ? workspaceRoot : dirname(note.path);
  const resolved = joinLinkPath(base, linkedPath);
  const destination = movedTarget(resolved, context) ?? resolved;
  const movedBase = rootRelative ? workspaceRoot : dirname(note.movedTo);
  if (joinLinkPath(movedBase, linkedPath) === destination) return null;

  const rewritten = rootRelative
    ? destination.slice(workspaceRoot.length)
    : computeRelativePath(note.movedTo, destination);
  const slash = linkedPath.endsWith("/") ? "/" : "";
  return encodeLinkPath(rewritten + slash) + suffix;
}

function wikiPathReplacement(
  record: WikiLinkRecord,
  note: LinkingNote,
  context: PlanContext,
): string | null {
  const target = record.noteTarget.trim();
  if (
    record.parseStatus !== "valid" ||
    !target.includes("/") ||
    resolveWikiLinkTarget(record, {}).notePath
  )
    return null;
  const { workspaceRoot } = context;
  const noteRelative = target.startsWith("./") || target.startsWith("../");
  const base = noteRelative ? dirname(note.path) : workspaceRoot;
  const resolved = joinLinkPath(base, target);
  const destination = movedTarget(resolved, context) ?? resolved;
  const movedBase = noteRelative ? dirname(note.movedTo) : workspaceRoot;
  if (joinLinkPath(movedBase, target) === destination) return null;

  const fromRoot = destination.slice(workspaceRoot.length).replace(/^\//, "");
  const rewritten = noteRelative
    ? computeRelativePath(note.movedTo, destination)
    : `${target.startsWith("/") ? "/" : ""}${fromRoot}`;
  return /\.md$/i.test(target) ? rewritten : rewritten.replace(/\.md$/i, "");
}

function wikiLinkText(record: WikiLinkRecord, noteTarget: string): string {
  const link = serializeWikiLink({
    noteTarget,
    fragment: record.fragment,
    label: record.label,
  });
  return record.kind === "embed" ? `!${link}` : link;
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

async function planRename(
  move: Move,
  index: LinkIndex,
  readNote: (path: string) => Promise<string>,
  workspaceRoot: string,
): Promise<RenamePlan> {
  const { oldPath, newPath, isFolder } = move;
  const plan: RenamePlan = {
    oldPath,
    newPath,
    edits: [],
    blocked: [],
    markdownEdits: [],
    markdownBlocked: [],
  };
  if (oldPath === newPath) return plan;

  const context: PlanContext = { move, index, workspaceRoot };
  const oldBasenameKey = noteBasename(oldPath).toLocaleLowerCase();
  const newBasename = noteBasename(newPath);
  const ambiguousAfterRename = wouldBeAmbiguousAfterRename(
    oldPath,
    newBasename.toLocaleLowerCase(),
    index,
  );
  const namesRenamedNote = (record: WikiLinkRecord) =>
    !isFolder &&
    isNote(oldPath) &&
    record.noteTarget.trim().toLocaleLowerCase() === oldBasenameKey;

  const candidates = new Set([
    ...(index.wikiLinksByPath?.keys() ?? []),
    ...(index.markdownTargetsByPath?.keys() ?? []),
  ]);
  for (const path of candidates) {
    if (!isFolder && path === oldPath) continue;
    const note = {
      path,
      movedTo: movedPath(path, oldPath, newPath) ?? path,
    };
    const mightReference =
      (index.wikiLinksByPath?.get(path) ?? []).some(
        (record) =>
          namesRenamedNote(record) ||
          wikiPathReplacement(record, note, context) !== null,
      ) ||
      (index.markdownTargetsByPath?.get(path) ?? []).some(
        (target) => markdownReplacement(target, note, context) !== null,
      );
    if (!mightReference) continue;

    let freshContent: string;
    try {
      freshContent = await readNote(path);
    } catch {
      continue;
    }

    for (const record of parseWikiLinks(freshContent)) {
      const from = record.sourceFrom;
      const to = record.sourceTo;
      const oldText = freshContent.slice(from, to);
      let noteTarget = wikiPathReplacement(record, note, context);

      if (noteTarget === null) {
        if (!namesRenamedNote(record)) continue;
        const resolved = resolveWikiLinkTarget(record, {
          currentNotePath: path,
        });
        if (resolved.notePath !== oldPath) continue;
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
        noteTarget = newBasename;
      }

      const newText = wikiLinkText(record, noteTarget);
      plan.edits.push({ path, from, to, oldText, newText });
    }

    for (const match of findMarkdownLinks(freshContent)) {
      const newTarget = markdownReplacement(match.target, note, context);
      if (newTarget === null) continue;
      plan.markdownEdits!.push({
        path,
        from: match.index,
        to: match.index + match.text.length,
        oldText: match.text,
        newText: rewriteMarkdownLinkTarget(match, newTarget),
        isImage: match.linkPart.startsWith("!"),
      });
    }
  }

  return plan;
}

export function planNoteRename(
  oldPath: string,
  newPath: string,
  index: LinkIndex,
  readNote: (path: string) => Promise<string>,
  workspaceRoot = "",
): Promise<RenamePlan> {
  const move = { oldPath, newPath, isFolder: false };
  return planRename(move, index, readNote, workspaceRoot);
}

export function planFolderRename(
  oldPath: string,
  newPath: string,
  index: LinkIndex,
  readNote: (path: string) => Promise<string>,
  workspaceRoot = "",
): Promise<RenamePlan> {
  const move = { oldPath, newPath, isFolder: true };
  return planRename(move, index, readNote, workspaceRoot);
}
