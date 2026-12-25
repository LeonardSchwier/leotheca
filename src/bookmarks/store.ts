import { effect, signal } from "@preact/signals";
import { isMissingFileError } from "../settings/globalConfig";
import { workspacePath } from "../settings/store";
import {
  readTextFile,
  updateFavoritesWidget,
  writeWorkspaceTextFile,
} from "../workspace/tauriBridge";
import { movedPath } from "../workspace/paths";
import { workspaceTransitions } from "../workspace/workspaceTransition";
import type { Bookmark } from "./types";

const EMPTY_BOOKMARKS: Bookmark[] = [];

function isValidBookmark(entry: unknown): entry is Bookmark {
  if (typeof entry !== "object" || entry === null) return false;
  const candidate = entry as Record<string, unknown>;
  if (typeof candidate.id !== "string" || candidate.id === "") return false;
  if (typeof candidate.label !== "string") return false;
  if (candidate.kind === "file") return typeof candidate.path === "string";
  if (candidate.kind === "search") return typeof candidate.query === "string";
  return false;
}

export function decodeBookmarks(raw: string): {
  bookmarks: Bookmark[];
  corrupt: boolean;
  unreadable: boolean;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { bookmarks: EMPTY_BOOKMARKS, corrupt: true, unreadable: true };
  }
  if (!Array.isArray(parsed)) {
    return { bookmarks: EMPTY_BOOKMARKS, corrupt: true, unreadable: true };
  }
  const kept = parsed.filter(isValidBookmark);
  return {
    bookmarks: kept,
    corrupt: kept.length !== parsed.length,
    unreadable: false,
  };
}

export const bookmarks = signal<Bookmark[]>(EMPTY_BOOKMARKS);

export const bookmarksCorrupted = signal(false);

const MAX_WIDGET_FAVORITES = 25;

effect(() => {
  const entries = bookmarks.value
    .filter(
      (bookmark): bookmark is Extract<Bookmark, { kind: "file" }> =>
        bookmark.kind === "file",
    )
    .slice(0, MAX_WIDGET_FAVORITES)
    .map((bookmark) => ({ label: bookmark.label, path: bookmark.path }));
  void updateFavoritesWidget(entries);
});

function bookmarksPath(rootPath: string): string {
  return `${rootPath}/.leotheca/bookmarks.json`;
}

let bookmarksWriteTail: Promise<void> = Promise.resolve();

let loadedRoot: string | null = null;

function saveBookmarks(throughCorrupted = false): Promise<void> {
  const root = workspacePath.value;
  if (!root) return Promise.resolve();
  const write = bookmarksWriteTail.then(() => {
    if (loadedRoot !== root) return;
    if (bookmarksCorrupted.value && !throughCorrupted) return;
    return writeWorkspaceTextFile(
      root,
      ".leotheca/bookmarks.json",
      JSON.stringify(bookmarks.value, null, 2),
    );
  });
  bookmarksWriteTail = write.then(
    () => undefined,
    () => undefined,
  );
  return write;
}

function movedBookmark<T>(entry: T, oldPath: string, newPath: string): T {
  if (!isValidBookmark(entry) || entry.kind !== "file") return entry;
  const path = movedPath(entry.path, oldPath, newPath);
  return path === null ? entry : { ...entry, path };
}

export function moveBookmarkPaths(
  root: string,
  oldPath: string,
  newPath: string,
): Promise<void> {
  const write = bookmarksWriteTail.then(async () => {
    let raw: string;
    try {
      raw = await readTextFile(bookmarksPath(root));
    } catch (error) {
      if (isMissingFileError(error)) return;
      throw error;
    }
    const stored: unknown = JSON.parse(raw);
    if (!Array.isArray(stored)) throw new Error("Bookmarks are not a list");
    const moved = stored.map((entry: unknown) =>
      movedBookmark(entry, oldPath, newPath),
    );
    if (moved.every((entry, index) => entry === stored[index])) return;
    await writeWorkspaceTextFile(
      root,
      ".leotheca/bookmarks.json",
      JSON.stringify(moved, null, 2),
    );
    if (loadedRoot === root) {
      bookmarks.value = bookmarks.value.map((bookmark) =>
        movedBookmark(bookmark, oldPath, newPath),
      );
    }
  });
  bookmarksWriteTail = write.then(
    () => undefined,
    () => undefined,
  );
  return write;
}

let loadSequence = 0;

export function resetBookmarks(): void {
  loadSequence += 1;
  loadedRoot = null;
  bookmarks.value = EMPTY_BOOKMARKS;
  bookmarksCorrupted.value = false;
}
workspaceTransitions.registerReset(resetBookmarks);

export async function loadBookmarks(rootPath: string): Promise<void> {
  const sequence = ++loadSequence;
  loadedRoot = null;
  bookmarks.value = EMPTY_BOOKMARKS;
  bookmarksCorrupted.value = false;
  let raw: string;
  try {
    raw = await readTextFile(bookmarksPath(rootPath));
  } catch (error) {
    if (sequence !== loadSequence) return;
    bookmarksCorrupted.value = !isMissingFileError(error);
    loadedRoot = rootPath;
    return;
  }
  if (sequence !== loadSequence) return;
  const decoded = decodeBookmarks(raw);
  bookmarks.value = decoded.bookmarks;
  bookmarksCorrupted.value = decoded.unreadable;
  loadedRoot = rootPath;
}

function listIsLoaded(): boolean {
  const root = workspacePath.value;
  return !root || loadedRoot === root;
}

async function loadCurrentWorkspace(): Promise<boolean> {
  const root = workspacePath.value;
  if (!root) return true;
  await loadBookmarks(root);
  return loadedRoot === root && workspacePath.value === root;
}

export async function repairBookmarksFile(): Promise<void> {
  if (!bookmarksCorrupted.value) return;
  const sequence = loadSequence;
  await saveBookmarks(true);
  if (sequence === loadSequence) bookmarksCorrupted.value = false;
}

function newId(): string {
  return crypto.randomUUID();
}

export async function addFileBookmark(
  path: string,
  label: string,
): Promise<void> {
  if (!listIsLoaded() && !(await loadCurrentWorkspace())) return;
  const next = {
    id: newId(),
    kind: "file" as const,
    path,
    label: label.trim(),
  };
  bookmarks.value = [...bookmarks.value, next];
  await saveBookmarks();
}

export async function addSearchBookmark(
  query: string,
  label: string,
): Promise<void> {
  if (!listIsLoaded() && !(await loadCurrentWorkspace())) return;
  const next = {
    id: newId(),
    kind: "search" as const,
    query,
    label: label.trim(),
  };
  bookmarks.value = [...bookmarks.value, next];
  await saveBookmarks();
}

export async function removeBookmark(id: string): Promise<void> {
  if (!listIsLoaded() && !(await loadCurrentWorkspace())) return;
  bookmarks.value = bookmarks.value.filter((bookmark) => bookmark.id !== id);
  await saveBookmarks();
}
