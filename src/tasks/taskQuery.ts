import { fileNameFromPath } from "../linking/store";
import type { TaskRecord } from "../markdown/tasks";

export type TaskHubStatus = "open" | "completed" | "all";
export type TaskHubGroupBy = "note" | "folder" | "none";
export type TaskHubSortBy = "note" | "text";

export interface TaskHubQuery {
  status: TaskHubStatus;
  pathPrefixes: string[];
  tags: string[];
  text: string;
  groupBy: TaskHubGroupBy;
  sortBy: TaskHubSortBy;
}

export const DEFAULT_TASK_HUB_QUERY: TaskHubQuery = {
  status: "open",
  pathPrefixes: [],
  tags: [],
  text: "",
  groupBy: "none",
  sortBy: "note",
};

export interface TaskEntry {
  path: string;
  noteTitle: string;
  task: TaskRecord;
}

export interface TaskGroup {
  key: string;
  label: string;
  entries: TaskEntry[];
}

function noteTitleFromPath(path: string): string {
  return fileNameFromPath(path).replace(/\.md$/i, "");
}

export function flattenTasks(
  tasksByPath: Map<string, TaskRecord[]>,
): TaskEntry[] {
  const entries: TaskEntry[] = [];
  for (const path of Array.from(tasksByPath.keys()).sort()) {
    const noteTitle = noteTitleFromPath(path);
    for (const task of tasksByPath.get(path) ?? []) {
      entries.push({ path, noteTitle, task });
    }
  }
  return entries;
}

function pathMatchesPrefix(path: string, prefix: string): boolean {
  const normalized = prefix.trim().replace(/\/+$/, "");
  if (normalized === "") return true;
  return path === normalized || path.startsWith(`${normalized}/`);
}

export function matchesTaskQuery(
  entry: TaskEntry,
  query: TaskHubQuery,
  tagsByPath: Map<string, string[]>,
): boolean {
  if (query.status === "open" && entry.task.checked) return false;
  if (query.status === "completed" && !entry.task.checked) return false;

  if (
    query.pathPrefixes.length > 0 &&
    !query.pathPrefixes.some((prefix) => pathMatchesPrefix(entry.path, prefix))
  ) {
    return false;
  }

  if (query.tags.length > 0) {
    const noteTags = new Set(
      (tagsByPath.get(entry.path) ?? []).map((tag) => tag.toLowerCase()),
    );
    if (!query.tags.every((tag) => noteTags.has(tag.toLowerCase())))
      return false;
  }

  const needle = query.text.trim().toLowerCase();
  if (needle !== "") {
    const haystack =
      `${entry.task.text} ${entry.noteTitle} ${entry.path}`.toLowerCase();
    if (!haystack.includes(needle)) return false;
  }

  return true;
}

export function sortTaskEntries(
  entries: TaskEntry[],
  sortBy: TaskHubSortBy,
): TaskEntry[] {
  if (sortBy === "note") return entries;
  return [...entries].sort((a, b) => {
    const byText = a.task.displayText
      .toLowerCase()
      .localeCompare(b.task.displayText.toLowerCase());
    if (byText !== 0) return byText;
    const byPath = a.path.localeCompare(b.path);
    if (byPath !== 0) return byPath;
    return a.task.sourceFrom - b.task.sourceFrom;
  });
}

function folderOfPath(path: string): string {
  const lastSlash = path.lastIndexOf("/");
  return lastSlash === -1 ? "" : path.slice(0, lastSlash);
}

export function groupTaskEntries(
  entries: TaskEntry[],
  groupBy: TaskHubGroupBy,
): TaskGroup[] {
  if (groupBy === "none") {
    return entries.length === 0 ? [] : [{ key: "", label: "", entries }];
  }

  const groups = new Map<string, TaskGroup>();
  for (const entry of entries) {
    const key = groupBy === "note" ? entry.path : folderOfPath(entry.path);
    if (!groups.has(key)) {
      const label =
        groupBy === "note"
          ? entry.noteTitle
          : key === ""
            ? "(Workspace root)"
            : key;
      groups.set(key, { key, label, entries: [] });
    }
    groups.get(key)!.entries.push(entry);
  }
  return Array.from(groups.values()).sort((a, b) => a.key.localeCompare(b.key));
}

export function queryTasks(
  tasksByPath: Map<string, TaskRecord[]>,
  tagsByPath: Map<string, string[]>,
  query: TaskHubQuery,
): TaskGroup[] {
  const all = flattenTasks(tasksByPath);
  const filtered = all.filter((entry) =>
    matchesTaskQuery(entry, query, tagsByPath),
  );
  const sorted = sortTaskEntries(filtered, query.sortBy);
  return groupTaskEntries(sorted, query.groupBy);
}

export function totalTaskCount(tasksByPath: Map<string, TaskRecord[]>): number {
  let count = 0;
  for (const tasks of tasksByPath.values()) count += tasks.length;
  return count;
}
