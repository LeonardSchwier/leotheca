import { signal } from "@preact/signals";
import type { RenamePlan } from "./renamePlan";
import type { MetadataMigrationPlan } from "./metadataMigrator";
import { createMetadataMigrationPlan } from "./metadataMigrator";
import type { EditorLayoutState } from "../workspace/types";
import type { Bookmark } from "../bookmarks/types";
import type { WorkspaceSettings } from "../settings/workspaceSettings";
import { DEFAULT_WORKSPACE_SETTINGS } from "../settings/workspaceSettings";

export interface RenameJournalEntry {
  operationId: string;
  startedAt: number;
  oldPath: string;
  newPath: string;
  originalWikilinks: {
    path: string;
    from: number;
    to: number;
    oldText: string;
    newText: string;
  }[];
  originalMetadata: {
    editorLayout: EditorLayoutState;
    bookmarks: Bookmark[];
    workspaceSettings: WorkspaceSettings;
  };
  step: RenameExecutionStep;
  completed: boolean;
  error?: string;
}

export type RenameExecutionStep =
  | "preflight"
  | "mutation_lock_acquired"
  | "metadata_migration_started"
  | "metadata_migration_completed"
  | "wikilink_updates_started"
  | "wikilink_updates_completed"
  | "file_rename_started"
  | "file_rename_completed"
  | "finalization_started"
  | "completed"
  | "rollback_started"
  | "rollback_completed"
  | "failed";

const renameJournal: RenameJournalEntry[] = [];

let currentOperationId: string | null = null;

export const renameMutationLock = signal<boolean>(false);

function generateOperationId(): string {
  return `rename-op-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
}

export function acquireMutationLock(): boolean {
  if (renameMutationLock.value) {
    return false;
  }
  renameMutationLock.value = true;
  return true;
}

export function releaseMutationLock(): void {
  renameMutationLock.value = false;
}

export function startRenameOperation(
  oldPath: string,
  newPath: string,
): RenameJournalEntry {
  const operationId = generateOperationId();
  currentOperationId = operationId;

  const entry: RenameJournalEntry = {
    operationId,
    startedAt: Date.now(),
    oldPath,
    newPath,
    originalWikilinks: [],
    originalMetadata: {
      editorLayout: createBasicEditorLayout(),
      bookmarks: [],
      workspaceSettings: createBasicWorkspaceSettings(),
    },
    step: "preflight",
    completed: false,
  };

  renameJournal.push(entry);
  return entry;
}

function createBasicEditorLayout(
  tabPaths: string[] = [],
  activePath: string | null = null,
): EditorLayoutState {
  return {
    activeGroupId: "primary",
    splitEnabled: false,
    preferredRatio: 0.5,
    compactVisibleGroupId: "primary",
    groups: {
      primary: {
        id: "primary",
        tabPaths,
        pinnedPaths: [],
        activePath,
        viewMode: "source",
      },
    },
  };
}

function createBasicWorkspaceSettings(): WorkspaceSettings {
  return { ...DEFAULT_WORKSPACE_SETTINGS, version: 1 };
}

function updateOperationStep(step: RenameExecutionStep): void {
  if (!currentOperationId) return;

  const entry = renameJournal.find((e) => e.operationId === currentOperationId);
  if (entry) {
    entry.step = step;
  }
}

function setOperationError(error: string): void {
  if (!currentOperationId) return;

  const entry = renameJournal.find((e) => e.operationId === currentOperationId);
  if (entry) {
    entry.error = error;
    entry.step = "failed";
  }
}

function completeOperation(): void {
  if (!currentOperationId) return;

  const entry = renameJournal.find((e) => e.operationId === currentOperationId);
  if (entry) {
    entry.completed = true;
    entry.step = "completed";
  }

  currentOperationId = null;
  releaseMutationLock();
}

function failOperation(error: string): void {
  if (!currentOperationId) return;

  setOperationError(error);
  currentOperationId = null;
  releaseMutationLock();
}

export function getCurrentOperation(): RenameJournalEntry | null {
  if (!currentOperationId) return null;
  return (
    renameJournal.find((e) => e.operationId === currentOperationId) || null
  );
}

export function getRenameJournal(): RenameJournalEntry[] {
  return [...renameJournal];
}

export function clearCompletedOperations(): void {
  const incompleteIndex = renameJournal.findIndex((e) => !e.completed);
  if (incompleteIndex > 0) {
    renameJournal.splice(0, incompleteIndex);
  }
}

export function resetRenameExecutor(): void {
  renameJournal.length = 0;
  currentOperationId = null;
  releaseMutationLock();
}

interface RangeReplacement {
  path: string;
  from: number;
  length: number;
  text: string;
  verify?: string;
}

interface NoteReadWrite {
  readNote: (path: string) => Promise<string>;
  writeNote: (path: string, content: string) => Promise<void>;
}

async function applyRangeReplacementsGroupedByPath(
  replacements: RangeReplacement[],
  io: NoteReadWrite,
  onError?: {
    continueOnError: true;
    log: (path: string, error: unknown) => void;
  },
): Promise<void> {
  const byPath = new Map<string, RangeReplacement[]>();
  for (const replacement of replacements) {
    const existing = byPath.get(replacement.path);
    if (existing) existing.push(replacement);
    else byPath.set(replacement.path, [replacement]);
  }

  for (const [path, pathReplacements] of byPath) {
    try {
      let content = await io.readNote(path);
      const orderedRightToLeft = [...pathReplacements].sort(
        (a, b) => b.from - a.from,
      );
      let changed = false;
      for (const replacement of orderedRightToLeft) {
        const spanEnd = replacement.from + replacement.length;
        if (
          replacement.verify !== undefined &&
          content.slice(replacement.from, spanEnd) !== replacement.verify
        ) {
          continue;
        }
        content =
          content.slice(0, replacement.from) +
          replacement.text +
          content.slice(spanEnd);
        changed = true;
      }
      if (changed) await io.writeNote(path, content);
    } catch (error) {
      if (!onError) throw error;
      onError.log(path, error);
    }
  }
}

function computeRollbackReplacements(
  wikilinks: { path: string; from: number; oldText: string; newText: string }[],
): (RangeReplacement & { verify: string })[] {
  const byPath = new Map<
    string,
    { path: string; from: number; oldText: string; newText: string }[]
  >();
  for (const wikilink of wikilinks) {
    const existing = byPath.get(wikilink.path);
    if (existing) existing.push(wikilink);
    else byPath.set(wikilink.path, [wikilink]);
  }

  const result: (RangeReplacement & { verify: string })[] = [];
  for (const pathWikilinks of byPath.values()) {
    const orderedLeftToRight = [...pathWikilinks].sort(
      (a, b) => a.from - b.from,
    );
    let shift = 0;
    for (const wikilink of orderedLeftToRight) {
      result.push({
        path: wikilink.path,
        from: wikilink.from + shift,
        length: wikilink.newText.length,
        text: wikilink.oldText,
        verify: wikilink.newText,
      });
      shift += wikilink.newText.length - wikilink.oldText.length;
    }
  }
  return result;
}

export async function preflightRename(
  oldPath: string,
  newPath: string,
  renamePlan: RenamePlan,
  metadataMigrationPlan: MetadataMigrationPlan,
  currentEditorLayout: EditorLayoutState,
  currentBookmarks: Bookmark[],
  currentWorkspaceSettings: WorkspaceSettings,
): Promise<{ success: boolean; error?: string }> {
  if (oldPath === newPath) {
    return {
      success: false,
      error: "Source and destination paths are the same",
    };
  }

  if (renamePlan.blocked.length > 0) {
    return {
      success: false,
      error: `Cannot rename: ${renamePlan.blocked.length} references would become ambiguous`,
    };
  }

  const hasWikilinkEdits = renamePlan.edits.length > 0;
  const hasMetadataEdits =
    JSON.stringify(metadataMigrationPlan.editorLayout) !==
      JSON.stringify(currentEditorLayout) ||
    JSON.stringify(metadataMigrationPlan.bookmarks) !==
      JSON.stringify(currentBookmarks) ||
    JSON.stringify(metadataMigrationPlan.workspaceSettings) !==
      JSON.stringify(currentWorkspaceSettings);

  if (!hasWikilinkEdits && !hasMetadataEdits) {
    return { success: false, error: "No changes to apply" };
  }

  return { success: true };
}

export async function executeRenameOperation(
  oldPath: string,
  newPath: string,
  renamePlan: RenamePlan,
  currentEditorLayout: EditorLayoutState,
  currentBookmarks: Bookmark[],
  currentWorkspaceSettings: WorkspaceSettings,
  options: {
    readNote: (path: string) => Promise<string>;
    writeNote: (path: string, content: string) => Promise<void>;
    renameFile: (oldPath: string, newPath: string) => Promise<void>;
    saveEditorLayout: (layout: EditorLayoutState) => Promise<void>;
    saveBookmarks: (bookmarks: Bookmark[]) => Promise<void>;
    saveWorkspaceSettings: (settings: WorkspaceSettings) => Promise<void>;
  },
): Promise<{
  success: boolean;
  error?: string;
  journalEntry?: RenameJournalEntry;
}> {
  if (!acquireMutationLock()) {
    return {
      success: false,
      error: "Another rename operation is already in progress",
    };
  }

  const entry = startRenameOperation(oldPath, newPath);
  updateOperationStep("mutation_lock_acquired");

  try {
    const metadataPlan = createMetadataMigrationPlan(
      currentEditorLayout,
      currentBookmarks,
      currentWorkspaceSettings,
      oldPath,
      newPath,
    );

    entry.originalMetadata = {
      editorLayout: JSON.parse(JSON.stringify(currentEditorLayout)),
      bookmarks: JSON.parse(JSON.stringify(currentBookmarks)),
      workspaceSettings: JSON.parse(JSON.stringify(currentWorkspaceSettings)),
    };

    for (const edit of renamePlan.edits) {
      entry.originalWikilinks.push({
        path: edit.path,
        from: edit.from,
        to: edit.to,
        oldText: edit.oldText,
        newText: edit.newText,
      });
    }

    updateOperationStep("preflight");

    const preflight = await preflightRename(
      oldPath,
      newPath,
      renamePlan,
      metadataPlan,
      currentEditorLayout,
      currentBookmarks,
      currentWorkspaceSettings,
    );
    if (!preflight.success) {
      failOperation(preflight.error || "Preflight failed");
      return { success: false, error: preflight.error, journalEntry: entry };
    }

    updateOperationStep("metadata_migration_started");

    try {
      await options.saveEditorLayout(metadataPlan.editorLayout);
      await options.saveBookmarks(metadataPlan.bookmarks);
      await options.saveWorkspaceSettings(metadataPlan.workspaceSettings);
      updateOperationStep("metadata_migration_completed");
    } catch (error) {
      failOperation(`Metadata migration failed: ${error}`);
      await rollbackOperation(entry, options);
      return {
        success: false,
        error: `Metadata migration failed: ${error}`,
        journalEntry: entry,
      };
    }

    updateOperationStep("wikilink_updates_started");

    try {
      await applyRangeReplacementsGroupedByPath(
        renamePlan.edits.map((edit) => ({
          path: edit.path,
          from: edit.from,
          length: edit.to - edit.from,
          text: edit.newText,
        })),
        options,
      );
      updateOperationStep("wikilink_updates_completed");
    } catch (error) {
      failOperation(`Wikilink updates failed: ${error}`);
      await rollbackOperation(entry, options);
      return {
        success: false,
        error: `Wikilink updates failed: ${error}`,
        journalEntry: entry,
      };
    }

    updateOperationStep("file_rename_started");

    try {
      await options.renameFile(oldPath, newPath);
      updateOperationStep("file_rename_completed");
    } catch (error) {
      failOperation(`File rename failed: ${error}`);
      await rollbackOperation(entry, options);
      return {
        success: false,
        error: `File rename failed: ${error}`,
        journalEntry: entry,
      };
    }

    updateOperationStep("finalization_started");

    updateOperationStep("completed");
    completeOperation();

    return { success: true, journalEntry: entry };
  } catch (error) {
    failOperation(`Unexpected error: ${error}`);
    await rollbackOperation(entry, options);
    return {
      success: false,
      error: `Unexpected error: ${error}`,
      journalEntry: entry,
    };
  }
}

async function rollbackOperation(
  entry: RenameJournalEntry,
  options: {
    readNote: (path: string) => Promise<string>;
    writeNote: (path: string, content: string) => Promise<void>;
    renameFile: (oldPath: string, newPath: string) => Promise<void>;
    saveEditorLayout: (layout: EditorLayoutState) => Promise<void>;
    saveBookmarks: (bookmarks: Bookmark[]) => Promise<void>;
    saveWorkspaceSettings: (settings: WorkspaceSettings) => Promise<void>;
  },
): Promise<void> {
  updateOperationStep("rollback_started");

  try {
    try {
      await options.renameFile(entry.newPath, entry.oldPath);
    } catch (renameError) {
      console.error("Failed to rollback file rename:", renameError);
    }

    await applyRangeReplacementsGroupedByPath(
      computeRollbackReplacements(entry.originalWikilinks),
      options,
      {
        continueOnError: true,
        log: (path, error) =>
          console.error(`Failed to rollback wikilink(s) in ${path}:`, error),
      },
    );

    try {
      await options.saveEditorLayout(entry.originalMetadata.editorLayout);
      await options.saveBookmarks(entry.originalMetadata.bookmarks);
      await options.saveWorkspaceSettings(
        entry.originalMetadata.workspaceSettings,
      );
    } catch (metadataError) {
      console.error("Failed to rollback metadata:", metadataError);
    }

    updateOperationStep("rollback_completed");
  } catch (rollbackError) {
    updateOperationStep("failed");
    console.error("Rollback failed:", rollbackError);
    throw rollbackError;
  }
}

interface NoteRewrite {
  path: string;
  before: string;
  after: string;
}

async function prepareNoteRewrites(
  edits: {
    path: string;
    from: number;
    to: number;
    oldText: string;
    newText: string;
  }[],
  readNote: (path: string) => Promise<string>,
): Promise<NoteRewrite[]> {
  const byPath = new Map<string, typeof edits>();
  for (const edit of edits) {
    const existing = byPath.get(edit.path);
    if (existing) existing.push(edit);
    else byPath.set(edit.path, [edit]);
  }

  const rewrites: NoteRewrite[] = [];
  for (const [path, pathEdits] of byPath) {
    const before = await readNote(path);
    let after = before;
    let untouchedEnd = before.length;
    for (const edit of [...pathEdits].sort((a, b) => b.from - a.from)) {
      if (
        edit.to > untouchedEnd ||
        before.slice(edit.from, edit.to) !== edit.oldText
      ) {
        throw new Error(
          `"${path}" changed since the preview, so no links were rewritten.`,
        );
      }
      after = after.slice(0, edit.from) + edit.newText + after.slice(edit.to);
      untouchedEnd = edit.from;
    }
    rewrites.push({ path, before, after });
  }
  return rewrites;
}

export async function applyRenamePlan(
  plan: RenamePlan,
  options: {
    readNote: (path: string) => Promise<string>;
    writeNote: (path: string, content: string) => Promise<void>;
  },
): Promise<{ success: boolean; error?: string }> {
  const edits = plan.edits ?? [];
  const markdownEdits = plan.markdownEdits ?? [];
  if (edits.length === 0 && markdownEdits.length === 0) {
    return { success: true };
  }

  const originalWikilinks = edits.map((e) => ({
    path: e.path,
    from: e.from,
    to: e.to,
    oldText: e.oldText,
    newText: e.newText,
  }));
  const originalMarkdown = markdownEdits.map((e) => ({
    path: e.path,
    from: e.from,
    to: e.to,
    oldText: e.oldText,
    newText: e.newText,
  }));

  const journalEntry: RenameJournalEntry = {
    operationId: `apply-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    startedAt: Date.now(),
    oldPath: plan.oldPath,
    newPath: plan.newPath,
    originalWikilinks: [...originalWikilinks, ...originalMarkdown],
    originalMetadata: {
      editorLayout: {
        activeGroupId: "primary",
        splitEnabled: false,
        preferredRatio: 0.5,
        compactVisibleGroupId: "primary",
        groups: {
          primary: {
            id: "primary",
            tabPaths: [],
            pinnedPaths: [],
            activePath: null,
            viewMode: "source",
          },
        },
      },
      bookmarks: [],
      workspaceSettings: { ...DEFAULT_WORKSPACE_SETTINGS, version: 1 },
    },
    step: "wikilink_updates_started",
    completed: false,
  };

  renameJournal.push(journalEntry);

  const attempted: NoteRewrite[] = [];
  try {
    const rewrites = await prepareNoteRewrites(
      [...edits, ...markdownEdits],
      options.readNote,
    );
    for (const rewrite of rewrites) {
      attempted.push(rewrite);
      await options.writeNote(rewrite.path, rewrite.after);
    }

    journalEntry.completed = true;
    journalEntry.step = "completed";
    return { success: true };
  } catch (error) {
    for (const rewrite of attempted) {
      try {
        if ((await options.readNote(rewrite.path)) === rewrite.after) {
          await options.writeNote(rewrite.path, rewrite.before);
        }
      } catch (rollbackError) {
        console.error(
          `Failed to rollback wikilink(s) in ${rewrite.path}:`,
          rollbackError,
        );
      }
    }

    journalEntry.completed = false;
    journalEntry.step = "failed";
    journalEntry.error = error instanceof Error ? error.message : String(error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function recoverFromIncompleteOperations(options: {
  readNote: (path: string) => Promise<string>;
  writeNote: (path: string, content: string) => Promise<void>;
  renameFile: (oldPath: string, newPath: string) => Promise<void>;
  saveEditorLayout: (layout: EditorLayoutState) => Promise<void>;
  saveBookmarks: (bookmarks: Bookmark[]) => Promise<void>;
  saveWorkspaceSettings: (settings: WorkspaceSettings) => Promise<void>;
}): Promise<{ recovered: boolean; operations: RenameJournalEntry[] }> {
  const incompleteOperations = renameJournal.filter((e) => !e.completed);

  if (incompleteOperations.length === 0) {
    return { recovered: false, operations: [] };
  }

  for (const operation of incompleteOperations) {
    try {
      await rollbackOperation(operation, options);
      operation.completed = true;
      operation.step = "rollback_completed";
    } catch (recoveryError) {
      console.error(
        `Failed to recover operation ${operation.operationId}:`,
        recoveryError,
      );
      operation.completed = false;
      operation.error = `Recovery failed: ${recoveryError}`;
    }
  }

  return { recovered: true, operations: incompleteOperations };
}

export function hasIncompleteOperations(): boolean {
  return renameJournal.some((e) => !e.completed);
}

export function getIncompleteOperation(): RenameJournalEntry | null {
  return renameJournal.find((e) => !e.completed) || null;
}
