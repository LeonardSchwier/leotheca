import { act, renderHook, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { linkIndex, type LinkIndex } from "../linking/store";
import { openDocuments } from "../workspace/store";
import { createSaveCoordinator } from "../workspace/saveCoordinator";
import { parseWikiLinks } from "../linking/wikiSyntax";
import { useRenamePreview } from "./useRenamePreview";

const { readTextFile, writeTextFile, listDir } = vi.hoisted(() => ({
  listDir: vi.fn<
    (root: string, path: string) => Promise<{ name: string; path: string }[]>
  >(async () => []),
  readTextFile: vi.fn<(path: string) => Promise<string>>(async () => {
    throw new Error("unexpected readTextFile call");
  }),
  writeTextFile: vi.fn<(path: string, content: string) => Promise<void>>(
    async () => {},
  ),
}));

vi.mock("../workspace/tauriBridge", () => ({
  readTextFile,
  writeTextFile,
  listDir,
}));

vi.mock("../settings/store", async () => {
  const { signal } = await import("@preact/signals");
  return { workspacePath: signal("/vault"), workspaceSession: signal(0) };
});

function emptyIndex(): LinkIndex {
  return {
    backlinksByPath: new Map(),
    pathsByNoteName: new Map(),
    pathsByAlias: new Map(),
    aliasesByPath: new Map(),
    pathsByTag: new Map(),
    tagsByPath: new Map(),
    tasksByPath: new Map(),
  };
}

function indexWithBacklink(
  referrerPath: string,
  referrerContent: string,
): LinkIndex {
  const wikiLinksByPath = new Map([
    [referrerPath, parseWikiLinks(referrerContent)],
  ]);
  const pathsByNoteName = new Map([
    ["target", ["/vault/target.md"]],
    ["referrer", [referrerPath]],
  ]);
  return { ...emptyIndex(), pathsByNoteName, wikiLinksByPath };
}

afterEach(() => {
  listDir.mockReset();
  listDir.mockResolvedValue([]);
  linkIndex.value = emptyIndex();
  openDocuments.value = [];
  readTextFile.mockClear();
  writeTextFile.mockClear();
});

describe("useRenamePreview", () => {
  it("resolves true immediately, with no preview, for an image that no note links to", async () => {
    linkIndex.value = indexWithBacklink(
      "/vault/referrer.md",
      "See [[target]].",
    );
    const { result } = renderHook(() => useRenamePreview());

    let proceed: boolean | undefined;
    await act(async () => {
      proceed = await result.current.confirmRenameWithPreview(
        "/vault/image.png",
        "renamed.png",
      );
    });

    expect(proceed).toBe(true);
    expect(result.current.preview).toBeNull();
    expect(readTextFile).not.toHaveBeenCalled();
  });

  it("resolves true immediately, with no preview, when nothing references the renamed note", async () => {
    linkIndex.value = emptyIndex();
    const { result } = renderHook(() => useRenamePreview());

    let proceed: boolean | undefined;
    await act(async () => {
      proceed = await result.current.confirmRenameWithPreview(
        "/vault/target.md",
        "renamed.md",
      );
    });

    expect(proceed).toBe(true);
    expect(result.current.preview).toBeNull();
  });

  it("shows a preview with the computed new path and plan when a reference exists, resolving only once continued", async () => {
    linkIndex.value = indexWithBacklink(
      "/vault/referrer.md",
      "See [[target]].",
    );
    readTextFile.mockResolvedValue("See [[target]].");
    const { result } = renderHook(() => useRenamePreview());

    let proceed: boolean | undefined;
    act(() => {
      void result.current
        .confirmRenameWithPreview("/vault/target.md", "renamed.md")
        .then((value) => (proceed = value));
    });

    await waitFor(() => expect(result.current.preview).not.toBeNull());
    expect(result.current.preview?.oldPath).toBe("/vault/target.md");
    expect(result.current.preview?.newPath).toBe("/vault/renamed.md");
    expect(result.current.preview?.plan.edits).toHaveLength(1);
    expect(proceed).toBeUndefined();

    act(() => result.current.continueRename());

    await waitFor(() => {
      expect(proceed).toBe(true);
      expect(result.current.preview).toBeNull();
    });
  });

  it("resolves false and clears the preview when the user cancels", async () => {
    linkIndex.value = indexWithBacklink(
      "/vault/referrer.md",
      "See [[target]].",
    );
    readTextFile.mockResolvedValue("See [[target]].");
    const { result } = renderHook(() => useRenamePreview());

    let proceed: boolean | undefined;
    act(() => {
      void result.current
        .confirmRenameWithPreview("/vault/target.md", "renamed.md")
        .then((value) => (proceed = value));
    });
    await waitFor(() => expect(result.current.preview).not.toBeNull());

    act(() => result.current.cancelRename());

    await waitFor(() => {
      expect(proceed).toBe(false);
      expect(result.current.preview).toBeNull();
    });
  });

  it("shows a preview when the plan has only Markdown-link edits, with zero wikilink edits/blocked", async () => {
    const referrerPath = "/vault/referrer.md";
    const referrerContent = "See [[Unrelated]] and [a link](target.md).";
    linkIndex.value = {
      ...emptyIndex(),
      wikiLinksByPath: new Map([
        [referrerPath, parseWikiLinks(referrerContent)],
      ]),
      markdownTargetsByPath: new Map([[referrerPath, ["target.md"]]]),
      pathsByNoteName: new Map([
        ["target", ["/vault/target.md"]],
        ["referrer", [referrerPath]],
      ]),
    };
    readTextFile.mockResolvedValue(referrerContent);
    const { result } = renderHook(() => useRenamePreview());

    let proceed: boolean | undefined;
    act(() => {
      void result.current
        .confirmRenameWithPreview("/vault/target.md", "renamed.md")
        .then((value) => (proceed = value));
    });

    await waitFor(() => expect(result.current.preview).not.toBeNull());
    expect(result.current.preview?.plan.edits).toHaveLength(0);
    expect(result.current.preview?.plan.blocked).toHaveLength(0);
    expect(result.current.preview?.plan.markdownEdits).toHaveLength(1);
    expect(proceed).toBeUndefined();

    act(() => result.current.continueRename());
    await waitFor(() => expect(proceed).toBe(true));
  });

  it("applies wikilink rewrites via writeTextFile when the user continues", async () => {
    linkIndex.value = indexWithBacklink(
      "/vault/referrer.md",
      "See [[target]].",
    );
    readTextFile.mockResolvedValue("See [[target]].");
    const { result } = renderHook(() => useRenamePreview());

    let proceed: boolean | undefined;
    act(() => {
      void result.current
        .confirmRenameWithPreview("/vault/target.md", "renamed.md")
        .then((value) => (proceed = value));
    });

    await waitFor(() => expect(result.current.preview).not.toBeNull());
    expect(result.current.preview?.plan.edits).toHaveLength(1);
    expect(result.current.preview?.plan.edits[0].oldText).toBe("[[target]]");
    expect(result.current.preview?.plan.edits[0].newText).toBe("[[renamed]]");
    expect(proceed).toBeUndefined();

    act(() => result.current.continueRename());
    await waitFor(() => {
      expect(proceed).toBe(true);
      expect(result.current.preview).toBeNull();
    });

    expect(writeTextFile).toHaveBeenCalledTimes(1);
    const [writtenPath, writtenContent] = writeTextFile.mock.calls[0];
    expect(writtenPath).toBe("/vault/referrer.md");
    expect(writtenContent).toBe("See [[renamed]].");
  });

  it("keeps the dialog open and allows a retry when applyRenamePlan fails", async () => {
    linkIndex.value = indexWithBacklink(
      "/vault/referrer.md",
      "See [[target]].",
    );
    readTextFile.mockResolvedValue("See [[target]].");
    writeTextFile.mockRejectedValueOnce(new Error("disk full"));
    const { result } = renderHook(() => useRenamePreview());

    let proceed: boolean | undefined;
    act(() => {
      void result.current
        .confirmRenameWithPreview("/vault/target.md", "renamed.md")
        .then((value) => (proceed = value));
    });

    await waitFor(() => expect(result.current.preview).not.toBeNull());

    act(() => result.current.continueRename());
    await waitFor(() =>
      expect(result.current.preview?.applyError).toBe("disk full"),
    );
    expect(proceed).toBeUndefined();

    act(() => result.current.continueRename());
    await waitFor(() => {
      expect(proceed).toBe(true);
      expect(result.current.preview).toBeNull();
    });
  });

  it("reads an open tab's live content instead of disk for a candidate note", async () => {
    linkIndex.value = indexWithBacklink(
      "/vault/referrer.md",
      "See [[target]].",
    );
    readTextFile.mockResolvedValue("no links here");
    openDocuments.value = [
      {
        path: "/vault/referrer.md",
        name: "referrer.md",
        kind: "text",
        content: "See [[target]].",
        dirty: true,
        saving: false,
        saveError: null,
      },
    ];
    const { result } = renderHook(() => useRenamePreview());

    act(() => {
      void result.current.confirmRenameWithPreview(
        "/vault/target.md",
        "renamed.md",
      );
    });

    await waitFor(() => expect(result.current.preview).not.toBeNull());
    expect(readTextFile).not.toHaveBeenCalled();
    expect(result.current.preview?.plan.edits).toHaveLength(1);
  });

  function openReferrer(content: string) {
    openDocuments.value = [
      {
        path: "/vault/referrer.md",
        name: "referrer.md",
        kind: "text",
        content,
        dirty: false,
        saving: false,
        saveError: null,
      },
    ];
  }

  it("rejects before any rewrite when the new name is already taken", async () => {
    linkIndex.value = indexWithBacklink(
      "/vault/referrer.md",
      "See [[target]].",
    );
    readTextFile.mockResolvedValue("See [[target]].");
    listDir.mockResolvedValue([
      { name: "renamed.md", path: "/vault/renamed.md" },
    ]);
    const { result } = renderHook(() => useRenamePreview());

    let failure: unknown;
    act(() => {
      result.current
        .confirmRenameWithPreview("/vault/target.md", "renamed.md")
        .catch((error: unknown) => (failure = error));
    });

    await waitFor(() => expect(String(failure)).toContain("already exists"));
    expect(result.current.preview).toBeNull();
    expect(writeTextFile).not.toHaveBeenCalled();
  });

  it("does not rewrite links when the new name is taken while the preview is open", async () => {
    linkIndex.value = indexWithBacklink(
      "/vault/referrer.md",
      "See [[target]].",
    );
    readTextFile.mockResolvedValue("See [[target]].");
    const { result } = renderHook(() => useRenamePreview());

    let proceed: boolean | undefined;
    act(() => {
      void result.current
        .confirmRenameWithPreview("/vault/target.md", "renamed.md")
        .then((value) => (proceed = value));
    });
    await waitFor(() => expect(result.current.preview).not.toBeNull());
    listDir.mockResolvedValue([
      { name: "renamed.md", path: "/vault/renamed.md" },
    ]);

    act(() => result.current.continueRename());

    await waitFor(() =>
      expect(result.current.preview?.applyError).toContain("already exists"),
    );
    expect(writeTextFile).not.toHaveBeenCalled();
    act(() => result.current.cancelRename());
    await waitFor(() => expect(proceed).toBe(false));
  });

  it("updates an open tab's content when it rewrites that note", async () => {
    createSaveCoordinator();
    linkIndex.value = indexWithBacklink(
      "/vault/referrer.md",
      "See [[target]].",
    );
    openReferrer("See [[target]].");
    const { result } = renderHook(() => useRenamePreview());

    let proceed: boolean | undefined;
    act(() => {
      void result.current
        .confirmRenameWithPreview("/vault/target.md", "renamed.md")
        .then((value) => (proceed = value));
    });
    await waitFor(() => expect(result.current.preview).not.toBeNull());

    act(() => result.current.continueRename());
    await waitFor(() => expect(proceed).toBe(true));

    expect(openDocuments.value[0].content).toBe("See [[renamed]].");
    expect(writeTextFile).toHaveBeenCalledTimes(1);
    expect(writeTextFile).toHaveBeenCalledWith(
      "/vault/referrer.md",
      "See [[renamed]].",
    );
  });
});
