import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/preact";

const STAGED = "/data/user/0/app/files/capture-staging/";

const bridge = vi.hoisted(() => ({
  getPendingShareData: vi.fn(),
  listDir: vi.fn(),
  readBinaryFile: vi.fn(),
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
  writeWorkspaceBinaryFile: vi.fn(),
  createWorkspaceTextFileNew: vi.fn(),
  deleteWorkspacePathPermanent: vi.fn(),
  onShareReceived: vi.fn<(listener: () => void) => () => void>(() => () => {}),
}));
const fsMock = vi.hoisted(() => ({ deleteFile: vi.fn() }));

vi.mock("../workspace/tauriBridge", () => bridge);
vi.mock("../settings/store", async () => {
  const { signal } = await import("@preact/signals");
  return {
    workspacePath: signal<string | null>(null),
    workspaceSettings: signal<Record<string, unknown>>({}),
  };
});
vi.mock("../app/CaptureSheet", () => ({ openCaptureSheetWithData: vi.fn() }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true },
}));
vi.mock("@capacitor/filesystem", () => ({
  Filesystem: fsMock,
  Directory: { Data: "DATA" },
}));
vi.mock("../linking/store", () => ({ rebuildLinkIndex: vi.fn() }));

const { PendingCapturesPanel } = await import("./PendingCapturesPanel");
const { pendingCapturesStore, clearPendingCaptures } =
  await import("./pendingCaptures");
const { processAndroidPendingShareData, watchAndroidShares } =
  await import("./androidShareBridge");
const { workspacePath, workspaceSettings } = await import("../settings/store");

function staged(name: string, display: string) {
  return {
    filePath: STAGED + name,
    fileName: display,
    fileSize: 4,
    fingerprint: "x",
    mimeType: "image/jpeg",
  };
}

function share(text: string, attachments: ReturnType<typeof staged>[]) {
  return {
    data: {
      text,
      title: "Holiday",
      hasSingleUri: false,
      hasMultipleUris: false,
      attachments,
    },
    timestamp: 1,
  };
}

const files = new Map<string, Uint8Array>();

async function retry() {
  const view = render(<PendingCapturesPanel />);
  fireEvent.click(view.getByLabelText("Expand capture details"));
  fireEvent.click(view.getByText("Retry"));
  return view;
}

describe("shared images reach the note", () => {
  beforeEach(() => {
    clearPendingCaptures();
    vi.clearAllMocks();
    files.clear();
    files.set(
      "/leotheca-appdata/capture-staging/a.jpg",
      new Uint8Array([1, 2, 3, 4]),
    );
    files.set(
      "/leotheca-appdata/capture-staging/b.jpg",
      new Uint8Array([5, 6, 7, 8]),
    );
    bridge.listDir.mockResolvedValue([]);
    bridge.readBinaryFile.mockImplementation(async (path: string) => {
      const found = files.get(path);
      if (!found) throw new Error("unreadable");
      return found;
    });
    bridge.writeWorkspaceBinaryFile.mockImplementation(
      async (root: string, relative: string, data: Uint8Array) => {
        files.set(`${root}/${relative}`, data);
      },
    );
    bridge.createWorkspaceTextFileNew.mockResolvedValue(undefined);
    fsMock.deleteFile.mockResolvedValue(undefined);
    workspacePath.value = "/workspace";
    workspaceSettings.value = {
      ...workspaceSettings.value,
      captureInboxFolder: "Inbox",
      attachmentsFolder: "files",
    };
  });

  afterEach(() => {
    cleanup();
    clearPendingCaptures();
  });

  it.each([
    [[staged("a.jpg", "photo.jpg")]],
    [[staged("a.jpg", "photo.jpg"), staged("b.jpg", "other.jpg")]],
  ])(
    "stores and links %j, then removes the staged files",
    async (attachments) => {
      bridge.getPendingShareData.mockResolvedValueOnce(
        share("look", attachments),
      );
      await processAndroidPendingShareData();

      await retry();

      await waitFor(() => expect(pendingCapturesStore.value).toHaveLength(0));
      expect(bridge.writeWorkspaceBinaryFile).toHaveBeenCalledTimes(
        attachments.length,
      );
      const note = bridge.createWorkspaceTextFileNew.mock.calls[0][2] as string;
      expect(
        note.match(/!\[\]\(\.\.\/files\/capture-[^)]*\.jpg\)/g),
      ).toHaveLength(attachments.length);
      expect(fsMock.deleteFile).toHaveBeenCalledTimes(attachments.length);
      expect(fsMock.deleteFile).toHaveBeenCalledWith({
        path: "capture-staging/a.jpg",
        directory: "DATA",
      });
      expect(
        bridge.createWorkspaceTextFileNew.mock.invocationCallOrder[0],
      ).toBeLessThan(fsMock.deleteFile.mock.invocationCallOrder[0]);
    },
  );

  it("keeps the failed attachment queued and its staged file", async () => {
    bridge.getPendingShareData.mockResolvedValueOnce(
      share("look", [
        staged("a.jpg", "photo.jpg"),
        staged("gone.jpg", "gone.jpg"),
      ]),
    );
    await processAndroidPendingShareData();

    await retry();

    await waitFor(() =>
      expect(pendingCapturesStore.value[0]?.status).toBe("failed"),
    );
    expect(bridge.createWorkspaceTextFileNew).toHaveBeenCalledTimes(1);
    const [kept] = pendingCapturesStore.value;
    expect(kept.text).toBe("");
    expect(kept.attachments?.map((a) => a.fileName)).toEqual(["gone.jpg"]);
    expect(fsMock.deleteFile).toHaveBeenCalledTimes(1);
  });

  it("writes no empty note when nothing could be attached", async () => {
    bridge.getPendingShareData.mockResolvedValueOnce(
      share("", [staged("gone.jpg", "gone.jpg")]),
    );
    await processAndroidPendingShareData();

    await retry();

    await waitFor(() =>
      expect(pendingCapturesStore.value[0]?.status).toBe("failed"),
    );
    expect(bridge.createWorkspaceTextFileNew).not.toHaveBeenCalled();
    expect(fsMock.deleteFile).not.toHaveBeenCalled();
  });

  it("does not let a shared subject escape the inbox folder", async () => {
    bridge.getPendingShareData.mockResolvedValueOnce({
      data: {
        text: "t",
        title: "../../a/b",
        hasSingleUri: false,
        hasMultipleUris: false,
      },
      timestamp: 1,
    });
    await processAndroidPendingShareData();

    await retry();

    await waitFor(() => expect(pendingCapturesStore.value).toHaveLength(0));
    expect(bridge.createWorkspaceTextFileNew.mock.calls[0][1]).toMatch(
      /^Inbox\/[^/]+\.md$/,
    );
  });

  it("links an image that is too large to read back instead of deleting it", async () => {
    bridge.writeWorkspaceBinaryFile.mockResolvedValue(undefined);
    bridge.getPendingShareData.mockResolvedValueOnce(
      share("look", [staged("a.jpg", "photo.jpg")]),
    );
    await processAndroidPendingShareData();

    await retry();

    await waitFor(() => expect(pendingCapturesStore.value).toHaveLength(0));
    expect(bridge.deleteWorkspacePathPermanent).not.toHaveBeenCalled();
    expect(bridge.createWorkspaceTextFileNew.mock.calls[0][2]).toContain(
      "![](",
    );
  });

  it("does not overwrite a different file with the same size and header", async () => {
    const source = new Uint8Array(32).fill(1);
    const other = new Uint8Array(32).fill(1);
    other[31] = 9;
    files.set("/leotheca-appdata/capture-staging/a.jpg", source);
    files.set("/workspace/files/old-photo.jpg", other);
    bridge.listDir.mockResolvedValue([
      {
        name: "old-photo.jpg",
        path: "/workspace/files/old-photo.jpg",
        isDir: false,
      },
    ]);
    bridge.getPendingShareData.mockResolvedValueOnce(
      share("look", [staged("a.jpg", "photo.jpg")]),
    );
    await processAndroidPendingShareData();

    await retry();

    await waitFor(() => expect(pendingCapturesStore.value).toHaveLength(0));
    expect(files.get("/workspace/files/old-photo.jpg")).toBe(other);
    expect(bridge.writeWorkspaceBinaryFile).toHaveBeenCalledOnce();
    const [root, relative, bytes] =
      bridge.writeWorkspaceBinaryFile.mock.calls[0];
    expect(root).toBe("/workspace");
    expect(relative).not.toBe("files/old-photo.jpg");
    expect(bytes).toEqual(source);
    expect(bridge.createWorkspaceTextFileNew.mock.calls[0][2]).toContain(
      `![](../${relative})`,
    );
  });

  it("reuses the copy of an earlier try and reads no other image", async () => {
    const earlier =
      "/workspace/files/capture-2026-12-25-10-00-00-abc-photo.jpg";
    files.set(
      "/leotheca-appdata/capture-staging/a.jpg",
      new Uint8Array(32).fill(1),
    );
    files.set(earlier, new Uint8Array(32).fill(1));
    bridge.listDir.mockResolvedValue([
      { name: "old.jpg", path: "/workspace/files/old.jpg", isDir: false },
      { name: "earlier.jpg", path: earlier, isDir: false },
    ]);
    bridge.getPendingShareData.mockResolvedValueOnce(
      share("look", [staged("a.jpg", "photo.jpg")]),
    );
    await processAndroidPendingShareData();

    await retry();

    await waitFor(() => expect(pendingCapturesStore.value).toHaveLength(0));
    expect(bridge.writeWorkspaceBinaryFile).not.toHaveBeenCalled();
    expect(bridge.readBinaryFile).not.toHaveBeenCalledWith(
      "/workspace/files/old.jpg",
    );
    expect(bridge.createWorkspaceTextFileNew.mock.calls[0][2]).toContain(
      "abc-photo.jpg",
    );
  });

  it("keeps a long shared text", async () => {
    const text = "x".repeat(400 * 1024);
    bridge.getPendingShareData.mockResolvedValueOnce(share(text, []));

    await processAndroidPendingShareData();

    expect(pendingCapturesStore.value.map((c) => c.text)).toEqual([text]);
  });

  it("leaves shares in the Android queue while the list is full", async () => {
    const text = "x".repeat(500 * 1024);
    bridge.getPendingShareData.mockReset();
    bridge.getPendingShareData.mockImplementation(async () => ({
      ...share(text, []),
      remaining: 5,
    }));

    await processAndroidPendingShareData();
    const taken = pendingCapturesStore.value.map((c) => c.id);
    expect(bridge.getPendingShareData).toHaveBeenCalledTimes(taken.length);

    await processAndroidPendingShareData();
    expect(pendingCapturesStore.value.map((c) => c.id)).toEqual(taken);
    expect(bridge.getPendingShareData).toHaveBeenCalledTimes(taken.length);
    bridge.getPendingShareData.mockReset();
    bridge.getPendingShareData.mockResolvedValue({ data: null, timestamp: 0 });
  });

  it("evicts nothing when two calls compete for the last place", async () => {
    pendingCapturesStore.value = Array.from({ length: 49 }, (_, i) => ({
      id: `c${i}`,
      receivedAt: "2026-01-01T00:00:00Z",
      source: "in-app" as const,
      text: "kept",
      mode: "new" as const,
      status: "pending" as const,
    }));
    bridge.getPendingShareData.mockImplementation(async () => ({
      ...share("shared", []),
      remaining: 5,
    }));

    await Promise.all([
      processAndroidPendingShareData(),
      processAndroidPendingShareData(),
    ]);

    expect(pendingCapturesStore.value).toHaveLength(50);
    expect(pendingCapturesStore.value[0].id).toBe("c0");
    bridge.getPendingShareData.mockReset();
    bridge.getPendingShareData.mockResolvedValue({ data: null, timestamp: 0 });
  });

  it("drains every queued share", async () => {
    bridge.getPendingShareData
      .mockResolvedValueOnce({ ...share("one", []), remaining: 1 })
      .mockResolvedValueOnce({ ...share("two", []), remaining: 0 });

    await processAndroidPendingShareData();

    expect(pendingCapturesStore.value.map((c) => c.text)).toEqual([
      "one",
      "two",
    ]);
  });
});

describe("shares received while the app is running", () => {
  beforeEach(() => {
    clearPendingCaptures();
    vi.clearAllMocks();
  });

  it("queues the share as soon as Android reports it", async () => {
    bridge.getPendingShareData.mockResolvedValue({ data: null, timestamp: 0 });
    const stop = watchAndroidShares();
    const [report] = bridge.onShareReceived.mock.calls[0];

    bridge.getPendingShareData.mockResolvedValueOnce(share("warm", []));
    report();

    await waitFor(() =>
      expect(pendingCapturesStore.value.map((c) => c.text)).toEqual(["warm"]),
    );
    stop();
  });
});
