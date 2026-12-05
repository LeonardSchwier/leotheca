import { readTextFile, writeTextFile } from "../workspace/tauriBridge";
import { scanTasks, type TaskRecord } from "../markdown/tasks";
import { openTabs, updateTabContent } from "../workspace/store";
import { linkIndex } from "../linking/store";
import { workspaceSession } from "../settings/store";
import type { SaveCoordinator } from "../workspace/saveCoordinator";

export type ToggleTaskResult =
  { status: "ok" } | { status: "stale" } | { status: "error"; message: string };

export interface ToggleTaskDeps {
  save: SaveCoordinator;
}

function tasksMatch(a: TaskRecord, b: TaskRecord): boolean {
  return (
    a.sourceFrom === b.sourceFrom &&
    a.sourceTo === b.sourceTo &&
    a.markerFrom === b.markerFrom &&
    a.markerTo === b.markerTo &&
    a.marker === b.marker &&
    a.text === b.text &&
    a.indentationColumns === b.indentationColumns
  );
}

function findMatchingTask(
  content: string,
  expected: TaskRecord,
): TaskRecord | null {
  return scanTasks(content).find((task) => tasksMatch(task, expected)) ?? null;
}

function flipMarker(content: string, task: TaskRecord): string {
  const next = task.checked ? " " : "x";
  return (
    content.slice(0, task.markerFrom) + next + content.slice(task.markerTo)
  );
}

export function replaceIndexedTasks(path: string, content: string): void {
  const tasksByPath = new Map(linkIndex.value.tasksByPath);
  const tasks = scanTasks(content);
  if (tasks.length === 0) tasksByPath.delete(path);
  else tasksByPath.set(path, tasks);
  linkIndex.value = { ...linkIndex.value, tasksByPath };
}

const closedFileQueues = new Map<string, Promise<void>>();

function enqueueClosedFileWrite<T>(
  path: string,
  run: () => Promise<T>,
): Promise<T> {
  const previous = closedFileQueues.get(path) ?? Promise.resolve();
  const settled = previous.then(run, run);
  closedFileQueues.set(
    path,
    settled.then(
      () => undefined,
      () => undefined,
    ),
  );
  return settled;
}

export async function toggleTaskCompletion(
  path: string,
  task: TaskRecord,
  deps: ToggleTaskDeps,
): Promise<ToggleTaskResult> {
  const sessionAtStart = workspaceSession.value;
  const openTab = openTabs.value.find((tab) => tab.path === path);

  if (openTab) {
    const matched = findMatchingTask(openTab.content, task);
    if (!matched) return { status: "stale" };

    const newContent = flipMarker(openTab.content, matched);
    updateTabContent(path, newContent);
    deps.save.change(sessionAtStart, path, newContent);
    await deps.save.flush(sessionAtStart, path);

    const error = deps.save.getError(sessionAtStart, path);
    if (error) return { status: "error", message: error };
    if (workspaceSession.value !== sessionAtStart) return { status: "stale" };
    replaceIndexedTasks(path, newContent);
    return { status: "ok" };
  }

  return enqueueClosedFileWrite(path, async () => {
    let diskContent: string;
    try {
      diskContent = await readTextFile(path);
    } catch (error) {
      return {
        status: "error",
        message: error instanceof Error ? error.message : String(error),
      };
    }
    if (workspaceSession.value !== sessionAtStart) return { status: "stale" };

    const matched = findMatchingTask(diskContent, task);
    if (!matched) return { status: "stale" };

    const newContent = flipMarker(diskContent, matched);
    try {
      await writeTextFile(path, newContent);
    } catch (error) {
      return {
        status: "error",
        message: error instanceof Error ? error.message : String(error),
      };
    }
    if (workspaceSession.value !== sessionAtStart) return { status: "stale" };
    replaceIndexedTasks(path, newContent);
    return { status: "ok" };
  });
}
