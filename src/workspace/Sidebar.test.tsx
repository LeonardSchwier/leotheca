import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signal } from "@preact/signals";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/preact";
import type { FsEntry } from "./types";
import { languagePreference } from "../i18n";
import { de } from "../i18n/de";
import { en } from "../i18n/en";

const runSearch = vi.fn<(rootPath: string, query: string) => Promise<void>>(
  async () => {},
);
const searchQuery = signal("");
const searchResults = signal<FsEntry[] | null>(null);
const searchInProgress = signal(false);
const clearSearch = vi.fn(() => {
  searchQuery.value = "";
  searchResults.value = null;
});
const selectedDir = signal<string | null>(null);
const dirChildren = signal<Map<string, FsEntry[]>>(new Map());
const expandedDirs = signal<Set<string>>(new Set());
const contextMenuTarget = signal<FsEntry | null>(null);
const contextMenuPos = signal({ x: 0, y: 0 });
const deleteEntry = vi.fn<(root: string, path: string) => Promise<void>>(
  async () => {},
);
const renameEntry = vi.fn<
  (oldPath: string, newName: string) => Promise<string>
>(async (_oldPath, newName) => `/workspace/${newName}`);

const ensureFreshLinkIndex = vi.fn<(rootPath: string) => Promise<void>>(
  async () => {},
);

vi.mock("../linking/store", async () => ({
  ...(await vi.importActual<typeof import("../linking/store")>(
    "../linking/store",
  )),
  ensureFreshLinkIndex,
}));

vi.mock("./fileTreeStore", () => ({
  runSearch,
  clearSearch,
  searchQuery,
  searchResults,
  searchInProgress,
  selectedDir,
  dirChildren,
  expandedDirs,
  contextMenuTarget,
  contextMenuPos,
  createFolder: vi.fn(),
  createNote: vi.fn(),
  deleteEntry,
  renameEntry,
  toggleSortOrder: vi.fn(),
  toggleSearchSortMode: vi.fn(),
  loadChildren: vi.fn(async () => []),
  expandFirstLevel: vi.fn(async () => {}),
  openContextMenu: vi.fn(),
  closeContextMenu: vi.fn(() => {
    contextMenuTarget.value = null;
  }),
  sortEntries: (entries: FsEntry[]) => entries,
  toggleExpanded: vi.fn(),
  dirname: (path: string) => path.split("/").slice(0, -1).join("/"),
  relativePath: (root: string, path: string) => path.replace(root, ""),
}));

vi.mock("./store", () => ({
  closeTabsUnder: vi.fn(),
  renameOpenTab: vi.fn(),
}));

vi.mock("../settings/store", () => ({
  workspaceSettings: signal({
    deleteBehavior: "project-trash",
    sortOrder: "name-asc",
  }),
  workspaceSession: signal(0),
  workspacePath: signal("/workspace"),
}));

const { Sidebar } = await import("./Sidebar");
const { workspaceSettings } = await import("../settings/store");
const { toggleSearchSortMode } = await import("./fileTreeStore");
const { DEFAULT_WORKSPACE_SETTINGS } =
  await import("../settings/workspaceSettings");
const { ConfirmDialogHost } = await import("../app/ConfirmDialogHost");
const { confirmRequest } = await import("../app/confirmDialog");

const note: FsEntry = {
  name: "note.md",
  path: "/workspace/note.md",
  isDir: false,
};

describe("Sidebar search debounce", () => {
  const flushPendingAutosave = vi.fn(async () => {});

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    searchQuery.value = "";
    searchResults.value = null;
    searchInProgress.value = false;
    contextMenuTarget.value = null;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("debounces search input instead of searching on every keystroke", () => {
    const { getByPlaceholderText } = render(
      <Sidebar
        rootPath="/workspace"
        onOpenFile={vi.fn()}
        flushPendingAutosave={flushPendingAutosave}
      />,
    );
    const input = getByPlaceholderText("Search notes...") as HTMLInputElement;

    fireEvent.input(input, { target: { value: "note" } });
    expect(runSearch).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200);
    expect(runSearch).toHaveBeenCalledWith("/workspace", "note");
    expect(runSearch).toHaveBeenCalledTimes(1);
  });

  it("clicking Clear cancels a pending debounced search instead of letting it fire afterward", () => {
    const { getByPlaceholderText, getByLabelText } = render(
      <Sidebar
        rootPath="/workspace"
        onOpenFile={vi.fn()}
        flushPendingAutosave={flushPendingAutosave}
      />,
    );
    const input = getByPlaceholderText("Search notes...") as HTMLInputElement;

    fireEvent.input(input, { target: { value: "note" } });
    fireEvent.click(getByLabelText("Clear search"));

    vi.advanceTimersByTime(200);
    expect(runSearch).not.toHaveBeenCalled();
  });

  it("switching to a different workspace cancels a pending debounced search against the old one", () => {
    const { getByPlaceholderText, rerender } = render(
      <Sidebar
        rootPath="/workspaceA"
        onOpenFile={vi.fn()}
        flushPendingAutosave={flushPendingAutosave}
      />,
    );
    const input = getByPlaceholderText("Search notes...") as HTMLInputElement;
    fireEvent.input(input, { target: { value: "note" } });

    rerender(
      <Sidebar
        rootPath="/workspaceB"
        onOpenFile={vi.fn()}
        flushPendingAutosave={flushPendingAutosave}
      />,
    );

    vi.advanceTimersByTime(200);
    expect(runSearch).not.toHaveBeenCalled();
  });
});

describe("Sidebar search sort-mode toggle", () => {
  const flushPendingAutosave = vi.fn(async () => {});

  beforeEach(() => {
    vi.clearAllMocks();
    searchQuery.value = "";
    searchResults.value = null;
    searchInProgress.value = false;
    contextMenuTarget.value = null;
    workspaceSettings.value = { ...DEFAULT_WORKSPACE_SETTINGS };
  });

  afterEach(() => {
    cleanup();
  });

  it("hides the toggle when there is no active search", () => {
    const { queryByLabelText } = render(
      <Sidebar
        rootPath="/workspace"
        onOpenFile={vi.fn()}
        flushPendingAutosave={flushPendingAutosave}
      />,
    );
    expect(queryByLabelText("Toggle search sort mode")).toBeNull();
  });

  it("shows the toggle while a search is active and cycles the mode on click", () => {
    searchQuery.value = "milk";
    const { getByLabelText } = render(
      <Sidebar
        rootPath="/workspace"
        onOpenFile={vi.fn()}
        flushPendingAutosave={flushPendingAutosave}
      />,
    );
    const button = getByLabelText("Toggle search sort mode");
    expect(button).not.toBeNull();
    fireEvent.click(button);
    expect(toggleSearchSortMode).toHaveBeenCalledTimes(1);
  });

  it("re-runs the search so the new order applies immediately, instead of waiting for the input debounce", () => {
    searchQuery.value = "milk";
    const { getByLabelText } = render(
      <Sidebar
        rootPath="/workspace"
        onOpenFile={vi.fn()}
        flushPendingAutosave={flushPendingAutosave}
      />,
    );
    vi.mocked(runSearch).mockClear();
    fireEvent.click(getByLabelText("Toggle search sort mode"));
    expect(runSearch).toHaveBeenCalledWith("/workspace", "milk");
  });
});

describe("Sidebar rename/delete flush the pending autosave for the affected file first", () => {
  const flushPendingAutosave = vi.fn(async () => {});

  beforeEach(() => {
    vi.clearAllMocks();
    contextMenuTarget.value = null;
  });

  afterEach(() => {
    cleanup();
    workspaceSettings.value = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      deleteBehavior: "project-trash",
      sortOrder: "name-asc",
    };
    confirmRequest.value = null;
  });

  it("permanent delete asks for confirmation via the shared confirm dialog and only deletes once confirmed", async () => {
    workspaceSettings.value = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      deleteBehavior: "permanent",
      sortOrder: "name-asc",
    };
    contextMenuTarget.value = note;
    const { getByText, getByRole } = render(
      <>
        <Sidebar
          rootPath="/workspace"
          onOpenFile={vi.fn()}
          flushPendingAutosave={flushPendingAutosave}
        />
        <ConfirmDialogHost />
      </>,
    );

    fireEvent.click(getByText("Delete"));
    expect(deleteEntry).not.toHaveBeenCalled();
    expect(getByRole("alertdialog")).toBeTruthy();

    fireEvent.click(getByRole("button", { name: "Delete" }));
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(deleteEntry).toHaveBeenCalledWith(
      "/workspace",
      "/workspace/note.md",
    );
  });

  it("permanent delete does nothing when the confirmation is cancelled", async () => {
    workspaceSettings.value = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      deleteBehavior: "permanent",
      sortOrder: "name-asc",
    };
    contextMenuTarget.value = note;
    const { getByText, getByRole, queryByRole } = render(
      <>
        <Sidebar
          rootPath="/workspace"
          onOpenFile={vi.fn()}
          flushPendingAutosave={flushPendingAutosave}
        />
        <ConfirmDialogHost />
      </>,
    );

    fireEvent.click(getByText("Delete"));
    fireEvent.click(getByRole("button", { name: "Cancel" }));
    await Promise.resolve();

    expect(deleteEntry).not.toHaveBeenCalled();
    expect(queryByRole("alertdialog")).toBeNull();
  });

  it("renaming a file flushes its pending autosave before renameEntry runs", async () => {
    contextMenuTarget.value = note;
    const { getByText, getByRole, container } = render(
      <Sidebar
        rootPath="/workspace"
        onOpenFile={vi.fn()}
        flushPendingAutosave={flushPendingAutosave}
      />,
    );
    fireEvent.click(getByText("Rename"));

    const nameInput = container.querySelector(
      ".name-prompt input",
    ) as HTMLInputElement;
    fireEvent.input(nameInput, { target: { value: "renamed.md" } });
    fireEvent.click(getByRole("button", { name: "Rename" }));
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(flushPendingAutosave).toHaveBeenCalledWith("/workspace/note.md");
    expect(renameEntry).toHaveBeenCalledWith(
      "/workspace/note.md",
      "renamed.md",
    );
    const flushOrder = flushPendingAutosave.mock.invocationCallOrder[0];
    const renameOrder = renameEntry.mock.invocationCallOrder[0];
    expect(flushOrder).toBeLessThan(renameOrder);
  });

  it("renaming a folder waits for a fresh link index too", async () => {
    contextMenuTarget.value = {
      name: "Projects",
      path: "/workspace/Projects",
      isDir: true,
    };
    const { getByText, getByRole, container } = render(
      <Sidebar
        rootPath="/workspace"
        onOpenFile={vi.fn()}
        flushPendingAutosave={flushPendingAutosave}
      />,
    );
    fireEvent.click(getByText("Rename"));
    fireEvent.input(container.querySelector(".name-prompt input")!, {
      target: { value: "Archive" },
    });
    fireEvent.click(getByRole("button", { name: "Rename" }));

    await waitFor(() => expect(renameEntry).toHaveBeenCalled());
    expect(ensureFreshLinkIndex.mock.calls[0]?.[0]).toBe("/workspace");
  });

  it("renaming a note waits for a fresh link index before anything is renamed", async () => {
    contextMenuTarget.value = note;
    let release: () => void = () => {};
    ensureFreshLinkIndex.mockImplementationOnce(
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    const { getByText, getByRole, container } = render(
      <Sidebar
        rootPath="/workspace"
        onOpenFile={vi.fn()}
        flushPendingAutosave={flushPendingAutosave}
      />,
    );
    fireEvent.click(getByText("Rename"));
    fireEvent.input(container.querySelector(".name-prompt input")!, {
      target: { value: "renamed.md" },
    });
    fireEvent.click(getByRole("button", { name: "Rename" }));

    await waitFor(() =>
      expect(ensureFreshLinkIndex.mock.calls[0]?.[0]).toBe("/workspace"),
    );
    expect(renameEntry).not.toHaveBeenCalled();
    release();
    await waitFor(() => expect(renameEntry).toHaveBeenCalled());
  });

  it("deleting a file flushes its pending autosave before deleteEntry runs", async () => {
    contextMenuTarget.value = note;
    const { getByText } = render(
      <Sidebar
        rootPath="/workspace"
        onOpenFile={vi.fn()}
        flushPendingAutosave={flushPendingAutosave}
      />,
    );
    await fireEvent.click(getByText("Delete"));

    expect(flushPendingAutosave).toHaveBeenCalledWith("/workspace/note.md");
    expect(deleteEntry).toHaveBeenCalledWith(
      "/workspace",
      "/workspace/note.md",
    );
    const flushOrder = flushPendingAutosave.mock.invocationCallOrder[0];
    const deleteOrder = deleteEntry.mock.invocationCallOrder[0];
    expect(flushOrder).toBeLessThan(deleteOrder);
  });
});

describe("Sidebar search result silently failing to open (maintenance review)", () => {
  const flushPendingAutosave = vi.fn(async () => {});

  beforeEach(() => {
    vi.clearAllMocks();
    searchResults.value = [note];
  });

  afterEach(() => {
    cleanup();
    searchResults.value = null;
  });

  it("shows an inline error instead of silently doing nothing when onOpenFile rejects", async () => {
    const onOpenFile = vi
      .fn()
      .mockRejectedValue(new Error("stale file handle"));
    const { getByText, findByRole } = render(
      <Sidebar
        rootPath="/workspace"
        onOpenFile={onOpenFile}
        flushPendingAutosave={flushPendingAutosave}
      />,
    );

    fireEvent.click(getByText("note.md"));
    const error = await findByRole("alert");
    expect(error.textContent).toMatch(/couldn't open/i);
  });

  it("clears a prior open error and re-attempts when the result is clicked again", async () => {
    const onOpenFile = vi
      .fn()
      .mockRejectedValueOnce(new Error("stale file handle"))
      .mockResolvedValueOnce(undefined);
    const { getByText, findByRole, queryByRole } = render(
      <Sidebar
        rootPath="/workspace"
        onOpenFile={onOpenFile}
        flushPendingAutosave={flushPendingAutosave}
      />,
    );

    fireEvent.click(getByText("note.md"));
    await findByRole("alert");

    fireEvent.click(getByText("note.md"));
    await waitFor(() => expect(onOpenFile).toHaveBeenCalledTimes(2));
    expect(queryByRole("alert")).toBeNull();
  });
});

describe("Sidebar: German", () => {
  const flushPendingAutosave = vi.fn(async () => {});
  const renderSidebar = () =>
    render(
      <>
        <Sidebar
          rootPath="/workspace"
          onOpenFile={vi.fn()}
          flushPendingAutosave={flushPendingAutosave}
        />
        <ConfirmDialogHost />
      </>,
    );

  beforeEach(() => {
    vi.clearAllMocks();
    languagePreference.value = "de";
    searchQuery.value = "";
    searchResults.value = null;
    searchInProgress.value = false;
    contextMenuTarget.value = null;
    workspaceSettings.value = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      deleteBehavior: "project-trash",
      sortOrder: "name-asc",
    };
  });

  afterEach(() => {
    cleanup();
    languagePreference.value = "system";
    searchQuery.value = "";
    searchResults.value = null;
    searchInProgress.value = false;
    contextMenuTarget.value = null;
    confirmRequest.value = null;
    workspaceSettings.value = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      deleteBehavior: "project-trash",
      sortOrder: "name-asc",
    };
  });

  const englishOnly = Object.keys(en)
    .filter((key) => key.startsWith("sidebar."))
    .map((key) => key as keyof typeof en)
    .filter((key) => !en[key].includes("{") && en[key] !== de[key])
    .map((key) => en[key]);

  function leakedEnglish(container: Element): string[] {
    const seen = new Set<string>();
    for (const element of container.querySelectorAll("*")) {
      for (const attribute of ["aria-label", "title", "placeholder"]) {
        const value = element.getAttribute(attribute);
        if (value) seen.add(value);
      }
      for (const node of element.childNodes) {
        if (node.nodeType === 3 && node.textContent?.trim()) {
          seen.add(node.textContent.trim());
        }
      }
    }
    return englishOnly.filter((text) => seen.has(text));
  }

  it("has enough translated sidebar texts for the English sweep to mean something", () => {
    expect(englishOnly.length).toBeGreaterThan(15);
  });

  it("shows the toolbar in German", () => {
    const { getByLabelText, queryByLabelText, container } = renderSidebar();
    expect(getByLabelText("Neue Notiz").getAttribute("title")).toBe(
      "Neue Notiz",
    );
    expect(getByLabelText("Neuer Ordner").getAttribute("title")).toBe(
      "Neuer Ordner",
    );
    expect(getByLabelText("Alle aufklappen").getAttribute("title")).toBe(
      "Alle aufklappen",
    );
    expect(queryByLabelText("New note")).toBeNull();
    expect(queryByLabelText("Expand all")).toBeNull();
    expect(leakedEnglish(container)).toEqual([]);
  });

  it("describes the next sort order of the file tree in German", () => {
    const expected: Record<string, string> = {
      "name-asc": "Sortierung: Name A→Z (Klick für Z→A)",
      "name-desc": "Sortierung: Name Z→A (Klick für neueste zuerst)",
      "modified-desc": "Sortierung: neueste zuerst (Klick für A→Z)",
    };
    for (const [sortOrder, title] of Object.entries(expected)) {
      workspaceSettings.value = {
        ...DEFAULT_WORKSPACE_SETTINGS,
        sortOrder: sortOrder as "name-asc",
      };
      const { getByLabelText, unmount } = renderSidebar();
      expect(
        getByLabelText("Sortierung umschalten").getAttribute("title"),
      ).toBe(title);
      unmount();
    }
  });

  it("shows the search field, the clear button and the search sort toggle in German", () => {
    searchQuery.value = "milch";
    const expected: Record<string, string> = {
      relevance: "Sortierung: Relevanz (Klick für Name)",
      name: "Sortierung: Name A→Z (Klick für zuletzt geändert)",
      modified: "Sortierung: neueste zuerst (Klick für Relevanz)",
    };
    for (const [mode, title] of Object.entries(expected)) {
      workspaceSettings.value = {
        ...DEFAULT_WORKSPACE_SETTINGS,
        searchSortMode: mode as "relevance",
      };
      const { getByLabelText, getByPlaceholderText, container, unmount } =
        renderSidebar();
      const input = getByPlaceholderText("Notizen durchsuchen…");
      expect(input.getAttribute("title")).toBe(
        "tag:name und path:name filtern, ein vorangestelltes - verneint jeden Begriff",
      );
      getByLabelText("Suche leeren");
      expect(
        getByLabelText("Suchsortierung umschalten").getAttribute("title"),
      ).toBe(title);
      expect(leakedEnglish(container)).toEqual([]);
      unmount();
    }
  });

  it("shows the search progress, the empty result and the open error in German", async () => {
    searchInProgress.value = true;
    searchResults.value = [];
    const first = renderSidebar();
    expect(first.getByRole("status").textContent).toBe(
      "Notizen werden durchsucht…",
    );
    expect(first.getByText("Keine Treffer.")).toBeTruthy();
    expect(leakedEnglish(first.container)).toEqual([]);
    first.unmount();

    searchInProgress.value = false;
    const odd: FsEntry = {
      name: "a{x}.md",
      path: "/workspace/a{x}.md",
      isDir: false,
    };
    searchResults.value = [odd];
    const onOpenFile = vi.fn().mockRejectedValue(new Error("gone"));
    const second = render(
      <Sidebar
        rootPath="/workspace"
        onOpenFile={onOpenFile}
        flushPendingAutosave={flushPendingAutosave}
      />,
    );
    fireEvent.click(second.getByText("a{x}.md"));
    const alert = await second.findByRole("alert");
    expect(alert.textContent).toBe(
      "„a{x}.md“ konnte nicht geöffnet werden: Möglicherweise wurde die Notiz verschoben, umbenannt oder gelöscht.",
    );
  });

  it("asks for the permanent delete in German and names the entry once", async () => {
    workspaceSettings.value = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      deleteBehavior: "permanent",
      sortOrder: "name-asc",
    };
    contextMenuTarget.value = note;
    const { getByText, getByRole } = renderSidebar();

    fireEvent.click(getByText("Delete"));
    const dialog = getByRole("alertdialog");
    expect(dialog.textContent).toContain("Endgültig löschen");
    expect(dialog.textContent).toContain(
      "„note.md“ endgültig löschen? Das lässt sich nicht rückgängig machen.",
    );
    expect(getByRole("button", { name: "Löschen" })).toBeTruthy();
    expect(getByRole("button", { name: "Abbrechen" })).toBeTruthy();
    expect(deleteEntry).not.toHaveBeenCalled();

    fireEvent.click(getByRole("button", { name: "Löschen" }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(deleteEntry).toHaveBeenCalledWith(
      "/workspace",
      "/workspace/note.md",
    );
  });

  it("titles the create and rename prompts in German", () => {
    const first = renderSidebar();
    fireEvent.click(first.getByLabelText("Neue Notiz"));
    expect(first.getByRole("heading", { name: "Neue Notiz" })).toBeTruthy();
    expect(first.getByPlaceholderText("notizname")).toBeTruthy();
    expect(first.getByRole("button", { name: "Erstellen" })).toBeTruthy();
    first.unmount();

    const second = renderSidebar();
    fireEvent.click(second.getByLabelText("Neuer Ordner"));
    expect(second.getByRole("heading", { name: "Neuer Ordner" })).toBeTruthy();
    expect(second.getByPlaceholderText("ordnername")).toBeTruthy();
    second.unmount();

    contextMenuTarget.value = note;
    const third = renderSidebar();
    fireEvent.click(third.getByText("Rename"));
    expect(third.getByRole("heading", { name: "Umbenennen" })).toBeTruthy();
    expect(third.getByRole("button", { name: "Umbenennen" })).toBeTruthy();
  });
});
