import { signal } from "@preact/signals";
import type { FsEntry } from "./types";
import { isImagePath, isTextFile } from "./types";
import {
  createWorkspaceDirNew,
  createWorkspaceTextFileNew,
  deleteWorkspacePathPermanent,
  findAllEntries,
  findAllFiles,
  isWorkspaceMutationError,
  listDir,
  readTextFile,
  readTextFilesBatch,
  renameWorkspacePathNoReplace,
  trashPath,
} from "./tauriBridge";
import {
  updateWorkspaceSettings,
  workspacePath,
  workspaceSession,
  workspaceSettings,
} from "../settings/store";
import type { SortOrder, SearchSortMode } from "../settings/workspaceSettings";
import { linkIndex } from "../linking/store";
import {
  FUZZY_NAME_MAX_RESULTS,
  fuzzyNameQuery,
  fuzzyNameScore,
  isExcludedDir,
  compareSearchResults,
  matchesSearchQuery,
  parseSearchQuery,
  queryNeedsContentForScoring,
  relevanceBonus,
  TYPO_MAX_RESULTS,
  hasTypoWord,
  typoNameMatches,
  typoQuery,
  scoreSearchResult,
} from "./searchQuery";
import { mapWithConcurrency } from "./concurrency";
import {
  updateRecentNotesWidget,
  type RecentNotesWidgetEntry,
} from "./capacitorBridgeImpl";
import { isAndroid } from "../lib/platform";

export const expandedDirs = signal<Set<string>>(new Set());
export const dirChildren = signal<Map<string, FsEntry[]>>(new Map());
export const selectedDir = signal<string | null>(null);
export const selectedPath = signal<string | null>(null);
export const searchQuery = signal("");
export const searchResults = signal<FsEntry[] | null>(null);
export const searchInProgress = signal(false);

let searchGeneration = 0;
interface SearchAuthority {
  generation: number;
  workspaceSession: number;
}

function beginSearchAuthority(): SearchAuthority {
  return {
    generation: ++searchGeneration,
    workspaceSession: workspaceSession.value,
  };
}

function isCurrentSearch(authority: SearchAuthority): boolean {
  return (
    authority.generation === searchGeneration &&
    authority.workspaceSession === workspaceSession.value
  );
}

function invalidateSearchAuthority(): void {
  searchGeneration++;
}

export const contextMenuTarget = signal<FsEntry | null>(null);
export const contextMenuPos = signal<{ x: number; y: number }>({ x: 0, y: 0 });

export function resetWorkspaceTree(): void {
  invalidateSearchAuthority();
  expandedDirs.value = new Set();
  dirChildren.value = new Map();
  selectedDir.value = null;
  selectedPath.value = null;
  searchQuery.value = "";
  searchResults.value = null;
  searchInProgress.value = false;
  closeContextMenu();
}

export function openContextMenu(entry: FsEntry, x: number, y: number) {
  contextMenuTarget.value = entry;
  contextMenuPos.value = { x, y };
}

export function closeContextMenu() {
  contextMenuTarget.value = null;
}

export function relativePath(rootPath: string, path: string): string {
  return path.startsWith(rootPath)
    ? path.slice(rootPath.length).replace(/^\//, "")
    : path;
}

export function dirname(path: string): string {
  const idx = path.lastIndexOf("/");
  return idx > 0 ? path.slice(0, idx) : path;
}

function requireWorkspacePath(): string {
  const root = workspacePath.value;
  if (!root) {
    throw new Error("No workspace is open.");
  }
  return root;
}

export function sortEntries(entries: FsEntry[]): FsEntry[] {
  const order = workspaceSettings.value.sortOrder;
  const dirs = entries.filter((e) => e.isDir);
  const files = entries.filter((e) => !e.isDir);
  if (order === "modified-desc") {
    const dirCmp = (a: FsEntry, b: FsEntry) =>
      a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    const fileCmp = (a: FsEntry, b: FsEntry) => {
      const am = a.mtime ?? 0;
      const bm = b.mtime ?? 0;
      if (bm !== am) return bm - am;
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    };
    return [...dirs.sort(dirCmp), ...files.sort(fileCmp)];
  }
  const cmp = (a: FsEntry, b: FsEntry) => {
    const c = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    return order === "name-asc" ? c : -c;
  };
  return [...dirs.sort(cmp), ...files.sort(cmp)];
}

const sortEntriesCache = new WeakMap<
  FsEntry[],
  { order: SortOrder; result: FsEntry[] }
>();

export function memoizedSortEntries(entries: FsEntry[]): FsEntry[] {
  const order = workspaceSettings.value.sortOrder;

  const cached = sortEntriesCache.get(entries);
  if (cached && cached.order === order) {
    return cached.result;
  }

  const result = sortEntries(entries);
  sortEntriesCache.set(entries, { order, result });

  return result;
}

export async function loadChildren(path: string): Promise<FsEntry[]> {
  const entries = await listDir(requireWorkspacePath(), path);
  dirChildren.value = new Map(dirChildren.value).set(path, entries);
  return entries;
}

export function toggleExpanded(path: string) {
  const next = new Set(expandedDirs.value);
  if (next.has(path)) next.delete(path);
  else next.add(path);
  expandedDirs.value = next;
}

function isPathOrUnder(candidate: string, path: string): boolean {
  return candidate === path || candidate.startsWith(`${path}/`);
}

function forgetPath(path: string) {
  const nextExpanded = new Set(expandedDirs.value);
  for (const p of nextExpanded) {
    if (isPathOrUnder(p, path)) nextExpanded.delete(p);
  }
  expandedDirs.value = nextExpanded;

  const nextChildren = new Map(dirChildren.value);
  for (const p of nextChildren.keys()) {
    if (isPathOrUnder(p, path)) nextChildren.delete(p);
  }
  dirChildren.value = nextChildren;

  if (selectedDir.value && isPathOrUnder(selectedDir.value, path)) {
    selectedDir.value = null;
  }
  if (selectedPath.value && isPathOrUnder(selectedPath.value, path)) {
    selectedPath.value = null;
  }
}

export function collapseAll() {
  expandedDirs.value = new Set();
}

export async function expandAll(rootPath: string) {
  const entries = await findAllEntries(rootPath);
  const nextExpanded = new Set<string>([rootPath]);
  const childrenByParent = new Map<string, FsEntry[]>([[rootPath, []]]);
  for (const entry of entries) {
    if (entry.isDir) {
      nextExpanded.add(entry.path);
      if (!childrenByParent.has(entry.path))
        childrenByParent.set(entry.path, []);
    }
    const parent = dirname(entry.path);
    const siblings = childrenByParent.get(parent);
    if (siblings) siblings.push(entry);
    else childrenByParent.set(parent, [entry]);
  }
  expandedDirs.value = nextExpanded;
  const nextChildren = new Map(dirChildren.value);
  for (const [path, children] of childrenByParent) {
    nextChildren.set(path, children);
  }
  dirChildren.value = nextChildren;
}

export async function expandFirstLevel(rootPath: string): Promise<void> {
  let entries: FsEntry[];
  try {
    entries = await loadChildren(rootPath);
  } catch (error) {
    console.warn(
      "Could not expand the first level",
      error instanceof Error ? error.name : "error",
    );
    return;
  }
  const dirs = entries.filter((entry) => entry.isDir);
  if (dirs.length === 0) return;
  expandedDirs.value = new Set(dirs.map((dir) => dir.path));
  await Promise.allSettled(dirs.map((dir) => loadChildren(dir.path)));
}

export async function revealPathInSidebar(
  rootPath: string,
  targetPath: string,
): Promise<void> {
  const prefix = `${rootPath}/`;
  if (targetPath === rootPath || !targetPath.startsWith(prefix)) return;

  const relative = targetPath.slice(prefix.length);
  const segments = relative.split("/");
  const dirSegments = segments.slice(0, -1);
  if (dirSegments.length === 0) return;

  let current = rootPath;
  for (const segment of dirSegments) {
    current = `${current}/${segment}`;
    if (!expandedDirs.value.has(current)) {
      expandedDirs.value = new Set(expandedDirs.value).add(current);
    }
    if (!dirChildren.value.has(current)) {
      await loadChildren(current);
    }
  }
}

export function toggleSortOrder() {
  const current = workspaceSettings.value.sortOrder;
  const next: SortOrder =
    current === "name-asc"
      ? "name-desc"
      : current === "name-desc"
        ? "modified-desc"
        : "name-asc";
  updateWorkspaceSettings({ sortOrder: next });
}

export function toggleSearchSortMode() {
  const current = workspaceSettings.value.searchSortMode;
  const next: SearchSortMode =
    current === "relevance"
      ? "name"
      : current === "name"
        ? "modified"
        : "relevance";
  updateWorkspaceSettings({ searchSortMode: next });
}

function initialNoteContent(): string {
  const now = new Date().toISOString();
  return `---\ncreated: ${now}\n---\n\n`;
}

function alreadyExistsMessage(name: string): Error {
  return new Error(`"${name}" already exists in this folder.`);
}

function rethrowCreateCollision(error: unknown, name: string): never {
  if (isWorkspaceMutationError(error, "already_exists")) {
    throw alreadyExistsMessage(name);
  }
  throw error;
}

function assertValidEntryName(name: string): void {
  if (name.includes("/") || name.includes("\\")) {
    throw new Error(`"${name}" may not contain "/" or "\\".`);
  }
}

export async function createNote(
  dirPath: string,
  fileName: string,
): Promise<string> {
  assertValidEntryName(fileName);
  const name = fileName.endsWith(".md") ? fileName : `${fileName}.md`;
  const root = requireWorkspacePath();
  const existing = await listDir(root, dirPath);
  if (existing.some((e) => e.name === name)) {
    throw alreadyExistsMessage(name);
  }
  const path = `${dirPath}/${name}`;
  try {
    await createWorkspaceTextFileNew(
      root,
      relativePath(root, path),
      initialNoteContent(),
    );
  } catch (error) {
    rethrowCreateCollision(error, name);
  }
  await loadChildren(dirPath);
  await syncRecentNotesWidget(root);
  return path;
}

function uniqueNoteName(existingNames: Set<string>, baseName: string): string {
  let name = `${baseName}.md`;
  let n = 2;
  while (existingNames.has(name)) {
    name = `${baseName} ${n}.md`;
    n++;
  }
  return name;
}

function uniqueCanvasName(existingNames: Set<string>): string {
  let name = "Untitled canvas.canvas";
  let n = 2;
  while (existingNames.has(name)) name = `Untitled canvas ${n++}.canvas`;
  return name;
}

function uniqueInkName(existingNames: Set<string>): string {
  let name = "Untitled drawing.ink";
  let n = 2;
  while (existingNames.has(name)) name = `Untitled drawing ${n++}.ink`;
  return name;
}

async function createAutoNamedTextFile(
  root: string,
  dirPath: string,
  existingNames: Set<string>,
  nextName: (names: Set<string>) => string,
  contents: string,
): Promise<{ path: string; name: string }> {
  for (;;) {
    const name = nextName(existingNames);
    const path = `${dirPath}/${name}`;
    try {
      await createWorkspaceTextFileNew(
        root,
        relativePath(root, path),
        contents,
      );
      return { path, name };
    } catch (error) {
      if (!isWorkspaceMutationError(error, "already_exists")) throw error;
      existingNames.add(name);
    }
  }
}

async function refreshAfterCreate(dirPath: string): Promise<void> {
  try {
    await loadChildren(dirPath);
  } catch (e) {
    console.warn("[refreshAfterCreate] tree refresh failed:", e);
  }
}

export async function createCanvasQuick(
  dirPath: string,
): Promise<{ path: string; name: string }> {
  const root = requireWorkspacePath();
  const existing = await listDir(root, dirPath);
  const existingNames = new Set(existing.map((e) => e.name));
  const created = await createAutoNamedTextFile(
    root,
    dirPath,
    existingNames,
    uniqueCanvasName,
    JSON.stringify({ nodes: [], edges: [] }, null, 2),
  );
  await refreshAfterCreate(dirPath);
  return created;
}

export async function createInkQuick(
  dirPath: string,
): Promise<{ path: string; name: string }> {
  const root = requireWorkspacePath();
  const existing = await listDir(root, dirPath);
  const existingNames = new Set(existing.map((e) => e.name));
  const created = await createAutoNamedTextFile(
    root,
    dirPath,
    existingNames,
    uniqueInkName,
    JSON.stringify(
      {
        version: 1,
        strokes: [],
        viewport: { x: 0, y: 0, zoom: 1 },
      },
      null,
      2,
    ),
  );
  await refreshAfterCreate(dirPath);
  return created;
}

export async function createNoteQuick(
  dirPath: string,
  content: string = initialNoteContent(),
): Promise<{ path: string; name: string }> {
  const root = requireWorkspacePath();
  const existing = await listDir(root, dirPath);
  const existingNames = new Set(existing.map((e) => e.name));
  const created = await createAutoNamedTextFile(
    root,
    dirPath,
    existingNames,
    (names) => uniqueNoteName(names, "Untitled"),
    content,
  );
  await refreshAfterCreate(dirPath);
  await syncRecentNotesWidget(root);
  return created;
}

export interface NoteTemplate {
  name: string;
  path: string;
}

function stripMdExtension(name: string): string {
  return name.toLowerCase().endsWith(".md") ? name.slice(0, -3) : name;
}

export async function listTemplates(
  workspacePath: string,
): Promise<NoteTemplate[]> {
  const dir = `${workspacePath}/${workspaceSettings.value.templatesFolder}`;
  try {
    const entries = await listDir(workspacePath, dir);
    return entries
      .filter((e) => !e.isDir && e.name.toLowerCase().endsWith(".md"))
      .map((e) => ({ name: e.name, path: e.path }))
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  } catch {
    return [];
  }
}

export async function createNoteFromTemplate(
  dirPath: string,
  template: NoteTemplate,
): Promise<{ path: string; name: string }> {
  const root = requireWorkspacePath();
  const existing = await listDir(root, dirPath);
  const existingNames = new Set(existing.map((e) => e.name));
  const content = await readTextFile(template.path);
  const created = await createAutoNamedTextFile(
    root,
    dirPath,
    existingNames,
    (names) => uniqueNoteName(names, stripMdExtension(template.name)),
    content,
  );
  await loadChildren(dirPath);
  return created;
}

export async function createFolder(
  dirPath: string,
  folderName: string,
): Promise<string> {
  assertValidEntryName(folderName);
  const root = requireWorkspacePath();
  const existing = await listDir(root, dirPath);
  if (existing.some((e) => e.name === folderName)) {
    throw alreadyExistsMessage(folderName);
  }
  const path = `${dirPath}/${folderName}`;
  try {
    await createWorkspaceDirNew(root, relativePath(root, path));
  } catch (error) {
    rethrowCreateCollision(error, folderName);
  }
  await loadChildren(dirPath);
  return path;
}

const SEARCH_BATCH_MAX_BYTES = 8 * 1024 * 1024;

const MAX_SEARCHABLE_FILE_BYTES = 50 * 1024 * 1024;

const CONSERVATIVE_UNKNOWN_SIZE = 4 * 1024 * 1024;

function createBatchedContentReader(isCurrent: () => boolean) {
  let pending = new Map<string, Array<(content: string | null) => void>>();
  let pendingBytes = 0;
  let flushScheduled = false;

  function scheduleFlush() {
    if (flushScheduled) return;
    flushScheduled = true;
    queueMicrotask(flush);
  }

  async function flush() {
    flushScheduled = false;
    const batch = pending;
    pending = new Map();
    pendingBytes = 0;
    const paths = Array.from(batch.keys());
    if (paths.length === 0) return;
    if (!isCurrent()) {
      paths.forEach((path) => {
        for (const resolve of batch.get(path) ?? []) resolve(null);
      });
      return;
    }
    let contents: (string | null)[];
    try {
      contents = await readTextFilesBatch(paths);
    } catch {
      contents = paths.map(() => null);
    }
    const stillCurrent = isCurrent();
    paths.forEach((path, i) => {
      const content = stillCurrent ? (contents[i] ?? null) : null;
      for (const resolve of batch.get(path) ?? []) resolve(content);
    });
  }

  return function readOne(path: string, size: number): Promise<string | null> {
    return new Promise((resolve) => {
      if (!isCurrent()) {
        resolve(null);
        return;
      }
      if (pendingBytes > 0 && pendingBytes + size >= SEARCH_BATCH_MAX_BYTES) {
        flush();
        pendingBytes = 0;
      }
      if (!pending.has(path)) pending.set(path, []);
      pending.get(path)!.push(resolve);
      pendingBytes += size;
      scheduleFlush();
    });
  };
}

const SEARCH_CONTENT_READ_CONCURRENCY = 40;

export async function runSearch(rootPath: string, query: string) {
  const authority = beginSearchAuthority();
  const isCurrent = () => isCurrentSearch(authority);
  searchQuery.value = query;
  const parsed = parseSearchQuery(query);
  if (parsed.length === 0) {
    if (isCurrent()) {
      searchResults.value = null;
      searchInProgress.value = false;
    }
    return;
  }
  searchInProgress.value = true;
  try {
    const entries = await findAllFiles(rootPath);
    if (!isCurrent()) return;
    const readContent = createBatchedContentReader(isCurrent);
    const searchSortMode = workspaceSettings.value.searchSortMode;
    const scoredResults: { entry: FsEntry; score: number }[] = [];
    const fuzzyValue = fuzzyNameQuery(parsed);
    const fuzzyCandidates: { entry: FsEntry; score: number }[] = [];
    const typoValue = typoQuery(parsed, query);
    const typoCandidates: { entry: FsEntry; score: number }[] = [];
    await mapWithConcurrency(
      entries,
      SEARCH_CONTENT_READ_CONCURRENCY,
      async (entry) => {
        if (!isCurrent()) return;
        let contentPromise: Promise<string | null> | null = null;
        const fileIsReadableForContent =
          !isImagePath(entry.path) &&
          isTextFile(entry.path, entry.isDir) &&
          (entry.size ?? CONSERVATIVE_UNKNOWN_SIZE) <=
            MAX_SEARCHABLE_FILE_BYTES;
        const fileByteSize = entry.size ?? CONSERVATIVE_UNKNOWN_SIZE;
        const getContentLower = () => {
          if (!isCurrent()) return Promise.resolve(null);
          if (!contentPromise) {
            contentPromise = fileIsReadableForContent
              ? readContent(entry.path, fileByteSize).then((content) =>
                  isCurrent() ? (content?.toLowerCase() ?? null) : null,
                )
              : Promise.resolve(null);
          }
          return contentPromise;
        };
        if (
          isExcludedDir(
            parsed,
            relativePath(rootPath, entry.path).toLowerCase(),
            entry.name.toLowerCase(),
          )
        ) {
          return;
        }
        const nameLower = entry.name.toLowerCase();
        const pathLower = relativePath(rootPath, entry.path).toLowerCase();
        const tagsLower = linkIndex.value.tagsByPath.get(entry.path) ?? [];
        const matched = await matchesSearchQuery(parsed, {
          nameLower,
          pathLower,
          tagsLower,
          getContentLower,
        });
        if (!matched && fuzzyValue !== null && isCurrent()) {
          const fuzzy = fuzzyNameScore(fuzzyValue, nameLower);
          if (fuzzy >= 0) {
            fuzzyCandidates.push({ entry, score: fuzzy });
          } else if (typoValue !== null) {
            if (typoNameMatches(typoValue, nameLower)) {
              typoCandidates.push({ entry, score: 2 });
            } else {
              const contentLower = await getContentLower();
              if (
                contentLower !== null &&
                hasTypoWord(typoValue, contentLower)
              ) {
                typoCandidates.push({ entry, score: 1 });
              }
            }
          }
        }
        if (!matched || !isCurrent()) return;
        if (searchSortMode === "relevance") {
          const contentLower = queryNeedsContentForScoring(parsed, nameLower)
            ? await getContentLower()
            : null;
          scoredResults.push({
            entry,
            score:
              scoreSearchResult(
                parsed,
                nameLower,
                pathLower,
                tagsLower,
                contentLower,
                entry.mtime,
              ) + relevanceBonus(parsed, nameLower, contentLower),
          });
        } else {
          scoredResults.push({ entry, score: 0 });
        }
      },
    );
    if (!isCurrent()) return;
    if (searchSortMode === "relevance") {
      scoredResults.sort((a, b) =>
        compareSearchResults(
          { ...a.entry, score: a.score },
          { ...b.entry, score: b.score },
        ),
      );
    } else if (searchSortMode === "name") {
      scoredResults.sort((a, b) =>
        a.entry.name.localeCompare(b.entry.name, undefined, {
          sensitivity: "base",
          numeric: true,
          caseFirst: "lower",
        }),
      );
    } else {
      scoredResults.sort((a, b) => {
        const cmp = (b.entry.mtime ?? 0) - (a.entry.mtime ?? 0);
        if (cmp !== 0) return cmp;
        return a.entry.name.localeCompare(b.entry.name, undefined, {
          sensitivity: "base",
          numeric: true,
          caseFirst: "lower",
        });
      });
    }
    const fuzzyResults = fuzzyCandidates
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.entry.name.localeCompare(b.entry.name, undefined, {
            sensitivity: "base",
            numeric: true,
            caseFirst: "lower",
          }) ||
          (a.entry.path < b.entry.path ? -1 : 1),
      )
      .slice(0, FUZZY_NAME_MAX_RESULTS);
    const typoResults = typoCandidates
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.entry.name.localeCompare(b.entry.name, undefined, {
            sensitivity: "base",
            numeric: true,
            caseFirst: "lower",
          }) ||
          (a.entry.path < b.entry.path ? -1 : 1),
      )
      .slice(0, TYPO_MAX_RESULTS);
    searchResults.value = [
      ...scoredResults,
      ...fuzzyResults,
      ...typoResults,
    ].map((r) => r.entry);
  } catch (error) {
    console.warn(
      "Workspace search failed",
      error instanceof Error ? error.name : "error",
    );
    if (isCurrent()) searchResults.value = null;
  } finally {
    if (isCurrent()) searchInProgress.value = false;
  }
}

export function clearSearch() {
  invalidateSearchAuthority();
  searchQuery.value = "";
  searchResults.value = null;
  searchInProgress.value = false;
}

export async function renameEntry(
  oldPath: string,
  newName: string,
): Promise<string> {
  assertValidEntryName(newName);
  const parent = dirname(oldPath);
  const root = requireWorkspacePath();
  const siblings = await listDir(root, parent);
  if (siblings.some((e) => e.name === newName)) {
    throw alreadyExistsMessage(newName);
  }
  const newPath = `${parent}/${newName}`;
  try {
    await renameWorkspacePathNoReplace(
      root,
      relativePath(root, oldPath),
      relativePath(root, newPath),
    );
  } catch (error) {
    rethrowCreateCollision(error, newName);
  }
  forgetPath(oldPath);
  await loadChildren(parent);
  await syncRecentNotesWidget(root);
  return newPath;
}

export async function deleteEntry(
  rootPath: string,
  path: string,
): Promise<void> {
  if (workspaceSettings.value.deleteBehavior === "permanent") {
    await deleteWorkspacePathPermanent(rootPath, relativePath(rootPath, path));
  } else {
    await trashPath(rootPath, path);
  }
  forgetPath(path);
  await loadChildren(dirname(path));
  await syncRecentNotesWidget(rootPath);
}

export const RECENT_NOTES_WIDGET_MAX = 10;

export function selectRecentNotes(
  files: FsEntry[],
  rootPath?: string,
): RecentNotesWidgetEntry[] {
  return files
    .filter((f) => !f.isDir && f.name.toLowerCase().endsWith(".md"))
    .sort((a, b) => (b.mtime ?? 0) - (a.mtime ?? 0))
    .slice(0, RECENT_NOTES_WIDGET_MAX)
    .map<RecentNotesWidgetEntry>((f) => {
      const label = rootPath
        ? relativePath(rootPath, f.path).replace(/\.md$/i, "")
        : f.name.replace(/\.md$/i, "");
      return { label, path: f.path, mtime: f.mtime, size: f.size };
    });
}

const RECENT_NOTES_WIDGET_SYNC_DEBOUNCE_MS = 300;

let recentNotesSyncTimer: ReturnType<typeof setTimeout> | null = null;
let pendingRecentNotesSync: {
  rootPath: string;
  resolvers: Array<() => void>;
} | null = null;

export function _resetRecentNotesSyncForTest(): void {
  pendingRecentNotesSync = null;
  if (recentNotesSyncTimer !== null) {
    clearTimeout(recentNotesSyncTimer);
    recentNotesSyncTimer = null;
  }
}

export function syncRecentNotesWidget(rootPath: string): Promise<void> {
  if (!isAndroid()) return Promise.resolve();

  if (pendingRecentNotesSync) {
    return new Promise<void>((resolve) => {
      pendingRecentNotesSync!.resolvers.push(resolve);
    });
  }

  return new Promise<void>((resolve) => {
    pendingRecentNotesSync = { rootPath, resolvers: [resolve] };
    recentNotesSyncTimer = setTimeout(async () => {
      recentNotesSyncTimer = null;
      const pending = pendingRecentNotesSync;
      pendingRecentNotesSync = null;
      if (!pending) return;
      try {
        const files = await findAllFiles(pending.rootPath);
        await updateRecentNotesWidget(
          selectRecentNotes(files, pending.rootPath),
        );
      } catch (e) {
        console.error("[syncRecentNotesWidget] error:", e);
      } finally {
        for (const r of pending.resolvers) r();
      }
    }, RECENT_NOTES_WIDGET_SYNC_DEBOUNCE_MS);
  });
}
