import { describe, expect, it, vi, beforeEach } from "vitest";

describe("appendToInboxNote", () => {
  const mockReadTextFile = vi.fn();
  const mockWriteTextFile = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    mockReadTextFile.mockReset();
    mockWriteTextFile.mockReset();
  });

  it.each([
    ["2026-12-31T23:59:59.999Z", "2026-12-31 23:59:59"],
    ["2027-01-01T00:00:00.000Z", "2027-01-01 00:00:00"],
  ])(
    "creates a missing inbox with the UTC heading at %s",
    async (instant, heading) => {
      mockReadTextFile.mockRejectedValue(
        new Error("No such file or directory (os error 2)"),
      );
      mockWriteTextFile.mockResolvedValue(undefined);

      vi.doMock("../workspace/tauriBridge", () => ({
        readTextFile: mockReadTextFile,
        writeTextFile: mockWriteTextFile,
      }));

      const { appendToInboxNote } = await import("./captureCommit");

      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        vi.setSystemTime(new Date(instant));
        const result = await appendToInboxNote({
          inboxNotePath: "/workspace/Inbox.md",
          content: "Test capture content",
        });

        expect(result.path).toBe("/workspace/Inbox.md");
        expect(result.name).toBe("Inbox.md");
        expect(mockWriteTextFile).toHaveBeenCalledExactlyOnceWith(
          "/workspace/Inbox.md",
          `### ${heading}\n\nTest capture content`,
        );
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it.each([
    "Permission denied (os error 13)",
    "File exceeds the maximum readable size",
  ])(
    "writes nothing and propagates when reading the inbox fails with %j",
    async (message) => {
      const readBinaryFile = vi.fn();
      const writeWorkspaceBinaryFile = vi.fn();
      mockReadTextFile.mockRejectedValue(new Error(message));

      vi.resetModules();
      vi.doMock("../workspace/tauriBridge", () => ({
        readTextFile: mockReadTextFile,
        writeTextFile: mockWriteTextFile,
        listDir: vi.fn(async () => []),
        readBinaryFile,
        writeWorkspaceBinaryFile,
      }));

      const { appendToInboxNote } = await import("./captureCommit");

      await expect(
        appendToInboxNote({
          inboxNotePath: "/workspace/Inbox.md",
          content: "New capture content",
          attachments: [{ fileName: "a.png", filePath: "/tmp/a.png" } as never],
        }),
      ).rejects.toThrow(message);

      expect(mockWriteTextFile).not.toHaveBeenCalled();
      expect(writeWorkspaceBinaryFile).not.toHaveBeenCalled();
    },
  );

  it("appends to existing inbox note with LF line endings", async () => {
    const existingContent = "# Inbox\n\nSome existing content";
    mockReadTextFile.mockResolvedValue(existingContent);
    mockWriteTextFile.mockResolvedValue(undefined);

    vi.doMock("../workspace/tauriBridge", () => ({
      readTextFile: mockReadTextFile,
      writeTextFile: mockWriteTextFile,
    }));

    const { appendToInboxNote } = await import("./captureCommit");

    const result = await appendToInboxNote({
      inboxNotePath: "/workspace/Inbox.md",
      content: "New capture content",
    });

    expect(result.path).toBe("/workspace/Inbox.md");
    expect(mockWriteTextFile).toHaveBeenCalledWith(
      "/workspace/Inbox.md",
      expect.stringContaining(existingContent),
    );
    expect(mockWriteTextFile).toHaveBeenCalledWith(
      "/workspace/Inbox.md",
      expect.stringContaining("New capture content"),
    );
  });

  it("appends to existing inbox note with CRLF line endings", async () => {
    const existingContent = "# Inbox\r\n\r\nSome existing content";
    mockReadTextFile.mockResolvedValue(existingContent);
    mockWriteTextFile.mockResolvedValue(undefined);

    vi.doMock("../workspace/tauriBridge", () => ({
      readTextFile: mockReadTextFile,
      writeTextFile: mockWriteTextFile,
    }));

    const { appendToInboxNote } = await import("./captureCommit");

    const result = await appendToInboxNote({
      inboxNotePath: "/workspace/Inbox.md",
      content: "New capture content",
    });

    expect(result.path).toBe("/workspace/Inbox.md");
    expect(mockWriteTextFile).toHaveBeenCalledWith(
      "/workspace/Inbox.md",
      expect.stringContaining("\r\n"),
    );
  });

  it("handles empty existing content", async () => {
    const existingContent = "";
    mockReadTextFile.mockResolvedValue(existingContent);
    mockWriteTextFile.mockResolvedValue(undefined);

    vi.doMock("../workspace/tauriBridge", () => ({
      readTextFile: mockReadTextFile,
      writeTextFile: mockWriteTextFile,
    }));

    const { appendToInboxNote } = await import("./captureCommit");

    const result = await appendToInboxNote({
      inboxNotePath: "/workspace/Inbox.md",
      content: "First capture",
    });

    expect(result.path).toBe("/workspace/Inbox.md");
    expect(mockWriteTextFile).toHaveBeenCalledWith(
      "/workspace/Inbox.md",
      expect.stringContaining("First capture"),
    );
    expect(mockWriteTextFile.mock.calls[0][1]).not.toMatch(/^\n\n/);
  });

  it("handles whitespace-only existing content", async () => {
    const existingContent = "   \n\n  \t\n";
    mockReadTextFile.mockResolvedValue(existingContent);
    mockWriteTextFile.mockResolvedValue(undefined);

    vi.doMock("../workspace/tauriBridge", () => ({
      readTextFile: mockReadTextFile,
      writeTextFile: mockWriteTextFile,
    }));

    const { appendToInboxNote } = await import("./captureCommit");

    const result = await appendToInboxNote({
      inboxNotePath: "/workspace/Inbox.md",
      content: "First real capture",
    });

    expect(result.path).toBe("/workspace/Inbox.md");
    expect(mockWriteTextFile).toHaveBeenCalledWith(
      "/workspace/Inbox.md",
      expect.stringContaining("First real capture"),
    );
  });

  it("propagates a failed append write instead of overwriting the note with only the new content", async () => {
    const existingContent =
      "# Inbox\n\nImportant existing note the user already wrote";
    mockReadTextFile.mockResolvedValue(existingContent);
    mockWriteTextFile
      .mockRejectedValueOnce(new Error("EBUSY: resource busy or locked"))
      .mockResolvedValueOnce(undefined);

    vi.doMock("../workspace/tauriBridge", () => ({
      readTextFile: mockReadTextFile,
      writeTextFile: mockWriteTextFile,
    }));

    const { appendToInboxNote } = await import("./captureCommit");

    await expect(
      appendToInboxNote({
        inboxNotePath: "/workspace/Inbox.md",
        content: "New capture content",
      }),
    ).rejects.toThrow("EBUSY");

    expect(mockWriteTextFile).toHaveBeenCalledTimes(1);
    expect(mockWriteTextFile).toHaveBeenCalledWith(
      "/workspace/Inbox.md",
      expect.stringContaining(existingContent),
    );
  });

  it("F05-AC-25: never logs a raw error when copying an attachment fails", async () => {
    const sensitiveMessage =
      "content://com.other.app/document/999: permission denied for /private/vault/path";
    const mockListDir = vi.fn().mockResolvedValue([]);
    const mockCreateWorkspaceTextFileNew = vi.fn().mockResolvedValue(undefined);
    const mockWriteWorkspaceBinaryFile = vi.fn().mockResolvedValue(undefined);
    const mockReadBinaryFile = vi
      .fn()
      .mockRejectedValue(new Error(sensitiveMessage));

    vi.resetModules();
    vi.doMock("../workspace/tauriBridge", () => ({
      readTextFile: vi.fn(),
      writeTextFile: vi.fn(),
      listDir: mockListDir,
      createWorkspaceTextFileNew: mockCreateWorkspaceTextFileNew,
      writeWorkspaceBinaryFile: mockWriteWorkspaceBinaryFile,
      readBinaryFile: mockReadBinaryFile,
    }));

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const { createNoteWithTitle } = await import("./captureCommit");

    const result = await createNoteWithTitle(
      "/workspace",
      "Captured text",
      "Note title",
      "/workspace",
      [
        {
          id: "att-1",
          filePath: "/app-private/staging/att-1.jpg",
          fileName: "photo.jpg",
          fileSize: 1024,
          fingerprint: "irrelevant",
          mimeType: "image/jpeg",
        },
      ],
    );

    expect(result.name).toBe("Note title.md");
    expect(mockCreateWorkspaceTextFileNew).toHaveBeenCalled();

    const allLoggedArgs = [
      ...errorSpy.mock.calls,
      ...warnSpy.mock.calls,
    ].flat();
    for (const arg of allLoggedArgs) {
      expect(arg).not.toBeInstanceOf(Error);
      if (typeof arg === "string") {
        expect(arg).not.toContain(sensitiveMessage);
        expect(arg).not.toContain("content://");
      }
    }

    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it("copies attachment bytes byte-for-byte instead of corrupting them through a text-decode round trip", async () => {
    const sourcePath = "/app-private/staging/att-1.png";
    const sourceBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0xfe,
    ]);
    const written = new Map<string, Uint8Array>();

    const mockReadBinaryFile = vi.fn(async (path: string) =>
      path === sourcePath
        ? sourceBytes
        : (written.get(path) ?? new Uint8Array()),
    );
    const mockWriteWorkspaceBinaryFile = vi.fn(
      async (workspaceRoot: string, relativePath: string, data: Uint8Array) => {
        written.set(`${workspaceRoot}/${relativePath}`, data);
      },
    );
    const mockListDir = vi.fn().mockResolvedValue([]);
    const mockCreateWorkspaceTextFileNew = vi.fn().mockResolvedValue(undefined);

    vi.resetModules();
    vi.doMock("../workspace/tauriBridge", () => ({
      readTextFile: vi.fn(),
      writeTextFile: vi.fn(),
      listDir: mockListDir,
      createWorkspaceTextFileNew: mockCreateWorkspaceTextFileNew,
      writeWorkspaceBinaryFile: mockWriteWorkspaceBinaryFile,
      readBinaryFile: mockReadBinaryFile,
    }));

    const { createNoteWithTitle } = await import("./captureCommit");

    const result = await createNoteWithTitle(
      "/workspace",
      "Captured text",
      "Note title",
      "/workspace",
      [
        {
          id: "att-1",
          filePath: sourcePath,
          fileName: "photo.png",
          fileSize: sourceBytes.length,
          fingerprint: "irrelevant",
          mimeType: "image/png",
        },
      ],
    );

    expect(result.name).toBe("Note title.md");
    expect(mockWriteWorkspaceBinaryFile).toHaveBeenCalledTimes(1);
    const [workspaceRootArg, relativePathArg, writtenBytes] =
      mockWriteWorkspaceBinaryFile.mock.calls[0] as [
        string,
        string,
        Uint8Array,
      ];
    expect(workspaceRootArg).toBe("/workspace");
    expect(relativePathArg).not.toMatch(/^\//);
    expect(writtenBytes).toEqual(sourceBytes);
    expect(written.get(`${workspaceRootArg}/${relativePathArg}`)).toEqual(
      sourceBytes,
    );

    const noteContent = mockCreateWorkspaceTextFileNew.mock
      .calls[0][2] as string;
    expect(noteContent).toContain("photo");
  });

  it("still detects a real fingerprint mismatch and omits the corrupted attachment from the note", async () => {
    const sourcePath = "/app-private/staging/att-2.png";
    const sourceBytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);

    const mockReadBinaryFile = vi.fn(async (path: string) =>
      path === sourcePath ? sourceBytes : new Uint8Array([9, 9, 9]),
    );
    const mockWriteWorkspaceBinaryFile = vi.fn().mockResolvedValue(undefined);
    const mockListDir = vi.fn().mockResolvedValue([]);
    const mockCreateWorkspaceTextFileNew = vi.fn().mockResolvedValue(undefined);
    const mockDeleteWorkspacePathPermanent = vi
      .fn()
      .mockResolvedValue(undefined);

    vi.resetModules();
    vi.doMock("../workspace/tauriBridge", () => ({
      readTextFile: vi.fn(),
      writeTextFile: vi.fn(),
      listDir: mockListDir,
      createWorkspaceTextFileNew: mockCreateWorkspaceTextFileNew,
      writeWorkspaceBinaryFile: mockWriteWorkspaceBinaryFile,
      readBinaryFile: mockReadBinaryFile,
      deleteWorkspacePathPermanent: mockDeleteWorkspacePathPermanent,
    }));

    const { createNoteWithTitle } = await import("./captureCommit");

    const result = await createNoteWithTitle(
      "/workspace",
      "Captured text",
      "Note title",
      "/workspace",
      [
        {
          id: "att-2",
          filePath: sourcePath,
          fileName: "photo2.png",
          fileSize: sourceBytes.length,
          fingerprint: "irrelevant",
          mimeType: "image/png",
        },
      ],
    );

    expect(result.name).toBe("Note title.md");
    const noteContent = mockCreateWorkspaceTextFileNew.mock
      .calls[0][2] as string;
    expect(noteContent).not.toContain("photo2");

    expect(mockDeleteWorkspacePathPermanent).toHaveBeenCalledTimes(1);
    const [deletedRoot, deletedRelativePath] = mockDeleteWorkspacePathPermanent
      .mock.calls[0] as [string, string];
    expect(deletedRoot).toBe("/workspace");
    expect(deletedRelativePath).toContain("photo2");
    expect(deletedRelativePath).not.toMatch(/^\//);
  });

  it("swallows a failure to clean up a mismatched attachment without throwing or logging the raw error", async () => {
    const sourcePath = "/app-private/staging/att-3.png";
    const sourceBytes = new Uint8Array([1, 2, 3, 4]);

    const mockReadBinaryFile = vi.fn(async (path: string) =>
      path === sourcePath ? sourceBytes : new Uint8Array([9, 9, 9]),
    );
    const mockWriteWorkspaceBinaryFile = vi.fn().mockResolvedValue(undefined);
    const mockListDir = vi.fn().mockResolvedValue([]);
    const mockCreateWorkspaceTextFileNew = vi.fn().mockResolvedValue(undefined);
    const sensitiveDeleteError = new Error(
      "content://com.evil/att-3.png denied",
    );
    const mockDeleteWorkspacePathPermanent = vi
      .fn()
      .mockRejectedValue(sensitiveDeleteError);
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    vi.resetModules();
    vi.doMock("../workspace/tauriBridge", () => ({
      readTextFile: vi.fn(),
      writeTextFile: vi.fn(),
      listDir: mockListDir,
      createWorkspaceTextFileNew: mockCreateWorkspaceTextFileNew,
      writeWorkspaceBinaryFile: mockWriteWorkspaceBinaryFile,
      readBinaryFile: mockReadBinaryFile,
      deleteWorkspacePathPermanent: mockDeleteWorkspacePathPermanent,
    }));

    const { createNoteWithTitle } = await import("./captureCommit");

    const result = await createNoteWithTitle(
      "/workspace",
      "Captured text",
      "Note title",
      "/workspace",
      [
        {
          id: "att-3",
          filePath: sourcePath,
          fileName: "photo3.png",
          fileSize: sourceBytes.length,
          fingerprint: "irrelevant",
          mimeType: "image/png",
        },
      ],
    );

    expect(result.name).toBe("Note title.md");
    expect(mockDeleteWorkspacePathPermanent).toHaveBeenCalledTimes(1);

    for (const call of consoleErrorSpy.mock.calls) {
      for (const arg of call) {
        expect(arg).not.toBe(sensitiveDeleteError);
        if (typeof arg === "string") {
          expect(arg).not.toContain("content://");
        }
      }
    }
    consoleErrorSpy.mockRestore();
  });

  it("F05-FR-15: writes an attachment through the workspace-contained bridge function, never an absolute caller-assembled path", async () => {
    const sourcePath = "/app-private/staging/att-traversal";
    const sourceBytes = new Uint8Array([1, 2, 3]);
    const written = new Map<string, Uint8Array>();

    const mockReadBinaryFile = vi.fn(async (path: string) =>
      path === sourcePath
        ? sourceBytes
        : (written.get(path) ?? new Uint8Array()),
    );
    const mockWriteWorkspaceBinaryFile = vi.fn(
      async (workspaceRoot: string, relativePath: string, data: Uint8Array) => {
        written.set(`${workspaceRoot}/${relativePath}`, data);
      },
    );
    const mockListDir = vi.fn().mockResolvedValue([]);
    const mockCreateWorkspaceTextFileNew = vi.fn().mockResolvedValue(undefined);

    vi.resetModules();
    vi.doMock("../workspace/tauriBridge", () => ({
      readTextFile: vi.fn(),
      writeTextFile: vi.fn(),
      listDir: mockListDir,
      createWorkspaceTextFileNew: mockCreateWorkspaceTextFileNew,
      writeWorkspaceBinaryFile: mockWriteWorkspaceBinaryFile,
      readBinaryFile: mockReadBinaryFile,
    }));

    const { createNoteWithTitle } = await import("./captureCommit");

    await createNoteWithTitle(
      "/workspace",
      "Captured text",
      "Note title",
      "/workspace",
      [
        {
          id: "att-traversal",
          filePath: sourcePath,
          fileName: "../../../../shared_prefs/evil.xml",
          fileSize: sourceBytes.length,
          fingerprint: "irrelevant",
          mimeType: "application/xml",
        },
      ],
    );

    expect(mockWriteWorkspaceBinaryFile).toHaveBeenCalledTimes(1);
    const [workspaceRootArg, relativePathArg] = mockWriteWorkspaceBinaryFile
      .mock.calls[0] as [string, string, Uint8Array];
    expect(workspaceRootArg).toBe("/workspace");
    expect(typeof relativePathArg).toBe("string");
    expect(relativePathArg.length).toBeGreaterThan(0);
  });
});

describe("attachment filename generation (F05 §9.3)", () => {
  it("generates a filename with no colon characters", async () => {
    const attachments = [
      {
        id: "att-1",
        filePath: "/tmp/photo.jpg",
        fileName: "photo.jpg",
        fileSize: 100,
        fingerprint: "abc123def456",
        mimeType: "image/jpeg",
      },
    ];

    const mockReadTextFile = vi
      .fn()
      .mockResolvedValue("# Existing note\n\nOld content");
    const mockWriteTextFile = vi.fn().mockResolvedValue(undefined);
    const mockWriteWorkspaceBinaryFile = vi.fn().mockResolvedValue(undefined);
    const mockListDir = vi.fn().mockResolvedValue([]);
    const mockCreateWorkspaceTextFileNew = vi.fn().mockResolvedValue(undefined);

    vi.resetModules();
    vi.doMock("../workspace/tauriBridge", () => ({
      readTextFile: mockReadTextFile,
      writeTextFile: mockWriteTextFile,
      listDir: mockListDir,
      createWorkspaceTextFileNew: mockCreateWorkspaceTextFileNew,
      writeWorkspaceBinaryFile: mockWriteWorkspaceBinaryFile,
      readBinaryFile: vi.fn(),
      deleteWorkspacePathPermanent: vi.fn(),
    }));

    const { appendToInboxNote } = await import("./captureCommit");
    await appendToInboxNote({
      inboxNotePath: "/workspace/inbox.md",
      content: "Capture body",
      attachments,
      attachmentsFolder: "/workspace/attachments",
    });

    expect(mockWriteWorkspaceBinaryFile).toHaveBeenCalled();
    const relativePathArg = mockWriteWorkspaceBinaryFile.mock
      .calls[0][1] as string;

    expect(relativePathArg).not.toContain(":");

    expect(relativePathArg).toMatch(
      /capture-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}-[a-z0-9]{6}-photo\.jpg$/,
    );

    vi.restoreAllMocks();
  });
});

describe("verbatim (template-shaped) captures", () => {
  async function load() {
    const readTextFile = vi.fn();
    const writeTextFile = vi.fn().mockResolvedValue(undefined);
    const createWorkspaceTextFileNew = vi.fn().mockResolvedValue(undefined);
    vi.resetModules();
    vi.doMock("../workspace/tauriBridge", () => ({
      readTextFile,
      writeTextFile,
      listDir: vi.fn().mockResolvedValue([]),
      createWorkspaceTextFileNew,
      writeWorkspaceBinaryFile: vi.fn(),
      readBinaryFile: vi.fn(),
    }));
    const mod = await import("./captureCommit");
    return { ...mod, readTextFile, writeTextFile, createWorkspaceTextFileNew };
  }

  it("append: writes the shaped text without a timestamp header, with normal separation", async () => {
    const { appendToInboxNote, readTextFile, writeTextFile } = await load();
    readTextFile.mockResolvedValue("# Inbox\r\n\r\nold");
    await appendToInboxNote({
      inboxNotePath: "/workspace/Inbox.md",
      content: "## Meeting\n\nnotes\n\n",
      title: "ignored",
      sourceUrl: "https://ignored.test",
      verbatim: true,
    });
    expect(writeTextFile).toHaveBeenCalledWith(
      "/workspace/Inbox.md",
      "# Inbox\r\n\r\nold\r\n\r\n## Meeting\n\nnotes",
    );
  });

  it("append without verbatim keeps the built-in header (regression)", async () => {
    const { appendToInboxNote, readTextFile, writeTextFile } = await load();
    readTextFile.mockRejectedValue(new Error('"Inbox.md" was not found.'));
    await appendToInboxNote({
      inboxNotePath: "/workspace/Inbox.md",
      content: "plain",
    });
    expect(writeTextFile.mock.calls[0][1]).toMatch(
      /^### \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\n\nplain$/,
    );
  });

  it("new note: writes the shaped text as the whole note, no title heading", async () => {
    const { createNoteWithTitle, createWorkspaceTextFileNew } = await load();
    await createNoteWithTitle(
      "/workspace/Daily",
      "---\ntags: [daily]\n---\n\nbody\n",
      "2026-11-07",
      "/workspace",
      undefined,
      undefined,
      { verbatim: true },
    );
    expect(createWorkspaceTextFileNew).toHaveBeenCalledWith(
      "/workspace",
      "Daily/2026-11-07.md",
      "---\ntags: [daily]\n---\n\nbody",
    );
  });

  it("new note without verbatim still adds the title heading (regression)", async () => {
    const { createNoteWithTitle, createWorkspaceTextFileNew } = await load();
    await createNoteWithTitle(
      "/workspace/Daily",
      "body",
      "Title",
      "/workspace",
    );
    expect(createWorkspaceTextFileNew).toHaveBeenCalledWith(
      "/workspace",
      "Daily/Title.md",
      "# Title\n\nbody",
    );
  });
});
