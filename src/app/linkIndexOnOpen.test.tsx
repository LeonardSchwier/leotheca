import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/preact";
import { signal } from "@preact/signals";
import { DEFAULT_WORKSPACE_SETTINGS } from "../settings/workspaceSettings";
import { linkIndex, resetLinkIndexCache } from "../linking/store";

const { updateWorkspaceSettingsSpy } = vi.hoisted(() => ({
  updateWorkspaceSettingsSpy: vi.fn(),
}));

vi.mock("../settings/store", () => {
  const workspacePath = signal<string | null>(null);
  const workspaceSettings = signal(DEFAULT_WORKSPACE_SETTINGS);
  return {
    workspacePath,
    workspaceSession: signal("test-session"),
    settingsLoaded: signal(false),
    settingsPanelOpen: signal(false),
    workspaceSelectionError: signal<string | null>(null),
    viewMode: signal("source"),
    initSettings: vi.fn(),
    workspaceSettings,
    workspaceProfiles: signal([]),
    activeWorkspaceId: signal<string | null>(null),
    activateWorkspaceProfile: vi.fn(),
    addWorkspaceFromPicker: vi.fn(),
    forgetWorkspaceProfile: vi.fn(),
    workspaceTransitionRecovery: signal(null),
    updateWorkspaceSettings: async (
      patch: Partial<typeof DEFAULT_WORKSPACE_SETTINGS>,
    ) => {
      if (!workspacePath.value) return;
      updateWorkspaceSettingsSpy(patch);
      workspaceSettings.value = { ...workspaceSettings.value, ...patch };
    },
  };
});

const { readTextFile, writeTextFile, findMarkdownFiles } = vi.hoisted(() => ({
  findMarkdownFiles: vi.fn<
    (root: string) => Promise<{ name: string; path: string; isDir: boolean }[]>
  >(async () => []),
  readTextFile: vi.fn<(path: string) => Promise<string>>(async () => ""),
  writeTextFile: vi.fn<(path: string, content: string) => Promise<void>>(
    async () => {},
  ),
}));

vi.mock("../workspace/tauriBridge", () => ({
  readTextFile,
  writeTextFile,
  pickWorkspaceFolder: vi.fn(),
  restoreWorkspaceAccess: vi.fn(),
  listDir: vi.fn(async () => []),
  findMarkdownFiles,
  isNativePlatform: vi.fn(() => false),
  writeWorkspaceTextFile: vi.fn(async () => {}),
  createWorkspaceDir: vi.fn(),
  renameWorkspacePath: vi.fn(),
  trashPath: vi.fn(),
  deleteWorkspacePathPermanent: vi.fn(),
  getAppConfigFilePath: vi.fn(),
  getAppVersion: vi.fn(async () => "1.0"),
  fileSrc: vi.fn(),
  getWorkspaceStats: vi.fn(),
  setStatusBarAppearance: vi.fn(),
  updateFavoritesWidget: vi.fn(async () => {}),
  takePendingExternalFile: vi.fn(async () => null),
  getPendingShareData: vi.fn(async () => null),
  onExternalFileOpen: vi.fn(() => () => {}),
  takePendingQuickCapture: vi.fn(async () => false),
  onQuickCaptureLaunch: vi.fn(() => () => {}),
}));

const { renameEntry } = vi.hoisted(() => ({
  renameEntry: vi.fn<(oldPath: string, newName: string) => Promise<string>>(),
}));

vi.mock("../workspace/fileTreeStore", () => ({
  renameEntry,
  relativePath: (root: string, path: string) => path.replace(`${root}/`, ""),
  revealPathInSidebar: vi.fn(),
  loadChildren: vi.fn(async () => []),
  createNoteFromTemplate: vi.fn(),
  listTemplates: vi.fn(async () => []),
  runSearch: vi.fn(),
  resetWorkspaceTree: vi.fn(),
  selectedDir: signal("/vault"),
  createCanvasQuick: vi.fn(),
  createNoteQuick: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-deep-link", () => ({
  getCurrent: vi.fn(async () => null),
  onOpenUrl: vi.fn(async () => () => {}),
}));

vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({
  writeText: vi.fn(async () => {}),
}));

vi.mock("../workspace/Sidebar", () => ({
  Sidebar: ({
    onOpenFile,
  }: {
    onOpenFile: (path: string, name: string) => void;
  }) => (
    <button onClick={() => onOpenFile("/vault/note.md", "note.md")}>
      Open mock note
    </button>
  ),
}));

vi.mock("../editor/MarkdownEditor", () => ({
  MarkdownEditor: ({
    value,
    onChange,
  }: {
    value: string;
    onChange: (v: string) => void;
  }) => (
    <textarea
      data-testid="mock-editor"
      value={value}
      onInput={(e) => onChange((e.target as HTMLTextAreaElement).value)}
    />
  ),
}));

vi.mock("../settings/SettingsPanel", () => ({
  SettingsPanel: () => null,
}));

const { closeAllTabs, openOrFocusTab } = await import("../workspace/store");
const { workspacePath } = await import("../settings/store");
const { App } = await import("./App");

function entry(name: string) {
  return { name, path: `/vault/${name}`, isDir: false };
}

afterEach(() => {
  cleanup();
  closeAllTabs();
  workspacePath.value = null;
  resetLinkIndexCache();
});

function vaultWithReferrer(): void {
  findMarkdownFiles.mockResolvedValue([entry("note.md"), entry("referrer.md")]);
  readTextFile.mockImplementation(async (path: string) =>
    path === "/vault/referrer.md" ? "See [[note]]." : "",
  );
}

describe("App: the link index is ready without opening a panel first", () => {
  it("builds the index when a workspace is open", async () => {
    vaultWithReferrer();
    workspacePath.value = "/vault";
    render(<App />);

    await waitFor(() =>
      expect(linkIndex.value.backlinksByPath.get("/vault/note.md")).toEqual([
        "/vault/referrer.md",
      ]),
    );
  });

  it("plans a tab rename against a fresh index", async () => {
    workspacePath.value = "/vault";
    openOrFocusTab("/vault/note.md", "note.md", "content", "text");
    const { container, getByRole, getByText } = render(<App />);
    await waitFor(() => expect(findMarkdownFiles).toHaveBeenCalled());
    vaultWithReferrer();

    fireEvent.contextMenu(container.querySelector(".tab")!);
    fireEvent.click(getByRole("button", { name: "Rename" }));
    fireEvent.input(container.querySelector(".name-prompt input")!, {
      target: { value: "renamed.md" },
    });
    fireEvent.click(getByRole("button", { name: "Rename" }));

    await waitFor(() => expect(getByText("Review rename")).toBeTruthy());
    expect(renameEntry).not.toHaveBeenCalled();
  });
});
