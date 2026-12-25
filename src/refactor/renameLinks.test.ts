import { act, renderHook, waitFor } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fs = vi.hoisted(() => {
  const files = new Map<string, string>();
  const read = async (path: string) => {
    const content = files.get(path);
    if (content === undefined) throw new Error("No such file (os error 2)");
    return content;
  };
  return {
    files,
    readTextFile: vi.fn(read),
    writeTextFile: vi.fn(async (path: string, content: string) => {
      files.set(path, content);
    }),
    writeWorkspaceTextFile: vi.fn(
      async (root: string, relative: string, content: string) => {
        files.set(`${root}/${relative}`, content);
      },
    ),
    findMarkdownFiles: vi.fn(async () =>
      [...files.keys()]
        .filter((path) => path.endsWith(".md"))
        .map((path) => {
          const content = files.get(path)!;
          let mtime = 0;
          for (const char of content)
            mtime = (mtime * 31 + char.charCodeAt(0)) % 1000000007;
          const name = path.split("/").pop()!;
          return { name, path, isDir: false, mtime, size: content.length };
        }),
    ),
    rename: vi.fn(async (root: string, from: string, to: string) => {
      for (const [path, content] of [...files]) {
        const source = `${root}/${from}`;
        if (path !== source && !path.startsWith(`${source}/`)) continue;
        files.delete(path);
        files.set(`${root}/${to}` + path.slice(source.length), content);
      }
    }),
  };
});

vi.mock("../workspace/tauriBridge", () => ({
  readTextFile: fs.readTextFile,
  writeTextFile: fs.writeTextFile,
  writeWorkspaceTextFile: fs.writeWorkspaceTextFile,
  findMarkdownFiles: fs.findMarkdownFiles,
  renameWorkspacePathNoReplace: fs.rename,
  isWorkspaceMutationError: () => false,
  listDir: vi.fn(async () => []),
  isNativePlatform: () => false,
  updateFavoritesWidget: vi.fn(async () => {}),
  getAppVersion: vi.fn(async () => "1.0"),
  restoreWorkspaceAccess: vi.fn(async () => {}),
  setStatusBarAppearance: vi.fn(async () => {}),
  getAppConfigFilePath: vi.fn(async (name: string) => `/config/${name}`),
}));

window.matchMedia = vi.fn().mockImplementation((query: string) => ({
  matches: false,
  media: query,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
})) as unknown as typeof window.matchMedia;

const { workspacePath } = await import("../settings/store");
const { rebuildLinkIndex, resetLinkIndexCache } =
  await import("../linking/store");
const { renameWithOpenTabs } = await import("../workspace/renameWithOpenTabs");
const { bookmarks, loadBookmarks, resetBookmarks } =
  await import("../bookmarks/store");
const { useRenamePreview } = await import("./useRenamePreview");

const alert = vi.fn();

function put(notes: Record<string, string>) {
  for (const [path, content] of Object.entries(notes))
    fs.files.set(`/vault/${path}`, content);
}

function read(path: string): string | undefined {
  return fs.files.get(`/vault/${path}`);
}

async function preview(path: string, newName: string, isDirectory = false) {
  await rebuildLinkIndex("/vault");
  const { result } = renderHook(() => useRenamePreview());
  let proceed: boolean | undefined;
  act(() => {
    void result.current
      .confirmRenameWithPreview(`/vault/${path}`, newName, isDirectory)
      .then((value) => (proceed = value));
  });
  await waitFor(() =>
    expect(result.current.preview !== null || proceed !== undefined).toBe(true),
  );
  const shown = result.current.preview?.plan;
  if (shown) act(() => result.current.continueRename());
  await waitFor(() => expect(proceed).toBe(true));
  return shown;
}

async function rename(path: string, newName: string, isDirectory = false) {
  const plan = await preview(path, newName, isDirectory);
  await renameWithOpenTabs(`/vault/${path}`, newName);
  return plan;
}

beforeEach(() => {
  fs.files.clear();
  fs.rename.mockClear();
  alert.mockClear();
  window.alert = alert;
  resetLinkIndexCache();
  resetBookmarks();
  workspacePath.value = "/vault";
});

afterEach(() => vi.restoreAllMocks());

describe("renaming a folder", () => {
  it("keeps links into, out of and inside the folder correct", async () => {
    const inside =
      "[b](B.md) [up](../Home.md) [[B]] [out and back](../Projects/B.md) [[Projects/B#Part|p]]";
    put({
      "Home.md":
        "[a](Projects/A.md) [[Projects/A|x]] ![i](Projects/pic.png) [r](/Projects/A.md#h) ![[Projects/B]] [bare](Projects/A)",
      "Projects/A.md": inside,
      "Projects/B.md": "text",
      "Other/Same.md": "[s](../Projects2/A.md)",
    });

    const plan = await rename("Projects", "Old Work", true);

    expect(read("Home.md")).toBe(
      "[a](Old%20Work/A.md) [[Old Work/A|x]] ![i](Old%20Work/pic.png) [r](/Old%20Work/A.md#h) ![[Old Work/B]] [bare](Old%20Work/A)",
    );
    expect(read("Old Work/A.md")).toBe(
      "[b](B.md) [up](../Home.md) [[B]] [out and back](B.md) [[Old Work/B#Part|p]]",
    );
    expect(read("Other/Same.md")).toBe("[s](../Projects2/A.md)");
    expect((plan?.edits.length ?? 0) + (plan?.markdownEdits?.length ?? 0)).toBe(
      8,
    );
  });
});

describe("renaming an image", () => {
  it("updates the links to it and leaves similar names alone", async () => {
    put({
      "Home.md":
        "![a](files/my%20pic.png) [open](/files/my%20pic.png) ![b](files/my%20pic.png.md) ![c](files/My%20pic.png)",
      "Deep/Note.md": "![a](../files/my%20pic.png) [[my pic.png]]",
      "files/my pic.png": "bytes",
    });

    const plan = await rename("files/my pic.png", "trip.png");

    expect(read("Home.md")).toBe(
      "![a](files/trip.png) [open](/files/trip.png) ![b](files/my%20pic.png.md) ![c](files/My%20pic.png)",
    );
    expect(read("Deep/Note.md")).toBe("![a](../files/trip.png) [[my pic.png]]");
    expect(read("files/trip.png")).toBe("bytes");
    expect(plan?.markdownEdits).toHaveLength(3);
  });
});

describe("renaming a note", () => {
  it("updates a note that only has Markdown links to it, reading it once", async () => {
    put({ "Old.md": "text", "Home.md": "[x](Old.md) and ![y](Old.md)" });
    await rebuildLinkIndex("/vault");
    fs.readTextFile.mockClear();

    await rename("Old.md", "New.md");

    expect(read("Home.md")).toBe("[x](New.md) and ![y](New.md)");
    expect(
      fs.readTextFile.mock.calls.filter(([p]) => p === "/vault/Home.md"),
    ).toHaveLength(2);
  });

  it("keeps an embed an embed", async () => {
    put({ "Old.md": "text", "Home.md": "![[Old]]" });
    await rename("Old.md", "New.md");
    expect(read("Home.md")).toBe("![[New]]");
  });

  it("restores the links when the native rename fails", async () => {
    put({ "Old.md": "text", "Home.md": "[[Old]] [x](Old.md)" });
    await preview("Old.md", "New.md");
    expect(read("Home.md")).toBe("[[New]] [x](New.md)");
    fs.rename.mockRejectedValueOnce(new Error("permission denied"));

    await expect(renameWithOpenTabs("/vault/Old.md", "New.md")).rejects.toThrow(
      "permission denied",
    );

    expect(read("Home.md")).toBe("[[Old]] [x](Old.md)");
  });

  it("leaves a note alone on restore when it changed after the rewrite", async () => {
    put({ "Old.md": "text", "Home.md": "[[Old]]" });
    await preview("Old.md", "New.md");
    fs.files.set("/vault/Home.md", "[[New]] plus more");
    fs.rename.mockRejectedValueOnce(new Error("permission denied"));

    await expect(renameWithOpenTabs("/vault/Old.md", "New.md")).rejects.toThrow(
      "Home.md",
    );

    expect(read("Home.md")).toBe("[[New]] plus more");
  });
});

describe("stored paths", () => {
  const bookmarksFile = ".leotheca/bookmarks.json";
  const collectionsFile = ".leotheca/collections.json";
  const storedBookmarks = JSON.stringify([
    { id: "1", kind: "file", label: "a", path: "/vault/Projects/A.md" },
    { id: "2", kind: "search", label: "s", query: "Projects" },
    { id: "3", kind: "file", label: "o", path: "/vault/Projects2/A.md" },
    { id: "4", kind: "future" },
  ]);
  const storedCollections = JSON.stringify({
    version: 1,
    order: ["c"],
    collections: [
      {
        id: "c",
        query: {
          type: "clause",
          field: { kind: "system", field: "folder" },
          operator: "is-under-folder",
          value: { type: "path", value: "vault/Projects" },
        },
        view: {
          mode: "list",
          filters: [
            {
              type: "clause",
              field: { kind: "system", field: "path" },
              operator: "is",
              value: { type: "path", value: "/vault/Projects/A.md" },
            },
          ],
        },
        custom: true,
      },
    ],
  });

  it("moves bookmarks and collection paths with a folder", async () => {
    put({
      "Projects/A.md": "a",
      [bookmarksFile]: storedBookmarks,
      [collectionsFile]: storedCollections,
    });
    await loadBookmarks("/vault");

    await rename("Projects", "Archive", true);

    const moved = JSON.parse(read(bookmarksFile)!);
    expect(moved.map((b: { path?: string }) => b.path)).toEqual([
      "/vault/Archive/A.md",
      undefined,
      "/vault/Projects2/A.md",
      undefined,
    ]);
    expect(bookmarks.value[0]).toMatchObject({ path: "/vault/Archive/A.md" });
    const collection = JSON.parse(read(collectionsFile)!).collections[0];
    expect(collection.query.value.value).toBe("vault/Archive");
    expect(collection.view.filters[0].value.value).toBe("/vault/Archive/A.md");
    expect(collection.custom).toBe(true);
    expect(alert).not.toHaveBeenCalled();
  });

  it("reports an unreadable file, leaves it untouched and keeps the rename", async () => {
    put({
      "Projects/A.md": "a",
      [bookmarksFile]: "{ broken",
      [collectionsFile]: storedCollections,
    });

    await rename("Projects/A.md", "B.md");

    expect(read(bookmarksFile)).toBe("{ broken");
    expect(read("Projects/B.md")).toBe("a");
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][0]).toContain("bookmarks.json");
    expect(read(collectionsFile)).toContain("/vault/Projects/B.md");
  });

  it("does not move stored paths when the native rename fails", async () => {
    put({ "Projects/A.md": "a", [bookmarksFile]: storedBookmarks });
    fs.rename.mockRejectedValueOnce(new Error("denied"));

    await expect(
      renameWithOpenTabs("/vault/Projects", "Archive"),
    ).rejects.toThrow("denied");

    expect(read(bookmarksFile)).toBe(storedBookmarks);
  });
});
