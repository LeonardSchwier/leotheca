import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FsEntry } from "./types";

const {
  listDir,
  findAllFiles,
  findAllEntries,
  readTextFile,
  readTextFilesBatch,
  writeWorkspaceTextFile,
  createWorkspaceDir,
  renameWorkspacePath,
  trashPath,
  deleteWorkspacePathPermanent,
  updateRecentNotesWidget,
  isAndroid,
} = vi.hoisted(() => ({
  listDir: vi.fn<(workspaceRoot: string, path: string) => Promise<FsEntry[]>>(
    async () => [],
  ),
  findAllFiles: vi.fn<(path: string) => Promise<FsEntry[]>>(async () => []),
  findAllEntries: vi.fn<(path: string) => Promise<FsEntry[]>>(async () => []),
  readTextFile: vi.fn<(path: string) => Promise<string>>(async () => ""),
  readTextFilesBatch: vi.fn<(paths: string[]) => Promise<(string | null)[]>>(
    async (paths) => paths.map(() => null),
  ),
  writeWorkspaceTextFile: vi.fn<
    (root: string, relativePath: string, contents: string) => Promise<void>
  >(async () => {}),
  createWorkspaceDir: vi.fn<
    (root: string, relativePath: string) => Promise<void>
  >(async () => {}),
  renameWorkspacePath: vi.fn<
    (root: string, from: string, to: string) => Promise<void>
  >(async () => {}),
  trashPath: vi.fn<(root: string, path: string) => Promise<void>>(
    async () => {},
  ),
  deleteWorkspacePathPermanent: vi.fn<
    (root: string, relativePath: string) => Promise<void>
  >(async () => {}),
  updateRecentNotesWidget: vi.fn<
    (entries: { label: string; path: string }[]) => Promise<void>
  >(async () => {}),
  isAndroid: vi.fn<() => boolean>(() => false),
}));

vi.mock("./tauriBridge", () => ({
  listDir,
  findAllFiles,
  findAllEntries,
  readTextFile,
  readTextFilesBatch,
  writeWorkspaceTextFile,
  createWorkspaceTextFileNew: writeWorkspaceTextFile,
  createWorkspaceDir,
  createWorkspaceDirNew: createWorkspaceDir,
  renameWorkspacePath,
  renameWorkspacePathNoReplace: renameWorkspacePath,
  isWorkspaceMutationError: (error: unknown, code: string) =>
    error instanceof Error && error.message.startsWith(`${code}:`),
  trashPath,
  deleteWorkspacePathPermanent,
  getAppVersion: vi.fn(async () => "1.0"),
  restoreWorkspaceAccess: vi.fn(async () => {}),
  setStatusBarAppearance: vi.fn(async () => {}),
  getAppConfigFilePath: vi.fn(async (name: string) => `/config/${name}`),
}));

vi.mock("../lib/platform", () => ({ isAndroid }));
vi.mock("./capacitorBridgeImpl", () => ({ updateRecentNotesWidget }));

window.matchMedia = vi.fn().mockImplementation((query: string) => ({
  matches: false,
  media: query,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
})) as unknown as typeof window.matchMedia;

const { workspacePath, workspaceSettings } = await import("../settings/store");
workspacePath.value = "/workspace";
const { DEFAULT_WORKSPACE_SETTINGS } =
  await import("../settings/workspaceSettings");
const { linkIndex } = await import("../linking/store");
const {
  dirname,
  relativePath,
  sortEntries,
  memoizedSortEntries,
  createNote,
  createNoteQuick,
  createCanvasQuick,
  createInkQuick,
  createFolder,
  createNoteFromTemplate,
  listTemplates,
  renameEntry,
  deleteEntry,
  runSearch,
  searchResults,
  searchInProgress,
  expandedDirs,
  dirChildren,
  selectedDir,
  toggleExpanded,
  loadChildren,
  expandAll,
  expandFirstLevel,
  revealPathInSidebar,
  toggleSearchSortMode,
} = await import("./fileTreeStore");

function entry(name: string, isDir = false): FsEntry {
  return { name, path: `/workspace/${name}`, isDir };
}

function mockFileContents(contentByPath: Record<string, string>) {
  readTextFilesBatch.mockImplementation(async (paths: string[]) =>
    paths.map((path) => contentByPath[path] ?? null),
  );
}

describe("dirname", () => {
  it("returns the parent directory of a nested path", () => {
    expect(dirname("/workspace/folder/note.md")).toBe("/workspace/folder");
  });

  it("returns the path itself when there's no parent to go up to", () => {
    expect(dirname("/workspace")).toBe("/workspace");
  });
});

describe("relativePath", () => {
  it("strips the root and the leading slash", () => {
    expect(relativePath("/workspace", "/workspace/folder/note.md")).toBe(
      "folder/note.md",
    );
  });

  it("returns the path unchanged when it isn't under the given root", () => {
    expect(relativePath("/workspace", "/elsewhere/note.md")).toBe(
      "/elsewhere/note.md",
    );
  });
});

describe("revealPathInSidebar", () => {
  beforeEach(() => {
    listDir.mockReset();
    listDir.mockImplementation(async (_root, path) => {
      return [entry(`placeholder-in-${path.split("/").pop()}`, false)];
    });
    expandedDirs.value = new Set();
    dirChildren.value = new Map();
  });

  it("expands and loads every ancestor directory of a deeply nested file", async () => {
    await revealPathInSidebar("/workspace", "/workspace/a/b/c/note.md");

    expect(expandedDirs.value).toEqual(
      new Set(["/workspace/a", "/workspace/a/b", "/workspace/a/b/c"]),
    );
    expect(listDir).toHaveBeenCalledTimes(3);
    expect(listDir).toHaveBeenNthCalledWith(1, "/workspace", "/workspace/a");
    expect(listDir).toHaveBeenNthCalledWith(2, "/workspace", "/workspace/a/b");
    expect(listDir).toHaveBeenNthCalledWith(
      3,
      "/workspace",
      "/workspace/a/b/c",
    );
  });

  it("expands and loads the immediate parent of a top-level file", async () => {
    await revealPathInSidebar("/workspace", "/workspace/folder/note.md");

    expect(expandedDirs.value).toEqual(new Set(["/workspace/folder"]));
    expect(listDir).toHaveBeenCalledTimes(1);
  });

  it("is a no-op for a file directly at the root (nothing to expand)", async () => {
    await revealPathInSidebar("/workspace", "/workspace/note.md");

    expect(expandedDirs.value).toEqual(new Set());
    expect(listDir).not.toHaveBeenCalled();
  });

  it("is a no-op when targetPath equals rootPath", async () => {
    await revealPathInSidebar("/workspace", "/workspace");

    expect(expandedDirs.value).toEqual(new Set());
    expect(listDir).not.toHaveBeenCalled();
  });

  it("is a no-op when targetPath is not under rootPath", async () => {
    await revealPathInSidebar("/workspace", "/elsewhere/a/note.md");

    expect(expandedDirs.value).toEqual(new Set());
    expect(listDir).not.toHaveBeenCalled();
  });

  it("does not reload ancestors that already have cached children", async () => {
    expandedDirs.value = new Set(["/workspace/a"]);
    dirChildren.value = new Map([["/workspace/a", [entry("b", true)]]]);

    await revealPathInSidebar("/workspace", "/workspace/a/b/note.md");

    expect(listDir).toHaveBeenCalledTimes(1);
    expect(listDir).toHaveBeenCalledWith("/workspace", "/workspace/a/b");
    expect(expandedDirs.value).toEqual(
      new Set(["/workspace/a", "/workspace/a/b"]),
    );
  });
});

describe("sortEntries", () => {
  beforeEach(() => {
    workspaceSettings.value = DEFAULT_WORKSPACE_SETTINGS;
  });

  it("puts directories before files, case-insensitively alphabetical within each group", () => {
    const entries = [
      entry("zebra.md"),
      entry("Apples", true),
      entry("banana.md"),
      entry("bears", true),
    ];
    const sorted = sortEntries(entries).map((e) => e.name);
    expect(sorted).toEqual(["Apples", "bears", "banana.md", "zebra.md"]);
  });

  it("reverses the order when sortOrder is name-desc", () => {
    workspaceSettings.value = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      sortOrder: "name-desc",
    };
    const entries = [entry("a.md"), entry("b.md")];
    expect(sortEntries(entries).map((e) => e.name)).toEqual(["b.md", "a.md"]);
  });
});

describe("memoizedSortEntries", () => {
  beforeEach(() => {
    workspaceSettings.value = DEFAULT_WORKSPACE_SETTINGS;
  });

  it("sorts the same way as the unmemoized sortEntries", () => {
    const entries = [entry("zebra.md"), entry("Apples", true)];
    expect(memoizedSortEntries(entries).map((e) => e.name)).toEqual(
      sortEntries(entries).map((e) => e.name),
    );
  });

  it("returns the same array reference for a repeat call with the same entries array and order", () => {
    const entries = [entry("zebra.md"), entry("Apples", true)];
    const first = memoizedSortEntries(entries);
    const second = memoizedSortEntries(entries);
    expect(second).toBe(first);
  });

  it("recomputes (does not return a stale order) when sortOrder changes for the same entries array reference", () => {
    const entries = [entry("a.md"), entry("b.md")];
    const ascending = memoizedSortEntries(entries).map((e) => e.name);
    workspaceSettings.value = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      sortOrder: "name-desc",
    };
    const descending = memoizedSortEntries(entries).map((e) => e.name);
    expect(ascending).toEqual(["a.md", "b.md"]);
    expect(descending).toEqual(["b.md", "a.md"]);
  });

  it("still works correctly after many other arrays have gone out of scope", () => {
    for (let i = 0; i < 500; i++) {
      memoizedSortEntries([entry(`throwaway-${i}.md`)]);
    }
    const kept = [entry("kept-a.md"), entry("kept-b", true)];
    const first = memoizedSortEntries(kept);
    const second = memoizedSortEntries(kept);
    expect(second).toBe(first);
  });
});

describe("createNote", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listDir.mockResolvedValue([]);
  });

  it("appends .md if the given name doesn't already have it", async () => {
    const path = await createNote("/workspace", "My Note");
    expect(path).toBe("/workspace/My Note.md");
    expect(writeWorkspaceTextFile).toHaveBeenCalledWith(
      "/workspace",
      "My Note.md",
      expect.any(String),
    );
  });

  it("doesn't double up the extension if it's already there", async () => {
    const path = await createNote("/workspace", "My Note.md");
    expect(path).toBe("/workspace/My Note.md");
  });

  it("refuses to overwrite an existing file with the same name", async () => {
    listDir.mockResolvedValue([entry("My Note.md")]);
    await expect(createNote("/workspace", "My Note")).rejects.toThrow(
      /already exists/,
    );
    expect(writeWorkspaceTextFile).not.toHaveBeenCalled();
  });

  it("treats the native no-replace result as authoritative when a file races the preflight", async () => {
    listDir.mockResolvedValue([]);
    writeWorkspaceTextFile.mockRejectedValueOnce(
      new Error("already_exists: target exists"),
    );

    await expect(createNote("/workspace", "Raced")).rejects.toThrow(
      '"Raced.md" already exists in this folder.',
    );
    expect(writeWorkspaceTextFile).toHaveBeenCalledTimes(1);
  });

  it("rejects a name containing a path separator instead of silently creating a subfolder", async () => {
    await expect(createNote("/workspace", "sub/note")).rejects.toThrow(
      '"sub/note" may not contain "/" or "\\".',
    );
    expect(writeWorkspaceTextFile).not.toHaveBeenCalled();
    expect(listDir).not.toHaveBeenCalled();
  });
});

describe("createNoteQuick", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses Untitled.md when nothing collides", async () => {
    listDir.mockResolvedValue([]);
    const result = await createNoteQuick("/workspace");
    expect(result.name).toBe("Untitled.md");
  });

  it("counts up past existing Untitled notes to find a free name", async () => {
    listDir.mockResolvedValue([
      entry("Untitled.md"),
      entry("Untitled 2.md"),
      entry("Untitled 3.md"),
    ]);
    const result = await createNoteQuick("/workspace");
    expect(result.name).toBe("Untitled 4.md");
    expect(result.path).toBe("/workspace/Untitled 4.md");
  });

  it("retries with the next generated name when the native create detects a race", async () => {
    listDir.mockResolvedValue([]);
    writeWorkspaceTextFile
      .mockRejectedValueOnce(new Error("already_exists: raced"))
      .mockResolvedValueOnce();

    const result = await createNoteQuick("/workspace", "body");

    expect(result).toEqual({
      path: "/workspace/Untitled 2.md",
      name: "Untitled 2.md",
    });
    expect(writeWorkspaceTextFile.mock.calls.map((call) => call[1])).toEqual([
      "Untitled.md",
      "Untitled 2.md",
    ]);
  });

  it("stamps the usual blank frontmatter when no content is given", async () => {
    listDir.mockResolvedValue([]);
    await createNoteQuick("/workspace");
    expect(writeWorkspaceTextFile).toHaveBeenCalledWith(
      "/workspace",
      "Untitled.md",
      expect.stringContaining("created:"),
    );
  });

  it("writes the given content verbatim instead, when provided", async () => {
    listDir.mockResolvedValue([]);
    await createNoteQuick("/workspace", "Clipped from an automation command");
    expect(writeWorkspaceTextFile).toHaveBeenCalledWith(
      "/workspace",
      "Untitled.md",
      "Clipped from an automation command",
    );
  });
});

describe("createCanvasQuick", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("retries the numbered canvas name when the native create detects a race", async () => {
    listDir.mockResolvedValue([]);
    writeWorkspaceTextFile
      .mockRejectedValueOnce(new Error("already_exists: raced"))
      .mockResolvedValueOnce();

    const result = await createCanvasQuick("/workspace");

    expect(result).toEqual({
      path: "/workspace/Untitled canvas 2.canvas",
      name: "Untitled canvas 2.canvas",
    });
    expect(writeWorkspaceTextFile.mock.calls.map((call) => call[1])).toEqual([
      "Untitled canvas.canvas",
      "Untitled canvas 2.canvas",
    ]);
  });
});

describe("a quick create whose file is on disk", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listDir.mockReset();
    writeWorkspaceTextFile.mockReset();
    writeWorkspaceTextFile.mockResolvedValue();
  });

  const creators = [
    {
      kind: "note",
      create: () => createNoteQuick("/workspace"),
      name: "Untitled.md",
    },
    {
      kind: "canvas",
      create: () => createCanvasQuick("/workspace"),
      name: "Untitled canvas.canvas",
    },
    {
      kind: "drawing",
      create: () => createInkQuick("/workspace"),
      name: "Untitled drawing.ink",
    },
  ];

  it.each(creators)(
    "resolves a new $kind when only the tree refresh after the write fails",
    async ({ create, name }) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        listDir
          .mockResolvedValueOnce([])
          .mockRejectedValueOnce(new Error("listing failed"));

        await expect(create()).resolves.toEqual({
          path: `/workspace/${name}`,
          name,
        });
        expect(writeWorkspaceTextFile).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledTimes(1);
      } finally {
        warn.mockRestore();
      }
    },
  );

  it.each(creators)(
    "still rejects a new $kind when the write itself fails",
    async ({ create }) => {
      listDir.mockResolvedValue([]);
      writeWorkspaceTextFile.mockRejectedValueOnce(
        new Error("io_failure: No space left on device (os error 28)"),
      );

      await expect(create()).rejects.toThrow("No space left on device");
      expect(listDir).toHaveBeenCalledTimes(1);
    },
  );

  it.each(creators)(
    "still rejects a new $kind when the listing before the write fails",
    async ({ create }) => {
      listDir.mockRejectedValueOnce(new Error("listing failed"));

      await expect(create()).rejects.toThrow("listing failed");
      expect(writeWorkspaceTextFile).not.toHaveBeenCalled();
    },
  );
});

describe("createFolder", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a folder when the name is free", async () => {
    listDir.mockResolvedValue([]);
    const path = await createFolder("/workspace", "New Folder");
    expect(path).toBe("/workspace/New Folder");
    expect(createWorkspaceDir).toHaveBeenCalledWith("/workspace", "New Folder");
  });

  it("refuses to create a folder that already exists", async () => {
    listDir.mockResolvedValue([entry("New Folder", true)]);
    await expect(createFolder("/workspace", "New Folder")).rejects.toThrow(
      /already exists/,
    );
    expect(createWorkspaceDir).not.toHaveBeenCalled();
  });

  it("refuses a raced folder collision reported by the native boundary", async () => {
    listDir.mockResolvedValue([]);
    createWorkspaceDir.mockRejectedValueOnce(
      new Error("already_exists: target exists"),
    );

    await expect(createFolder("/workspace", "New Folder")).rejects.toThrow(
      '"New Folder" already exists in this folder.',
    );
  });

  it("rejects a folder name containing a path separator", async () => {
    await expect(createFolder("/workspace", "sub/New Folder")).rejects.toThrow(
      '"sub/New Folder" may not contain "/" or "\\".',
    );
    expect(createWorkspaceDir).not.toHaveBeenCalled();
    expect(listDir).not.toHaveBeenCalled();
  });
});

describe("listTemplates", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    workspaceSettings.value = DEFAULT_WORKSPACE_SETTINGS;
  });

  it("lists only Markdown files directly inside the configured templates folder", async () => {
    listDir.mockResolvedValue([
      entry("Meeting Notes.md"),
      entry("Weekly Review.MD"),
      entry("cover.png"),
      entry("Nested", true),
    ]);
    const templates = await listTemplates("/workspace");
    expect(listDir).toHaveBeenCalledWith("/workspace", "/workspace/Templates");
    expect(templates).toEqual([
      { name: "Meeting Notes.md", path: "/workspace/Meeting Notes.md" },
      { name: "Weekly Review.MD", path: "/workspace/Weekly Review.MD" },
    ]);
  });

  it("reads from the workspace's configured templates folder, not just the default", async () => {
    workspaceSettings.value = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      templatesFolder: "Notes/Snippets",
    };
    listDir.mockResolvedValue([]);
    await listTemplates("/workspace");
    expect(listDir).toHaveBeenCalledWith(
      "/workspace",
      "/workspace/Notes/Snippets",
    );
  });

  it("returns an empty list rather than throwing when the templates folder doesn't exist", async () => {
    listDir.mockRejectedValue(new Error("not found"));
    await expect(listTemplates("/workspace")).resolves.toEqual([]);
  });
});

describe("createNoteFromTemplate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const template = {
    name: "Meeting Notes.md",
    path: "/workspace/Templates/Meeting Notes.md",
  };

  it("copies the template's content verbatim into a note named after it", async () => {
    listDir.mockResolvedValue([]);
    readTextFile.mockResolvedValue("---\nagenda: []\n---\n\n# Notes\n");
    const result = await createNoteFromTemplate("/workspace", template);
    expect(result).toEqual({
      path: "/workspace/Meeting Notes.md",
      name: "Meeting Notes.md",
    });
    expect(readTextFile).toHaveBeenCalledWith(template.path);
    expect(writeWorkspaceTextFile).toHaveBeenCalledWith(
      "/workspace",
      "Meeting Notes.md",
      "---\nagenda: []\n---\n\n# Notes\n",
    );
  });

  it("counts up past an existing note with the template's name, the same way createNoteQuick does", async () => {
    listDir.mockResolvedValue([
      entry("Meeting Notes.md"),
      entry("Meeting Notes 2.md"),
    ]);
    readTextFile.mockResolvedValue("template body");
    const result = await createNoteFromTemplate("/workspace", template);
    expect(result).toEqual({
      path: "/workspace/Meeting Notes 3.md",
      name: "Meeting Notes 3.md",
    });
  });

  it("retries the next template-derived name after a native create collision", async () => {
    listDir.mockResolvedValue([]);
    readTextFile.mockResolvedValue("template body");
    writeWorkspaceTextFile
      .mockRejectedValueOnce(new Error("already_exists: raced"))
      .mockResolvedValueOnce();

    const result = await createNoteFromTemplate("/workspace", template);

    expect(result.name).toBe("Meeting Notes 2.md");
    expect(writeWorkspaceTextFile.mock.calls.map((call) => call[1])).toEqual([
      "Meeting Notes.md",
      "Meeting Notes 2.md",
    ]);
  });
});

describe("renameEntry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renames when the new name is free in the same folder", async () => {
    listDir.mockResolvedValue([entry("old.md")]);
    const newPath = await renameEntry("/workspace/old.md", "new.md");
    expect(newPath).toBe("/workspace/new.md");
    expect(renameWorkspacePath).toHaveBeenCalledWith(
      "/workspace",
      "old.md",
      "new.md",
    );
  });

  it("refuses to rename onto an existing sibling", async () => {
    listDir.mockResolvedValue([entry("old.md"), entry("taken.md")]);
    await expect(renameEntry("/workspace/old.md", "taken.md")).rejects.toThrow(
      /already exists/,
    );
    expect(renameWorkspacePath).not.toHaveBeenCalled();
  });

  it("refuses a raced rename collision reported after the sibling preflight", async () => {
    listDir.mockResolvedValue([entry("old.md")]);
    renameWorkspacePath.mockRejectedValueOnce(
      new Error("already_exists: target exists"),
    );

    await expect(renameEntry("/workspace/old.md", "taken.md")).rejects.toThrow(
      '"taken.md" already exists in this folder.',
    );
  });

  it("rejects a new name containing a path separator instead of silently diverging by platform", async () => {
    listDir.mockResolvedValue([entry("old.md")]);
    await expect(
      renameEntry("/workspace/old.md", "sub/renamed.md"),
    ).rejects.toThrow('"sub/renamed.md" may not contain "/" or "\\".');
    expect(renameWorkspacePath).not.toHaveBeenCalled();
  });
});

describe("deleteEntry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listDir.mockResolvedValue([]);
  });

  it("moves to the project trash by default", async () => {
    workspaceSettings.value = DEFAULT_WORKSPACE_SETTINGS;
    await deleteEntry("/workspace", "/workspace/note.md");
    expect(trashPath).toHaveBeenCalledWith("/workspace", "/workspace/note.md");
    expect(deleteWorkspacePathPermanent).not.toHaveBeenCalled();
  });

  it("deletes permanently when that workspace setting is chosen", async () => {
    workspaceSettings.value = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      deleteBehavior: "permanent",
    };
    await deleteEntry("/workspace", "/workspace/note.md");
    expect(deleteWorkspacePathPermanent).toHaveBeenCalledWith(
      "/workspace",
      "note.md",
    );
    expect(trashPath).not.toHaveBeenCalled();
  });
});

describe("runSearch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("matches by file name without needing to read that file's content", async () => {
    findAllFiles.mockResolvedValue([entry("Groceries.md")]);
    await runSearch("/workspace", "groc");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["Groceries.md"]);
    expect(readTextFilesBatch).not.toHaveBeenCalled();
  });

  it("falls back to content when the name doesn't match", async () => {
    findAllFiles.mockResolvedValue([entry("Diary.md")]);
    mockFileContents({ "/workspace/Diary.md": "Bought some milk today." });
    await runSearch("/workspace", "milk");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["Diary.md"]);
  });

  it("gets the file list from one native walk, not a per-directory listDir recursion", async () => {
    findAllFiles.mockResolvedValue([entry("note.md")]);
    await runSearch("/workspace", "note");
    expect(findAllFiles).toHaveBeenCalledTimes(1);
    expect(findAllFiles).toHaveBeenCalledWith("/workspace");
    expect(listDir).not.toHaveBeenCalled();
    expect(searchResults.value?.map((e) => e.name)).toEqual(["note.md"]);
  });

  it("does not try to read image files as text", async () => {
    findAllFiles.mockResolvedValue([entry("photo.png")]);
    await runSearch("/workspace", "zzz");
    expect(readTextFilesBatch).not.toHaveBeenCalled();
    expect(searchResults.value).toEqual([]);
  });

  it("skips a file that fails to read instead of failing the whole search", async () => {
    findAllFiles.mockResolvedValue([entry("a.md"), entry("b.md")]);
    mockFileContents({ "/workspace/b.md": "match this" });
    await runSearch("/workspace", "match");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["b.md"]);
  });

  it("clears results for an empty query without walking the workspace at all", async () => {
    await runSearch("/workspace", "   ");
    expect(searchResults.value).toBeNull();
    expect(findAllFiles).not.toHaveBeenCalled();
  });

  it("batches many files' content reads into far fewer native calls than one per file", async () => {
    const entries = Array.from({ length: 100 }, (_, i) => ({
      name: `note-${i}.md`,
      path: `/workspace/note-${i}.md`,
      isDir: false,
      size: 2 * 1024,
    }));
    findAllFiles.mockResolvedValue(entries);
    mockFileContents(
      Object.fromEntries(entries.map((e) => [e.path, "no match here"])),
    );
    await runSearch("/workspace", "zzz-nonexistent");
    expect(searchResults.value).toEqual([]);
    expect(readTextFilesBatch.mock.calls.length).toBeLessThan(10);
  });

  it("flushes a batch early once its combined size crosses SEARCH_BATCH_MAX_BYTES, even with few files", async () => {
    const bigFile = (name: string) => ({
      name,
      path: `/workspace/${name}`,
      isDir: false,
      size: 5 * 1024 * 1024,
    });
    const bigEntries = [
      bigFile("big1.md"),
      bigFile("big2.md"),
      bigFile("big3.md"),
    ];
    findAllFiles.mockResolvedValue(bigEntries);
    mockFileContents(
      Object.fromEntries(bigEntries.map((e) => [e.path, "no match"])),
    );
    await runSearch("/workspace", "zzz-nonexistent");
    expect(searchResults.value).toEqual([]);
    expect(readTextFilesBatch.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("never reads an exceptionally large file's content, the same as it skips an image", async () => {
    findAllFiles.mockResolvedValue([
      {
        name: "huge.md",
        path: "/workspace/huge.md",
        isDir: false,
        size: 100 * 1024 * 1024,
      },
    ]);
    await runSearch("/workspace", "zzz-nonexistent");
    expect(readTextFilesBatch).not.toHaveBeenCalled();
    expect(searchResults.value).toEqual([]);
  });

  it("treats a whole failed batch call as no content for every file in it, not a search failure", async () => {
    findAllFiles.mockResolvedValue([entry("a.md"), entry("b.md")]);
    readTextFilesBatch.mockRejectedValue(new Error("bridge call failed"));
    await runSearch("/workspace", "anything");
    expect(searchResults.value).toEqual([]);
  });
});

describe("runSearch: query operators", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    linkIndex.value = {
      backlinksByPath: new Map(),
      pathsByNoteName: new Map(),
      pathsByAlias: new Map(),
      aliasesByPath: new Map(),
      pathsByTag: new Map(),
      tagsByPath: new Map([
        ["/workspace/Project.md", ["work"]],
        ["/workspace/Journal.md", ["journal"]],
      ]),
      tasksByPath: new Map(),
    };
  });

  it("matches a tag: filter without reading any file content", async () => {
    findAllFiles.mockResolvedValue([entry("Project.md"), entry("Journal.md")]);
    await runSearch("/workspace", "tag:work");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["Project.md"]);
    expect(readTextFilesBatch).not.toHaveBeenCalled();
  });

  it("matches a path: filter as a substring of the path relative to the workspace root", async () => {
    findAllFiles.mockResolvedValue([
      entry("Project.md"),
      { name: "Journal.md", path: "/workspace/Notes/Journal.md", isDir: false },
    ]);
    await runSearch("/workspace", "path:Notes");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["Journal.md"]);
  });

  it("excludes a note matched by a negated tag: filter", async () => {
    findAllFiles.mockResolvedValue([entry("Project.md"), entry("Journal.md")]);
    await runSearch("/workspace", "-tag:work");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["Journal.md"]);
  });

  it("combines a tag: filter with a plain text term (AND)", async () => {
    findAllFiles.mockResolvedValue([entry("Project.md"), entry("Journal.md")]);
    mockFileContents({
      "/workspace/Project.md": "some content, no keyword here",
    });
    await runSearch("/workspace", "tag:work Project");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["Project.md"]);
    expect(readTextFilesBatch).not.toHaveBeenCalled();
  });

  it("still falls back to content for the text half of a combined query", async () => {
    findAllFiles.mockResolvedValue([entry("Project.md")]);
    mockFileContents({ "/workspace/Project.md": "mentions a deadline" });
    await runSearch("/workspace", "tag:work deadline");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["Project.md"]);
  });

  it("a tag: filter also matches a note tagged with a more specific nested tag", async () => {
    linkIndex.value = {
      ...linkIndex.value,
      tagsByPath: new Map([["/workspace/Project.md", ["work/leotheca"]]]),
    };
    findAllFiles.mockResolvedValue([entry("Project.md")]);
    await runSearch("/workspace", "tag:work");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["Project.md"]);
  });

  it("never reads content for a tag/path-only query with no matches either", async () => {
    findAllFiles.mockResolvedValue([entry("Project.md"), entry("Journal.md")]);
    await runSearch("/workspace", "tag:nonexistent");
    expect(searchResults.value).toEqual([]);
    expect(readTextFilesBatch).not.toHaveBeenCalled();
  });

  it("a failing tag: term skips the read a positive text term would otherwise need", async () => {
    findAllFiles.mockResolvedValue([entry("Journal.md")]);
    await runSearch("/workspace", "tag:work deadline");
    expect(searchResults.value).toEqual([]);
    expect(readTextFilesBatch).not.toHaveBeenCalled();
  });

  it("excludes a note whose real content contains a negated term, even combined with an already-satisfied tag: filter", async () => {
    linkIndex.value = {
      ...linkIndex.value,
      tagsByPath: new Map([["/workspace/Project.md", ["work"]]]),
    };
    findAllFiles.mockResolvedValue([entry("Project.md")]);
    mockFileContents({
      "/workspace/Project.md": "this mentions badword right here",
    });
    await runSearch("/workspace", "tag:work -badword");
    expect(searchResults.value).toEqual([]);
  });

  it("matches if either side of an OR is satisfied", async () => {
    linkIndex.value = {
      ...linkIndex.value,
      tagsByPath: new Map([
        ["/workspace/Project.md", ["work"]],
        ["/workspace/Journal.md", ["personal"]],
      ]),
    };
    findAllFiles.mockResolvedValue([
      entry("Project.md"),
      entry("Journal.md"),
      entry("Other.md"),
    ]);
    await runSearch("/workspace", "tag:work OR tag:personal");
    expect(searchResults.value?.map((e) => e.name).sort()).toEqual([
      "Journal.md",
      "Project.md",
    ]);
  });

  it("keeps a quoted phrase's spaces together as one term", async () => {
    findAllFiles.mockResolvedValue([entry("Notes.md")]);
    mockFileContents({
      "/workspace/Notes.md": "a note about exact phrase matching",
    });
    await runSearch("/workspace", '"exact phrase"');
    expect(searchResults.value?.map((e) => e.name)).toEqual(["Notes.md"]);
  });

  it("never reads file content for a tag-only OR query, even with multiple branches", async () => {
    findAllFiles.mockResolvedValue([
      entry("Project.md"),
      entry("Journal.md"),
      entry("Misc.md"),
    ]);
    await runSearch("/workspace", "tag:work OR tag:personal");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["Project.md"]);
    expect(readTextFilesBatch).not.toHaveBeenCalled();
  });

  it("does not crash when query is a bare tag: prefix with no value", async () => {
    findAllFiles.mockResolvedValue([entry("Project.md"), entry("Journal.md")]);
    mockFileContents({
      "/workspace/Project.md": "this line contains the literal text tag:",
      "/workspace/Journal.md": "nothing relevant here",
    });
    await runSearch("/workspace", "tag:");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["Project.md"]);
  });
});

describe("F-005: non-text files are never content-read (isTextFile whitelist)", async () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const nonTextEntries = [
    {
      name: "report.pdf",
      path: "/workspace/report.pdf",
      isDir: false,
      size: 1024,
    },
    {
      name: "video.mp4",
      path: "/workspace/video.mp4",
      isDir: false,
      size: 1024,
    },
    {
      name: "archive.zip",
      path: "/workspace/archive.zip",
      isDir: false,
      size: 1024,
    },
    {
      name: "installer.exe",
      path: "/workspace/installer.exe",
      isDir: false,
      size: 1024,
    },
    { name: "data.bin", path: "/workspace/data.bin", isDir: false, size: 1024 },
    { name: "disk.iso", path: "/workspace/disk.iso", isDir: false, size: 1024 },
    { name: "font.ttf", path: "/workspace/font.ttf", isDir: false, size: 1024 },
    {
      name: "font.woff2",
      path: "/workspace/font.woff2",
      isDir: false,
      size: 1024,
    },
    {
      name: "image.dat",
      path: "/workspace/image.dat",
      isDir: false,
      size: 1024,
    },
    {
      name: "setup.dmg",
      path: "/workspace/setup.dmg",
      isDir: false,
      size: 1024,
    },
  ];

  it("never sends a PDF's content to readTextFilesBatch", async () => {
    findAllFiles.mockResolvedValue(nonTextEntries);
    await runSearch("/workspace", "zzz-no-match");
    expect(readTextFilesBatch).not.toHaveBeenCalled();
    expect(searchResults.value).toEqual([]);
  });

  it("never sends a video, archive, or executable's content to readTextFilesBatch", async () => {
    findAllFiles.mockResolvedValue([
      {
        name: "video.mp4",
        path: "/workspace/video.mp4",
        isDir: false,
        size: 1024,
      },
      {
        name: "archive.zip",
        path: "/workspace/archive.zip",
        isDir: false,
        size: 1024,
      },
      {
        name: "installer.exe",
        path: "/workspace/installer.exe",
        isDir: false,
        size: 1024,
      },
    ]);
    await runSearch("/workspace", "zzz-no-match");
    expect(readTextFilesBatch).not.toHaveBeenCalled();
  });

  it("still matches non-text files by name but skips their content", async () => {
    findAllFiles.mockResolvedValue([
      {
        name: "archive.zip",
        path: "/workspace/archive.zip",
        isDir: false,
        size: 1024,
      },
    ]);
    await runSearch("/workspace", "archive");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["archive.zip"]);
  });

  it("still reads content for known text extensions (md, txt, html, json, js, py, sh)", async () => {
    const textEntries = [
      {
        name: "readme.md",
        path: "/workspace/readme.md",
        isDir: false,
        size: 1024,
      },
      {
        name: "notes.txt",
        path: "/workspace/notes.txt",
        isDir: false,
        size: 1024,
      },
      {
        name: "index.html",
        path: "/workspace/index.html",
        isDir: false,
        size: 1024,
      },
      {
        name: "config.json",
        path: "/workspace/config.json",
        isDir: false,
        size: 1024,
      },
      {
        name: "script.js",
        path: "/workspace/script.js",
        isDir: false,
        size: 1024,
      },
      { name: "app.py", path: "/workspace/app.py", isDir: false, size: 1024 },
      { name: "run.sh", path: "/workspace/run.sh", isDir: false, size: 1024 },
    ];
    findAllFiles.mockResolvedValue(textEntries);
    mockFileContents(
      Object.fromEntries(textEntries.map((e) => [e.path, "search term found"])),
    );
    await runSearch("/workspace", "search term");
    expect(searchResults.value?.map((e) => e.name).sort()).toEqual(
      textEntries.map((e) => e.name).sort(),
    );
  });
});

describe("F-005 follow-up: extension-less text files are content-searchable", async () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reads an extension-less file's content for matching (README, plain notes)", async () => {
    const entries = [
      { name: "README", path: "/workspace/README", isDir: false, size: 1024 },
      { name: "notes", path: "/workspace/notes", isDir: false, size: 2048 },
      {
        name: "Makefile",
        path: "/workspace/Makefile",
        isDir: false,
        size: 512,
      },
    ];
    findAllFiles.mockResolvedValue(entries);
    mockFileContents(
      Object.fromEntries(entries.map((e) => [e.path, "needle text inside"])),
    );
    await runSearch("/workspace", "needle");
    expect(searchResults.value?.map((e) => e.name).sort()).toEqual([
      "Makefile",
      "README",
      "notes",
    ]);
    expect(readTextFilesBatch).toHaveBeenCalled();
    const allPaths = readTextFilesBatch.mock.calls.flatMap((c) => c[0]);
    expect(allPaths).toContain("/workspace/README");
    expect(allPaths).toContain("/workspace/notes");
    expect(allPaths).toContain("/workspace/Makefile");
  });

  it("still matches an extension-less file by name when the content has no match", async () => {
    findAllFiles.mockResolvedValue([
      { name: "README", path: "/workspace/README", isDir: false, size: 1024 },
    ]);
    mockFileContents({ "/workspace/README": "no match here" });
    await runSearch("/workspace", "README");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["README"]);
  });

  it("does not treat a directory named without an extension as a text file", async () => {
    findAllFiles.mockResolvedValue([
      { name: "notes", path: "/workspace/notes", isDir: true },
      {
        name: "README",
        path: "/workspace/notes/README",
        isDir: false,
        size: 64,
      },
    ]);
    mockFileContents({ "/workspace/notes/README": "found in nested readme" });
    await runSearch("/workspace", "nested readme");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["README"]);
  });

  it("still skips a known binary extension even when the name looks note-like", async () => {
    findAllFiles.mockResolvedValue([
      {
        name: "archive.zip",
        path: "/workspace/archive.zip",
        isDir: false,
        size: 1024,
      },
    ]);
    mockFileContents({ "/workspace/archive.zip": "zip bytes not text" });
    await runSearch("/workspace", "zip");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["archive.zip"]);
    expect(readTextFilesBatch).not.toHaveBeenCalled();
  });
});

describe("F-005: batch size bound prevents overshoot (3 × 5 MB files)", async () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("three 5 MB files split into multiple batches instead of going out at 15 MB", async () => {
    const bigFiles = [
      {
        name: "big1.md",
        path: "/workspace/big1.md",
        isDir: false,
        size: 5 * 1024 * 1024,
      },
      {
        name: "big2.md",
        path: "/workspace/big2.md",
        isDir: false,
        size: 5 * 1024 * 1024,
      },
      {
        name: "big3.md",
        path: "/workspace/big3.md",
        isDir: false,
        size: 5 * 1024 * 1024,
      },
    ];
    findAllFiles.mockResolvedValue(bigFiles);
    mockFileContents(
      Object.fromEntries(bigFiles.map((e) => [e.path, "no match"])),
    );
    await runSearch("/workspace", "zzz-nonexistent");
    expect(searchResults.value).toEqual([]);
    expect(readTextFilesBatch.mock.calls.length).toBeGreaterThanOrEqual(2);
    const totalBytes = readTextFilesBatch.mock.calls.reduce((sum, call) => {
      return sum + call[0].length * (5 * 1024 * 1024);
    }, 0);
    expect(totalBytes).toBeLessThanOrEqual(15 * 1024 * 1024 + 5 * 1024 * 1024);
  });

  it("a file at exactly SEARCH_BATCH_MAX_BYTES goes out in its own batch", async () => {
    const entry = {
      name: "exact.md",
      path: "/workspace/exact.md",
      isDir: false,
      size: 8 * 1024 * 1024,
    };
    findAllFiles.mockResolvedValue([entry]);
    mockFileContents({ "/workspace/exact.md": "no match" });
    await runSearch("/workspace", "zzz-nonexistent");
    expect(readTextFilesBatch).toHaveBeenCalledTimes(1);
    const batch = readTextFilesBatch.mock.calls[0] as [string[]];
    expect(batch[0]).toEqual(["/workspace/exact.md"]);
  });
});

describe("F-005: conservative unknown-size default prevents batch blending", async () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("unknown-size entries assume a large default so batches stay bounded", async () => {
    const entries = [
      { name: "a.md", path: "/workspace/a.md", isDir: false },
      { name: "b.md", path: "/workspace/b.md", isDir: false },
    ];
    findAllFiles.mockResolvedValue(entries);
    mockFileContents({
      "/workspace/a.md": "no match",
      "/workspace/b.md": "no match",
    });
    await runSearch("/workspace", "zzz-nonexistent");
    expect(readTextFilesBatch).toHaveBeenCalledTimes(2);
    expect(readTextFilesBatch.mock.calls[0][0]).toEqual(["/workspace/a.md"]);
    expect(readTextFilesBatch.mock.calls[1][0]).toEqual(["/workspace/b.md"]);
  });

  it("three unknown-size entries produce three batches of 1 each", async () => {
    const entries = [
      { name: "x.md", path: "/workspace/x.md", isDir: false },
      { name: "y.md", path: "/workspace/y.md", isDir: false },
      { name: "z.md", path: "/workspace/z.md", isDir: false },
    ];
    findAllFiles.mockResolvedValue(entries);
    mockFileContents(
      Object.fromEntries(entries.map((e) => [e.path, "no match"])),
    );
    await runSearch("/workspace", "zzz-nonexistent");
    expect(readTextFilesBatch.mock.calls.length).toBe(3);
    expect(readTextFilesBatch.mock.calls[0][0].length).toBe(1);
    expect(readTextFilesBatch.mock.calls[1][0].length).toBe(1);
    expect(readTextFilesBatch.mock.calls[2][0].length).toBe(1);
  });

  it("known-size entries still batch normally alongside unknown-size ones", async () => {
    const entries = [
      {
        name: "small1.md",
        path: "/workspace/small1.md",
        isDir: false,
        size: 1024,
      },
      {
        name: "small2.md",
        path: "/workspace/small2.md",
        isDir: false,
        size: 1024,
      },
      { name: "unknown.md", path: "/workspace/unknown.md", isDir: false },
    ];
    findAllFiles.mockResolvedValue(entries);
    mockFileContents(
      Object.fromEntries(entries.map((e) => [e.path, "no match"])),
    );
    await runSearch("/workspace", "zzz-nonexistent");
    expect(readTextFilesBatch).toHaveBeenCalledTimes(1);
    const batch = readTextFilesBatch.mock.calls[0] as [string[]];
    expect(batch[0].length).toBe(3);
  });

  it("entries with realistic sizes still batch tightly", async () => {
    const entries = Array.from({ length: 100 }, (_, i) => ({
      name: `n${i}.md`,
      path: `/workspace/n${i}.md`,
      isDir: false,
      size: 2 * 1024,
    }));
    findAllFiles.mockResolvedValue(entries);
    mockFileContents(
      Object.fromEntries(entries.map((e) => [e.path, "no match"])),
    );
    await runSearch("/workspace", "zzz-nonexistent");
    expect(readTextFilesBatch.mock.calls.length).toBeLessThan(10);
  });
});

describe("renameEntry and deleteEntry forget stale expand/selection state", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listDir.mockResolvedValue([]);
    expandedDirs.value = new Set([
      "/workspace/folder",
      "/workspace/folder/nested",
      "/workspace/other",
    ]);
    dirChildren.value = new Map([
      ["/workspace/folder", [entry("nested", true)]],
      ["/workspace/folder/nested", [entry("child.md")]],
      ["/workspace/other", [entry("x.md")]],
    ]);
    selectedDir.value = "/workspace/folder/nested";
  });

  it("renameEntry clears expand/children state for the old path and anything nested under it", async () => {
    await renameEntry("/workspace/folder", "renamed");
    expect(expandedDirs.value.has("/workspace/folder")).toBe(false);
    expect(expandedDirs.value.has("/workspace/folder/nested")).toBe(false);
    expect(expandedDirs.value.has("/workspace/other")).toBe(true);
    expect(dirChildren.value.has("/workspace/folder")).toBe(false);
    expect(dirChildren.value.has("/workspace/folder/nested")).toBe(false);
    expect(dirChildren.value.has("/workspace/other")).toBe(true);
  });

  it("renameEntry clears the selected folder when it was under the renamed path", async () => {
    await renameEntry("/workspace/folder", "renamed");
    expect(selectedDir.value).toBeNull();
  });

  it("renameEntry leaves the selected folder alone when it wasn't affected", async () => {
    selectedDir.value = "/workspace/other";
    await renameEntry("/workspace/folder", "renamed");
    expect(selectedDir.value).toBe("/workspace/other");
  });

  it("deleteEntry clears expand/children/selection state for the deleted path", async () => {
    await deleteEntry("/workspace", "/workspace/folder");
    expect(expandedDirs.value.has("/workspace/folder")).toBe(false);
    expect(expandedDirs.value.has("/workspace/folder/nested")).toBe(false);
    expect(dirChildren.value.has("/workspace/folder/nested")).toBe(false);
    expect(selectedDir.value).toBeNull();
  });
});

describe("toggleExpanded and loadChildren", () => {
  it("loadChildren stores what it loaded, keyed by path", async () => {
    listDir.mockResolvedValue([entry("a.md")]);
    await loadChildren("/workspace");
    expect(dirChildren.value.get("/workspace")?.map((e) => e.name)).toEqual([
      "a.md",
    ]);
  });

  it("toggleExpanded flips a path in and back out of the expanded set", () => {
    expandedDirs.value = new Set();
    toggleExpanded("/workspace/folder");
    expect(expandedDirs.value.has("/workspace/folder")).toBe(true);
    toggleExpanded("/workspace/folder");
    expect(expandedDirs.value.has("/workspace/folder")).toBe(false);
  });
});

describe("expandAll", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("expands every directory the native walk found and reconstructs each directory's children, including one with nothing directly inside it", async () => {
    findAllEntries.mockResolvedValue([
      { name: "notes", path: "/workspace/notes", isDir: true },
      { name: "a.md", path: "/workspace/notes/a.md", isDir: false },
      { name: "empty", path: "/workspace/notes/empty", isDir: true },
      { name: "b.md", path: "/workspace/b.md", isDir: false },
    ]);

    await expandAll("/workspace");

    expect(expandedDirs.value).toEqual(
      new Set(["/workspace", "/workspace/notes", "/workspace/notes/empty"]),
    );
    expect(
      dirChildren.value
        .get("/workspace")
        ?.map((e) => e.name)
        .sort(),
    ).toEqual(["b.md", "notes"]);
    expect(
      dirChildren.value
        .get("/workspace/notes")
        ?.map((e) => e.name)
        .sort(),
    ).toEqual(["a.md", "empty"]);
    expect(dirChildren.value.get("/workspace/notes/empty")).toEqual([]);
  });

  it("expands a workspace with nothing in it at all to just the root, with no children", async () => {
    findAllEntries.mockResolvedValue([]);

    await expandAll("/workspace");

    expect(expandedDirs.value).toEqual(new Set(["/workspace"]));
    expect(dirChildren.value.get("/workspace")).toEqual([]);
  });
});

describe("expandFirstLevel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    expandedDirs.value = new Set();
    dirChildren.value = new Map();
  });

  it("loads the root and expands each of its immediate subdirectories, but not their own children", async () => {
    const nested: FsEntry = {
      name: "nested",
      path: "/workspace/notes/nested",
      isDir: true,
    };
    listDir.mockImplementation(async (_workspaceRoot: string, path: string) => {
      if (path === "/workspace") return [entry("notes", true), entry("a.md")];
      if (path === "/workspace/notes") return [nested];
      return [];
    });

    await expandFirstLevel("/workspace");

    expect(expandedDirs.value).toEqual(new Set(["/workspace/notes"]));
    expect(dirChildren.value.get("/workspace")?.map((e) => e.name)).toEqual([
      "notes",
      "a.md",
    ]);
    expect(
      dirChildren.value.get("/workspace/notes")?.map((e) => e.name),
    ).toEqual(["nested"]);
    expect(dirChildren.value.has("/workspace/notes/nested")).toBe(false);
    expect(listDir).toHaveBeenCalledTimes(2);
  });

  it("does nothing beyond loading the root when it has no subdirectories", async () => {
    listDir.mockImplementation(async (_workspaceRoot: string, path: string) =>
      path === "/workspace" ? [entry("a.md"), entry("b.md")] : [],
    );

    await expandFirstLevel("/workspace");

    expect(expandedDirs.value).toEqual(new Set());
    expect(listDir).toHaveBeenCalledTimes(1);
  });

  it("still expands the subdirectories whose listing succeeds when another one's listing rejects", async () => {
    listDir.mockImplementation(async (_workspaceRoot: string, path: string) => {
      if (path === "/workspace")
        return [entry("good", true), entry("bad", true)];
      if (path === "/workspace/bad") throw new Error("permission denied");
      return [];
    });

    await expandFirstLevel("/workspace");

    expect(expandedDirs.value).toEqual(
      new Set(["/workspace/good", "/workspace/bad"]),
    );
    expect(dirChildren.value.get("/workspace/good")).toEqual([]);
    expect(dirChildren.value.has("/workspace/bad")).toBe(false);
  });
});

describe("recent-notes widget list-length contract", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findAllFiles.mockResolvedValue([]);
  });

  it("exports a positive named constant for the widget list length", async () => {
    const { RECENT_NOTES_WIDGET_MAX } = await import("./fileTreeStore");
    expect(typeof RECENT_NOTES_WIDGET_MAX).toBe("number");
    expect(RECENT_NOTES_WIDGET_MAX).toBeGreaterThan(0);
  });

  it("selectRecentNotes returns at most RECENT_NOTES_WIDGET_MAX entries", async () => {
    const { RECENT_NOTES_WIDGET_MAX, selectRecentNotes } =
      await import("./fileTreeStore");
    const total = RECENT_NOTES_WIDGET_MAX + 10;
    const files: FsEntry[] = Array.from({ length: total }, (_, i) => ({
      name: `note-${i}.md`,
      path: `/workspace/note-${i}.md`,
      isDir: false,
      mtime: 1000 + i,
    }));
    const result = selectRecentNotes(files);
    expect(result.length).toBe(RECENT_NOTES_WIDGET_MAX);
    expect(result[0].label).toBe(`note-${total - 1}`);
    expect(result[result.length - 1].label).toBe(
      `note-${total - RECENT_NOTES_WIDGET_MAX}`,
    );
  });

  it("selectRecentNotes excludes directories and non-markdown files", async () => {
    const { selectRecentNotes } = await import("./fileTreeStore");
    const files: FsEntry[] = [
      { name: "dir", path: "/workspace/dir", isDir: true, mtime: 9999 },
      {
        name: "readme.txt",
        path: "/workspace/readme.txt",
        isDir: false,
        mtime: 9998,
      },
      { name: "a.md", path: "/workspace/a.md", isDir: false, mtime: 100 },
      { name: "b.md", path: "/workspace/b.md", isDir: false, mtime: 200 },
    ];
    const result = selectRecentNotes(files);
    expect(result).toHaveLength(2);
    expect(result.map((e) => e.label)).toEqual(["b", "a"]);
  });

  it("selectRecentNotes returns empty array when no markdown files exist", async () => {
    const { selectRecentNotes } = await import("./fileTreeStore");
    const files: FsEntry[] = [
      { name: "dir", path: "/workspace/dir", isDir: true, mtime: 9999 },
      {
        name: "img.png",
        path: "/workspace/img.png",
        isDir: false,
        mtime: 9998,
      },
    ];
    expect(selectRecentNotes(files)).toEqual([]);
  });

  it("disambiguates same-named notes in different folders by relative path", async () => {
    const { selectRecentNotes } = await import("./fileTreeStore");
    const files: FsEntry[] = [
      {
        name: "Note.md",
        path: "/workspace/a/Note.md",
        isDir: false,
        mtime: 100,
      },
      {
        name: "Note.md",
        path: "/workspace/b/Note.md",
        isDir: false,
        mtime: 200,
      },
    ];
    const result = selectRecentNotes(files, "/workspace");
    expect(result).toHaveLength(2);
    const labels = result.map((e) => e.label);
    expect(new Set(labels).size).toBe(2);
    expect(labels).toContain("a/Note");
    expect(labels).toContain("b/Note");
  });

  it("uses bare basename for notes at the workspace root", async () => {
    const { selectRecentNotes } = await import("./fileTreeStore");
    const files: FsEntry[] = [
      { name: "root.md", path: "/workspace/root.md", isDir: false, mtime: 100 },
    ];
    const result = selectRecentNotes(files, "/workspace");
    expect(result[0].label).toBe("root");
  });

  it("handles deeply nested notes with correct relative path labels", async () => {
    const { selectRecentNotes } = await import("./fileTreeStore");
    const files: FsEntry[] = [
      {
        name: "deep.md",
        path: "/workspace/x/y/deep.md",
        isDir: false,
        mtime: 100,
      },
    ];
    const result = selectRecentNotes(files, "/workspace");
    expect(result[0].label).toBe("x/y/deep");
  });
});

describe("recent-notes widget sync: platform gate + coalescing", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    isAndroid.mockReturnValue(false);
    updateRecentNotesWidget.mockResolvedValue(undefined);
    findAllFiles.mockResolvedValue([
      { name: "a.md", path: "/workspace/a.md", isDir: false, mtime: 1 },
      { name: "b.md", path: "/workspace/b.md", isDir: false, mtime: 2 },
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
    void import("./fileTreeStore").then(({ _resetRecentNotesSyncForTest }) =>
      _resetRecentNotesSyncForTest(),
    );
  });

  it("no-ops (no walk, no bridge call) when isAndroid is false", async () => {
    const { syncRecentNotesWidget } = await import("./fileTreeStore");
    isAndroid.mockReturnValue(false);
    await syncRecentNotesWidget("/workspace");
    await Promise.resolve();
    expect(findAllFiles).not.toHaveBeenCalled();
    expect(updateRecentNotesWidget).not.toHaveBeenCalled();
  });

  it("desktop no-op: resolves immediately without scheduling any timer", async () => {
    const { syncRecentNotesWidget } = await import("./fileTreeStore");
    isAndroid.mockReturnValue(false);
    findAllFiles.mockClear();
    updateRecentNotesWidget.mockClear();
    const p = syncRecentNotesWidget("/workspace");
    await p;
    await vi.advanceTimersByTimeAsync(5000);
    expect(findAllFiles).not.toHaveBeenCalled();
    expect(updateRecentNotesWidget).not.toHaveBeenCalled();
  });

  it("walks once and pushes the selected notes when isAndroid is true", async () => {
    const { syncRecentNotesWidget } = await import("./fileTreeStore");
    isAndroid.mockReturnValue(true);
    const p = syncRecentNotesWidget("/workspace");
    await vi.advanceTimersByTimeAsync(400);
    await p;
    expect(findAllFiles).toHaveBeenCalledTimes(1);
    expect(findAllFiles).toHaveBeenCalledWith("/workspace");
    expect(updateRecentNotesWidget).toHaveBeenCalledTimes(1);
    const entries = updateRecentNotesWidget.mock.calls[0][0];
    expect(entries).toHaveLength(2);
    expect(entries[0].label).toBe("b");
    expect(entries[0].path).toBe("/workspace/b.md");
    expect(entries[1].label).toBe("a");
    expect(entries[1].path).toBe("/workspace/a.md");
  });

  it("coalesces a burst of mutations into a single walk + bridge call", async () => {
    const { syncRecentNotesWidget } = await import("./fileTreeStore");
    isAndroid.mockReturnValue(true);
    findAllFiles.mockClear();
    updateRecentNotesWidget.mockClear();
    const burst = [
      syncRecentNotesWidget("/workspace"),
      syncRecentNotesWidget("/workspace"),
      syncRecentNotesWidget("/workspace"),
    ];
    await vi.advanceTimersByTimeAsync(400);
    await Promise.all(burst);
    expect(findAllFiles).toHaveBeenCalledTimes(1);
    expect(updateRecentNotesWidget).toHaveBeenCalledTimes(1);
  });

  it("does not throw and still resolves when the native bridge call fails", async () => {
    const { syncRecentNotesWidget } = await import("./fileTreeStore");
    isAndroid.mockReturnValue(true);
    findAllFiles.mockClear();
    updateRecentNotesWidget.mockClear();
    updateRecentNotesWidget.mockRejectedValue(new Error("bridge down"));
    const p = syncRecentNotesWidget("/workspace");
    await vi.advanceTimersByTimeAsync(400);
    await expect(p).resolves.toBeUndefined();
    expect(findAllFiles).toHaveBeenCalledTimes(1);
  });

  it("diagnostic: two calls both resolve", async () => {
    const { syncRecentNotesWidget } = await import("./fileTreeStore");
    isAndroid.mockReturnValue(true);
    const p1 = syncRecentNotesWidget("/workspace");
    syncRecentNotesWidget("/workspace");
    await vi.advanceTimersByTimeAsync(400);
    const r1 = await Promise.race([p1, Promise.reject(new Error("p1 hung"))]);
    expect(r1).toBeUndefined();
  });
});

describe("runSearch – folder + contents exclusion", () => {
  beforeEach(() => {
    vi.useRealTimers();
    readTextFilesBatch.mockResolvedValue([]);
  });

  it("excludes a matching folder and its direct children from search results", async () => {
    const ws = "/workspace";
    findAllFiles.mockResolvedValue([
      { name: "archive", path: `${ws}/archive`, isDir: true },
      { name: "old.md", path: `${ws}/archive/old.md`, isDir: false },
      { name: "root.md", path: `${ws}/root.md`, isDir: false },
    ]);
    await runSearch(ws, "-archive");
    const names = searchResults.value?.map((e) => e.name) ?? [];
    expect(names).toEqual(["root.md"]);
  });

  it("excludes files in subfolders of the matching folder (deep tree)", async () => {
    const ws = "/workspace";
    findAllFiles.mockResolvedValue([
      { name: "archive", path: `${ws}/archive`, isDir: true },
      { name: "sub", path: `${ws}/archive/sub`, isDir: true },
      { name: "deep.md", path: `${ws}/archive/sub/deep.md`, isDir: false },
      { name: "root.md", path: `${ws}/root.md`, isDir: false },
    ]);
    await runSearch(ws, "-archive");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["root.md"]);
  });

  it("does NOT exclude a file in a folder whose name only contains the term", async () => {
    const ws = "/workspace";
    findAllFiles.mockResolvedValue([
      { name: "archivex", path: `${ws}/archivex`, isDir: true },
      { name: "note.md", path: `${ws}/archivex/note.md`, isDir: false },
      { name: "archive", path: `${ws}/archive`, isDir: true },
      { name: "old.md", path: `${ws}/archive/old.md`, isDir: false },
      { name: "root.md", path: `${ws}/root.md`, isDir: false },
    ]);
    await runSearch(ws, "-archive");
    const names = searchResults.value?.map((e) => e.name) ?? [];
    expect(names).toContain("note.md");
    expect(names).not.toContain("old.md");
    expect(names).toContain("root.md");
  });

  it("does NOT exclude a file whose own name matches the negated term (content-filter territory)", async () => {
    const ws = "/workspace";
    findAllFiles.mockResolvedValue([
      { name: "archive.md", path: `${ws}/archive.md`, isDir: false },
      { name: "archive", path: `${ws}/archive`, isDir: true },
      { name: "old.md", path: `${ws}/archive/old.md`, isDir: false },
    ]);
    readTextFilesBatch.mockImplementation(async () => []);
    await runSearch(ws, "-archive");
    expect(searchResults.value ?? []).toEqual([]);
  });

  it("excludes a file in a middle path segment matching the negated term", async () => {
    const ws = "/workspace";
    findAllFiles.mockResolvedValue([
      { name: "top", path: `${ws}/top`, isDir: true },
      { name: "middle", path: `${ws}/top/middle`, isDir: true },
      { name: "bottom.md", path: `${ws}/top/middle/bottom.md`, isDir: false },
      { name: "root.md", path: `${ws}/root.md`, isDir: false },
    ]);
    await runSearch(ws, "-middle");
    const names = searchResults.value?.map((e) => e.name) ?? [];
    expect(names).not.toContain("bottom.md");
    expect(names).toContain("root.md");
  });

  it("handles case-insensitive folder exclusion", async () => {
    const ws = "/workspace";
    findAllFiles.mockResolvedValue([
      { name: "Archive", path: `${ws}/Archive`, isDir: true },
      { name: "old.md", path: `${ws}/Archive/old.md`, isDir: false },
      { name: "root.md", path: `${ws}/root.md`, isDir: false },
    ]);
    await runSearch(ws, "-archive");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["root.md"]);
  });
});

describe("runSearch: search result sort order", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    workspaceSettings.value = { ...DEFAULT_WORKSPACE_SETTINGS };
  });

  it("ranks a name match above a content-only match when sorting by relevance", async () => {
    const ws = "/workspace";
    findAllFiles.mockResolvedValue([
      { name: "diary.md", path: `${ws}/diary.md`, isDir: false },
      { name: "milk list.md", path: `${ws}/milk list.md`, isDir: false },
    ]);
    mockFileContents({ [`${ws}/diary.md`]: "Bought some milk today." });
    await runSearch(ws, "milk");
    expect(searchResults.value?.map((e) => e.name)).toEqual([
      "milk list.md",
      "diary.md",
    ]);
  });

  it("ranks an exact or prefix name hit above a mid-word name hit and breaks ties by name", async () => {
    const ws = "/workspace";
    const files = [
      "zebra milk.md",
      "buttermilk.md",
      "milk.md",
      "milk shake.md",
      "apple milk.md",
    ];
    findAllFiles.mockResolvedValue(
      files.map((name) => ({ name, path: `${ws}/${name}`, isDir: false })),
    );
    mockFileContents({});
    await runSearch(ws, "milk");
    expect(searchResults.value?.map((e) => e.name)).toEqual([
      "milk.md",
      "milk shake.md",
      "apple milk.md",
      "zebra milk.md",
      "buttermilk.md",
    ]);
  });

  it("falls back to a dense subsequence of the name when nothing matches as text", async () => {
    const ws = "/workspace";
    findAllFiles.mockResolvedValue([
      { name: "milk list.md", path: `${ws}/milk list.md`, isDir: false },
      { name: "diary.md", path: `${ws}/diary.md`, isDir: false },
    ]);
    mockFileContents({});
    await runSearch(ws, "mlk");
    expect(searchResults.value?.map((e) => e.name)).toEqual(["milk list.md"]);
  });

  it("lists a fuzzy name hit after every substring hit", async () => {
    const ws = "/workspace";
    findAllFiles.mockResolvedValue([
      { name: "milk list.md", path: `${ws}/milk list.md`, isDir: false },
      { name: "diary.md", path: `${ws}/diary.md`, isDir: false },
    ]);
    mockFileContents({ [`${ws}/diary.md`]: "mlk" });
    await runSearch(ws, "mlk");
    expect(searchResults.value?.map((e) => e.name)).toEqual([
      "diary.md",
      "milk list.md",
    ]);
  });

  it("does not use the fuzzy fallback for short queries, operators or note content", async () => {
    const ws = "/workspace";
    findAllFiles.mockResolvedValue([
      { name: "milk list.md", path: `${ws}/milk list.md`, isDir: false },
      { name: "diary.md", path: `${ws}/diary.md`, isDir: false },
    ]);
    mockFileContents({ [`${ws}/diary.md`]: "bought some mlik today" });
    for (const q of ["mk", "mlk OR mlk", "mlk -diary", "tag:mlk"]) {
      await runSearch(ws, q);
      expect(searchResults.value).toEqual([]);
    }
    await runSearch(ws, "mlik");
    expect(searchResults.value?.map((e) => e.name)).toEqual([
      "diary.md",
      "milk list.md",
    ]);
  });

  it("caps the fuzzy hits and orders them by score, name and path", async () => {
    const ws = "/workspace";
    const names = Array.from({ length: 50 }, (_, i) => `milk ${i}.md`);
    findAllFiles.mockResolvedValue(
      names.map((name) => ({ name, path: `${ws}/${name}`, isDir: false })),
    );
    mockFileContents({});
    await runSearch(ws, "mlk");
    const found = searchResults.value?.map((e) => e.name) ?? [];
    expect(found).toHaveLength(20);
    expect(found).toEqual(
      [...found].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true }),
      ),
    );
  });

  it("stays fast on a large tree where nothing matches", async () => {
    const ws = "/workspace";
    let reads = 0;
    const tree = (size: number): FsEntry[] =>
      Array.from({ length: size }, (_, i) => ({
        get name() {
          reads += 1;
          return `note number ${i} about gardening.md`;
        },
        get path() {
          reads += 1;
          return `${ws}/folder${i % 50}/note number ${i} about gardening.md`;
        },
        isDir: false,
      }));
    mockFileContents({});
    const readsPerEntry: number[] = [];
    for (const size of [500, 2000]) {
      findAllFiles.mockResolvedValue(tree(size));
      reads = 0;
      await runSearch(ws, "xqz");
      expect(searchResults.value).toEqual([]);
      readsPerEntry.push(reads / size);
    }
    expect(readsPerEntry[1]).toBeLessThanOrEqual(readsPerEntry[0]);
    expect(readsPerEntry[1]).toBeLessThan(20);
  });

  it("lists notes with a transposed or mistyped word after every other hit", async () => {
    const ws = "/workspace";
    findAllFiles.mockResolvedValue([
      { name: "mlik notes.md", path: `${ws}/mlik notes.md`, isDir: false },
      { name: "diary.md", path: `${ws}/diary.md`, isDir: false },
      { name: "plan.md", path: `${ws}/plan.md`, isDir: false },
      { name: "milkshake.md", path: `${ws}/milkshake.md`, isDir: false },
      { name: "other.md", path: `${ws}/other.md`, isDir: false },
    ]);
    mockFileContents({
      [`${ws}/diary.md`]: "Bought some mlik today.",
      [`${ws}/plan.md`]: "Nothing to see",
      [`${ws}/other.md`]: "the mulk was cold",
    });
    await runSearch(ws, "milk");
    expect(searchResults.value?.map((e) => e.name)).toEqual([
      "milkshake.md",
      "mlik notes.md",
      "diary.md",
      "other.md",
    ]);
  });

  it("does not apply typo tolerance to operators, quotes or short queries", async () => {
    const ws = "/workspace";
    findAllFiles.mockResolvedValue([
      { name: "diary.md", path: `${ws}/diary.md`, isDir: false },
    ]);
    mockFileContents({ [`${ws}/diary.md`]: "Bought some mlik today." });
    for (const q of [
      "milk OR tea",
      "milk -tea",
      "tag:milk",
      "path:milk",
      '"milk"',
      "mil",
    ]) {
      await runSearch(ws, q);
      expect(searchResults.value).toEqual([]);
    }
  });

  it("caps the typo hits at 20", async () => {
    const ws = "/workspace";
    const names = Array.from({ length: 50 }, (_, i) => `note ${i}.md`);
    findAllFiles.mockResolvedValue(
      names.map((name) => ({ name, path: `${ws}/${name}`, isDir: false })),
    );
    mockFileContents(
      Object.fromEntries(names.map((n) => [`${ws}/${n}`, "some mlik here"])),
    );
    await runSearch(ws, "milk");
    expect(searchResults.value).toHaveLength(20);
  });

  it("looks at each note the same number of times with typo tolerance on a large tree", async () => {
    const ws = "/workspace";
    let reads = 0;
    const readsPerEntry: number[] = [];
    for (const size of [500, 4000]) {
      const names = Array.from(
        { length: size },
        (_, i) => `note number ${i} about gardening.md`,
      );
      findAllFiles.mockResolvedValue(
        names.map((name) => ({
          get name() {
            reads += 1;
            return name;
          },
          get path() {
            reads += 1;
            return `${ws}/${name}`;
          },
          isDir: false,
        })),
      );
      mockFileContents(
        Object.fromEntries(
          names.map((name) => [
            `${ws}/${name}`,
            "Soil, seeds and compost help the garden grow every season.",
          ]),
        ),
      );
      reads = 0;
      await runSearch(ws, "compots");
      expect(searchResults.value).toHaveLength(20);
      readsPerEntry.push(reads / size);
    }
    expect(readsPerEntry[1]).toBeLessThanOrEqual(readsPerEntry[0] * 1.1);
    expect(readsPerEntry[1]).toBeLessThan(20);
  });

  it("sorts by name A→Z regardless of discovery order when mode is name", async () => {
    const ws = "/workspace";
    findAllFiles.mockResolvedValue([
      { name: "milk list.md", path: `${ws}/milk list.md`, isDir: false },
      { name: "diary.md", path: `${ws}/diary.md`, isDir: false },
    ]);
    mockFileContents({ [`${ws}/diary.md`]: "Bought some milk today." });
    workspaceSettings.value = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      searchSortMode: "name",
    };
    await runSearch(ws, "milk");
    expect(searchResults.value?.map((e) => e.name)).toEqual([
      "diary.md",
      "milk list.md",
    ]);
  });

  it("sorts by mtime descending when mode is modified", async () => {
    const ws = "/workspace";
    const OLD = 1700000000000;
    const NEW = 1762500000000;
    findAllFiles.mockResolvedValue([
      { name: "old.md", path: `${ws}/old.md`, isDir: false, mtime: OLD },
      { name: "new.md", path: `${ws}/new.md`, isDir: false, mtime: NEW },
      {
        name: "milk.md",
        path: `${ws}/milk.md`,
        isDir: false,
        mtime: OLD + 1000,
      },
    ]);
    mockFileContents({
      [`${ws}/old.md`]: "milk",
      [`${ws}/new.md`]: "milk",
      [`${ws}/milk.md`]: "milk",
    });
    workspaceSettings.value = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      searchSortMode: "modified",
    };
    await runSearch(ws, "milk");
    expect(searchResults.value?.map((e) => e.name)).toEqual([
      "new.md",
      "milk.md",
      "old.md",
    ]);
  });

  it("matches content in name mode too (sorting, not restricting) — name mode still reads content for matching", async () => {
    const ws = "/workspace";
    findAllFiles.mockResolvedValue([
      { name: "milk list.md", path: `${ws}/milk list.md`, isDir: false },
      { name: "diary.md", path: `${ws}/diary.md`, isDir: false },
    ]);
    mockFileContents({ [`${ws}/diary.md`]: "Bought some milk today." });
    workspaceSettings.value = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      searchSortMode: "name",
    };
    await runSearch(ws, "milk");
    expect(searchResults.value?.map((e) => e.name)).toEqual([
      "diary.md",
      "milk list.md",
    ]);
  });
});

describe("toggleSearchSortMode", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    workspaceSettings.value = { ...DEFAULT_WORKSPACE_SETTINGS };
  });

  it("cycles relevance → name → modified → relevance", () => {
    toggleSearchSortMode();
    expect(workspaceSettings.value.searchSortMode).toBe("name");
    toggleSearchSortMode();
    expect(workspaceSettings.value.searchSortMode).toBe("modified");
    toggleSearchSortMode();
    expect(workspaceSettings.value.searchSortMode).toBe("relevance");
  });

  it("persists the new mode through updateWorkspaceSettings, not just in the in-memory store", async () => {
    const settingsModule = await import("../settings/store");
    vi.spyOn(settingsModule, "updateWorkspaceSettings");
    await toggleSearchSortMode();
    expect(settingsModule.updateWorkspaceSettings).toHaveBeenCalledWith({
      searchSortMode: "name",
    });
    vi.restoreAllMocks();
  });
});

describe("native failures on fire-and-forget entrypoints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    expandedDirs.value = new Set();
    dirChildren.value = new Map();
    searchResults.value = [entry("stale.md")];
  });

  it("runSearch resolves when the native file walk fails, and clears stale results and the busy flag", async () => {
    findAllFiles.mockRejectedValue(
      new Error("walk failed: folder access revoked"),
    );
    await expect(runSearch("/workspace", "milk")).resolves.toBeUndefined();
    expect(searchInProgress.value).toBe(false);
    expect(searchResults.value).toBeNull();
  });

  it("expandFirstLevel resolves when listing the workspace root fails", async () => {
    listDir.mockRejectedValue(new Error("list failed"));
    await expect(expandFirstLevel("/workspace")).resolves.toBeUndefined();
    expect(expandedDirs.value.size).toBe(0);
  });
});
