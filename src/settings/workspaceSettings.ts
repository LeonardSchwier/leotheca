import {
  anyCorrupt,
  decodeArrayDroppingInvalidEntries,
  decodeBoolean,
  decodeEnum,
  decodeNullableString,
  decodeNumberInRange,
  decodeRelativeFolder,
  decodeString,
  decodeStringArray,
} from "./decode";
import { isMissingFileError } from "./globalConfig";
import { isPathWithinWorkspace } from "../workspace/paths";
import { readTextFile, writeWorkspaceTextFile } from "../workspace/tauriBridge";
import { createPrimaryEditorLayout } from "../workspace/documentGroups";
import type { EditorLayoutState, ViewMode } from "../workspace/types";

export type { ViewMode };
export type SortOrder = "name-asc" | "name-desc" | "modified-desc";
const SORT_ORDERS: readonly SortOrder[] = [
  "name-asc",
  "name-desc",
  "modified-desc",
];
export type SearchSortMode = "relevance" | "name" | "modified";
const SEARCH_SORT_MODES: readonly SearchSortMode[] = [
  "relevance",
  "name",
  "modified",
];
const VIEW_MODES: readonly ViewMode[] = ["source", "split", "preview"];
export type DeleteBehavior = "project-trash" | "permanent";
const DELETE_BEHAVIORS: readonly DeleteBehavior[] = [
  "project-trash",
  "permanent",
];
export type AccentColor = "warm" | "ocean" | "forest" | "plum";
const ACCENT_COLORS: readonly AccentColor[] = [
  "warm",
  "ocean",
  "forest",
  "plum",
];
export type ReadingFont = "sans" | "serif" | "mono";
const READING_FONTS: readonly ReadingFont[] = ["sans", "serif", "mono"];

export interface GraphColorGroup {
  id: string;
  query: string;
  color: string;
}

export interface WorkspaceSettings {
  version: 1 | 2;
  sortOrder: SortOrder;
  searchSortMode: SearchSortMode;
  fontSize: number;
  defaultViewMode: ViewMode;
  deleteBehavior: DeleteBehavior;
  lastOpenPaths: string[];
  lastActivePath: string | null;
  editorLayout?: EditorLayoutState;
  uiZoom: number;
  frontmatterAliasesEnabled: boolean;
  mathRenderingEnabled: boolean;
  mermaidRenderingEnabled: boolean;
  pasteImagesEnabled: boolean;
  attachmentsFolder: string;
  frontmatterPropertiesEnabled: boolean;
  graphColorGroups: GraphColorGroup[];
  tagsEnabled: boolean;
  templatesEnabled: boolean;
  templatesFolder: string;
  canvasEnabled: boolean;
  themesEnabled: boolean;
  accentColor: AccentColor;
  readingFont: ReadingFont;
  snippetsEnabled: boolean;
  snippets: string;
  headingLinksEnabled: boolean;
  markdownImportEnabled: boolean;
  collectionsEnabled: boolean;
  rtlWorkspaceEnabled: boolean;
  spellcheckEnabled: boolean;
  captureInboxFolder: string;
  captureInboxNote: string;
  captureDatePattern: string;
  customCssEnabled: boolean;
  customCssPath: string;
}

export const MIN_UI_ZOOM = 50;
export const MAX_UI_ZOOM = 200;
export const MIN_FONT_SIZE = 12;
export const MAX_FONT_SIZE = 24;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  version: 1,
  sortOrder: "name-asc",
  searchSortMode: "relevance",
  fontSize: 15,
  defaultViewMode: "source",
  deleteBehavior: "project-trash",
  lastOpenPaths: [],
  lastActivePath: null,
  editorLayout: createPrimaryEditorLayout([], null),
  uiZoom: 100,
  frontmatterAliasesEnabled: true,
  mathRenderingEnabled: true,
  mermaidRenderingEnabled: true,
  pasteImagesEnabled: true,
  attachmentsFolder: "",
  frontmatterPropertiesEnabled: true,
  graphColorGroups: [],
  tagsEnabled: true,
  templatesEnabled: true,
  templatesFolder: "Templates",
  canvasEnabled: true,
  themesEnabled: true,
  accentColor: "warm",
  readingFont: "sans",
  snippetsEnabled: true,
  snippets: "todo\t- [ ] ",
  headingLinksEnabled: true,
  markdownImportEnabled: true,
  collectionsEnabled: false,
  rtlWorkspaceEnabled: false,
  spellcheckEnabled: false,
  captureInboxFolder: "",
  captureInboxNote: "Inbox.md",
  captureDatePattern: "",
  customCssEnabled: false,
  customCssPath: ".leotheca/custom.css",
};

function workspaceSettingsPath(workspacePath: string): string {
  return `${workspacePath}/.leotheca/settings.json`;
}

function isValidGraphColorGroup(entry: unknown): entry is GraphColorGroup {
  if (typeof entry !== "object" || entry === null) return false;
  const candidate = entry as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    candidate.id !== "" &&
    typeof candidate.query === "string" &&
    typeof candidate.color === "string" &&
    /^#[0-9a-fA-F]{6}$/.test(candidate.color)
  );
}

export interface DecodedWorkspaceSettings {
  settings: WorkspaceSettings;
  corrupt: boolean;
}

export function isValidEditorLayoutState(
  value: unknown,
  _workspaceRoot: string,
): value is EditorLayoutState {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return false;
  const layout = value as Record<string, unknown>;

  if (typeof layout.splitEnabled !== "boolean") return false;
  if (
    typeof layout.preferredRatio !== "number" ||
    !Number.isFinite(layout.preferredRatio)
  )
    return false;
  if (layout.preferredRatio < 0.3 || layout.preferredRatio > 0.7) return false;
  if (
    layout.activeGroupId !== "primary" &&
    layout.activeGroupId !== "secondary"
  )
    return false;
  if (
    layout.compactVisibleGroupId !== "primary" &&
    layout.compactVisibleGroupId !== "secondary"
  )
    return false;

  if (typeof layout.groups !== "object" || layout.groups === null) return false;
  const groups = layout.groups as Record<string, unknown>;

  if (!groups.primary || typeof groups.primary !== "object") return false;
  const primary = groups.primary as Record<string, unknown>;
  if (primary.id !== "primary") return false;

  if (!Array.isArray(primary.tabPaths)) return false;
  if (!Array.isArray(primary.pinnedPaths)) return false;
  if (
    primary.activePath !== undefined &&
    primary.activePath !== null &&
    typeof primary.activePath !== "string"
  )
    return false;
  if (
    primary.viewMode !== undefined &&
    primary.viewMode !== "source" &&
    primary.viewMode !== "split" &&
    primary.viewMode !== "preview"
  )
    return false;

  const allPaths: string[] = [];
  const primaryTabPaths = primary.tabPaths as string[];

  for (const path of primaryTabPaths) {
    if (typeof path !== "string") return false;
    if (path.includes("\u0000")) return false;
    if (path.includes("..") || path.includes("\\")) return false;
    if (path === "") return false;
    if (path.startsWith("/") && !isPathWithinWorkspace(_workspaceRoot, path))
      return false;
    allPaths.push(path);
  }

  if (groups.secondary !== undefined) {
    const secondary = groups.secondary as Record<string, unknown>;
    if (typeof secondary !== "object" || secondary === null) return false;
    if (secondary.id !== "secondary") return false;
    if (!Array.isArray(secondary.tabPaths)) return false;
    if (!Array.isArray(secondary.pinnedPaths)) return false;
    if (
      secondary.activePath !== undefined &&
      secondary.activePath !== null &&
      typeof secondary.activePath !== "string"
    )
      return false;
    if (
      secondary.viewMode !== undefined &&
      secondary.viewMode !== "source" &&
      secondary.viewMode !== "split" &&
      secondary.viewMode !== "preview"
    )
      return false;

    const secondaryTabPaths = secondary.tabPaths as string[];
    for (const path of secondaryTabPaths) {
      if (typeof path !== "string") return false;
      if (path.includes("\u0000")) return false;
      if (path.includes("..") || path.includes("\\")) return false;
      if (path === "") return false;
      if (path.startsWith("/") && !isPathWithinWorkspace(_workspaceRoot, path))
        return false;
      allPaths.push(path);
    }
  }

  const seenPaths = new Set<string>();
  for (const path of allPaths) {
    if (seenPaths.has(path)) return false;
    seenPaths.add(path);
  }

  const primaryPinnedPaths = primary.pinnedPaths as unknown[];
  if (!Array.isArray(primaryPinnedPaths)) return false;
  const primaryTabSet = new Set(primaryTabPaths);
  for (const pinnedPath of primaryPinnedPaths) {
    if (typeof pinnedPath !== "string") return false;
    if (
      pinnedPath.includes("\u0000") ||
      pinnedPath.includes("..") ||
      pinnedPath.includes("\\")
    )
      return false;
    if (
      pinnedPath.startsWith("/") &&
      !isPathWithinWorkspace(_workspaceRoot, pinnedPath)
    )
      return false;
    if (!primaryTabSet.has(pinnedPath)) return false;
  }

  if (groups.secondary !== undefined) {
    const secondary = groups.secondary as Record<string, unknown>;
    const secondaryPinnedPaths = secondary.pinnedPaths as unknown[];
    if (!Array.isArray(secondaryPinnedPaths)) return false;
    const secondaryTabPaths = secondary.tabPaths as string[];
    const secondaryTabSet = new Set(secondaryTabPaths);
    for (const pinnedPath of secondaryPinnedPaths) {
      if (typeof pinnedPath !== "string") return false;
      if (
        pinnedPath.includes("\u0000") ||
        pinnedPath.includes("..") ||
        pinnedPath.includes("\\")
      )
        return false;
      if (
        pinnedPath.startsWith("/") &&
        !isPathWithinWorkspace(_workspaceRoot, pinnedPath)
      )
        return false;
      if (!secondaryTabSet.has(pinnedPath)) return false;
    }
  }

  if (primaryTabPaths.length === 0) {
    if (primary.activePath !== undefined && primary.activePath !== null)
      return false;
  } else {
    if (primary.activePath !== undefined && primary.activePath !== null) {
      if (typeof primary.activePath !== "string") return false;
      if (!primaryTabSet.has(primary.activePath)) return false;
    }
  }

  if (groups.secondary !== undefined) {
    const secondary = groups.secondary as Record<string, unknown>;
    const secondaryTabPaths = secondary.tabPaths as string[];
    const secondaryTabSet = new Set(secondaryTabPaths);
    if (secondaryTabPaths.length === 0) {
      if (secondary.activePath !== undefined && secondary.activePath !== null)
        return false;
    } else {
      if (secondary.activePath !== undefined && secondary.activePath !== null) {
        if (typeof secondary.activePath !== "string") return false;
        if (!secondaryTabSet.has(secondary.activePath)) return false;
      }
    }
  }

  if (layout.activeGroupId === "secondary" && groups.secondary === undefined)
    return false;

  if (
    layout.compactVisibleGroupId === "secondary" &&
    groups.secondary === undefined
  )
    return false;

  return true;
}

export function migrateLegacyToEditorLayout(
  lastOpenPaths: string[],
  lastActivePath: string | null,
): EditorLayoutState {
  const seen = new Set<string>();
  const uniquePaths: string[] = [];
  for (const path of lastOpenPaths) {
    if (typeof path === "string" && path !== "" && !seen.has(path)) {
      seen.add(path);
      uniquePaths.push(path);
    }
  }

  const activePath =
    lastActivePath !== null && seen.has(lastActivePath)
      ? lastActivePath
      : uniquePaths.length > 0
        ? uniquePaths[uniquePaths.length - 1]
        : null;

  return {
    activeGroupId: "primary",
    splitEnabled: false,
    preferredRatio: 0.5,
    compactVisibleGroupId: "primary",
    groups: {
      primary: {
        id: "primary",
        tabPaths: uniquePaths,
        pinnedPaths: [],
        activePath,
        viewMode: "source",
      },
    },
  };
}

export function isLegacyWorkspace(record: Record<string, unknown>): boolean {
  return (
    record.editorLayout === undefined &&
    (Array.isArray(record.lastOpenPaths) || record.lastActivePath !== undefined)
  );
}

function withDefaultedViewModes(layout: EditorLayoutState): EditorLayoutState {
  const primaryNeedsDefault = layout.groups.primary.viewMode === undefined;
  const secondaryNeedsDefault =
    layout.groups.secondary !== undefined &&
    layout.groups.secondary.viewMode === undefined;
  if (!primaryNeedsDefault && !secondaryNeedsDefault) return layout;
  return {
    ...layout,
    groups: {
      primary: primaryNeedsDefault
        ? { ...layout.groups.primary, viewMode: "source" }
        : layout.groups.primary,
      secondary: secondaryNeedsDefault
        ? { ...layout.groups.secondary!, viewMode: "preview" }
        : layout.groups.secondary,
    },
  };
}

export function decodeWorkspaceSettings(
  raw: string,
  workspaceRoot: string,
): DecodedWorkspaceSettings {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { settings: DEFAULT_WORKSPACE_SETTINGS, corrupt: true };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { settings: DEFAULT_WORKSPACE_SETTINGS, corrupt: true };
  }
  const record = parsed as Record<string, unknown>;

  const sortOrder = decodeEnum(
    record.sortOrder,
    SORT_ORDERS,
    DEFAULT_WORKSPACE_SETTINGS.sortOrder,
  );
  const searchSortMode = decodeEnum(
    record.searchSortMode,
    SEARCH_SORT_MODES,
    DEFAULT_WORKSPACE_SETTINGS.searchSortMode,
  );
  const fontSize = decodeNumberInRange(
    record.fontSize,
    MIN_FONT_SIZE,
    MAX_FONT_SIZE,
    DEFAULT_WORKSPACE_SETTINGS.fontSize,
  );
  const defaultViewMode = decodeEnum(
    record.defaultViewMode,
    VIEW_MODES,
    DEFAULT_WORKSPACE_SETTINGS.defaultViewMode,
  );
  const deleteBehavior = decodeEnum(
    record.deleteBehavior,
    DELETE_BEHAVIORS,
    DEFAULT_WORKSPACE_SETTINGS.deleteBehavior,
  );

  const decodedLastOpenPaths = decodeStringArray(
    record.lastOpenPaths,
    DEFAULT_WORKSPACE_SETTINGS.lastOpenPaths,
  );
  const containedLastOpenPaths = decodedLastOpenPaths.value.filter((path) =>
    isPathWithinWorkspace(workspaceRoot, path),
  );
  const lastOpenPaths = {
    value: containedLastOpenPaths,
    corrupt:
      decodedLastOpenPaths.corrupt ||
      containedLastOpenPaths.length !== decodedLastOpenPaths.value.length,
  };

  const decodedLastActivePath = decodeNullableString(
    record.lastActivePath,
    DEFAULT_WORKSPACE_SETTINGS.lastActivePath,
  );
  const lastActivePathEscapesWorkspace =
    decodedLastActivePath.value !== null &&
    !isPathWithinWorkspace(workspaceRoot, decodedLastActivePath.value);
  const lastActivePath = {
    value: lastActivePathEscapesWorkspace ? null : decodedLastActivePath.value,
    corrupt: decodedLastActivePath.corrupt || lastActivePathEscapesWorkspace,
  };

  const uiZoom = decodeNumberInRange(
    record.uiZoom,
    MIN_UI_ZOOM,
    MAX_UI_ZOOM,
    DEFAULT_WORKSPACE_SETTINGS.uiZoom,
  );
  const frontmatterAliasesEnabled = decodeBoolean(
    record.frontmatterAliasesEnabled,
    DEFAULT_WORKSPACE_SETTINGS.frontmatterAliasesEnabled,
  );
  const mathRenderingEnabled = decodeBoolean(
    record.mathRenderingEnabled,
    DEFAULT_WORKSPACE_SETTINGS.mathRenderingEnabled,
  );
  const mermaidRenderingEnabled = decodeBoolean(
    record.mermaidRenderingEnabled,
    DEFAULT_WORKSPACE_SETTINGS.mermaidRenderingEnabled,
  );
  const pasteImagesEnabled = decodeBoolean(
    record.pasteImagesEnabled,
    DEFAULT_WORKSPACE_SETTINGS.pasteImagesEnabled,
  );
  const attachmentsFolder = decodeRelativeFolder(
    record.attachmentsFolder,
    DEFAULT_WORKSPACE_SETTINGS.attachmentsFolder,
  );
  const captureInboxFolder = decodeRelativeFolder(
    record.captureInboxFolder,
    DEFAULT_WORKSPACE_SETTINGS.captureInboxFolder,
  );
  const captureInboxNote = decodeString(
    record.captureInboxNote,
    DEFAULT_WORKSPACE_SETTINGS.captureInboxNote,
  );
  const captureDatePattern = decodeNullableString(
    record.captureDatePattern,
    DEFAULT_WORKSPACE_SETTINGS.captureDatePattern,
  );
  const customCssEnabled = decodeBoolean(
    record.customCssEnabled,
    DEFAULT_WORKSPACE_SETTINGS.customCssEnabled,
  );
  const customCssPath = decodeRelativeFolder(
    record.customCssPath,
    DEFAULT_WORKSPACE_SETTINGS.customCssPath,
  );
  const frontmatterPropertiesEnabled = decodeBoolean(
    record.frontmatterPropertiesEnabled,
    DEFAULT_WORKSPACE_SETTINGS.frontmatterPropertiesEnabled,
  );
  const graphColorGroups = decodeArrayDroppingInvalidEntries(
    record.graphColorGroups,
    DEFAULT_WORKSPACE_SETTINGS.graphColorGroups,
    isValidGraphColorGroup,
  );
  const tagsEnabled = decodeBoolean(
    record.tagsEnabled,
    DEFAULT_WORKSPACE_SETTINGS.tagsEnabled,
  );
  const templatesEnabled = decodeBoolean(
    record.templatesEnabled,
    DEFAULT_WORKSPACE_SETTINGS.templatesEnabled,
  );
  const templatesFolder = decodeRelativeFolder(
    record.templatesFolder,
    DEFAULT_WORKSPACE_SETTINGS.templatesFolder,
  );
  const canvasEnabled = decodeBoolean(
    record.canvasEnabled,
    DEFAULT_WORKSPACE_SETTINGS.canvasEnabled,
  );
  const themesEnabled = decodeBoolean(
    record.themesEnabled,
    DEFAULT_WORKSPACE_SETTINGS.themesEnabled,
  );
  const accentColor = decodeEnum(
    record.accentColor,
    ACCENT_COLORS,
    DEFAULT_WORKSPACE_SETTINGS.accentColor,
  );
  const readingFont = decodeEnum(
    record.readingFont,
    READING_FONTS,
    DEFAULT_WORKSPACE_SETTINGS.readingFont,
  );
  const snippetsEnabled = decodeBoolean(
    record.snippetsEnabled,
    DEFAULT_WORKSPACE_SETTINGS.snippetsEnabled,
  );
  const snippets = decodeString(
    record.snippets,
    DEFAULT_WORKSPACE_SETTINGS.snippets,
  );
  const markdownImportEnabled = decodeBoolean(
    record.markdownImportEnabled,
    DEFAULT_WORKSPACE_SETTINGS.markdownImportEnabled,
  );
  const headingLinksEnabled = decodeBoolean(
    record.headingLinksEnabled,
    DEFAULT_WORKSPACE_SETTINGS.headingLinksEnabled,
  );
  const collectionsEnabled = decodeBoolean(
    record.collectionsEnabled,
    DEFAULT_WORKSPACE_SETTINGS.collectionsEnabled,
  );
  const rtlWorkspaceEnabled = decodeBoolean(
    record.rtlWorkspaceEnabled,
    DEFAULT_WORKSPACE_SETTINGS.rtlWorkspaceEnabled,
  );
  const spellcheckEnabled = decodeBoolean(
    record.spellcheckEnabled,
    DEFAULT_WORKSPACE_SETTINGS.spellcheckEnabled,
  );

  const editorLayoutRaw = record.editorLayout;
  let editorLayout: EditorLayoutState | undefined;

  if (
    editorLayoutRaw !== undefined &&
    isValidEditorLayoutState(editorLayoutRaw, workspaceRoot)
  ) {
    editorLayout = withDefaultedViewModes(editorLayoutRaw);
  } else if (isLegacyWorkspace(record)) {
    editorLayout = migrateLegacyToEditorLayout(
      lastOpenPaths.value,
      lastActivePath.value,
    );
  } else {
    editorLayout = DEFAULT_WORKSPACE_SETTINGS.editorLayout;
  }

  const versionCorrupt =
    record.version !== undefined &&
    record.version !== 1 &&
    record.version !== 2;

  const isMigrated =
    editorLayoutRaw === undefined &&
    isLegacyWorkspace(record) &&
    editorLayout !== undefined;
  const versionValue = isMigrated
    ? 2
    : record.version === undefined
      ? 1
      : record.version;

  const settings = {
    ...record,
    version: versionValue,
    sortOrder: sortOrder.value,
    searchSortMode: searchSortMode.value,
    fontSize: fontSize.value,
    defaultViewMode: defaultViewMode.value,
    deleteBehavior: deleteBehavior.value,
    lastOpenPaths: lastOpenPaths.value,
    lastActivePath: lastActivePath.value,
    editorLayout: editorLayout,
    uiZoom: uiZoom.value,
    frontmatterAliasesEnabled: frontmatterAliasesEnabled.value,
    mathRenderingEnabled: mathRenderingEnabled.value,
    pasteImagesEnabled: pasteImagesEnabled.value,
    attachmentsFolder: attachmentsFolder.value,
    frontmatterPropertiesEnabled: frontmatterPropertiesEnabled.value,
    graphColorGroups: graphColorGroups.value,
    tagsEnabled: tagsEnabled.value,
    templatesEnabled: templatesEnabled.value,
    templatesFolder: templatesFolder.value,
    canvasEnabled: canvasEnabled.value,
    themesEnabled: themesEnabled.value,
    accentColor: accentColor.value,
    readingFont: readingFont.value,
    snippetsEnabled: snippetsEnabled.value,
    snippets: snippets.value,
    headingLinksEnabled: headingLinksEnabled.value,
    markdownImportEnabled: markdownImportEnabled.value,
    collectionsEnabled: collectionsEnabled.value,
    rtlWorkspaceEnabled: rtlWorkspaceEnabled.value,
    spellcheckEnabled: spellcheckEnabled.value,
    captureInboxFolder: captureInboxFolder.value,
    captureInboxNote: captureInboxNote.value,
    captureDatePattern: captureDatePattern.value,
    customCssEnabled: customCssEnabled.value,
    customCssPath: customCssPath.value,
  } as unknown as WorkspaceSettings;

  delete (settings as unknown as Record<string, unknown>).speechToTextEnabled;

  const editorLayoutCorrupt =
    editorLayoutRaw !== undefined &&
    !isValidEditorLayoutState(editorLayoutRaw, workspaceRoot) &&
    !isLegacyWorkspace(record);

  const corrupt =
    versionCorrupt ||
    editorLayoutCorrupt ||
    anyCorrupt(
      sortOrder,
      searchSortMode,
      fontSize,
      defaultViewMode,
      deleteBehavior,
      lastOpenPaths,
      lastActivePath,
      uiZoom,
      frontmatterAliasesEnabled,
      mathRenderingEnabled,
      mermaidRenderingEnabled,
      pasteImagesEnabled,
      attachmentsFolder,
      frontmatterPropertiesEnabled,
      graphColorGroups,
      tagsEnabled,
      templatesEnabled,
      templatesFolder,
      canvasEnabled,
      themesEnabled,
      accentColor,
      readingFont,
      snippetsEnabled,
      snippets,
      headingLinksEnabled,
      markdownImportEnabled,
      collectionsEnabled,
      rtlWorkspaceEnabled,
      spellcheckEnabled,
      captureInboxFolder,
      captureInboxNote,
      captureDatePattern,
      customCssEnabled,
      customCssPath,
    );

  return { settings, corrupt };
}

export async function loadWorkspaceSettings(
  workspacePath: string,
): Promise<DecodedWorkspaceSettings> {
  let raw: string;
  try {
    raw = await readTextFile(workspaceSettingsPath(workspacePath));
  } catch (error) {
    return {
      settings: DEFAULT_WORKSPACE_SETTINGS,
      corrupt: !isMissingFileError(error),
    };
  }
  return decodeWorkspaceSettings(raw, workspacePath);
}

export async function saveWorkspaceSettings(
  workspacePath: string,
  settings: WorkspaceSettings,
): Promise<void> {
  await writeWorkspaceTextFile(
    workspacePath,
    ".leotheca/settings.json",
    JSON.stringify(settings, null, 2),
  );
}
