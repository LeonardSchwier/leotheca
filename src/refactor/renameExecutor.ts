import type { RenamePlan } from "./renamePlan";

interface NoteReadWrite {
  readNote: (path: string) => Promise<string>;
  writeNote: (path: string, content: string) => Promise<void>;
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

async function restoreRewrites(
  rewrites: NoteRewrite[],
  io: NoteReadWrite,
): Promise<string[]> {
  const unrestored: string[] = [];
  for (const rewrite of rewrites) {
    try {
      const current = await io.readNote(rewrite.path);
      if (current === rewrite.after) {
        await io.writeNote(rewrite.path, rewrite.before);
      } else if (current !== rewrite.before) {
        unrestored.push(rewrite.path);
      }
    } catch (error) {
      console.error(
        `Failed to rollback wikilink(s) in ${rewrite.path}:`,
        error,
      );
      unrestored.push(rewrite.path);
    }
  }
  return unrestored;
}

let applied: {
  oldPath: string;
  newPath: string;
  rewrites: NoteRewrite[];
  io: NoteReadWrite;
} | null = null;

export function resetRenameExecutor(): void {
  applied = null;
}

export function takeRewriteUndo(
  oldPath: string,
  newPath: string,
): (() => Promise<string[]>) | null {
  if (applied?.oldPath !== oldPath || applied.newPath !== newPath) return null;
  const { rewrites, io } = applied;
  applied = null;
  return () => restoreRewrites(rewrites, io);
}

export async function applyRenamePlan(
  plan: RenamePlan,
  options: NoteReadWrite,
): Promise<{ success: boolean; error?: string }> {
  applied = null;
  const edits = [...(plan.edits ?? []), ...(plan.markdownEdits ?? [])];
  if (edits.length === 0) return { success: true };

  const attempted: NoteRewrite[] = [];
  try {
    const rewrites = await prepareNoteRewrites(edits, options.readNote);
    for (const rewrite of rewrites) {
      attempted.push(rewrite);
      await options.writeNote(rewrite.path, rewrite.after);
    }
    applied = {
      oldPath: plan.oldPath,
      newPath: plan.newPath,
      rewrites,
      io: options,
    };
    return { success: true };
  } catch (error) {
    await restoreRewrites(attempted, options);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
