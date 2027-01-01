import { useEffect, useRef, useState } from "preact/hooks";
import { FileTree } from "./FileTree";
import { FileContextMenu } from "./FileContextMenu";
import { NamePrompt } from "./NamePrompt";
import {
  clearSearch,
  createFolder,
  createNote,
  deleteEntry,
  expandAll,
  runSearch,
  searchQuery,
  searchResults,
  searchInProgress,
  selectedDir,
  toggleSearchSortMode,
  toggleSortOrder,
} from "./fileTreeStore";
import { closeTabsUnder } from "./store";
import type { FsEntry } from "./types";
import { workspaceSettings } from "../settings/store";
import { useRenamePreview } from "../refactor/useRenamePreview";
import { renameWithOpenTabs } from "./renameWithOpenTabs";
import { ensureFreshLinkIndex } from "../linking/store";
import { RenamePreviewDialog } from "../refactor/RenamePreviewDialog";
import { confirmAction } from "../app/confirmDialog";
import { t } from "../i18n";

const SEARCH_DEBOUNCE_MS = 200;

function NewNoteIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d="M5 2.5h7l3 3v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-14a1 1 0 0 1 1-1z" />
      <path d="M12 2.5v3h3" />
      <path d="M10 10v5M7.5 12.5h5" />
    </svg>
  );
}

function NewFolderIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d="M2.5 5.5a1 1 0 0 1 1-1h4l1.5 2h7a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1h-13.5a1 1 0 0 1-1-1v-10.5z" />
      <path d="M10 10.5v4M8 12.5h4" />
    </svg>
  );
}

interface SidebarProps {
  searchRef?: (input: HTMLInputElement | null) => void;
  rootPath: string;
  onOpenFile: (
    path: string,
    name: string,
    searchQuery?: string,
  ) => void | Promise<void>;
  flushPendingAutosave: (path: string) => Promise<void>;
}

interface CreatePromptState {
  mode: "note" | "folder";
  targetDir: string;
}

interface RenamePromptState {
  path: string;
  name: string;
  isDir: boolean;
}

export function Sidebar({
  searchRef,
  rootPath,
  onOpenFile,
  flushPendingAutosave,
}: SidebarProps) {
  const [createPrompt, setCreatePrompt] = useState<CreatePromptState | null>(
    null,
  );
  const [renamePrompt, setRenamePrompt] = useState<RenamePromptState | null>(
    null,
  );
  const renamePreview = useRenamePreview();
  const [expandAllLoading, setExpandAllLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchOpenErrorPath, setSearchOpenErrorPath] = useState<string | null>(
    null,
  );
  const searchTimer = useRef<ReturnType<typeof setTimeout>>();

  async function handleOpenSearchResult(entry: FsEntry) {
    setSearchOpenErrorPath(null);
    try {
      await onOpenFile(entry.path, entry.name, searchQuery.value);
    } catch {
      setSearchOpenErrorPath(entry.path);
    }
  }

  useEffect(() => {
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [rootPath]);

  const handleExpandAll = async () => {
    setExpandAllLoading(true);
    try {
      await expandAll(rootPath);
    } finally {
      setExpandAllLoading(false);
    }
  };

  const handleCreate = async (name: string) => {
    if (!createPrompt) return;
    try {
      const path =
        createPrompt.mode === "note"
          ? await createNote(createPrompt.targetDir, name)
          : await createFolder(createPrompt.targetDir, name);
      const mode = createPrompt.mode;
      setCreatePrompt(null);
      setError(null);
      if (mode === "note") {
        onOpenFile(path, name.endsWith(".md") ? name : `${name}.md`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleRename = async (name: string) => {
    if (!renamePrompt) return;
    try {
      const { path, isDir } = renamePrompt;
      await ensureFreshLinkIndex(
        rootPath,
        workspaceSettings.value.frontmatterAliasesEnabled,
        workspaceSettings.value.tagsEnabled,
      );
      if (!(await renamePreview.confirmRenameWithPreview(path, name, isDir)))
        return;
      await flushPendingAutosave(renamePrompt.path);
      await renameWithOpenTabs(renamePrompt.path, name);
      setRenamePrompt(null);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleDelete = async (entry: FsEntry) => {
    if (workspaceSettings.value.deleteBehavior === "permanent") {
      const confirmed = await confirmAction({
        title: t("sidebar.deletePermanentlyTitle"),
        message: t("sidebar.deletePermanentlyMessage", { name: entry.name }),
        confirmLabel: t("sidebar.delete"),
        cancelLabel: t("sidebar.cancel"),
        danger: true,
      });
      if (!confirmed) return;
    }
    await flushPendingAutosave(entry.path);
    await deleteEntry(rootPath, entry.path);
    closeTabsUnder(entry.path);
  };

  const handleSearchInput = (value: string) => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(
      () => runSearch(rootPath, value),
      SEARCH_DEBOUNCE_MS,
    );
  };

  return (
    <div class="sidebar-inner">
      <div class="sidebar-toolbar">
        <button
          class="icon-button"
          title={t("sidebar.newNote")}
          aria-label={t("sidebar.newNote")}
          onClick={() =>
            setCreatePrompt({
              mode: "note",
              targetDir: selectedDir.value ?? rootPath,
            })
          }
        >
          <NewNoteIcon />
        </button>
        <button
          class="icon-button"
          title={t("sidebar.newFolder")}
          aria-label={t("sidebar.newFolder")}
          onClick={() =>
            setCreatePrompt({
              mode: "folder",
              targetDir: selectedDir.value ?? rootPath,
            })
          }
        >
          <NewFolderIcon />
        </button>
        <button
          class="icon-button"
          title={
            workspaceSettings.value.sortOrder === "name-asc"
              ? t("sidebar.sortNameAsc")
              : workspaceSettings.value.sortOrder === "name-desc"
                ? t("sidebar.sortNameDesc")
                : t("sidebar.sortNewest")
          }
          aria-label={t("sidebar.toggleSortOrder")}
          onClick={toggleSortOrder}
        >
          {workspaceSettings.value.sortOrder === "name-asc"
            ? "↓"
            : workspaceSettings.value.sortOrder === "name-desc"
              ? "↑"
              : "🕒"}
        </button>
        <button
          class="icon-button"
          title={t("sidebar.expandAll")}
          aria-label={t("sidebar.expandAll")}
          onClick={handleExpandAll}
          disabled={expandAllLoading}
        >
          {expandAllLoading ? (
            <span class="expand-all-spinner" title={t("sidebar.expandingAll")}>
              ⏳
            </span>
          ) : (
            "▾▸"
          )}
        </button>
      </div>
      <div class="sidebar-search">
        <input
          ref={searchRef}
          type="text"
          placeholder={t("sidebar.searchPlaceholder")}
          title={t("sidebar.searchHelp")}
          value={searchQuery.value}
          onInput={(e) => {
            const value = (e.target as HTMLInputElement).value;
            searchQuery.value = value;
            handleSearchInput(value);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (searchTimer.current) clearTimeout(searchTimer.current);
            void runSearch(rootPath, searchQuery.value);
          }}
        />
        {searchQuery.value && (
          <button
            class="search-clear"
            onClick={() => {
              if (searchTimer.current) clearTimeout(searchTimer.current);
              clearSearch();
            }}
            aria-label={t("sidebar.clearSearch")}
          >
            x
          </button>
        )}
        {searchQuery.value.trim() && (
          <button
            class="search-sort-toggle"
            title={
              workspaceSettings.value.searchSortMode === "relevance"
                ? t("sidebar.searchSortRelevance")
                : workspaceSettings.value.searchSortMode === "name"
                  ? t("sidebar.searchSortName")
                  : t("sidebar.searchSortNewest")
            }
            aria-label={t("sidebar.toggleSearchSort")}
            onClick={() => {
              toggleSearchSortMode();
              if (searchTimer.current) clearTimeout(searchTimer.current);
              void runSearch(rootPath, searchQuery.value);
            }}
          >
            {workspaceSettings.value.searchSortMode === "relevance"
              ? "≣"
              : workspaceSettings.value.searchSortMode === "name"
                ? "A"
                : "⏱"}
          </button>
        )}
      </div>
      {searchInProgress.value && (
        <p class="search-progress" role="status">
          {t("sidebar.searching")}
        </p>
      )}
      {searchResults.value ? (
        <ul class="search-results">
          {searchResults.value.length === 0 && (
            <li class="empty-hint">{t("sidebar.noMatches")}</li>
          )}
          {searchResults.value.map((entry) => (
            <li key={entry.path}>
              <button
                class="file-tree-item"
                onClick={() => void handleOpenSearchResult(entry)}
              >
                {entry.name}
                <span class="search-result-path">
                  {entry.path.replace(rootPath, "")}
                </span>
              </button>
              {searchOpenErrorPath === entry.path && (
                <p class="file-tree-open-error" role="alert">
                  {t("sidebar.openFailed", { name: entry.name })}
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <FileTree rootPath={rootPath} onOpenFile={onOpenFile} />
      )}
      <FileContextMenu
        rootPath={rootPath}
        onNewNote={(dir) => setCreatePrompt({ mode: "note", targetDir: dir })}
        onNewFolder={(dir) =>
          setCreatePrompt({ mode: "folder", targetDir: dir })
        }
        onRename={(entry) =>
          setRenamePrompt({
            path: entry.path,
            name: entry.name,
            isDir: entry.isDir,
          })
        }
        onDelete={handleDelete}
      />
      {createPrompt && (
        <NamePrompt
          title={
            createPrompt.mode === "note"
              ? t("sidebar.newNote")
              : t("sidebar.newFolder")
          }
          submitLabel={t("sidebar.create")}
          placeholder={
            createPrompt.mode === "note"
              ? t("sidebar.noteNamePlaceholder")
              : t("sidebar.folderNamePlaceholder")
          }
          error={error}
          onSubmit={handleCreate}
          onCancel={() => {
            setCreatePrompt(null);
            setError(null);
          }}
        />
      )}
      {renamePrompt && !renamePreview.preview && (
        <NamePrompt
          title={t("sidebar.rename")}
          submitLabel={t("sidebar.rename")}
          placeholder={renamePrompt.name}
          initialValue={renamePrompt.name}
          error={error}
          onSubmit={handleRename}
          onCancel={() => {
            setRenamePrompt(null);
            setError(null);
          }}
        />
      )}
      {renamePreview.preview && (
        <RenamePreviewDialog
          oldPath={renamePreview.preview.oldPath}
          newPath={renamePreview.preview.newPath}
          plan={renamePreview.preview.plan}
          applyError={renamePreview.preview.applyError}
          onContinue={renamePreview.continueRename}
          onCancel={renamePreview.cancelRename}
        />
      )}
    </div>
  );
}
