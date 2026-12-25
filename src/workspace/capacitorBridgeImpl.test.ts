import { afterEach, describe, expect, it, vi } from "vitest";

const { folderAccess, printExport } = vi.hoisted(() => ({
  folderAccess: {
    createBinaryFileNew: vi.fn(),
    createDir: vi.fn(),
    createDirNew: vi.fn(),
    createTextFileNew: vi.fn(),
    deletePath: vi.fn(),
    findAllEntries: vi.fn(),
    findAllFiles: vi.fn(),
    findMarkdownFiles: vi.fn(),
    listDir: vi.fn(),
    movePath: vi.fn(),
    pickFolder: vi.fn(),
    readFileAsDataUrl: vi.fn(),
    readTextFile: vi.fn(),
    readTextFilesBatch: vi.fn(),
    renamePath: vi.fn(),
    renamePathNoReplace: vi.fn(),
    writeBinaryFile: vi.fn(),
    writeTextFile: vi.fn(),
    getPendingShareData: vi.fn(),
    hasPendingShareData: vi.fn(),
  },
  printExport: {
    printHtml: vi.fn(),
    exportHtml: vi.fn(),
  },
}));

vi.mock("@capacitor/core", () => ({
  registerPlugin: (name: string) =>
    name === "PrintExport" ? printExport : folderAccess,
}));

import {
  WORKSPACE_ROOT,
  bytesToBase64,
  base64ToBytes as realBase64ToBytes,
  createDir,
  createWorkspaceBinaryFileNew,
  createWorkspaceDir,
  createWorkspaceDirNew,
  createWorkspaceTextFileNew,
  deletePathPermanent,
  deleteWorkspacePathPermanent,
  exportNoteHtml,
  findAllEntries,
  findAllFiles,
  findMarkdownFiles,
  getWorkspaceStats,
  pickWorkspaceFolder,
  printNote,
  readBinaryFile,
  readTextFile,
  renamePath,
  renameWorkspacePath,
  renameWorkspacePathNoReplace,
  restoreWorkspaceAccess,
  trashPath,
  writeBinaryFile,
  writeTextFile,
  writeWorkspaceBinaryFile,
  writeWorkspaceTextFile,
} from "./capacitorBridgeImpl";

afterEach(async () => {
  await restoreWorkspaceAccess(WORKSPACE_ROOT, "content://workspace");
  vi.clearAllMocks();
});

describe("pickWorkspaceFolder", () => {
  it("returns null when the picker is cancelled", async () => {
    folderAccess.pickFolder.mockResolvedValue({ uri: null });

    await expect(pickWorkspaceFolder()).resolves.toBeNull();
  });

  it("surfaces the picked tree's real display name (F20 Phase 2b-iv)", async () => {
    folderAccess.pickFolder.mockResolvedValue({
      uri: "content://tree/abc",
      name: "MyNotes",
    });

    await expect(pickWorkspaceFolder()).resolves.toEqual({
      path: WORKSPACE_ROOT,
      token: "content://tree/abc",
      name: "MyNotes",
    });
  });

  it("omits name when the native side has none for this provider", async () => {
    folderAccess.pickFolder.mockResolvedValue({
      uri: "content://tree/abc",
      name: null,
    });

    await expect(pickWorkspaceFolder()).resolves.toEqual({
      path: WORKSPACE_ROOT,
      token: "content://tree/abc",
      name: undefined,
    });
  });
});

interface NativeMarkdownFile {
  relativePath: string;
  uri: string;
  mtime?: number;
  size?: number;
}

function walkResult(
  overrides: {
    markdownFiles?: NativeMarkdownFile[];
    folderCount?: number;
    imageCount?: number;
  } = {},
) {
  return { markdownFiles: [], folderCount: 0, imageCount: 0, ...overrides };
}

describe("findMarkdownFiles (Android)", () => {
  it("prefixes each discovered file's relative path with the walked root", async () => {
    const walk = vi.fn(async () =>
      walkResult({
        markdownFiles: [
          { relativePath: "a.md", uri: "content://a" },
          { relativePath: "notes/b.md", uri: "content://b", mtime: 1234 },
        ],
      }),
    );

    const files = await findMarkdownFiles("/vault", { walk });

    expect(files).toEqual([
      { name: "a.md", path: "/vault/a.md", isDir: false },
      { name: "b.md", path: "/vault/notes/b.md", isDir: false, mtime: 1234 },
    ]);
  });

  it("returns an empty list for a workspace with no markdown files", async () => {
    const walk = vi.fn(async () => walkResult());

    expect(await findMarkdownFiles("/vault", { walk })).toEqual([]);
  });
});

describe("findAllFiles (Android)", () => {
  it("prefixes each discovered file's relative path with the walked root, any extension", async () => {
    const walk = vi.fn(async () => ({
      files: [
        { relativePath: "a.md", uri: "content://a" },
        {
          relativePath: "attachments/photo.png",
          uri: "content://photo",
          mtime: 1234,
        },
      ],
    }));

    const files = await findAllFiles("/vault", { walk });

    expect(files).toEqual([
      { name: "a.md", path: "/vault/a.md", isDir: false },
      {
        name: "photo.png",
        path: "/vault/attachments/photo.png",
        isDir: false,
        mtime: 1234,
      },
    ]);
  });

  it("carries each file's size through, for runSearch's content-read batching", async () => {
    const walk = vi.fn(async () => ({
      files: [{ relativePath: "big.md", uri: "content://big", size: 123456 }],
    }));

    const files = await findAllFiles("/vault", { walk });

    expect(files).toEqual([
      { name: "big.md", path: "/vault/big.md", isDir: false, size: 123456 },
    ]);
  });

  it("returns an empty list for an empty workspace", async () => {
    const walk = vi.fn(async () => ({ files: [] }));

    expect(await findAllFiles("/vault", { walk })).toEqual([]);
  });
});

describe("findAllEntries (Android)", () => {
  it("prefixes each discovered entry's relative path with the walked root, files and directories alike", async () => {
    const walk = vi.fn(async () => ({
      entries: [
        { relativePath: "notes", uri: "content://notes", isDir: true },
        {
          relativePath: "notes/a.md",
          uri: "content://a",
          isDir: false,
          mtime: 1234,
        },
        { relativePath: "notes/empty", uri: "content://empty", isDir: true },
      ],
    }));

    const entries = await findAllEntries("/vault", { walk });

    expect(entries).toEqual([
      { name: "notes", path: "/vault/notes", isDir: true },
      { name: "a.md", path: "/vault/notes/a.md", isDir: false, mtime: 1234 },
      { name: "empty", path: "/vault/notes/empty", isDir: true },
    ]);
  });

  it("returns an empty list for an empty workspace", async () => {
    const walk = vi.fn(async () => ({ entries: [] }));

    expect(await findAllEntries("/vault", { walk })).toEqual([]);
  });
});

describe("getWorkspaceStats (Android)", () => {
  it("counts folders, notes, and images from a single native walk", async () => {
    folderAccess.findMarkdownFiles.mockResolvedValue(
      walkResult({
        markdownFiles: [
          { relativePath: "a.md", uri: "content://a", size: 10 },
          { relativePath: "notes/b.md", uri: "content://b", size: 10 },
        ],
        folderCount: 1,
        imageCount: 1,
      }),
    );
    folderAccess.readTextFilesBatch.mockResolvedValue({
      contents: ["one", "two"],
    });

    const stats = await getWorkspaceStats(WORKSPACE_ROOT);

    expect(folderAccess.findMarkdownFiles).toHaveBeenCalledTimes(1);
    expect(stats.folderCount).toBe(1);
    expect(stats.noteCount).toBe(2);
    expect(stats.imageCount).toBe(1);
  });

  it("reads note contents through the batch reader by each walked URI", async () => {
    folderAccess.findMarkdownFiles.mockResolvedValue(
      walkResult({
        markdownFiles: [{ relativePath: "notes/a.md", uri: "content://a" }],
      }),
    );
    folderAccess.readTextFilesBatch.mockResolvedValue({
      contents: ["one\ntwo"],
    });

    const stats = await getWorkspaceStats(WORKSPACE_ROOT);

    expect(folderAccess.readTextFilesBatch).toHaveBeenCalledWith({
      uris: ["content://a"],
    });
    expect(folderAccess.readTextFile).not.toHaveBeenCalled();
    expect(folderAccess.listDir).not.toHaveBeenCalled();
    expect(stats.averageLinesPerNote).toBe(2);
  });

  it("counts an unreadable note as a note with no lines instead of failing", async () => {
    folderAccess.findMarkdownFiles.mockResolvedValue(
      walkResult({
        markdownFiles: [
          { relativePath: "good.md", uri: "content://good", size: 10 },
          { relativePath: "bad.md", uri: "content://bad", size: 10 },
        ],
      }),
    );
    folderAccess.readTextFile.mockRejectedValue(new Error("unreadable"));
    folderAccess.readTextFilesBatch.mockResolvedValue({
      contents: ["one\ntwo\nthree", null],
    });

    const stats = await getWorkspaceStats(WORKSPACE_ROOT);

    expect(stats.noteCount).toBe(2);
    expect(stats.averageLinesPerNote).toBe(1.5);
  });

  it("splits reads into batches bounded by file count and total size", async () => {
    const small = Array.from({ length: 90 }, (_, i) => ({
      relativePath: `small-${i}.md`,
      uri: `content://small-${i}`,
      size: 10,
    }));
    const large = Array.from({ length: 3 }, (_, i) => ({
      relativePath: `large-${i}.md`,
      uri: `content://large-${i}`,
      size: 5 * 1024 * 1024,
    }));
    folderAccess.findMarkdownFiles.mockResolvedValue(
      walkResult({ markdownFiles: [...small, ...large] }),
    );
    folderAccess.readTextFilesBatch.mockImplementation(
      async ({ uris }: { uris: string[] }) => ({
        contents: uris.map(() => "line"),
      }),
    );

    const stats = await getWorkspaceStats(WORKSPACE_ROOT);

    const sizes = folderAccess.readTextFilesBatch.mock.calls.map(
      ([options]) => (options as { uris: string[] }).uris.length,
    );
    expect(sizes).toEqual([40, 40, 11, 1, 1]);
    expect(stats.averageLinesPerNote).toBe(1);
  });

  it("averages lines per note, and reports 0 with no notes at all", async () => {
    folderAccess.findMarkdownFiles.mockResolvedValueOnce(
      walkResult({
        markdownFiles: [
          { relativePath: "a.md", uri: "content://a", size: 10 },
          { relativePath: "b.md", uri: "content://b", size: 10 },
        ],
      }),
    );
    folderAccess.readTextFilesBatch.mockResolvedValue({
      contents: ["one\ntwo", "one\ntwo\nthree\nfour"],
    });

    const stats = await getWorkspaceStats(WORKSPACE_ROOT);
    expect(stats.averageLinesPerNote).toBe(3);

    folderAccess.findMarkdownFiles.mockResolvedValueOnce(walkResult());
    const emptyStats = await getWorkspaceStats(WORKSPACE_ROOT);
    expect(emptyStats.averageLinesPerNote).toBe(0);
    expect(emptyStats.noteCount).toBe(0);
  });
});

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

describe("bytesToBase64", () => {
  it("encodes an empty buffer as an empty string", () => {
    expect(bytesToBase64(new Uint8Array())).toBe("");
  });

  it("matches a known base64 encoding for a small buffer", () => {
    const bytes = new TextEncoder().encode(
      "Hello, world! This is a paste-image test.",
    );
    expect(bytesToBase64(bytes)).toBe(
      "SGVsbG8sIHdvcmxkISBUaGlzIGlzIGEgcGFzdGUtaW1hZ2UgdGVzdC4=",
    );
  });

  it("round-trips a buffer exactly at the chunk boundary (0x8000 bytes)", () => {
    const bytes = new Uint8Array(0x8000);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 7) % 256;
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });

  it("round-trips a buffer spanning multiple chunks with an uneven remainder", () => {
    const bytes = new Uint8Array(0x8000 * 2 + 137);
    for (let i = 0; i < bytes.length; i++) bytes[i] = i % 256;
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });
});

describe("base64ToBytes (the real export, decoding side of readBinaryFile)", () => {
  it("decodes a known base64 string back to its exact bytes", () => {
    const expected = Array.from(
      new TextEncoder().encode("Hello, world! This is a paste-image test."),
    );
    expect(
      Array.from(
        realBase64ToBytes(
          "SGVsbG8sIHdvcmxkISBUaGlzIGlzIGEgcGFzdGUtaW1hZ2UgdGVzdC4=",
        ),
      ),
    ).toEqual(expected);
  });

  it("round-trips arbitrary non-UTF-8 bytes through the real bytesToBase64", () => {
    const bytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe, 0x00, 0x7f, 0x80,
    ]);
    expect(realBase64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });
});

describe("readBinaryFile (Android)", () => {
  it("reads a workspace file's raw bytes via readFileAsDataUrl, not a lossy text decode", async () => {
    folderAccess.listDir.mockResolvedValue({
      entries: [{ name: "photo.png", uri: "content://photo", isDir: false }],
    });
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe]);
    folderAccess.readFileAsDataUrl.mockResolvedValue({
      dataUrl: `data:image/png;base64,${bytesToBase64(bytes)}`,
    });

    await expect(readBinaryFile("/workspace/photo.png")).resolves.toEqual(
      bytes,
    );
    expect(folderAccess.readFileAsDataUrl).toHaveBeenCalledWith({
      uri: "content://photo",
    });
  });
});

describe("Android URI cache mutations", () => {
  async function seedNestedCache() {
    await restoreWorkspaceAccess(WORKSPACE_ROOT, "content://workspace");
    await findAllEntries(WORKSPACE_ROOT, {
      walk: vi.fn(async () => ({
        entries: [
          { relativePath: "a", uri: "content://a", isDir: true },
          {
            relativePath: "a/note.md",
            uri: "content://old-note",
            isDir: false,
          },
          { relativePath: "ab", uri: "content://ab", isDir: true },
          {
            relativePath: "ab/note.md",
            uri: "content://ab-note",
            isDir: false,
          },
        ],
      })),
    });
  }

  it("evicts a renamed directory's descendants so a recreated path resolves from the current tree", async () => {
    await seedNestedCache();
    folderAccess.renamePath.mockResolvedValue({ uri: "content://b" });

    await renamePath("/workspace/a", "/workspace/b");

    folderAccess.listDir.mockImplementation(
      async ({ uri }: { uri: string }) => {
        if (uri === "content://workspace") {
          return {
            entries: [
              { name: "a", uri: "content://new-a", isDir: true },
              { name: "ab", uri: "content://ab", isDir: true },
              { name: "b", uri: "content://b", isDir: true },
            ],
          };
        }
        if (uri === "content://new-a")
          return {
            entries: [
              { name: "note.md", uri: "content://new-note", isDir: false },
            ],
          };
        if (uri === "content://b")
          return {
            entries: [
              { name: "note.md", uri: "content://moved-note", isDir: false },
            ],
          };
        throw new Error(`Unexpected URI: ${uri}`);
      },
    );
    folderAccess.readTextFile.mockResolvedValue({ content: "current" });

    await expect(readTextFile("/workspace/ab/note.md")).resolves.toBe(
      "current",
    );
    await expect(readTextFile("/workspace/a/note.md")).resolves.toBe("current");
    await expect(readTextFile("/workspace/b/note.md")).resolves.toBe("current");

    expect(folderAccess.readTextFile).toHaveBeenNthCalledWith(1, {
      uri: "content://ab-note",
    });
    expect(folderAccess.readTextFile).toHaveBeenNthCalledWith(2, {
      uri: "content://new-note",
    });
    expect(folderAccess.readTextFile).toHaveBeenNthCalledWith(3, {
      uri: "content://moved-note",
    });
  });

  it("evicts complete subtrees after trash and permanent deletion without evicting sibling prefixes", async () => {
    await seedNestedCache();
    folderAccess.listDir.mockResolvedValue({ entries: [] });
    folderAccess.createDir.mockResolvedValue({ uri: "content://trash" });
    folderAccess.movePath.mockResolvedValue({ uri: "content://trashed-a" });
    folderAccess.deletePath.mockResolvedValue(undefined);

    await trashPath(WORKSPACE_ROOT, "/workspace/a");
    await deletePathPermanent("/workspace/ab");
    await expect(readTextFile("/workspace/a/note.md")).rejects.toThrow(
      '"a" was not found.',
    );
    await expect(readTextFile("/workspace/ab/note.md")).rejects.toThrow(
      '"ab" was not found.',
    );

    expect(folderAccess.deletePath).toHaveBeenCalledWith({
      uri: "content://ab",
    });
    expect(folderAccess.readTextFile).not.toHaveBeenCalled();
  });

  it("evicts both rename prefixes after a rejected native mutation", async () => {
    await seedNestedCache();
    folderAccess.renamePath.mockRejectedValue(new Error("provider failure"));
    folderAccess.listDir.mockImplementation(
      async ({ uri }: { uri: string }) => {
        if (uri === "content://workspace")
          return {
            entries: [{ name: "a", uri: "content://new-a", isDir: true }],
          };
        if (uri === "content://new-a")
          return {
            entries: [
              { name: "note.md", uri: "content://new-note", isDir: false },
            ],
          };
        throw new Error(`Unexpected URI: ${uri}`);
      },
    );
    folderAccess.readTextFile.mockResolvedValue({ content: "current" });

    await expect(renamePath("/workspace/a", "/workspace/b")).rejects.toThrow(
      "provider failure",
    );
    await expect(readTextFile("/workspace/a/note.md")).resolves.toBe("current");

    expect(folderAccess.readTextFile).toHaveBeenCalledWith({
      uri: "content://new-note",
    });
  });

  it("clears cached descendants when a new workspace session restores the same synthetic root", async () => {
    await seedNestedCache();
    await restoreWorkspaceAccess(WORKSPACE_ROOT, "content://next-workspace");
    folderAccess.listDir.mockImplementation(
      async ({ uri }: { uri: string }) => {
        if (uri === "content://next-workspace")
          return {
            entries: [{ name: "a", uri: "content://next-a", isDir: true }],
          };
        if (uri === "content://next-a")
          return {
            entries: [
              { name: "note.md", uri: "content://next-note", isDir: false },
            ],
          };
        throw new Error(`Unexpected URI: ${uri}`);
      },
    );
    folderAccess.readTextFile.mockResolvedValue({ content: "next" });

    await expect(readTextFile("/workspace/a/note.md")).resolves.toBe("next");

    expect(folderAccess.readTextFile).toHaveBeenCalledWith({
      uri: "content://next-note",
    });
  });

  it("writeWorkspaceTextFile rejoins the root and relative path before writing", async () => {
    folderAccess.writeTextFile.mockResolvedValue({ uri: "content://new-note" });

    await writeWorkspaceTextFile(WORKSPACE_ROOT, "new.md", "hello");

    expect(folderAccess.writeTextFile).toHaveBeenCalledWith(
      expect.objectContaining({ name: "new.md", contents: "hello" }),
    );
  });

  it("writeWorkspaceBinaryFile rejoins the root and relative path before writing", async () => {
    folderAccess.writeBinaryFile.mockResolvedValue({
      uri: "content://new-image",
    });

    await writeWorkspaceBinaryFile(
      WORKSPACE_ROOT,
      "pic.png",
      new Uint8Array([1, 2, 3]),
    );

    expect(folderAccess.writeBinaryFile).toHaveBeenCalledWith(
      expect.objectContaining({ name: "pic.png" }),
    );
  });

  it("createWorkspaceDir rejoins the root and relative path before creating", async () => {
    folderAccess.createDir.mockResolvedValue({ uri: "content://new-folder" });
    folderAccess.listDir.mockResolvedValue({ entries: [] });

    await createWorkspaceDir(WORKSPACE_ROOT, "New Folder");

    expect(folderAccess.createDir).toHaveBeenCalledWith(
      expect.objectContaining({ name: "New Folder" }),
    );
  });

  it("renameWorkspacePath rejoins the root for both the from and to relative paths", async () => {
    await seedNestedCache();
    folderAccess.renamePath.mockResolvedValue({ uri: "content://renamed" });

    await renameWorkspacePath(WORKSPACE_ROOT, "a", "renamed");

    expect(folderAccess.renamePath).toHaveBeenCalledWith(
      expect.objectContaining({ newName: "renamed" }),
    );
  });

  it("deleteWorkspacePathPermanent rejoins the root and relative path before deleting", async () => {
    await seedNestedCache();
    folderAccess.deletePath.mockResolvedValue(undefined);

    await deleteWorkspacePathPermanent(WORKSPACE_ROOT, "a");

    expect(folderAccess.deletePath).toHaveBeenCalledWith({
      uri: "content://a",
    });
  });
});

describe("printNote (Android)", () => {
  it("builds the standalone print document and hands it to the native PrintManager bridge", async () => {
    printExport.printHtml.mockResolvedValue(undefined);

    await printNote("My Note", "<p>Hello</p>");

    expect(printExport.printHtml).toHaveBeenCalledTimes(1);
    const { html, title } = printExport.printHtml.mock.calls[0][0];
    expect(title).toBe("My Note");
    expect(html).toContain("<title>My Note</title>");
    expect(html).toContain("<article><p>Hello</p></article>");
  });

  it("propagates a native rejection (e.g. no PrintManager on this device)", async () => {
    printExport.printHtml.mockRejectedValue(
      new Error("Printing is not available on this device."),
    );

    await expect(printNote("My Note", "<p>Hello</p>")).rejects.toThrow(
      "Printing is not available on this device.",
    );
  });
});

describe("exportNoteHtml (Android)", () => {
  it("builds the standalone export document and resolves true when the native Save As succeeds", async () => {
    printExport.exportHtml.mockResolvedValue({ saved: true });

    const result = await exportNoteHtml(
      "My Note",
      "<p>Hello</p>",
      "My Note.html",
    );

    expect(result).toBe(true);
    expect(printExport.exportHtml).toHaveBeenCalledTimes(1);
    const { html, defaultFileName } = printExport.exportHtml.mock.calls[0][0];
    expect(defaultFileName).toBe("My Note.html");
    expect(html).toContain("<title>My Note</title>");
    expect(html).toContain("<article><p>Hello</p></article>");
  });

  it("resolves false, not an error, when the user cancels the native Save As picker", async () => {
    printExport.exportHtml.mockResolvedValue({ saved: false });

    await expect(
      exportNoteHtml("My Note", "<p>Hello</p>", "My Note.html"),
    ).resolves.toBe(false);
  });

  it("does not fetch/inline images: bodyHtml already contains data: URIs from fileSrc", async () => {
    printExport.exportHtml.mockResolvedValue({ saved: true });
    const bodyHtml = '<img src="data:image/png;base64,AAAA">';

    await exportNoteHtml("My Note", bodyHtml, "My Note.html");

    const { html } = printExport.exportHtml.mock.calls[0][0];
    expect(html).toContain('<img src="data:image/png;base64,AAAA">');
  });
});

const noteFile = { relativePath: "a.md", uri: "content://a" };
const imageFile = { relativePath: "photo.png", uri: "content://photo" };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("Android walk cache", () => {
  it("does not serve a Markdown-only walk as the all-files list", async () => {
    await findMarkdownFiles("/vault", {
      walk: vi.fn(async () => walkResult({ markdownFiles: [noteFile] })),
    });
    const walk = vi.fn(async () => ({ files: [noteFile, imageFile] }));

    const files = await findAllFiles("/vault", { walk });

    expect(files.map((f) => f.name)).toEqual(["a.md", "photo.png"]);
  });

  it("derives the Markdown list from a cached full walk, any extension case", async () => {
    await findAllFiles("/vault", {
      walk: vi.fn(async () => ({
        files: [{ relativePath: "B.MD", uri: "content://b" }, imageFile],
      })),
    });
    const walk = vi.fn(async () => walkResult());

    const files = await findMarkdownFiles("/vault", { walk });

    expect(files.map((f) => f.name)).toEqual(["B.MD"]);
    expect(walk).not.toHaveBeenCalled();
  });

  const root = WORKSPACE_ROOT;
  const mutations: [string, () => Promise<void>][] = [
    ["text write", () => writeTextFile(`${root}/new.md`, "x")],
    ["existing text write", () => writeTextFile(`${root}/a.md`, "x")],
    ["binary write", () => writeBinaryFile(`${root}/n.png`, new Uint8Array(1))],
    [
      "existing binary write",
      () => writeBinaryFile(`${root}/a.md`, new Uint8Array(1)),
    ],
    ["directory creation", () => createDir(`${root}/dir`)],
    ["text creation", () => createWorkspaceTextFileNew(root, "t.md", "x")],
    [
      "binary creation",
      () => createWorkspaceBinaryFileNew(root, "b.png", new Uint8Array(1)),
    ],
    ["exclusive directory creation", () => createWorkspaceDirNew(root, "d")],
    ["rename", () => renamePath(`${root}/a.md`, `${root}/c.md`)],
    ["exclusive rename", () => renameWorkspacePathNoReplace(root, "a.md", "c")],
    ["trash", () => trashPath(root, `${root}/a.md`)],
    ["permanent delete", () => deletePathPermanent(`${root}/a.md`)],
  ];

  function mockSuccessfulMutations() {
    for (const method of [
      "writeTextFile",
      "writeBinaryFile",
      "createDir",
      "createTextFileNew",
      "createBinaryFileNew",
      "createDirNew",
      "renamePath",
      "renamePathNoReplace",
      "movePath",
    ] as const) {
      folderAccess[method].mockResolvedValue({ uri: "content://result" });
    }
    folderAccess.deletePath.mockResolvedValue(undefined);
    folderAccess.listDir.mockResolvedValue({ entries: [] });
  }

  it.each(mutations)("walks again after a %s", async (_name, mutate) => {
    mockSuccessfulMutations();
    const allFiles = vi.fn(async () => ({ files: [noteFile] }));
    const markdown = vi.fn(async () =>
      walkResult({ markdownFiles: [noteFile] }),
    );
    const entries = vi.fn(async () => ({
      entries: [{ ...noteFile, isDir: false }],
    }));
    const walkEverything = async () => {
      await findMarkdownFiles(root, { walk: markdown });
      await findAllFiles(root, { walk: allFiles });
      await findAllEntries(root, { walk: entries });
    };
    await walkEverything();

    await mutate();
    await walkEverything();

    expect(markdown).toHaveBeenCalledTimes(2);
    expect(allFiles).toHaveBeenCalledTimes(2);
    expect(entries).toHaveBeenCalledTimes(2);
  });

  it("walks again after a rejected mutation", async () => {
    folderAccess.writeTextFile.mockRejectedValue(new Error("disk full"));
    folderAccess.listDir.mockResolvedValue({ entries: [] });
    const walk = vi.fn(async () => ({ files: [noteFile] }));
    await findAllFiles(root, { walk });

    await expect(writeTextFile(`${root}/n.md`, "x")).rejects.toThrow(
      "disk full",
    );
    await findAllFiles(root, { walk });

    expect(walk).toHaveBeenCalledTimes(2);
  });

  it("does not keep a walk that was in flight while a mutation happened", async () => {
    mockSuccessfulMutations();
    const slow = deferred<{ files: (typeof noteFile)[] }>();
    const inFlight = findAllFiles(root, { walk: () => slow.promise });

    await deletePathPermanent(`${root}/a.md`).catch(() => {});
    await writeTextFile(`${root}/fresh.md`, "x");
    slow.resolve({ files: [noteFile] });
    await inFlight;

    const walk = vi.fn(async () => ({ files: [] }));
    await expect(findAllFiles(root, { walk })).resolves.toEqual([]);
    expect(walk).toHaveBeenCalledTimes(1);
    await expect(readTextFile(`${root}/a.md`)).rejects.toThrow(
      '"a.md" was not found.',
    );
  });
});

describe("trashPath with a name already in the trash (Android)", () => {
  function mockProvider(moveFailure?: Error) {
    const source = new Map([["content://note", "note.md"]]);
    const trash = new Set(["note.md"]);
    folderAccess.listDir.mockImplementation(
      async ({ uri }: { uri: string }) => {
        if (uri === "content://workspace")
          return {
            entries: [
              { name: ".trash", uri: "content://trash", isDir: true },
              { name: "note.md", uri: "content://note", isDir: false },
            ],
          };
        return {
          entries: [...trash].map((name) => ({
            name,
            uri: `content://trash/${name}`,
            isDir: false,
          })),
        };
      },
    );
    folderAccess.renamePath.mockImplementation(
      async ({ uri, newName }: { uri: string; newName: string }) => {
        source.delete(uri);
        source.set(`content://${newName}`, newName);
        return { uri: `content://${newName}` };
      },
    );
    folderAccess.movePath.mockImplementation(
      async ({ uri }: { uri: string }) => {
        const name = source.get(uri)!;
        if (moveFailure) throw moveFailure;
        if (trash.has(name)) throw new Error("Already exists");
        source.delete(uri);
        trash.add(name);
        return { uri: `content://trash/${name}` };
      },
    );
    return { source, trash };
  }

  it("renames at the source before moving so the move cannot collide", async () => {
    const { source, trash } = mockProvider();

    await trashPath(WORKSPACE_ROOT, "/workspace/note.md");

    expect([...source.values()]).toEqual([]);
    expect(trash.size).toBe(2);
    expect([...trash][1]).toMatch(/^\d+-note\.md$/);
  });

  it("restores the original name when the move fails", async () => {
    const { source } = mockProvider(new Error("provider failure"));

    await expect(
      trashPath(WORKSPACE_ROOT, "/workspace/note.md"),
    ).rejects.toThrow("provider failure");

    expect([...source.values()]).toEqual(["note.md"]);
  });

  it("names the leftover file when the name cannot be restored", async () => {
    mockProvider(new Error("provider failure"));
    folderAccess.renamePath
      .mockResolvedValueOnce({ uri: "content://renamed" })
      .mockRejectedValueOnce(new Error("gone"));
    folderAccess.movePath.mockRejectedValue(new Error("provider failure"));

    await expect(
      trashPath(WORKSPACE_ROOT, "/workspace/note.md"),
    ).rejects.toThrow(/is now named "\d+-note\.md"/);
  });
});
