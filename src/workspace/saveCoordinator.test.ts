import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { writeTextFile } = vi.hoisted(() => ({
  writeTextFile: vi.fn<(path: string, content: string) => Promise<void>>(),
}));

vi.mock("./tauriBridge", () => ({ writeTextFile }));

import { createSaveCoordinator } from "./saveCoordinator";

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("save coordinator workspace transitions", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    writeTextFile.mockReset();
  });

  afterEach(() => vi.useRealTimers());

  it("F20 Phase 2b-iii-b follow-up: flushes (actually writes) a pending outgoing debounce instead of cancelling it", async () => {
    writeTextFile.mockResolvedValue();
    const saves = createSaveCoordinator();
    saves.change(3, "/workspace/note.md", "outgoing");

    await saves.prepareForTransition(3);

    expect(writeTextFile).toHaveBeenCalledWith(
      "/workspace/note.md",
      "outgoing",
    );
    expect(saves.entryCount()).toBe(0);
  });

  it("still rejects an edit for the session once it has started transitioning", async () => {
    writeTextFile.mockResolvedValue();
    const saves = createSaveCoordinator();
    saves.change(3, "/workspace/note.md", "outgoing");
    await saves.prepareForTransition(3);
    writeTextFile.mockClear();

    saves.change(3, "/workspace/note.md", "late outgoing");
    await vi.advanceTimersByTimeAsync(1000);

    expect(writeTextFile).not.toHaveBeenCalled();
  });

  it("F20 Phase 2b-iii-b follow-up: throws, preserves the entry, and un-blocks the session when the flush itself fails", async () => {
    writeTextFile.mockRejectedValueOnce(new Error("disk full"));
    const saves = createSaveCoordinator();
    saves.change(5, "/workspace/note.md", "outgoing");

    await expect(saves.prepareForTransition(5)).rejects.toThrow(
      'Could not save "/workspace/note.md"',
    );

    expect(saves.entryCount()).toBe(1);
    expect(saves.getError(5, "/workspace/note.md")).toBe("disk full");

    writeTextFile.mockResolvedValue();
    saves.change(5, "/workspace/note.md", "retry content");
    await vi.advanceTimersByTimeAsync(400);
    expect(writeTextFile).toHaveBeenCalledWith(
      "/workspace/note.md",
      "retry content",
    );
  });

  it("F20 Phase 2b-iii-b follow-up: throws when an already in-flight write fails", async () => {
    const nativeWrite = deferred<void>();
    writeTextFile.mockReturnValueOnce(nativeWrite.promise);
    const saves = createSaveCoordinator();
    saves.change(6, "/workspace/note.md", "revision A");
    await vi.advanceTimersByTimeAsync(400);
    expect(writeTextFile).toHaveBeenCalledTimes(1);

    const transition = saves.prepareForTransition(6);
    await Promise.resolve();
    nativeWrite.reject(new Error("permission denied"));

    await expect(transition).rejects.toThrow(
      'Could not save "/workspace/note.md"',
    );
    expect(saves.entryCount()).toBe(1);
  });

  it("F20 Phase 2b-iii-b follow-up: flushes a newer revision that arrived while the original write was still in flight", async () => {
    const nativeWrite = deferred<void>();
    writeTextFile.mockReturnValueOnce(nativeWrite.promise);
    const saves = createSaveCoordinator();
    saves.change(9, "/workspace/note.md", "v1");
    await vi.advanceTimersByTimeAsync(400);
    expect(writeTextFile).toHaveBeenCalledTimes(1);

    saves.change(9, "/workspace/note.md", "v2");

    const transition = saves.prepareForTransition(9);
    await Promise.resolve();
    writeTextFile.mockResolvedValueOnce(undefined);
    nativeWrite.resolve();

    await transition;

    expect(writeTextFile).toHaveBeenNthCalledWith(
      1,
      "/workspace/note.md",
      "v1",
    );
    expect(writeTextFile).toHaveBeenNthCalledWith(
      2,
      "/workspace/note.md",
      "v2",
    );
    expect(saves.entryCount()).toBe(0);
  });

  it("drains an invoked write before transition completion and suppresses its late callback", async () => {
    const nativeWrite = deferred<void>();
    writeTextFile.mockReturnValueOnce(nativeWrite.promise);
    const onSaved = vi.fn();
    const saves = createSaveCoordinator({ onSaved });

    saves.change(4, "/workspace/note.md", "revision A");
    await vi.advanceTimersByTimeAsync(400);
    expect(writeTextFile).toHaveBeenCalledTimes(1);

    let transitionDone = false;
    const transition = saves.prepareForTransition(4).then(() => {
      transitionDone = true;
    });
    await Promise.resolve();
    expect(transitionDone).toBe(false);

    saves.change(4, "/workspace/note.md", "must be ignored");
    nativeWrite.resolve();
    await transition;

    expect(transitionDone).toBe(true);
    expect(onSaved).not.toHaveBeenCalled();
    expect(saves.entryCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(writeTextFile).toHaveBeenCalledTimes(1);
  });

  it("allows the same synthetic path in a new monotonic workspace session", async () => {
    writeTextFile.mockResolvedValue();
    const saves = createSaveCoordinator();
    saves.change(7, "/workspace/same.md", "old");
    await saves.prepareForTransition(7);

    saves.change(8, "/workspace/same.md", "new");
    await vi.advanceTimersByTimeAsync(400);

    expect(writeTextFile).toHaveBeenCalledWith("/workspace/same.md", "new");
  });
});

describe("onSaveStart callback", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    writeTextFile.mockReset();
  });

  afterEach(() => vi.useRealTimers());

  it("fires exactly when the debounced write actually begins, before it resolves", async () => {
    const nativeWrite = deferred<void>();
    writeTextFile.mockReturnValueOnce(nativeWrite.promise);
    const onSaveStart = vi.fn();
    const onSaved = vi.fn();
    const saves = createSaveCoordinator({ onSaveStart, onSaved });

    saves.change(1, "/workspace/note.md", "hello");
    expect(onSaveStart).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(400);
    expect(onSaveStart).toHaveBeenCalledWith("/workspace/note.md");
    expect(onSaveStart).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();

    nativeWrite.resolve();
    await Promise.resolve();
    expect(onSaved).toHaveBeenCalledWith("/workspace/note.md");
  });

  it("fires again for a second edit's own debounced write, not just the first", async () => {
    writeTextFile.mockResolvedValue();
    const onSaveStart = vi.fn();
    const saves = createSaveCoordinator({ onSaveStart });

    saves.change(1, "/workspace/note.md", "v1");
    await vi.advanceTimersByTimeAsync(400);
    saves.change(1, "/workspace/note.md", "v2");
    await vi.advanceTimersByTimeAsync(400);

    expect(onSaveStart).toHaveBeenCalledTimes(2);
  });

  it("is suppressed for a blocked session's own drain write, matching onSaved/onError", async () => {
    writeTextFile.mockResolvedValue();
    const onSaveStart = vi.fn();
    const saves = createSaveCoordinator({ onSaveStart });

    saves.change(4, "/workspace/note.md", "outgoing");
    await saves.prepareForTransition(4);

    expect(onSaveStart).not.toHaveBeenCalled();
  });
});

describe("flush revision invariant (rm-9d2a9eb41e719983)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    writeTextFile.mockReset();
  });

  afterEach(() => vi.useRealTimers());

  it("does not leave a phantom unsaved-work state after flushing a clean, saved note", async () => {
    writeTextFile.mockResolvedValue();
    const saves = createSaveCoordinator();
    saves.change(1, "/workspace/note.md", "content v1");
    await vi.advanceTimersByTimeAsync(400);
    expect(saves.hasUnsavedWork(1)).toBe(false);

    writeTextFile.mockClear();
    await saves.flush(1, "/workspace/note.md");
    expect(saves.hasUnsavedWork(1)).toBe(false);
    expect(writeTextFile).toHaveBeenCalledTimes(1);
    expect(writeTextFile).toHaveBeenCalledWith(
      "/workspace/note.md",
      "content v1",
    );
  });

  it("flushes a pending (debounced, not-yet-fired) edit and leaves no phantom dirty state", async () => {
    writeTextFile.mockResolvedValue();
    const saves = createSaveCoordinator();
    saves.change(2, "/workspace/note.md", "pending edit");
    expect(saves.hasUnsavedWork(2)).toBe(true);

    await saves.flush(2, "/workspace/note.md");

    expect(writeTextFile).toHaveBeenCalledWith(
      "/workspace/note.md",
      "pending edit",
    );
    expect(saves.hasUnsavedWork(2)).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(writeTextFile).toHaveBeenCalledTimes(1);
  });

  it("reports the error and keeps hasUnsavedWork true when the flush write fails", async () => {
    writeTextFile.mockRejectedValueOnce(new Error("disk full"));
    const saves = createSaveCoordinator();
    saves.change(3, "/workspace/note.md", "will fail");
    await vi.advanceTimersByTimeAsync(400);

    expect(saves.getError(3, "/workspace/note.md")).toBe("disk full");
    expect(saves.hasUnsavedWork(3)).toBe(true);

    writeTextFile.mockRejectedValueOnce(new Error("disk full again"));
    await saves.flush(3, "/workspace/note.md");
    expect(saves.getError(3, "/workspace/note.md")).toBe("disk full again");
    expect(saves.hasUnsavedWork(3)).toBe(true);
  });

  it("is a no-op (no write, no spurious dirty state) for a note that was never edited", async () => {
    writeTextFile.mockResolvedValue();
    const saves = createSaveCoordinator();
    await saves.flush(4, "/workspace/never-edited.md");
    expect(writeTextFile).not.toHaveBeenCalled();
    expect(saves.hasUnsavedWork(4)).toBe(false);
  });

  it("does not bump the revision when a newer edit lands while the flush write is in flight", async () => {
    const nativeWrite = deferred<void>();
    writeTextFile.mockReturnValueOnce(nativeWrite.promise);
    const saves = createSaveCoordinator();
    saves.change(5, "/workspace/note.md", "v1");
    await vi.advanceTimersByTimeAsync(400);
    expect(writeTextFile).toHaveBeenCalledTimes(1);

    saves.change(5, "/workspace/note.md", "v2");
    expect(saves.hasUnsavedWork(5)).toBe(true);

    writeTextFile.mockResolvedValue(undefined);
    nativeWrite.resolve();
    await saves.flush(5, "/workspace/note.md");

    expect(saves.hasUnsavedWork(5)).toBe(false);
    const writes = writeTextFile.mock.calls.map(([, content]) => content);
    expect(writes).toContain("v2");
    expect(writes[0]).toBe("v1");
  });

  it("retry() still bumps the revision as an intentional new save attempt (unchanged behavior)", async () => {
    writeTextFile.mockRejectedValueOnce(new Error("first failure"));
    const saves = createSaveCoordinator();
    saves.change(6, "/workspace/note.md", "content");
    await vi.advanceTimersByTimeAsync(400);
    expect(saves.getError(6, "/workspace/note.md")).toBe("first failure");

    writeTextFile.mockResolvedValue();
    await saves.retry(6, "/workspace/note.md");
    expect(saves.getError(6, "/workspace/note.md")).toBeNull();
    expect(saves.hasUnsavedWork(6)).toBe(false);
    expect(writeTextFile).toHaveBeenCalled();
  });
});

describe("hasUnsavedWork", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    writeTextFile.mockReset();
  });

  afterEach(() => vi.useRealTimers());

  it("is false for a session with no entries at all", () => {
    const saves = createSaveCoordinator();
    expect(saves.hasUnsavedWork(1)).toBe(false);
  });

  it("is true for a pending edit that has not fired its debounce yet", () => {
    const saves = createSaveCoordinator();
    saves.change(1, "/workspace/note.md", "edited");
    expect(saves.hasUnsavedWork(1)).toBe(true);
  });

  it("is true while a write is in flight, false once it lands", async () => {
    const nativeWrite = deferred<void>();
    writeTextFile.mockReturnValueOnce(nativeWrite.promise);
    const saves = createSaveCoordinator();
    saves.change(1, "/workspace/note.md", "edited");
    await vi.advanceTimersByTimeAsync(400);
    expect(writeTextFile).toHaveBeenCalledTimes(1);
    expect(saves.hasUnsavedWork(1)).toBe(true);

    nativeWrite.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(saves.hasUnsavedWork(1)).toBe(false);
  });

  it("stays true after a write fails", async () => {
    writeTextFile.mockRejectedValueOnce(new Error("disk full"));
    const saves = createSaveCoordinator();
    saves.change(1, "/workspace/note.md", "edited");
    await vi.advanceTimersByTimeAsync(400);
    await Promise.resolve();
    await Promise.resolve();

    expect(saves.hasUnsavedWork(1)).toBe(true);
    expect(saves.getError(1, "/workspace/note.md")).toBe("disk full");
  });

  it("is scoped to the given session, not any other session's entries", () => {
    const saves = createSaveCoordinator();
    saves.change(1, "/workspace/note.md", "edited");
    expect(saves.hasUnsavedWork(2)).toBe(false);
  });

  it("is false again after prepareForTransition drains the session", async () => {
    writeTextFile.mockResolvedValue();
    const saves = createSaveCoordinator();
    saves.change(1, "/workspace/note.md", "edited");
    expect(saves.hasUnsavedWork(1)).toBe(true);

    await saves.prepareForTransition(1);

    expect(saves.hasUnsavedWork(1)).toBe(false);
  });
});

describe("resetForSession zombie-entry cleanup", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    writeTextFile.mockReset();
  });

  afterEach(() => vi.useRealTimers());

  it("deletes the entry when an in-flight write is pending at reset time", async () => {
    const d = deferred<void>();
    writeTextFile.mockReturnValueOnce(d.promise);
    const saves = createSaveCoordinator();
    saves.change(100, "/workspace/note.md", "content");
    await vi.advanceTimersByTimeAsync(400);
    expect(saves.entryCount()).toBe(1);

    saves.resetForSession(200);
    expect(saves.entryCount()).toBe(0);

    d.resolve();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(saves.entryCount()).toBe(0);
  });

  it("deletes the entry even when the in-flight write fails after resetForSession", async () => {
    const d = deferred<void>();
    writeTextFile.mockReturnValueOnce(d.promise);
    const saves = createSaveCoordinator();
    saves.change(300, "/workspace/note.md", "content");
    await vi.advanceTimersByTimeAsync(400);
    expect(saves.entryCount()).toBe(1);

    saves.resetForSession(400);
    expect(saves.entryCount()).toBe(0);

    d.reject(new Error("disk full"));
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(0);

    expect(saves.entryCount()).toBe(0);
  });

  it("deletes only the blocked session's entries, leaving other sessions' entries intact", async () => {
    const dOld = deferred<void>();
    writeTextFile.mockReturnValueOnce(dOld.promise);

    const saves = createSaveCoordinator();
    saves.change(100, "/workspace/old.md", "old content");
    await vi.advanceTimersByTimeAsync(400);

    saves.change(200, "/workspace/new.md", "new content");
    await vi.advanceTimersByTimeAsync(400);

    expect(saves.entryCount()).toBe(2);

    saves.resetForSession(200);

    expect(saves.entryCount()).toBe(1);
    expect(saves.getError(200, "/workspace/new.md")).toBeNull();

    dOld.resolve();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(saves.entryCount()).toBe(1);
  });
});

describe("save coordinator held paths during a rename", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    writeTextFile.mockReset();
    writeTextFile.mockResolvedValue();
  });

  afterEach(() => vi.useRealTimers());

  it("moves edits of notes under a renamed folder to their new paths", async () => {
    const saves = createSaveCoordinator();
    saves.change(1, "/vault/dir/note.md", "before hold");
    const release = saves.holdPath(1, "/vault/dir");
    saves.change(1, "/vault/dirty.md", "unrelated");
    await vi.advanceTimersByTimeAsync(1000);

    expect(writeTextFile.mock.calls).toEqual([
      ["/vault/dirty.md", "unrelated"],
    ]);

    release("/vault/renamed");
    await vi.advanceTimersByTimeAsync(1000);

    expect(writeTextFile.mock.calls[1]).toEqual([
      "/vault/renamed/note.md",
      "before hold",
    ]);
    expect(saves.hasUnsavedWork(1)).toBe(false);
  });

  it("saves to the old path again when the rename failed", async () => {
    const saves = createSaveCoordinator();
    const release = saves.holdPath(1, "/vault/note.md");
    saves.change(1, "/vault/note.md", "typed");
    await saves.flush(1, "/vault/note.md");
    expect(writeTextFile).not.toHaveBeenCalled();

    release(null);
    await vi.advanceTimersByTimeAsync(1000);

    expect(writeTextFile.mock.calls).toEqual([["/vault/note.md", "typed"]]);
  });
});

describe("save coordinator before the window closes", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    writeTextFile.mockReset();
    writeTextFile.mockResolvedValue();
  });

  afterEach(() => vi.useRealTimers());

  it("writes every pending edit of the session at once and only once", async () => {
    const saves = createSaveCoordinator();
    saves.change(1, "/vault/saved.md", "old");
    await vi.advanceTimersByTimeAsync(400);
    writeTextFile.mockClear();
    saves.change(1, "/vault/a.md", "a");
    saves.change(1, "/vault/b.md", "b");
    expect(saves.unsavedPaths(1)).toEqual(["/vault/a.md", "/vault/b.md"]);

    await saves.flushAll(1);
    await vi.advanceTimersByTimeAsync(1000);

    expect(writeTextFile.mock.calls).toEqual([
      ["/vault/a.md", "a"],
      ["/vault/b.md", "b"],
    ]);
    expect(saves.unsavedPaths(1)).toEqual([]);
  });

  it("reports a failed note and still saves later edits when the user stays", async () => {
    const saves = createSaveCoordinator();
    writeTextFile.mockRejectedValueOnce(new Error("disk full"));
    saves.change(1, "/vault/a.md", "a");

    await saves.flushAll(1);
    expect(saves.unsavedPaths(1)).toEqual(["/vault/a.md"]);

    saves.change(1, "/vault/a.md", "a2");
    await vi.advanceTimersByTimeAsync(400);
    expect(writeTextFile).toHaveBeenLastCalledWith("/vault/a.md", "a2");
    expect(saves.unsavedPaths(1)).toEqual([]);
  });

  it("forgets a note whose changes the user gave up", async () => {
    const saves = createSaveCoordinator();
    writeTextFile.mockRejectedValueOnce(new Error("disk full"));
    saves.change(1, "/vault/a.md", "a");
    await vi.advanceTimersByTimeAsync(400);
    writeTextFile.mockClear();

    await saves.discard(1, "/vault/a.md");
    await saves.flushAll(1);

    expect(writeTextFile).not.toHaveBeenCalled();
    expect(saves.hasUnsavedWork(1)).toBe(false);
  });

  it("does not write a newer edit after discarding it during a write", async () => {
    const saves = createSaveCoordinator();
    const write = deferred();
    writeTextFile.mockReturnValueOnce(write.promise);
    saves.change(1, "/vault/a.md", "first");
    await vi.advanceTimersByTimeAsync(400);
    saves.change(1, "/vault/a.md", "second");

    const discarded = saves.discard(1, "/vault/a.md");
    write.resolve();
    await discarded;
    await vi.advanceTimersByTimeAsync(1000);

    expect(writeTextFile).toHaveBeenCalledOnce();
    expect(saves.entryCount()).toBe(0);
  });
});
