import { CompactTools } from "./layout/CompactTools";
import { WorkspaceHome } from "./layout/WorkspaceHome";
import {
  batch,
  computed,
  signal,
  useSignal,
  useSignalEffect,
} from "@preact/signals";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "preact/hooks";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import {
  getCurrent as getCurrentDeepLinkUrls,
  onOpenUrl,
} from "@tauri-apps/plugin-deep-link";
import { writeText as writeClipboardText } from "@tauri-apps/plugin-clipboard-manager";
import { Sidebar } from "../workspace/Sidebar";
import { TabBar } from "../workspace/TabBar";
import { MarkdownEditor } from "../editor/MarkdownEditor";
import { MarkdownPreview } from "../editor/MarkdownPreview";
import { FrontmatterPropertiesPanel } from "../editor/FrontmatterPropertiesPanel";
import { ImageViewer } from "../editor/ImageViewer";
import { ImageViewerOverlay } from "../editor/ImageViewerOverlay";
import { DeferredPdfViewer as PdfViewer } from "../pdf/DeferredPdfViewer";
import { printNoteHtml } from "../export/printNote";
import { exportNotePdf } from "../export/pdfExport";
import {
  inlineLocalImages,
  buildExportDocument,
} from "../export/exportNoteHtml";
import {
  exportTextFileViaDialog,
  openExternalFileFolder,
  pickMarkdownFileToOpen,
} from "../workspace/tauriBridgeImpl";
import {
  printNote as printNoteAndroid,
  exportNoteHtml as exportNoteHtmlAndroid,
} from "../workspace/capacitorBridgeImpl";
import {
  CaptureSheet,
  captureSheetOpen,
  openCaptureSheet,
} from "./CaptureSheet";
import {
  PendingCapturesPanel,
  initPendingCaptures,
  watchAndroidShares,
} from "../capture";
import {
  classifyWorkspaceResource,
  type EditorGroupId,
} from "../workspace/types";
import { CanvasView } from "../canvas/CanvasView";
import { InkView } from "../ink/InkView";
import {
  activeGroupTab,
  activeTab,
  activeTabPath,
  closeAllUnpinnedTabs,
  closeOtherTabs,
  closeSecondaryGroup,
  closeTabsUnder,
  focusGroup,
  focusTab,
  closeTab,
  clearTabSaveError,
  editorLayout,
  markTabSaved,
  markTabSaveError,
  markTabSaving,
  moveActiveTabToOtherGroup,
  moveTabWithinGroup,
  openDocuments,
  openInOtherGroup as openPathInOtherGroup,
  openOrFocusTab,
  openTabs,
  pinTab,
  reorderTabWithinGroup,
  resetSplitRatio,
  secondaryActiveTabPath,
  secondaryOpenTabs,
  setCompactVisibleGroup,
  setGroupViewMode,
  setSplitRatio,
  splitRight,
  unpinAndCloseTab,
  unpinTab,
  updateTabContent,
} from "../workspace/store";
import { SplitSeparator } from "../editorGroups/SplitSeparator";
import { SecondaryEditorPane } from "../editorGroups/SecondaryEditorPane";
import {
  Icon as RegistryIcon,
  StatusIndicator,
  type IconName,
} from "@leonardschwier/leoforma";
import { CompactGroupSwitcher } from "../editorGroups/CompactGroupSwitcher";
import {
  onExternalFileOpen,
  onQuickCaptureLaunch,
  takePendingQuickCapture,
  readTextFile,
  takePendingExternalFile,
} from "../workspace/tauriBridge";
import type { ExternalMarkdownFile } from "../workspace/tauriBridge";
import { isPathWithinWorkspace } from "../workspace/paths";
import {
  beginFileOpenAuthority,
  isCurrentFileOpen,
} from "../workspace/fileOpenAuthority";
import {
  addWorkspaceFromPath,
  externalFileOpenEnabled,
  initSettings,
  settingsLoaded,
  settingsPanelOpen,
  updateWorkspaceSettings,
  viewMode,
  workspacePath,
  workspaceSession,
  workspaceSettings,
  waitForSettingsLoaded,
} from "../settings/store";
import { ExternalFileView } from "./ExternalFileView";
import type { ViewMode } from "../settings/workspaceSettings";
import { SettingsPanel } from "../settings/SettingsPanel";
import { WelcomeDialog } from "../settings/WelcomeDialog";
import { WorkspaceTransitionBanner } from "../settings/WorkspaceTransitionBanner";
import { WorkspaceSwitcher } from "../settings/WorkspaceSwitcher";
import { BacklinksPanel } from "../linking/BacklinksPanel";
import { OutlinePanel } from "../outline/OutlinePanel";
import { OutlineLiveRegion } from "../outline/OutlineLiveRegion";
import {
  announceOutline,
  headingNavigationAnnouncement,
} from "../outline/outlineAnnouncements";
import {
  outlineInsertRequest,
  outlineRevealRequest,
  requestOutlineReveal,
} from "../outline/outlineNavigation";
import {
  blockLinkCopyRequest,
  blockLinkCreateRequest,
  requestCopyBlockLinkAtCursor,
  requestCreateBlockLinkAtCursor,
} from "../editor/blockLinkRequest";

import {
  requestTableCommand,
  tableCommandRequest,
} from "../editor/tableCommandRequest";
import { HeadingBreadcrumbs } from "../outline/HeadingBreadcrumbs";
import {
  nextSplitAuthority,
  type SplitAuthority,
} from "../outline/splitAuthority";
import { scanHeadings } from "../markdown/headings";
import { scanBlockIds } from "../markdown/blocks";
import {
  resolveBlockFragment,
  resolveHeadingFragment,
} from "../linking/wikiResolver";
import {
  linkIndexBuilding,
  linkIndexUnreadablePaths,
  ensureFreshLinkIndex,
  rebuildLinkIndex,
  resetLinkIndexCache,
} from "../linking/store";
import { BookmarksPanel } from "../bookmarks/BookmarksPanel";
import {
  addFileBookmark,
  bookmarks,
  loadBookmarks,
  removeBookmark,
} from "../bookmarks/store";
import { resetWorkspaceTree } from "../workspace/fileTreeStore";
import { TagsPanel } from "../tags/TagsPanel";
import { TaskHubPanel } from "../tasks/TaskHubPanel";
import { replaceIndexedTasks } from "../tasks/taskMutation";
import { CollectionsPanel } from "../collections/CollectionsPanel";
import { loadCollections } from "../collections/collectionStore";
import {
  createNoteFromTemplate,
  createCanvasQuick,
  createInkQuick,
  createNoteQuick,
  deleteEntry,
  dirChildren,
  expandedDirs,
  loadChildren,
  listTemplates,
  relativePath,
  revealPathInSidebar,
  runSearch,
  selectedDir,
  type NoteTemplate,
} from "../workspace/fileTreeStore";
import { confirmAction } from "./confirmDialog";
import { t } from "../i18n";
import {
  confirmLosingChanges,
  guardWindowClose,
  mayCloseWindow,
} from "./windowClose";
import { MarkdownImportDialog } from "../markdownImport/MarkdownImportDialog";
import { startMarkdownImport } from "../markdownImport/importStore";
import { isMarkdownImportOffered } from "../markdownImport/markdownImport";
import { NamePrompt } from "../workspace/NamePrompt";
import { useRenamePreview } from "../refactor/useRenamePreview";
import { renameWithOpenTabs } from "../workspace/renameWithOpenTabs";
import { RenamePreviewDialog } from "../refactor/RenamePreviewDialog";
import { TemplatePicker } from "../workspace/TemplatePicker";
import { parseAutomationUrl } from "./automationCommands";
import {
  automationPreview,
  confirmOutsideLink,
  isTrustedLaunch,
} from "./automationCommandsGate";
import { insertUnderHeading } from "../headingInsert";
import { headingInsertCommit } from "../capture/headingInsertCommit";
import { createAndOpen } from "./quickCreate";
import { useResizableSidebar } from "./useResizableSidebar";
import "./resizable-sidebar.css";
import { GraphView } from "../graph/GraphView";
import { MarkdownHelpDialog } from "./MarkdownHelpDialog";
import { CommandPalette, type Command } from "./CommandPalette";
import {
  nextUiZoom,
  zoomActionForKey,
  zoomActionForWheel,
} from "./zoomControls";
import { nextFontSize } from "./fontSizeControls";
import { isNarrowViewport } from "./responsiveLayout";
import {
  classifyLayout,
  navigationPanelOverlays,
  showsActivityRail,
} from "./layout/adaptiveLayout";
import { ActivityRail } from "./layout/ActivityRail";
import { DocumentHeader } from "./layout/DocumentHeader";
import { Inspector, type InspectorTab } from "./layout/Inspector";
import { ConfirmDialogHost } from "./ConfirmDialogHost";
import { createSaveCoordinator } from "../workspace/saveCoordinator";
import { workspaceTransitions } from "../workspace/workspaceTransition";
import { EmptyEditorState } from "./EmptyEditorState";

workspaceTransitions.registerReset(resetWorkspaceTree);
workspaceTransitions.registerReset(resetLinkIndexCache);

const VIEW_MODE_ICONS: Record<ViewMode, IconName> = {
  source: "code",
  split: "columns",
  preview: "eye",
};

const bookmarksOpen = signal(false);
const tagsOpen = signal(false);
const taskHubOpen = signal(false);
const collectionsOpen = signal(false);
const graphOpen = signal(false);
const outlineOpen = signal(false);
const markdownHelpOpen = signal(false);
const commandPaletteOpen = signal(false);
const sidebarOpen = signal(
  !Capacitor.isNativePlatform() && !isNarrowViewport(window.innerWidth),
);
const inspectorOpen = signal(false);
const inspectorTab = signal<InspectorTab>("properties");

const rtlWorkspaceEnabled = computed(
  () => workspaceSettings.value.rtlWorkspaceEnabled,
);

function groupTabPaths(groupId: EditorGroupId): string[] {
  return (groupId === "primary" ? openTabs : secondaryOpenTabs).value.map(
    (tab) => tab.path,
  );
}

function unpinnedTabPaths(paths: string[]): string[] {
  const { primary, secondary } = editorLayout.value.groups;
  const pinned = [...primary.pinnedPaths, ...(secondary?.pinnedPaths ?? [])];
  return paths.filter((path) => !pinned.includes(path));
}

function reportToUser(message: string): void {
  window.alert(message);
}

function toggleSidebarPanel(panel: typeof bookmarksOpen): void {
  const next = !panel.value;
  bookmarksOpen.value = false;
  tagsOpen.value = false;
  taskHubOpen.value = false;
  collectionsOpen.value = false;
  panel.value = next;
  if (next) sidebarOpen.value = true;
}

export function App() {
  const tick = useSignal(0);
  const refresh = useCallback(() => {
    tick.value++;
  }, [tick]);
  const viewportWidth = useSignal(window.innerWidth);
  useEffect(() => {
    function onResize() {
      viewportWidth.value = window.innerWidth;
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [viewportWidth]);
  const isCompactLayout = isNarrowViewport(viewportWidth.value);
  const layoutClass = classifyLayout(viewportWidth.value);
  const showActivityRailNav = showsActivityRail(layoutClass);
  const navPanelOverlay = navigationPanelOverlays(layoutClass);
  const sidebarIsOpen = sidebarOpen.value;
  useEffect(() => {
    if (!navPanelOverlay || !sidebarIsOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        sidebarOpen.value = false;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navPanelOverlay, sidebarIsOpen]);
  const inspectorIsOpen = inspectorOpen.value;
  useEffect(() => {
    if (!inspectorIsOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        inspectorOpen.value = false;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inspectorIsOpen]);
  const activeNavDestination: "files" | "bookmarks" | "tags" | null =
    !sidebarOpen.value
      ? null
      : tagsOpen.value && workspaceSettings.value.tagsEnabled
        ? "tags"
        : taskHubOpen.value ||
            (collectionsOpen.value &&
              workspaceSettings.value.collectionsEnabled)
          ? null
          : bookmarksOpen.value
            ? "bookmarks"
            : "files";
  const showPrimaryPane =
    !editorLayout.value.splitEnabled ||
    !isCompactLayout ||
    editorLayout.value.compactVisibleGroupId === "primary";
  const showSecondaryPane =
    editorLayout.value.splitEnabled &&
    (!isCompactLayout ||
      editorLayout.value.compactVisibleGroupId === "secondary");
  const showSeparator = editorLayout.value.splitEnabled && !isCompactLayout;
  const rootPath = workspacePath.value;
  const session = workspaceSession.value;
  const save = useMemo(
    () =>
      createSaveCoordinator({
        onSaveStart: (path: string) => markTabSaving(path),
        onSaved: (path: string) => {
          markTabSaved(path);
          clearTabSaveError(path);
          const content = openTabs.value.find(
            (tab) => tab.path === path,
          )?.content;
          if (content !== undefined) replaceIndexedTasks(path, content);
          refresh();
        },
        onError: (path: string, error: string) => markTabSaveError(path, error),
      }),
    [refresh],
  );
  const [tabRename, setTabRename] = useState<{
    path: string;
    name: string;
  } | null>(null);
  const [tabRenameError, setTabRenameError] = useState<string | null>(null);
  const renamePreview = useRenamePreview();
  const [templatePicker, setTemplatePicker] = useState<{
    targetDir: string;
    templates: NoteTemplate[];
  } | null>(null);
  const [externalFile, setExternalFile] = useState<{
    path: string;
    name: string;
    content: string;
  } | null>(null);
  const [externalFileOpeningWorkspace, setExternalFileOpeningWorkspace] =
    useState(false);
  const [externalFileWorkspaceError, setExternalFileWorkspaceError] = useState<
    string | null
  >(null);
  const [imageOverlay, setImageOverlay] = useState<{
    src: string;
    alt: string;
  } | null>(null);
  const handleImageClick = useCallback((src: string, alt: string) => {
    setImageOverlay({ src, alt });
  }, []);
  const handleCloseImageOverlay = useCallback(() => {
    setImageOverlay(null);
  }, []);
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "c" && (e.metaKey || e.ctrlKey) && e.shiftKey) {
        e.preventDefault();
        openCaptureSheet();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);
  const [cursorPos, setCursorPos] = useState<number | null>(null);
  const [previewActiveIndex, setPreviewActiveIndex] = useState<
    number | undefined
  >(undefined);
  const [splitAuthority, setSplitAuthority] =
    useState<SplitAuthority>("source");

  useEffect(() => {
    const p = initSettings();
    initPendingCaptures();
    const stopWatchingShares = watchAndroidShares();
    if (p) {
      p.catch(() => {
        settingsLoaded.value = true;
      });
    } else {
      settingsLoaded.value = true;
    }
    return stopWatchingShares;
  }, []);

  useEffect(() => {
    if (!rootPath) return;
    void rebuildLinkIndex(
      rootPath,
      workspaceSettings.value.frontmatterAliasesEnabled,
      workspaceSettings.value.tagsEnabled,
    ).catch(console.warn);
  }, [rootPath, session]);

  useSignalEffect(() => {
    if (bookmarksOpen.value && workspacePath.value)
      void loadBookmarks(workspacePath.value);
  });

  useSignalEffect(() => {
    if (
      collectionsOpen.value &&
      workspaceSettings.value.collectionsEnabled &&
      workspacePath.value
    )
      void loadCollections(workspacePath.value);
  });

  useSignalEffect(() => {
    const root = document.documentElement;
    if (!workspacePath.value || !workspaceSettings.value.themesEnabled) {
      root.removeAttribute("data-accent");
      return;
    }
    root.setAttribute("data-accent", workspaceSettings.value.accentColor);
  });

  const { width: sidebarWidth, onDragStart } = useResizableSidebar();

  const handleOpenFile = useCallback(
    async (
      path: string,
      name: string,
      options?: {
        headingKey?: string;
        blockId?: string;
        searchQuery?: string;
        otherGroup?: boolean;
        sourceNotePath?: string;
      },
    ) => {
      const authority = beginFileOpenAuthority();
      const kind = classifyWorkspaceResource(path);
      if (kind === "image") {
        if (options?.otherGroup)
          openPathInOtherGroup(path, name, "", "image", options.sourceNotePath);
        else openOrFocusTab(path, name, "", "image", options?.searchQuery);
      } else {
        let content: string;
        try {
          content = await readTextFile(path);
        } catch (error) {
          if (!isCurrentFileOpen(authority)) return;
          throw error;
        }
        if (!isCurrentFileOpen(authority)) return;
        const existingDocument = openDocuments.value.find(
          (document) => document.path === path,
        );
        const effectiveContent = existingDocument?.content ?? content;
        batch(() => {
          if (options?.otherGroup)
            openPathInOtherGroup(
              path,
              name,
              content,
              kind,
              options.sourceNotePath,
            );
          else openOrFocusTab(path, name, content, kind, options?.searchQuery);
          if (options?.headingKey) {
            const match = resolveHeadingFragment(
              scanHeadings(effectiveContent),
              options.headingKey,
            );
            if (match.status === "resolved") {
              requestOutlineReveal(
                match.heading.contentFrom,
                match.heading.contentTo,
              );
            }
          } else if (options?.blockId) {
            const match = resolveBlockFragment(
              scanBlockIds(effectiveContent),
              options.blockId,
            );
            if (match.status === "resolved") {
              requestOutlineReveal(
                match.block.contentFrom,
                match.block.contentTo,
              );
            }
          }
        });
      }
      if (isNarrowViewport(window.innerWidth)) sidebarOpen.value = false;
      refresh();
    },
    [refresh],
  );

  const handleSelectTemplate = async (template: NoteTemplate) => {
    if (!templatePicker) return;
    const { path, name } = await createNoteFromTemplate(
      templatePicker.targetDir,
      template,
    );
    setTemplatePicker(null);
    await handleOpenFile(path, name);
  };

  const runAutomationUrl = useCallback(
    async (url: string) => {
      const command = parseAutomationUrl(url);
      if (!command) return;
      if (command.kind === "read-current-note") {
        const activeNote = activeTab();
        if (activeNote?.kind !== "text") return;
        if (
          (await isTrustedLaunch(url)) ||
          (await confirmOutsideLink(
            t("automation.readNote", { name: activeNote.name }),
          ))
        )
          void writeClipboardText(activeNote.content);
        return;
      }
      if (command.kind === "open-favorites") {
        bookmarksOpen.value = true;
        tagsOpen.value = false;
        taskHubOpen.value = false;
        collectionsOpen.value = false;
        sidebarOpen.value = true;
        return;
      }
      if (command.kind === "open-note") {
        await waitForSettingsLoaded();
        if (
          !workspacePath.value ||
          !isPathWithinWorkspace(workspacePath.value, command.path)
        ) {
          return;
        }
        const name = command.path.slice(command.path.lastIndexOf("/") + 1);
        try {
          await handleOpenFile(command.path, name);
        } catch {}
        return;
      }
      if (command.kind === "capture") {
        const mode = command.mode ?? "new";
        const text = command.text ?? "";
        const title = command.title;
        const sourceUrl = command.url;
        const profile = command.profile;
        const shouldOpen = command.open ?? true;

        await waitForSettingsLoaded();

        if (!workspacePath.value) {
          const { queueCaptureIfNoWorkspace } =
            await import("../capture/captureProcessor");
          queueCaptureIfNoWorkspace(
            {
              text,
              title,
              sourceUrl,
              mode,
              targetProfileId: profile,
              openAfterCommit: shouldOpen,
            },
            workspacePath.value,
            "deep-link",
          );
          return;
        }

        const { openCaptureSheetWithData } = await import("./CaptureSheet");
        openCaptureSheetWithData({
          content: text,
          title,
          sourceUrl,
          mode: mode as "append" | "new" | "date",
          targetProfileId: profile,
          openAfterCapture: shouldOpen,
        });
        return;
      }
      if (command.kind === "new-note") {
        await waitForSettingsLoaded();
        if (!workspacePath.value) return;
        if (
          !(await isTrustedLaunch(url)) &&
          !(await confirmOutsideLink(
            t("automation.newNote", {
              text: automationPreview(command.content),
            }),
          ))
        )
          return;
        const targetDir = selectedDir.value ?? workspacePath.value;
        await createAndOpen(
          "note",
          () => createNoteQuick(targetDir, command.content),
          handleOpenFile,
          reportToUser,
        );
        return;
      }
      if (command.kind === "insert-heading") {
        await waitForSettingsLoaded();
        const root = workspacePath.value;
        const { path, heading, content, position, exactLevel } = command;
        if (
          !root ||
          !isPathWithinWorkspace(root, path) ||
          path.includes("/.leotheca/") ||
          !path.toLowerCase().endsWith(".md")
        )
          return;
        if (
          !(await confirmOutsideLink(
            t("automation.insertHeading", {
              path: relativePath(root, path),
              heading,
              text: automationPreview(content),
            }),
          ))
        )
          return;
        try {
          const open = openDocuments.value.find((d) => d.path === path);
          if (open) {
            const next = insertUnderHeading({
              document: open.content,
              heading,
              content,
              position,
              exactLevel,
            }).content;
            updateTabContent(path, next);
            save.change(workspaceSession.value, path, next);
          } else {
            await headingInsertCommit({
              path,
              heading,
              content,
              position,
              exactLevel,
              workspaceRoot: root,
            });
          }
        } catch {
          reportToUser(t("automation.insertFailed", { heading }));
        }
      }
    },
    [handleOpenFile, save],
  );

  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      let listener: { remove: () => Promise<void> } | undefined;
      void CapacitorApp.addListener(
        "appUrlOpen",
        ({ url }) => void runAutomationUrl(url),
      ).then((next) => (listener = next));
      return () => void listener?.remove();
    }
    let cancelled = false;
    void getCurrentDeepLinkUrls().then((urls) => {
      if (!cancelled) urls?.forEach((url) => void runAutomationUrl(url));
    });
    const unlistenPromise = onOpenUrl((urls) =>
      urls.forEach((url) => void runAutomationUrl(url)),
    );
    return () => {
      cancelled = true;
      void unlistenPromise.then((unlisten) => unlisten());
    };
  }, [runAutomationUrl]);

  const handleExternalFileOpen = useCallback(
    async (file: ExternalMarkdownFile) => {
      if (!/\.md$/i.test(file.path)) return;
      await waitForSettingsLoaded();
      if (!externalFileOpenEnabled.value) return;
      const name = file.path.slice(
        Math.max(file.path.lastIndexOf("/"), file.path.lastIndexOf("\\")) + 1,
      );
      if (
        workspacePath.value &&
        isPathWithinWorkspace(workspacePath.value, file.path)
      ) {
        try {
          await handleOpenFile(file.path, name);
          setExternalFile(null);
        } catch {}
        return;
      }
      setExternalFile({ path: file.path, name, content: file.content });
    },
    [handleOpenFile],
  );

  const handleOpenExternalFileViaPicker = useCallback(async () => {
    const file = await pickMarkdownFileToOpen();
    if (file) await handleExternalFileOpen(file);
  }, [handleExternalFileOpen]);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    let cancelled = false;
    void takePendingExternalFile().then((file) => {
      if (!cancelled && file) void handleExternalFileOpen(file);
    });
    const unlisten = onExternalFileOpen(
      (file) => void handleExternalFileOpen(file),
    );
    return () => {
      cancelled = true;
      unlisten();
    };
  }, [handleExternalFileOpen]);

  const handleQuickCaptureLaunch = useCallback(async () => {
    await waitForSettingsLoaded();
    if (!workspacePath.value) return;
    openCaptureSheet();
  }, []);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    let cancelled = false;
    void takePendingQuickCapture().then((requested) => {
      if (!cancelled && requested) void handleQuickCaptureLaunch();
    });
    const unlisten = onQuickCaptureLaunch(
      () => void handleQuickCaptureLaunch(),
    );
    return () => {
      cancelled = true;
      unlisten();
    };
  }, [handleQuickCaptureLaunch]);

  const handleCloseExternalFile = useCallback(() => {
    setExternalFile(null);
    setExternalFileOpeningWorkspace(false);
    setExternalFileWorkspaceError(null);
  }, []);

  const handleOpenExternalFileAsWorkspace = useCallback(async () => {
    if (!externalFile) return;
    setExternalFileOpeningWorkspace(true);
    setExternalFileWorkspaceError(null);
    try {
      await addWorkspaceFromPath(
        await openExternalFileFolder(externalFile.path),
      );
      setExternalFile(null);
    } catch (e) {
      setExternalFileWorkspaceError(e instanceof Error ? e.message : String(e));
    } finally {
      setExternalFileOpeningWorkspace(false);
    }
  }, [externalFile]);

  const handleChange = useCallback(
    (path: string, content: string) => {
      updateTabContent(path, content);
      save.change(session, path, content);
    },
    [session, save],
  );

  const flushPendingAutosave = useCallback(
    async (path: string) => {
      await save.flush(session, path);
    },
    [session, save],
  );

  useEffect(
    () => guardWindowClose(() => mayCloseWindow(save, workspaceSession.value)),
    [save],
  );

  const closeUnlessUnsaved = useCallback(
    (paths: string[], close: () => void) => {
      const failed = openDocuments.value
        .filter((tab) => tab.saveError && paths.includes(tab.path))
        .map((tab) => tab.path);
      if (failed.length === 0) {
        close();
        refresh();
        return;
      }
      void confirmLosingChanges(failed).then((confirmed) => {
        if (!confirmed) return;
        for (const path of failed) void save.discard(session, path);
        close();
        refresh();
      });
    },
    [refresh, save, session],
  );

  const handleCloseTab = useCallback(
    (path: string) =>
      closeUnlessUnsaved(unpinnedTabPaths([path]), () => closeTab(path)),
    [closeUnlessUnsaved],
  );
  const handleUnpinAndCloseTab = useCallback(
    (path: string) => closeUnlessUnsaved([path], () => unpinAndCloseTab(path)),
    [closeUnlessUnsaved],
  );
  const handleCloseOtherTabs = useCallback(
    (path: string, groupId: EditorGroupId) =>
      closeUnlessUnsaved(
        unpinnedTabPaths(groupTabPaths(groupId)).filter(
          (other) => other !== path,
        ),
        () => closeOtherTabs(path),
      ),
    [closeUnlessUnsaved],
  );
  const handleCloseAllTabs = useCallback(
    (groupId: EditorGroupId) =>
      closeUnlessUnsaved(unpinnedTabPaths(groupTabPaths(groupId)), () =>
        closeAllUnpinnedTabs(groupId),
      ),
    [closeUnlessUnsaved],
  );

  const attemptCloseSecondaryGroup = useCallback(() => {
    const blocking = secondaryOpenTabs.value.find((tab) => tab.saveError);
    if (blocking) {
      focusTab(blocking.path);
      window.alert(
        `Couldn't close: "${blocking.name}" has an unresolved save error. Resolve or retry it first.`,
      );
      refresh();
      return;
    }
    closeSecondaryGroup();
    refresh();
  }, [refresh]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      const zoomAction = zoomActionForKey(key);
      if (zoomAction) {
        if (!workspacePath.value) return;
        e.preventDefault();
        const next = nextUiZoom(workspaceSettings.value.uiZoom, zoomAction);
        if (next !== workspaceSettings.value.uiZoom)
          void updateWorkspaceSettings({ uiZoom: next });
      } else if (key === "n" && rootPath) {
        e.preventDefault();
        void createAndOpen(
          "note",
          () => createNoteQuick(selectedDir.value ?? rootPath),
          handleOpenFile,
          reportToUser,
        );
      } else if (key === "k") {
        e.preventDefault();
        commandPaletteOpen.value = true;
      } else if (key === "w" && activeTabPath.value) {
        e.preventDefault();
        handleCloseTab(activeTabPath.value);
      } else if (key === "tab" && openTabs.value.length > 1) {
        e.preventDefault();
        const tabs = openTabs.value;
        const currentIndex = tabs.findIndex(
          (t) => t.path === activeTabPath.value,
        );
        const delta = e.shiftKey ? -1 : 1;
        const nextIndex = (currentIndex + delta + tabs.length) % tabs.length;
        focusTab(tabs[nextIndex].path);
        refresh();
      } else if (key === "s" && activeTabPath.value) {
        e.preventDefault();
        void flushPendingAutosave(activeTabPath.value).then(refresh);
      } else if (key === ",") {
        e.preventDefault();
        settingsPanelOpen.value = true;
      } else if (key === "p" && e.shiftKey && activeTabPath.value) {
        e.preventDefault();
        pinTab(activeTabPath.value);
        refresh();
      } else if (key === "u" && e.shiftKey && activeTabPath.value) {
        e.preventDefault();
        unpinTab(activeTabPath.value);
        refresh();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [rootPath, handleOpenFile, refresh, flushPendingAutosave, handleCloseTab]);

  useEffect(() => {
    function onWheel(e: WheelEvent) {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (!workspacePath.value) return;
      const zoomAction = zoomActionForWheel(e.deltaY);
      if (!zoomAction) return;
      e.preventDefault();
      const next = nextUiZoom(workspaceSettings.value.uiZoom, zoomAction);
      if (next !== workspaceSettings.value.uiZoom)
        void updateWorkspaceSettings({ uiZoom: next });
    }
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, []);

  const current = activeTab();
  const currentBookmark =
    current &&
    bookmarks.value.find((b) => b.kind === "file" && b.path === current.path);
  const currentIsPinned =
    current &&
    editorLayout.value.groups.primary.pinnedPaths.includes(current.path);

  const secondaryCurrent = secondaryActiveTabPath.value
    ? openDocuments.value.find(
        (document) => document.path === secondaryActiveTabPath.value,
      )
    : undefined;
  const editorGroupsShellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSplitAuthority(nextSplitAuthority("note-changed"));
  }, [current?.path]);

  const toggleCurrentNoteBookmark = () => {
    if (!current) return;
    if (currentBookmark) {
      void removeBookmark(currentBookmark.id);
    } else {
      void addFileBookmark(current.path, current.name);
    }
  };

  const closeInspectorForMediumOverlayCollision = () => {
    if (navPanelOverlay && sidebarOpen.value) inspectorOpen.value = false;
  };

  const toggleInspector = () => {
    inspectorOpen.value = !inspectorOpen.value;
    if (navPanelOverlay && inspectorOpen.value) sidebarOpen.value = false;
  };

  const searchInput = useRef<HTMLInputElement | null>(null);
  const focusOnMount = useRef(false);
  const registerSearch = useCallback((input: HTMLInputElement | null) => {
    searchInput.current = input;
    if (input && focusOnMount.current) {
      focusOnMount.current = false;
      input.focus();
    }
  }, []);
  const openFilesPanel = () => {
    const filesAlreadyActive =
      sidebarOpen.value &&
      !bookmarksOpen.value &&
      !tagsOpen.value &&
      !taskHubOpen.value &&
      !collectionsOpen.value;
    if (filesAlreadyActive) {
      sidebarOpen.value = false;
      return;
    }
    bookmarksOpen.value = false;
    tagsOpen.value = false;
    taskHubOpen.value = false;
    collectionsOpen.value = false;
    sidebarOpen.value = true;
    closeInspectorForMediumOverlayCollision();
  };

  const openTagsPanel = () => {
    toggleSidebarPanel(tagsOpen);
    closeInspectorForMediumOverlayCollision();
    if (tagsOpen.value && rootPath) {
      void rebuildLinkIndex(
        rootPath,
        workspaceSettings.value.frontmatterAliasesEnabled,
        workspaceSettings.value.tagsEnabled,
      );
    }
  };

  const openTaskHubPanel = () => {
    toggleSidebarPanel(taskHubOpen);
    if (taskHubOpen.value && rootPath) {
      void rebuildLinkIndex(
        rootPath,
        workspaceSettings.value.frontmatterAliasesEnabled,
        workspaceSettings.value.tagsEnabled,
      );
    }
  };

  const openCollectionsPanel = () => {
    toggleSidebarPanel(collectionsOpen);
    if (collectionsOpen.value && rootPath) {
      void rebuildLinkIndex(
        rootPath,
        workspaceSettings.value.frontmatterAliasesEnabled,
        workspaceSettings.value.tagsEnabled,
      );
      void loadCollections(rootPath);
    }
  };

  const commands = useMemo<Command[]>(() => {
    const list: Command[] = [
      {
        id: "toggle-sidebar",
        label: sidebarOpen.value ? "Hide file browser" : "Show file browser",
        run: () => (sidebarOpen.value = !sidebarOpen.value),
      },
      {
        id: "toggle-bookmarks",
        label: bookmarksOpen.value
          ? "Hide bookmarks panel"
          : "Show bookmarks panel",
        run: () => toggleSidebarPanel(bookmarksOpen),
      },
      ...(workspaceSettings.value.tagsEnabled
        ? [
            {
              id: "toggle-tags",
              label: tagsOpen.value ? "Hide tags panel" : "Show tags panel",
              run: openTagsPanel,
            },
          ]
        : []),
      {
        id: "toggle-task-hub",
        label: taskHubOpen.value ? "Hide Task Hub" : "Open Task Hub",
        run: openTaskHubPanel,
      },
      ...(workspaceSettings.value.collectionsEnabled
        ? [
            {
              id: "toggle-collections",
              label: collectionsOpen.value
                ? "Hide Collections"
                : "Open Collections",
              run: openCollectionsPanel,
            },
          ]
        : []),
      {
        id: "markdown-help",
        label: "Markdown formatting help",
        run: () => (markdownHelpOpen.value = true),
      },
      ...(rootPath &&
      isMarkdownImportOffered(
        true,
        workspaceSettings.value.markdownImportEnabled,
      )
        ? [
            {
              id: "import-markdown-vault",
              label: "Import Markdown vault...",
              run: () =>
                void startMarkdownImport(async () => {
                  const open = [rootPath, ...expandedDirs.value].filter(
                    (dir) => dirChildren.value.has(dir) || dir === rootPath,
                  );
                  await Promise.allSettled(
                    open.map((dir) => loadChildren(dir)),
                  );
                }),
            },
          ]
        : []),
      {
        id: "settings",
        label: "Open Settings",
        run: () => (settingsPanelOpen.value = true),
      },
      { id: "capture", label: "Quick Capture", run: () => openCaptureSheet() },
      ...(!Capacitor.isNativePlatform()
        ? [
            {
              id: "open-external-file",
              label: "Open file from outside the vault...",
              run: () => void handleOpenExternalFileViaPicker(),
            },
          ]
        : []),
    ];
    if (rootPath) {
      if (workspaceSettings.value.templatesEnabled) {
        list.unshift({
          id: "new-note-from-template",
          label: "New note from template",
          run: () => {
            const targetDir = selectedDir.value ?? rootPath;
            void listTemplates(rootPath).then((templates) =>
              setTemplatePicker({ targetDir, templates }),
            );
          },
        });
      }
      list.unshift({
        id: "new-note",
        label: "New note",
        run: () =>
          void createAndOpen(
            "note",
            () => createNoteQuick(selectedDir.value ?? rootPath),
            handleOpenFile,
            reportToUser,
          ),
      });
      if (workspaceSettings.value.canvasEnabled) {
        list.unshift({
          id: "new-canvas",
          label: "New canvas",
          run: () =>
            void createAndOpen(
              "canvas",
              () => createCanvasQuick(selectedDir.value ?? rootPath),
              handleOpenFile,
              reportToUser,
            ),
        });
      }
      list.unshift({
        id: "new-drawing",
        label: "New drawing",
        run: () =>
          void createAndOpen(
            "drawing",
            () => createInkQuick(selectedDir.value ?? rootPath),
            handleOpenFile,
            reportToUser,
          ),
      });
      list.push({
        id: "increase-font-size",
        label: "Increase font size",
        run: () => {
          const next = nextFontSize(workspaceSettings.value.fontSize, "in");
          if (next !== workspaceSettings.value.fontSize)
            void updateWorkspaceSettings({ fontSize: next });
        },
      });
      list.push({
        id: "decrease-font-size",
        label: "Decrease font size",
        run: () => {
          const next = nextFontSize(workspaceSettings.value.fontSize, "out");
          if (next !== workspaceSettings.value.fontSize)
            void updateWorkspaceSettings({ fontSize: next });
        },
      });
      list.push({
        id: "graph-view",
        label: "Open graph view",
        run: () => {
          void rebuildLinkIndex(
            rootPath,
            workspaceSettings.value.frontmatterAliasesEnabled,
            workspaceSettings.value.tagsEnabled,
          );
          graphOpen.value = true;
        },
      });
    }
    if (current?.kind === "text") {
      list.push(
        {
          id: "view-source",
          label: "Switch to Source view",
          run: () => (viewMode.value = "source"),
        },
        {
          id: "view-split",
          label: "Switch to Split view",
          run: () => (viewMode.value = "split"),
        },
        {
          id: "view-preview",
          label: "Switch to Preview view",
          run: () => (viewMode.value = "preview"),
        },
        ...(!Capacitor.isNativePlatform()
          ? [
              {
                id: "print-note",
                label: "Print note",
                run: () => {
                  const container = document.querySelector<HTMLElement>(
                    "#primary-editor-panes .markdown-preview",
                  );
                  if (!container) {
                    window.alert(
                      "Switch to Preview or Split view to print this note.",
                    );
                    return;
                  }
                  printNoteHtml(current.name, container.innerHTML);
                },
              },
              {
                id: "export-note-pdf",
                label: "Export note to PDF…",
                run: () => {
                  const container = document.querySelector<HTMLElement>(
                    "#primary-editor-panes .markdown-preview",
                  );
                  if (!container) {
                    window.alert(
                      "Switch to Preview or Split view to export this note.",
                    );
                    return;
                  }
                  void exportNotePdf(current.name, container.innerHTML, {
                    workspaceRoot: workspacePath.value,
                  }).catch((e) => {
                    window.alert(
                      `Couldn't export note: ${e instanceof Error ? e.message : String(e)}`,
                    );
                  });
                },
              },
              {
                id: "export-note-html",
                label: "Export note to HTML…",
                run: () => {
                  const container = document.querySelector<HTMLElement>(
                    "#primary-editor-panes .markdown-preview",
                  );
                  if (!container) {
                    window.alert(
                      "Switch to Preview or Split view to export this note.",
                    );
                    return;
                  }
                  const bodyHtml = container.innerHTML;
                  void (async () => {
                    try {
                      const inlined = await inlineLocalImages(bodyHtml, {
                        workspaceRoot: workspacePath.value,
                      });
                      await exportTextFileViaDialog(
                        `${current.name}.html`,
                        buildExportDocument(current.name, inlined),
                      );
                    } catch (e) {
                      window.alert(
                        `Couldn't export note: ${e instanceof Error ? e.message : String(e)}`,
                      );
                    }
                  })();
                },
              },
            ]
          : [
              {
                id: "print-note",
                label: "Print note",
                run: () => {
                  const container = document.querySelector<HTMLElement>(
                    "#primary-editor-panes .markdown-preview",
                  );
                  if (!container) {
                    window.alert(
                      "Switch to Preview or Split view to print this note.",
                    );
                    return;
                  }
                  void printNoteAndroid(
                    current.name,
                    container.innerHTML,
                  ).catch((e) => {
                    window.alert(
                      `Couldn't print note: ${e instanceof Error ? e.message : String(e)}`,
                    );
                  });
                },
              },
              {
                id: "export-note-html",
                label: "Export note to HTML…",
                run: () => {
                  const container = document.querySelector<HTMLElement>(
                    "#primary-editor-panes .markdown-preview",
                  );
                  if (!container) {
                    window.alert(
                      "Switch to Preview or Split view to export this note.",
                    );
                    return;
                  }
                  void exportNoteHtmlAndroid(
                    current.name,
                    container.innerHTML,
                    `${current.name}.html`,
                  ).catch((e) => {
                    window.alert(
                      `Couldn't export note: ${e instanceof Error ? e.message : String(e)}`,
                    );
                  });
                },
              },
            ]),
        {
          id: "toggle-bookmark",
          label: currentBookmark
            ? "Remove bookmark from this note"
            : "Bookmark this note",
          run: toggleCurrentNoteBookmark,
        },
        ...(workspaceSettings.value.headingLinksEnabled &&
        viewMode.value !== "preview"
          ? [
              {
                id: "copy-block-link",
                label: "Copy block link",
                run: requestCopyBlockLinkAtCursor,
              },
              {
                id: "create-block-link",
                label: "Create block link",
                run: requestCreateBlockLinkAtCursor,
              },
            ]
          : []),
        ...(viewMode.value !== "preview"
          ? [
              {
                id: "table-add-row",
                label: "Table: add row below",
                run: () => requestTableCommand("add-row-below"),
              },
              {
                id: "table-delete-row",
                label: "Table: delete row",
                run: () => requestTableCommand("delete-row"),
              },
              {
                id: "table-add-column",
                label: "Table: add column right",
                run: () => requestTableCommand("add-column-right"),
              },
              {
                id: "table-delete-column",
                label: "Table: delete column",
                run: () => requestTableCommand("delete-column"),
              },
            ]
          : []),
        {
          id: "rename-tab",
          label: "Rename current note",
          run: () => setTabRename(current),
        },
        {
          id: "close-tab",
          label: "Close current tab",
          run: () => handleCloseTab(current.path),
        },
      );
    }
    if (current) {
      list.push(
        ...(currentIsPinned
          ? [
              {
                id: "unpin-tab",
                label: "Unpin current tab",
                run: () => {
                  unpinTab(current.path);
                  refresh();
                },
              },
              {
                id: "unpin-and-close-tab",
                label: "Unpin and close current tab",
                run: () => handleUnpinAndCloseTab(current.path),
              },
            ]
          : [
              {
                id: "pin-tab",
                label: "Pin current tab",
                run: () => {
                  pinTab(current.path);
                  refresh();
                },
              },
            ]),
      );
    }
    if (openTabs.value.length > 0) {
      list.push({
        id: "close-all-tabs",
        label: "Close all unpinned tabs",
        run: () => handleCloseAllTabs("primary"),
      });
    }
    return list;
  }, [
    rootPath,
    current,
    currentBookmark,
    currentIsPinned,
    sidebarOpen.value,
    bookmarksOpen.value,
    tagsOpen.value,
    taskHubOpen.value,
    collectionsOpen.value,
    workspaceSettings.value.tagsEnabled,
    workspaceSettings.value.templatesEnabled,
    workspaceSettings.value.canvasEnabled,
    workspaceSettings.value.collectionsEnabled,
    openTabs.value,
    handleOpenFile,
    handleOpenExternalFileViaPicker,
    openCollectionsPanel,
    openTagsPanel,
    openTaskHubPanel,
    refresh,
    handleCloseTab,
    handleUnpinAndCloseTab,
    handleCloseAllTabs,
    toggleCurrentNoteBookmark,
  ]);

  const handleTabRenameSubmit = useCallback(
    async (newName: string) => {
      if (!tabRename) return;
      try {
        if (rootPath) {
          await ensureFreshLinkIndex(
            rootPath,
            workspaceSettings.value.frontmatterAliasesEnabled,
            workspaceSettings.value.tagsEnabled,
          );
          if (workspaceSession.value !== session) return;
        }
        if (
          !(await renamePreview.confirmRenameWithPreview(
            tabRename.path,
            newName,
          ))
        )
          return;
        await flushPendingAutosave(tabRename.path);
        await renameWithOpenTabs(tabRename.path, newName);
        setTabRename(null);
        setTabRenameError(null);
      } catch (e) {
        setTabRenameError(e instanceof Error ? e.message : String(e));
      }
    },
    [
      tabRename,
      flushPendingAutosave,
      renamePreview,
      rootPath,
      session,
      setTabRename,
      setTabRenameError,
    ],
  );

  const handleDeleteCurrentNote = useCallback(async () => {
    if (!current || !rootPath) return;
    const target = current;
    if (workspaceSettings.value.deleteBehavior === "permanent") {
      const confirmed = await confirmAction({
        title: "Delete permanently",
        message: `Permanently delete "${target.name}"? This cannot be undone.`,
        confirmLabel: "Delete",
        danger: true,
      });
      if (!confirmed) return;
    }
    try {
      await flushPendingAutosave(target.path);
      await deleteEntry(rootPath, target.path);
      closeTabsUnder(target.path);
    } catch (e) {
      window.alert(
        `Couldn't delete "${target.name}": ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }, [current, rootPath, flushPendingAutosave]);

  const handleCopyCurrentNoteRelativePath = useCallback(() => {
    if (!current || !rootPath) return;
    const path = relativePath(rootPath, current.path);
    void navigator.clipboard.writeText(path).catch((e) => {
      window.alert(
        `Couldn't copy path: ${e instanceof Error ? e.message : String(e)}`,
      );
    });
  }, [current, rootPath]);

  const [detailsVisible, setDetailsVisible] = useState(false);
  const outlineVisible =
    outlineOpen.value && (showActivityRailNav || sidebarIsOpen);
  const renderTools = () => (
    <>
      {!showActivityRailNav && current?.kind === "text" && (
        <button
          class="icon-button"
          aria-label={t(detailsVisible ? "home.hideDetails" : "home.details")}
          aria-pressed={detailsVisible}
          onClick={() => {
            sidebarOpen.value = false;
            setDetailsVisible(!detailsVisible);
          }}
        >
          <RegistryIcon name="outline" size={18} />
        </button>
      )}
      {rootPath && (
        <button
          class="icon-button"
          aria-label={
            editorLayout.value.splitEnabled
              ? "Close reference group"
              : "Split right"
          }
          title={
            editorLayout.value.splitEnabled
              ? "Close reference group"
              : "Split right"
          }
          onClick={() => {
            if (editorLayout.value.splitEnabled) attemptCloseSecondaryGroup();
            else {
              splitRight();
              refresh();
            }
          }}
        >
          {editorLayout.value.splitEnabled ? (
            <RegistryIcon name="close" size={16} />
          ) : (
            <RegistryIcon name="columns" size={16} />
          )}
        </button>
      )}
      {editorLayout.value.splitEnabled && (
        <button
          class="icon-button"
          aria-label="Move active tab to the other group"
          title="Move active tab to the other group"
          disabled={!activeGroupTab()}
          onClick={() => {
            moveActiveTabToOtherGroup();
            refresh();
          }}
        >
          <RegistryIcon name="swapGroups" size={16} />
        </button>
      )}
      {!showActivityRailNav && current?.kind === "text" && (
        <div class="view-mode-switch">
          {(["source", "split", "preview"] as ViewMode[]).map((mode) => {
            const label = mode[0].toUpperCase() + mode.slice(1);
            return (
              <button
                key={mode}
                class={viewMode.value === mode ? "active" : ""}
                title={label}
                aria-label={label}
                onClick={() => {
                  sidebarOpen.value = false;
                  viewMode.value = mode;
                }}
              >
                <RegistryIcon name={VIEW_MODE_ICONS[mode]} size={16} />
              </button>
            );
          })}
        </div>
      )}
      {current?.kind === "text" && (
        <>
          <button
            class="icon-button"
            aria-label="Decrease font size"
            title={`Decrease font size (${workspaceSettings.value.fontSize}px)`}
            onClick={() => {
              const next = nextFontSize(
                workspaceSettings.value.fontSize,
                "out",
              );
              if (next !== workspaceSettings.value.fontSize)
                void updateWorkspaceSettings({ fontSize: next });
            }}
          >
            <span
              aria-hidden="true"
              style={{ fontSize: 14, fontWeight: 600, lineHeight: 1 }}
            >
              A−
            </span>
          </button>
          <button
            class="icon-button"
            aria-label="Increase font size"
            title={`Increase font size (${workspaceSettings.value.fontSize}px)`}
            onClick={() => {
              const next = nextFontSize(workspaceSettings.value.fontSize, "in");
              if (next !== workspaceSettings.value.fontSize)
                void updateWorkspaceSettings({ fontSize: next });
            }}
          >
            <span
              aria-hidden="true"
              style={{ fontSize: 14, fontWeight: 600, lineHeight: 1 }}
            >
              A+
            </span>
          </button>
        </>
      )}
      <div class="toolbar-spacer" />
      {!showActivityRailNav && current?.kind === "text" && (
        <button
          class={`icon-button ${currentBookmark ? "active" : ""}`}
          aria-label={
            currentBookmark ? "Remove bookmark" : "Bookmark this note"
          }
          title={currentBookmark ? "Remove bookmark" : "Bookmark this note"}
          onClick={toggleCurrentNoteBookmark}
        >
          {currentBookmark ? (
            <RegistryIcon name="bookmarkFilled" size={16} />
          ) : (
            <RegistryIcon name="bookmark" size={16} />
          )}
        </button>
      )}
      {!showActivityRailNav && (
        <button
          class={`icon-button ${bookmarksOpen.value ? "active" : ""}`}
          aria-label="View bookmarks"
          title="View bookmarks"
          onClick={() => toggleSidebarPanel(bookmarksOpen)}
        >
          <RegistryIcon name="bookmark" size={16} />
        </button>
      )}
      {!showActivityRailNav && workspaceSettings.value.tagsEnabled && (
        <button
          class={`icon-button ${tagsOpen.value ? "active" : ""}`}
          aria-label="View tags"
          title="View tags"
          onClick={openTagsPanel}
        >
          <RegistryIcon name="tag" size={16} />
        </button>
      )}
      <button
        class={`icon-button ${taskHubOpen.value ? "active" : ""}`}
        aria-label="Open Task Hub"
        title="Open Task Hub"
        onClick={openTaskHubPanel}
      >
        <RegistryIcon name="task" size={16} />
      </button>
      {workspaceSettings.value.collectionsEnabled && (
        <button
          class={`icon-button ${collectionsOpen.value ? "active" : ""}`}
          aria-label="Open Collections"
          title="Open Collections"
          onClick={openCollectionsPanel}
        >
          <RegistryIcon name="collections" size={16} />
        </button>
      )}
      {current?.kind === "text" && (
        <button
          class={`icon-button ${outlineVisible ? "active" : ""}`}
          aria-label={
            outlineVisible ? "Hide note outline" : "Show note outline"
          }
          title={outlineVisible ? "Hide note outline" : "Show note outline"}
          onClick={() => {
            outlineOpen.value = !outlineVisible;
            if (
              !showActivityRailNav &&
              !outlineVisible &&
              activeNavDestination !== "files"
            )
              openFilesPanel();
          }}
        >
          <RegistryIcon name="outline" size={16} />
        </button>
      )}
      {!showActivityRailNav && rootPath && (
        <button
          class="icon-button"
          aria-label="Graph view"
          title="Graph view"
          onClick={() => {
            if (rootPath)
              void rebuildLinkIndex(
                rootPath,
                workspaceSettings.value.frontmatterAliasesEnabled,
                workspaceSettings.value.tagsEnabled,
              );
            graphOpen.value = true;
          }}
        >
          <RegistryIcon name="graph" size={16} />
        </button>
      )}
      <button
        class="icon-button"
        aria-label="Command palette"
        title="Command palette (Ctrl+K)"
        onClick={() => (commandPaletteOpen.value = true)}
      >
        <RegistryIcon name="command" size={16} />
      </button>
      <button
        class="icon-button"
        aria-label="Markdown formatting help"
        title="Markdown formatting help"
        onClick={() => (markdownHelpOpen.value = true)}
      >
        ?
      </button>
      {!showActivityRailNav && (
        <button
          class="icon-button"
          aria-label="Settings"
          title="Settings (Ctrl+,)"
          onClick={() => (settingsPanelOpen.value = true)}
        >
          <RegistryIcon name="settings" size={16} />
        </button>
      )}
    </>
  );
  return (
    <div class={`app-shell ${rtlWorkspaceEnabled.value ? "rtl" : ""}`}>
      <OutlineLiveRegion />
      <header class="toolbar">
        {!showActivityRailNav && (
          <button
            class={`icon-button ${sidebarOpen.value ? "active" : ""}`}
            aria-label="Toggle file browser"
            title="Toggle file browser"
            onClick={() => (sidebarOpen.value = !sidebarOpen.value)}
          >
            <RegistryIcon name="menu" size={16} />
          </button>
        )}
        <span class="app-title">Leotheca</span>
        <WorkspaceSwitcher />
        {linkIndexBuilding.value && (
          <StatusIndicator
            variant="progress"
            size="sm"
            live="polite"
            className="app-title-hint"
            title="Building the wikilink index for this workspace"
          >
            Indexing…
          </StatusIndicator>
        )}
        {!linkIndexBuilding.value &&
          linkIndexUnreadablePaths.value.length > 0 && (
            <StatusIndicator
              variant="warning"
              size="sm"
              live="polite"
              className="app-title-hint"
              title={`Could not read: ${linkIndexUnreadablePaths.value.join(", ")}`}
            >
              {linkIndexUnreadablePaths.value.length === 1
                ? "1 note couldn't be indexed"
                : `${linkIndexUnreadablePaths.value.length} notes couldn't be indexed`}
            </StatusIndicator>
          )}
        {showActivityRailNav ? (
          renderTools()
        ) : (
          <>
            {current?.kind === "text" && !sidebarIsOpen && (
              <button
                class="icon-button"
                aria-label={viewMode.value === "preview" ? "Source" : "Preview"}
                onClick={() =>
                  (viewMode.value =
                    viewMode.value === "preview" ? "source" : "preview")
                }
              >
                <RegistryIcon
                  name={
                    VIEW_MODE_ICONS[
                      viewMode.value === "preview" ? "source" : "preview"
                    ]
                  }
                  size={20}
                />
              </button>
            )}
            {rootPath && (
              <button
                class="icon-button"
                aria-label={t("home.search")}
                onClick={() => {
                  if (searchInput.current) searchInput.current.focus();
                  else {
                    focusOnMount.current = true;
                    openFilesPanel();
                  }
                }}
              >
                <svg
                  width="21"
                  height="21"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  aria-hidden="true"
                >
                  <circle cx="10.5" cy="10.5" r="6.8" />
                  <path d="m16 16 5 5" />
                </svg>
              </button>
            )}
            <CompactTools>{renderTools}</CompactTools>
          </>
        )}
      </header>
      <div class="app-body">
        {showActivityRailNav && (
          <ActivityRail
            activeDestination={activeNavDestination}
            graphActive={graphOpen.value}
            tagsEnabled={workspaceSettings.value.tagsEnabled}
            onSelectFiles={openFilesPanel}
            onSelectBookmarks={() => {
              toggleSidebarPanel(bookmarksOpen);
              closeInspectorForMediumOverlayCollision();
            }}
            onSelectTags={openTagsPanel}
            onOpenGraph={() => {
              if (rootPath)
                void rebuildLinkIndex(
                  rootPath,
                  workspaceSettings.value.frontmatterAliasesEnabled,
                  workspaceSettings.value.tagsEnabled,
                );
              graphOpen.value = true;
            }}
            onOpenSettings={() => (settingsPanelOpen.value = true)}
          />
        )}
        {sidebarOpen.value && (
          <>
            {navPanelOverlay && (
              <div
                class="sidebar-overlay-backdrop"
                onClick={() => (sidebarOpen.value = false)}
              />
            )}
            <aside
              class={`sidebar ${navPanelOverlay ? "sidebar--overlay" : ""}`}
              style={{ width: `${sidebarWidth.value}px` }}
            >
              {rootPath ? (
                <>
                  <div class="sidebar-primary">
                    {tagsOpen.value && workspaceSettings.value.tagsEnabled ? (
                      <TagsPanel onOpenFile={handleOpenFile} />
                    ) : taskHubOpen.value ? (
                      <TaskHubPanel
                        onOpenFile={handleOpenFile}
                        save={save}
                        onNavigated={() => {
                          if (viewMode.value === "preview")
                            viewMode.value = "split";
                        }}
                      />
                    ) : collectionsOpen.value &&
                      workspaceSettings.value.collectionsEnabled ? (
                      <CollectionsPanel onOpenFile={handleOpenFile} />
                    ) : bookmarksOpen.value ? (
                      <BookmarksPanel
                        onOpenFile={handleOpenFile}
                        onRunSearch={(query) => runSearch(rootPath, query)}
                        onRevealInSidebar={(path) =>
                          revealPathInSidebar(rootPath, path)
                        }
                      />
                    ) : (
                      <Sidebar
                        searchRef={registerSearch}
                        rootPath={rootPath}
                        onOpenFile={(path, name, searchQuery) =>
                          handleOpenFile(
                            path,
                            name,
                            searchQuery ? { searchQuery } : undefined,
                          )
                        }
                        flushPendingAutosave={flushPendingAutosave}
                      />
                    )}
                  </div>
                  {current?.kind === "text" && outlineOpen.value && (
                    <OutlinePanel
                      key={current.path}
                      content={current.content}
                      noteTitle={current.name}
                      canInsertLink={viewMode.value !== "preview"}
                      onNavigated={() => {
                        if (!showActivityRailNav) sidebarOpen.value = false;
                        if (viewMode.value === "preview")
                          viewMode.value = "split";
                      }}
                    />
                  )}
                  {!showActivityRailNav && current?.kind === "text" && (
                    <BacklinksPanel
                      path={current.path}
                      onOpenFile={handleOpenFile}
                    />
                  )}
                </>
              ) : (
                <p class="empty-hint">
                  No root folder set. Open Settings to choose one.
                </p>
              )}
            </aside>
            <div class="sidebar-resize-handle" onPointerDown={onDragStart} />
          </>
        )}
        <div class="editor-groups-shell" ref={editorGroupsShellRef}>
          {editorLayout.value.splitEnabled && isCompactLayout && (
            <CompactGroupSwitcher
              visibleGroupId={editorLayout.value.compactVisibleGroupId}
              primaryActiveName={current?.name ?? null}
              secondaryActiveName={secondaryCurrent?.name ?? null}
              onSelect={(groupId) => {
                setCompactVisibleGroup(groupId);
                refresh();
              }}
            />
          )}
          {showPrimaryPane && (
            <main
              class="editor-area"
              style={
                editorLayout.value.splitEnabled && !isCompactLayout
                  ? { flex: `0 0 ${editorLayout.value.preferredRatio * 100}%` }
                  : undefined
              }
              onClick={() => {
                if (
                  editorLayout.value.splitEnabled &&
                  editorLayout.value.activeGroupId !== "primary"
                )
                  focusGroup("primary");
              }}
            >
              <TabBar
                tabs={openTabs.value}
                pinnedPaths={editorLayout.value.groups.primary.pinnedPaths}
                activePath={activeTabPath.value}
                onSelect={(path) => {
                  focusTab(path);
                  refresh();
                }}
                onRename={(path, name) => setTabRename({ path, name })}
                onClose={handleCloseTab}
                onCloseOthers={(path) => handleCloseOtherTabs(path, "primary")}
                onCloseAll={() => handleCloseAllTabs("primary")}
                onPin={(path) => {
                  pinTab(path);
                  refresh();
                }}
                onUnpin={(path) => {
                  unpinTab(path);
                  refresh();
                }}
                onUnpinAndClose={handleUnpinAndCloseTab}
                onReorder={(path, beforePath) => {
                  moveTabWithinGroup(path, beforePath);
                  refresh();
                }}
                onMoveLeft={(path) => {
                  reorderTabWithinGroup(path, "left");
                  refresh();
                }}
                onMoveRight={(path) => {
                  reorderTabWithinGroup(path, "right");
                  refresh();
                }}
              />
              {showActivityRailNav && current?.kind === "text" && (
                <DocumentHeader
                  key={current.path}
                  workspaceRelativePath={
                    rootPath
                      ? relativePath(rootPath, current.path)
                      : current.name
                  }
                  notePath={current.path}
                  viewMode={viewMode.value}
                  onSetViewMode={(mode) => (viewMode.value = mode)}
                  bookmarked={!!currentBookmark}
                  onToggleBookmark={toggleCurrentNoteBookmark}
                  dirty={current.dirty}
                  saving={current.saving}
                  saveError={current.saveError}
                  onRetrySave={() => void save.retry(session, current.path)}
                  inspectorOpen={inspectorOpen.value}
                  onToggleInspector={toggleInspector}
                  onRename={() => setTabRename(current)}
                  onCopyRelativePath={handleCopyCurrentNoteRelativePath}
                  onDelete={() => void handleDeleteCurrentNote()}
                  onShowHelp={() => (markdownHelpOpen.value = true)}
                />
              )}
              {!(showActivityRailNav && current?.kind === "text") &&
                current?.saveError && (
                  <div class="save-error-bar" role="alert">
                    <span>
                      Couldn't save "{current.name}": {current.saveError}
                    </span>
                    <button
                      type="button"
                      onClick={() => void save.retry(session, current.path)}
                    >
                      Retry
                    </button>
                  </div>
                )}
              {current ? (
                current.kind === "image" ? (
                  <ImageViewer
                    path={current.path}
                    onClose={() => handleCloseTab(current.path)}
                  />
                ) : current.kind === "pdf" ? (
                  <PdfViewer path={current.path} />
                ) : current.kind === "canvas" ? (
                  <CanvasView
                    path={current.path}
                    source={current.content}
                    onChange={(value) => handleChange(current.path, value)}
                    onOpenFile={(path) =>
                      handleOpenFile(path, path.split("/").pop() ?? path)
                    }
                  />
                ) : current.kind === "ink" ? (
                  <InkView
                    path={current.path}
                    source={current.content}
                    onChange={(value) => handleChange(current.path, value)}
                  />
                ) : (
                  <>
                    {(showActivityRailNav || detailsVisible) && (
                      <HeadingBreadcrumbs
                        key={current.path}
                        noteTitle={current.name}
                        content={current.content}
                        activeSource={
                          viewMode.value === "preview" ||
                          (viewMode.value === "split" &&
                            splitAuthority === "preview")
                            ? previewActiveIndex !== undefined
                              ? {
                                  kind: "previewIndex",
                                  index: previewActiveIndex,
                                }
                              : { kind: "none" }
                            : cursorPos !== null
                              ? { kind: "cursor", offset: cursorPos }
                              : { kind: "none" }
                        }
                        onSelectRoot={() => {
                          requestOutlineReveal(0, 0);
                          announceOutline(
                            `Navigated to ${current.name}, line 1.`,
                          );
                        }}
                        onSelectHeading={(heading) => {
                          requestOutlineReveal(
                            heading.contentFrom,
                            heading.contentTo,
                          );
                          announceOutline(
                            headingNavigationAnnouncement(
                              heading.displayText || "heading",
                              current.content,
                              heading.contentFrom,
                            ),
                          );
                        }}
                        canInsertLink={viewMode.value !== "preview"}
                      />
                    )}
                    {!showActivityRailNav && detailsVisible && (
                      <FrontmatterPropertiesPanel
                        key={current.path}
                        source={current.content}
                        onChange={(value) => handleChange(current.path, value)}
                        enabled={
                          workspaceSettings.value.frontmatterPropertiesEnabled
                        }
                      />
                    )}
                    <div
                      id="primary-editor-panes"
                      class={`editor-panes mode-${viewMode.value}`}
                    >
                      {viewMode.value !== "preview" && (
                        <MarkdownEditor
                          path={current.path}
                          value={current.content}
                          onChange={(value) =>
                            handleChange(current.path, value)
                          }
                          workspaceRoot={rootPath ?? ""}
                          attachmentsFolder={
                            workspaceSettings.value.attachmentsFolder
                          }
                          pasteImagesEnabled={
                            workspaceSettings.value.pasteImagesEnabled
                          }
                          snippetsEnabled={
                            workspaceSettings.value.snippetsEnabled
                          }
                          snippets={workspaceSettings.value.snippets}
                          spellcheckEnabled={
                            workspaceSettings.value.spellcheckEnabled
                          }
                          workspaceRootPath={rootPath ?? undefined}
                          reveal={outlineRevealRequest.value}
                          insertRequest={outlineInsertRequest.value}
                          blockLinkCopyRequest={blockLinkCopyRequest.value}
                          blockLinkCreateRequest={blockLinkCreateRequest.value}
                          tableCommandRequest={tableCommandRequest.value}
                          onCursorChange={(pos) => {
                            setCursorPos(pos);
                            setSplitAuthority(
                              nextSplitAuthority("source-cursor"),
                            );
                          }}
                          searchQuery={current.searchQuery}
                        />
                      )}
                      {viewMode.value !== "source" && (
                        <MarkdownPreview
                          source={current.content}
                          onOpenFile={handleOpenFile}
                          mathRenderingEnabled={
                            workspaceSettings.value.mathRenderingEnabled
                          }
                          mermaidRenderingEnabled={
                            workspaceSettings.value.mermaidRenderingEnabled
                          }
                          headingLinksEnabled={
                            workspaceSettings.value.headingLinksEnabled
                          }
                          notePath={current.path}
                          onActiveHeadingChange={setPreviewActiveIndex}
                          onDirectInteraction={() =>
                            setSplitAuthority(
                              nextSplitAuthority("preview-interaction"),
                            )
                          }
                          searchQuery={current.searchQuery}
                          onImageClick={handleImageClick}
                        />
                      )}
                    </div>
                  </>
                )
              ) : rootPath ? (
                <WorkspaceHome
                  key={rootPath}
                  root={rootPath}
                  onOpen={handleOpenFile}
                  onCreate={() =>
                    createAndOpen(
                      "note",
                      () => createNoteQuick(rootPath),
                      handleOpenFile,
                      reportToUser,
                    )
                  }
                />
              ) : (
                <EmptyEditorState />
              )}
            </main>
          )}
          {showSeparator && (
            <SplitSeparator
              ratio={editorLayout.value.preferredRatio}
              containerRef={editorGroupsShellRef}
              onChange={setSplitRatio}
              onReset={resetSplitRatio}
            />
          )}
          {showSecondaryPane && (
            <div
              onClick={() => {
                if (editorLayout.value.activeGroupId !== "secondary")
                  focusGroup("secondary");
              }}
            >
              <SecondaryEditorPane
                tabs={secondaryOpenTabs.value}
                pinnedPaths={
                  editorLayout.value.groups.secondary?.pinnedPaths ?? []
                }
                activePath={secondaryActiveTabPath.value}
                current={secondaryCurrent}
                viewMode={
                  editorLayout.value.groups.secondary?.viewMode ?? "source"
                }
                onViewModeChange={(mode) => setGroupViewMode("secondary", mode)}
                session={session}
                save={save}
                workspaceRoot={rootPath ?? ""}
                attachmentsFolder={workspaceSettings.value.attachmentsFolder}
                pasteImagesEnabled={workspaceSettings.value.pasteImagesEnabled}
                mathRenderingEnabled={
                  workspaceSettings.value.mathRenderingEnabled
                }
                mermaidRenderingEnabled={
                  workspaceSettings.value.mermaidRenderingEnabled
                }
                snippetsEnabled={workspaceSettings.value.snippetsEnabled}
                snippets={workspaceSettings.value.snippets}
                onSelect={(path) => {
                  focusTab(path);
                  refresh();
                }}
                onClose={handleCloseTab}
                onCloseOthers={(path) =>
                  handleCloseOtherTabs(path, "secondary")
                }
                onCloseAll={() => handleCloseAllTabs("secondary")}
                onPin={(path) => {
                  pinTab(path);
                  refresh();
                }}
                onUnpin={(path) => {
                  unpinTab(path);
                  refresh();
                }}
                onUnpinAndClose={handleUnpinAndCloseTab}
                onRename={(path, name) => setTabRename({ path, name })}
                onChange={handleChange}
                onOpenFile={handleOpenFile}
                onMoveActiveTabHere={() => {
                  focusGroup("primary");
                  moveActiveTabToOtherGroup();
                  refresh();
                }}
                onClosePane={attemptCloseSecondaryGroup}
                hasPrimaryActiveTab={!!activeTabPath.value}
                onReorder={(path, beforePath) => {
                  moveTabWithinGroup(path, beforePath);
                  refresh();
                }}
                onMoveLeft={(path) => {
                  reorderTabWithinGroup(path, "left");
                  refresh();
                }}
                onMoveRight={(path) => {
                  reorderTabWithinGroup(path, "right");
                  refresh();
                }}
              />
            </div>
          )}
        </div>
        {showActivityRailNav &&
          current?.kind === "text" &&
          inspectorOpen.value && (
            <>
              <div
                class="inspector-overlay-backdrop"
                onClick={() => (inspectorOpen.value = false)}
              />
              <Inspector
                activeTab={inspectorTab.value}
                onSetActiveTab={(tab) => (inspectorTab.value = tab)}
                onClose={() => (inspectorOpen.value = false)}
                properties={{
                  source: current.content,
                  onChange: (value) => handleChange(current.path, value),
                  enabled: workspaceSettings.value.frontmatterPropertiesEnabled,
                }}
                path={current.path}
                onOpenFile={handleOpenFile}
              />
            </>
          )}
      </div>
      <SettingsPanel onOpenFile={handleOpenFile} />
      {rootPath && <WorkspaceTransitionBanner />}
      {settingsLoaded.value && !rootPath && <WelcomeDialog />}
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
      {tabRename && !renamePreview.preview && (
        <NamePrompt
          title="Rename"
          submitLabel="Rename"
          placeholder={tabRename.name}
          initialValue={tabRename.name}
          error={tabRenameError}
          onSubmit={handleTabRenameSubmit}
          onCancel={() => {
            setTabRename(null);
            setTabRenameError(null);
          }}
        />
      )}
      {graphOpen.value && (
        <GraphView
          onOpenFile={async (path, name) => {
            await handleOpenFile(path, name);
            graphOpen.value = false;
          }}
          onClose={() => (graphOpen.value = false)}
          focusPath={current?.kind === "text" ? current.path : undefined}
        />
      )}
      {markdownHelpOpen.value && (
        <MarkdownHelpDialog onClose={() => (markdownHelpOpen.value = false)} />
      )}
      {templatePicker && (
        <TemplatePicker
          templates={templatePicker.templates}
          templatesFolder={workspaceSettings.value.templatesFolder}
          onSelect={handleSelectTemplate}
          onCancel={() => setTemplatePicker(null)}
        />
      )}
      {commandPaletteOpen.value && (
        <CommandPalette
          commands={commands}
          onClose={() => (commandPaletteOpen.value = false)}
        />
      )}
      <ConfirmDialogHost />
      <MarkdownImportDialog />
      {imageOverlay && (
        <ImageViewerOverlay
          src={imageOverlay.src}
          alt={imageOverlay.alt}
          onClose={handleCloseImageOverlay}
        />
      )}
      <PendingCapturesPanel />
      {captureSheetOpen.value && (
        <CaptureSheet
          onCreated={(path, name) => void handleOpenFile(path, name)}
        />
      )}
      {externalFile && (
        <ExternalFileView
          path={externalFile.path}
          name={externalFile.name}
          content={externalFile.content}
          opening={externalFileOpeningWorkspace}
          error={externalFileWorkspaceError}
          onClose={handleCloseExternalFile}
          onOpenAsWorkspace={() => void handleOpenExternalFileAsWorkspace()}
        />
      )}
    </div>
  );
}
