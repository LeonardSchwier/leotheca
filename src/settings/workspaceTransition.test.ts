import { beforeEach, describe, expect, it, vi } from "vitest";

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const {
  drainWorkspaceOperations,
  listDir,
  readTextFile,
  writeTextFile,
  restoreWorkspaceAccess,
} = vi.hoisted(() => ({
  drainWorkspaceOperations: vi.fn<() => Promise<void>>(async () => {}),
  listDir: vi.fn<(path: string) => Promise<unknown[]>>(async () => []),
  readTextFile: vi.fn<(path: string) => Promise<string>>(),
  writeTextFile: vi.fn<(path: string, contents: string) => Promise<void>>(),
  restoreWorkspaceAccess: vi.fn<
    (path: string, token?: string) => Promise<void>
  >(async () => {}),
}));

vi.mock("../workspace/tauriBridge", () => ({
  drainWorkspaceOperations,
  listDir,
  readTextFile,
  writeTextFile,
  restoreWorkspaceAccess,
  getAppVersion: vi.fn(async () => "1.0"),
  setStatusBarAppearance: vi.fn(async () => {}),
  getAppConfigFilePath: vi.fn(async (name: string) => `/config/${name}`),
}));

window.matchMedia = vi.fn().mockImplementation((query: string) => ({
  matches: false,
  media: query,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
})) as unknown as typeof window.matchMedia;

const {
  setWorkspacePath,
  workspacePath,
  workspaceSelectionError,
  workspaceSession,
} = await import("./store");
const { createSaveCoordinator } = await import("../workspace/saveCoordinator");

beforeEach(() => {
  vi.useRealTimers();
  drainWorkspaceOperations.mockReset();
  drainWorkspaceOperations.mockResolvedValue();
  listDir.mockReset();
  listDir.mockResolvedValue([]);
  readTextFile.mockReset();
  writeTextFile.mockReset();
  restoreWorkspaceAccess.mockReset();
  restoreWorkspaceAccess.mockResolvedValue();
  readTextFile.mockRejectedValue(new Error("no settings yet"));
  writeTextFile.mockResolvedValue();
  workspaceSelectionError.value = null;
});

describe("workspace transition integration", () => {
  it("drains the outgoing write before activating a different Android token for /workspace", async () => {
    vi.useFakeTimers();
    const oldWrite = deferred<void>();
    writeTextFile.mockImplementation((path) =>
      path === "/workspace/note.md" ? oldWrite.promise : Promise.resolve(),
    );
    const saves = createSaveCoordinator();

    await setWorkspacePath("/workspace", "token-A");
    const oldSession = workspaceSession.value;
    restoreWorkspaceAccess.mockClear();
    drainWorkspaceOperations.mockClear();

    saves.change(oldSession, "/workspace/note.md", "old workspace edit");
    await vi.advanceTimersByTimeAsync(400);
    expect(writeTextFile).toHaveBeenCalledWith(
      "/workspace/note.md",
      "old workspace edit",
    );

    let switched = false;
    const switching = setWorkspacePath("/workspace", "token-B").then(() => {
      switched = true;
    });
    await Promise.resolve();

    expect(restoreWorkspaceAccess.mock.calls).toEqual([
      ["/workspace", "token-A"],
    ]);
    expect(switched).toBe(false);

    oldWrite.resolve();
    await switching;

    expect(drainWorkspaceOperations).toHaveBeenCalledTimes(1);
    expect(restoreWorkspaceAccess.mock.calls).toEqual([
      ["/workspace", "token-A"],
      ["/workspace", "token-B"],
    ]);
    expect(workspacePath.value).toBe("/workspace");
    expect(workspaceSession.value).toBe(oldSession + 1);
    vi.useRealTimers();
  });

  it("keeps B authoritative when setWorkspacePath(A) finishes loading after B", async () => {
    const loadA = deferred<string>();
    const loadB = deferred<string>();
    readTextFile.mockImplementation((path) => {
      if (path === "/A/.leotheca/settings.json") return loadA.promise;
      if (path === "/B/.leotheca/settings.json") return loadB.promise;
      return Promise.reject(new Error("missing"));
    });
    createSaveCoordinator();

    await setWorkspacePath("/start");
    const a = setWorkspacePath("/A");
    await Promise.resolve();
    await Promise.resolve();
    const b = setWorkspacePath("/B");
    await Promise.resolve();
    await Promise.resolve();

    loadB.resolve("{}");
    await b;
    expect(workspacePath.value).toBe("/B");

    loadA.resolve("{}");
    await a;
    expect(workspacePath.value).toBe("/B");
  });

  it("F20 Phase 2b-iii-b, spec 16.4: restores the outgoing workspace (not null) when the incoming grant cannot be restored", async () => {
    createSaveCoordinator();
    await setWorkspacePath("/old", "old-token");
    const previousSession = workspaceSession.value;
    restoreWorkspaceAccess.mockImplementation(async (_path, token) => {
      if (token === "bad-token") throw new Error("grant expired");
    });

    await expect(setWorkspacePath("/workspace", "bad-token")).rejects.toThrow(
      "grant expired",
    );

    expect(workspacePath.value).toBe("/old");
    expect(workspaceSession.value).toBe(previousSession + 1);
    expect(workspaceSelectionError.value).toContain(
      "Could not open that workspace",
    );
    expect(workspaceSelectionError.value).not.toContain("bad-token");
  });

  it("F20 Phase 2b-iii-b, spec 16.4: restores the outgoing workspace (not null) when the incoming root is no longer readable", async () => {
    createSaveCoordinator();
    await setWorkspacePath("/old", "old-token");
    listDir.mockImplementation(async (path) => {
      if (path === "/unreadable") throw new Error("permission denied");
      return [];
    });

    await expect(setWorkspacePath("/unreadable", "new-token")).rejects.toThrow(
      "permission denied",
    );
    expect(workspacePath.value).toBe("/old");
    expect(workspaceSelectionError.value).toContain("permission denied");
  });

  it("F20 Phase 2b-iii-b follow-up, spec 16.3 step 6: aborts a switch when an outgoing note genuinely fails to flush, restoring A", async () => {
    const saves = createSaveCoordinator();
    await setWorkspacePath("/old", "old-token");
    const oldSession = workspaceSession.value;
    writeTextFile.mockRejectedValueOnce(new Error("disk full"));
    saves.change(oldSession, "/old/note.md", "unsaved edit");

    await expect(setWorkspacePath("/new", "new-token")).rejects.toThrow(
      'Could not save "/old/note.md"',
    );

    expect(workspacePath.value).toBe("/old");
    expect(workspaceSelectionError.value).toContain(
      'Could not save "/old/note.md"',
    );
    expect(saves.entryCount()).toBe(1);
  });

  it("F20 Phase 2b-iii-b follow-up, spec 16.6: discardUnsaved proceeds despite the same failure", async () => {
    const saves = createSaveCoordinator();
    await setWorkspacePath("/old", "old-token");
    const oldSession = workspaceSession.value;
    writeTextFile.mockImplementation(async (path) => {
      if (path === "/old/note.md") throw new Error("disk full");
    });
    saves.change(oldSession, "/old/note.md", "unsaved edit");

    await setWorkspacePath("/new", "new-token", undefined, {
      discardUnsaved: true,
    });

    expect(workspacePath.value).toBe("/new");
    expect(saves.entryCount()).toBe(0);
  });

  it("F20 Phase 2b-iii-a's own startup case is unchanged: fails fully closed (null) when there was no prior workspace", async () => {
    createSaveCoordinator();
    workspacePath.value = null;
    restoreWorkspaceAccess.mockRejectedValueOnce(new Error("no such folder"));

    await expect(setWorkspacePath("/gone", "token")).rejects.toThrow(
      "no such folder",
    );

    expect(workspacePath.value).toBeNull();
    expect(workspaceSelectionError.value).toContain(
      "Could not open that workspace",
    );
  });

  function trackAccess(rejectedTokens: string[]) {
    let activeRoot: string | null = null;
    restoreWorkspaceAccess.mockImplementation(async (path, token) => {
      activeRoot = null;
      if (rejectedTokens.includes(token ?? ""))
        throw new Error("grant expired");
      activeRoot = path;
    });
    writeTextFile.mockImplementation(async (path) => {
      if (path.startsWith("/config/")) return;
      if (!activeRoot || !path.startsWith(`${activeRoot}/`))
        throw new Error("outside workspace root");
    });
  }

  it("restores access to the outgoing workspace when the incoming one fails", async () => {
    createSaveCoordinator();
    const rejected: string[] = [];
    trackAccess(rejected);
    await setWorkspacePath("/old", "old-token");
    listDir.mockRejectedValueOnce(new Error("permission denied"));
    restoreWorkspaceAccess.mockClear();

    await expect(setWorkspacePath("/new", "new-token")).rejects.toThrow(
      "permission denied",
    );

    expect(restoreWorkspaceAccess.mock.calls.at(-1)).toEqual([
      "/old",
      "old-token",
    ]);
    expect(workspacePath.value).toBe("/old");
    await expect(writeTextFile("/old/note.md", "x")).resolves.toBeUndefined();
  });

  it("reports the workspace as lost when access to the outgoing one cannot be restored", async () => {
    createSaveCoordinator();
    const rejected: string[] = [];
    trackAccess(rejected);
    await setWorkspacePath("/old", "old-token");
    listDir.mockImplementationOnce(async () => {
      rejected.push("old-token");
      throw new Error("permission denied");
    });

    await expect(setWorkspacePath("/new", "new-token")).rejects.toThrow(
      "permission denied",
    );

    expect(workspacePath.value).toBeNull();
    expect(workspaceSelectionError.value).toContain("permission denied");
  });
});
