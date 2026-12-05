import { batch, computed, signal } from "@preact/signals";
import {
  activateGroup,
  createPrimaryEditorLayout,
  createSplitLayout,
  mergeSecondaryIntoPrimary,
  moveTabToGroup,
  pinGroupTab,
  restorePrimaryEditorLayout,
  unpinGroupTab,
  updateSplitRatio,
} from "./documentGroups";
import type {
  EditorGroupId,
  EditorGroupState,
  EditorLayoutState,
  OpenDocument,
  OpenTab,
  TabKind,
  ViewMode,
} from "./types";

export const openDocuments = signal<OpenDocument[]>([]);
export const openTabs = computed<OpenTab[]>(() => tabsForGroup("primary"));
export const activeTabPath = computed(
  () => editorLayout.value.groups.primary.activePath,
);
export const secondaryOpenTabs = computed<OpenTab[]>(() =>
  tabsForGroup("secondary"),
);
export const secondaryActiveTabPath = computed(
  () => editorLayout.value.groups.secondary?.activePath ?? null,
);
export const editorLayout = signal<EditorLayoutState>(
  createPrimaryEditorLayout([], null),
);

function tabsForGroup(groupId: EditorGroupId): OpenTab[] {
  const group = groupState(groupId);
  if (!group) return [];
  const documentsByPath = new Map(
    openDocuments.value.map((document) => [document.path, document]),
  );
  return group.tabPaths.flatMap((path) => {
    const document = documentsByPath.get(path);
    return document ? [document] : [];
  });
}

function groupState(groupId: EditorGroupId): EditorGroupState | undefined {
  return groupId === "primary"
    ? editorLayout.value.groups.primary
    : editorLayout.value.groups.secondary;
}

function groupOwning(path: string): EditorGroupId {
  return editorLayout.value.groups.secondary?.tabPaths.includes(path)
    ? "secondary"
    : "primary";
}

function setGroupTabs(
  groupId: EditorGroupId,
  tabPaths: string[],
  activePath: string | null,
  documents?: OpenDocument[],
) {
  if (documents) openDocuments.value = documents;
  const layout = editorLayout.value;
  const group =
    groupId === "primary" ? layout.groups.primary : layout.groups.secondary;
  if (!group) return;
  const pinnedPaths = group.pinnedPaths.filter((path) =>
    tabPaths.includes(path),
  );
  const updatedGroup: EditorGroupState = {
    ...group,
    tabPaths,
    pinnedPaths,
    activePath,
  };
  editorLayout.value = {
    ...layout,
    groups: {
      primary: groupId === "primary" ? updatedGroup : layout.groups.primary,
      secondary:
        groupId === "secondary" ? updatedGroup : layout.groups.secondary,
    },
  };
}

export function activeTab(): OpenTab | undefined {
  return openDocuments.value.find((t) => t.path === activeTabPath.value);
}

export function activeGroupTab(): OpenTab | undefined {
  const path = groupState(editorLayout.value.activeGroupId)?.activePath ?? null;
  return path ? openDocuments.value.find((t) => t.path === path) : undefined;
}

export function focusTab(path: string) {
  const groupId = groupOwning(path);
  const group = groupState(groupId);
  if (!group || !group.tabPaths.includes(path)) return;
  batch(() => {
    setGroupTabs(groupId, group.tabPaths, path);
    editorLayout.value = { ...editorLayout.value, activeGroupId: groupId };
  });
}

export function openOrFocusTab(
  path: string,
  name: string,
  content: string,
  kind: TabKind,
  searchQuery?: string,
) {
  const existing = openDocuments.value.find(
    (document) => document.path === path,
  );
  const targetGroupId = existing
    ? groupOwning(path)
    : editorLayout.value.activeGroupId;
  const group = groupState(targetGroupId);
  if (!group) return;
  const documents = existing
    ? openDocuments.value.map((document) =>
        document.path === path ? { ...document, searchQuery } : document,
      )
    : [
        ...openDocuments.value,
        {
          path,
          name,
          content,
          kind,
          dirty: false,
          saving: false,
          saveError: null,
          searchQuery,
        },
      ];
  const tabPaths = existing ? group.tabPaths : [...group.tabPaths, path];
  batch(() => {
    setGroupTabs(targetGroupId, tabPaths, path, documents);
    editorLayout.value = {
      ...editorLayout.value,
      activeGroupId: targetGroupId,
    };
  });
}

export function updateTabContent(path: string, content: string) {
  openDocuments.value = openDocuments.value.map((t) =>
    t.path === path ? { ...t, content, dirty: true } : t,
  );
}

export function markTabSaving(path: string) {
  openDocuments.value = openDocuments.value.map((t) =>
    t.path === path ? { ...t, saving: true } : t,
  );
}

export function markTabSaved(path: string) {
  openDocuments.value = openDocuments.value.map((t) =>
    t.path === path ? { ...t, dirty: false, saving: false } : t,
  );
}

export function markTabSaveError(path: string, error: string) {
  openDocuments.value = openDocuments.value.map((t) =>
    t.path === path ? { ...t, saving: false, saveError: error } : t,
  );
}

export function clearTabSaveError(path: string) {
  openDocuments.value = openDocuments.value.map((t) =>
    t.path === path ? { ...t, saveError: null } : t,
  );
}

export function closeTab(path: string) {
  const groupId = groupOwning(path);
  const group = groupState(groupId);
  if (!group || group.pinnedPaths.includes(path)) return;
  batch(() => {
    const documents = openDocuments.value.filter(
      (document) => document.path !== path,
    );
    const tabPaths = group.tabPaths.filter((tabPath) => tabPath !== path);
    const activePath =
      group.activePath === path ? (tabPaths.at(-1) ?? null) : group.activePath;
    setGroupTabs(groupId, tabPaths, activePath, documents);
  });
}

export function closeOtherTabs(path: string) {
  const groupId = groupOwning(path);
  const group = groupState(groupId);
  if (!group || !group.tabPaths.includes(path)) return;
  batch(() => {
    const keep = new Set([path, ...group.pinnedPaths]);
    const groupPaths = new Set(group.tabPaths);
    const documents = openDocuments.value.filter(
      (document) => !groupPaths.has(document.path) || keep.has(document.path),
    );
    const tabPaths = group.tabPaths.filter((tabPath) => keep.has(tabPath));
    setGroupTabs(groupId, tabPaths, path, documents);
  });
}

export function closeAllTabs() {
  batch(() => {
    openDocuments.value = [];
    editorLayout.value = createPrimaryEditorLayout([], null);
  });
}

export function closeAllUnpinnedTabs(groupId: EditorGroupId = "primary") {
  const group = groupState(groupId);
  if (!group) return;
  batch(() => {
    const pinnedPaths = new Set(group.pinnedPaths);
    const groupPaths = new Set(group.tabPaths);
    const documents = openDocuments.value.filter(
      (document) =>
        !groupPaths.has(document.path) || pinnedPaths.has(document.path),
    );
    const tabPaths = group.tabPaths.filter((path) => pinnedPaths.has(path));
    const activePath =
      group.activePath && tabPaths.includes(group.activePath)
        ? group.activePath
        : (tabPaths.at(-1) ?? null);
    setGroupTabs(groupId, tabPaths, activePath, documents);
  });
}

export function restoreEditorLayout(persisted: {
  pinnedPaths: readonly string[];
  viewMode: ViewMode;
}) {
  editorLayout.value = restorePrimaryEditorLayout(
    editorLayout.value,
    persisted,
  );
}

export function pinTab(path: string) {
  editorLayout.value = pinGroupTab(editorLayout.value, groupOwning(path), path);
}

export function unpinTab(path: string) {
  editorLayout.value = unpinGroupTab(
    editorLayout.value,
    groupOwning(path),
    path,
  );
}

export function unpinAndCloseTab(path: string) {
  const groupId = groupOwning(path);
  const group = groupState(groupId);
  if (!group || !group.pinnedPaths.includes(path)) return;
  batch(() => {
    editorLayout.value = unpinGroupTab(editorLayout.value, groupId, path);
    closeTab(path);
  });
}

export function closeTabsUnder(path: string) {
  const isUnder = (tabPath: string) =>
    tabPath === path || tabPath.startsWith(`${path}/`);
  const stillOpen = openDocuments.value.filter((t) => !isUnder(t.path));
  if (stillOpen.length === openDocuments.value.length) return;
  batch(() => {
    (["primary", "secondary"] as const).forEach((groupId) => {
      const group = groupState(groupId);
      if (!group) return;
      const tabPaths = group.tabPaths.filter((tabPath) => !isUnder(tabPath));
      if (tabPaths.length === group.tabPaths.length) return;
      const activePath =
        group.activePath && isUnder(group.activePath)
          ? (tabPaths.at(-1) ?? null)
          : group.activePath;
      setGroupTabs(groupId, tabPaths, activePath);
    });
    openDocuments.value = stillOpen;
  });
}

export function renameOpenTab(
  oldPath: string,
  newPath: string,
  newName: string,
) {
  const rewrite = (tabPath: string) =>
    tabPath === oldPath
      ? newPath
      : tabPath.startsWith(`${oldPath}/`)
        ? newPath + tabPath.slice(oldPath.length)
        : null;

  batch(() => {
    let changed = false;
    const documents = openDocuments.value.map((t) => {
      const rewritten = rewrite(t.path);
      if (rewritten === null) return t;
      changed = true;
      return {
        ...t,
        path: rewritten,
        name: rewritten === newPath ? newName : t.name,
      };
    });
    if (!changed) return;

    openDocuments.value = documents;
    (["primary", "secondary"] as const).forEach((groupId) => {
      const group = groupState(groupId);
      if (!group) return;
      const tabPaths = group.tabPaths.map(
        (tabPath) => rewrite(tabPath) ?? tabPath,
      );
      const pinnedPaths = group.pinnedPaths.map(
        (tabPath) => rewrite(tabPath) ?? tabPath,
      );
      const activePath = group.activePath
        ? (rewrite(group.activePath) ?? group.activePath)
        : group.activePath;
      editorLayout.value = {
        ...editorLayout.value,
        groups: {
          primary:
            groupId === "primary"
              ? { ...group, tabPaths, pinnedPaths, activePath }
              : editorLayout.value.groups.primary,
          secondary:
            groupId === "secondary"
              ? { ...group, tabPaths, pinnedPaths, activePath }
              : editorLayout.value.groups.secondary,
        },
      };
    });
  });
}

export function splitRight(path: string | null = null) {
  if (editorLayout.value.splitEnabled) return;
  batch(() => {
    editorLayout.value = createSplitLayout(editorLayout.value, path);
  });
}

export function closeSecondaryGroup() {
  editorLayout.value = mergeSecondaryIntoPrimary(editorLayout.value);
}

export function moveActiveTabToOtherGroup() {
  const layout = editorLayout.value;
  const sourceGroup = groupState(layout.activeGroupId);
  const path = sourceGroup?.activePath;
  if (!path) return;
  batch(() => {
    if (!layout.splitEnabled) {
      editorLayout.value = createSplitLayout(layout, path);
      return;
    }
    const targetGroupId: EditorGroupId =
      layout.activeGroupId === "primary" ? "secondary" : "primary";
    editorLayout.value = moveTabToGroup(layout, path, targetGroupId);
  });
}

export function openInOtherGroup(
  path: string,
  name: string,
  content: string,
  kind: TabKind,
  sourceNotePath?: string,
) {
  const layout = editorLayout.value;
  if (!layout.splitEnabled) {
    editorLayout.value = createSplitLayout(layout);
  }
  const sourceGroupId: EditorGroupId = sourceNotePath
    ? groupOwning(sourceNotePath)
    : editorLayout.value.activeGroupId;
  const targetGroupId: EditorGroupId =
    sourceGroupId === "primary" ? "secondary" : "primary";
  const existing = openDocuments.value.find(
    (document) => document.path === path,
  );
  batch(() => {
    if (existing) {
      if (groupOwning(path) !== targetGroupId) {
        editorLayout.value = moveTabToGroup(
          editorLayout.value,
          path,
          targetGroupId,
        );
      } else {
        focusTab(path);
      }
      return;
    }
    const group = groupState(targetGroupId)!;
    setGroupTabs(targetGroupId, [...group.tabPaths, path], path, [
      ...openDocuments.value,
      {
        path,
        name,
        content,
        kind,
        dirty: false,
        saving: false,
        saveError: null,
      },
    ]);
    editorLayout.value = {
      ...editorLayout.value,
      activeGroupId: targetGroupId,
      compactVisibleGroupId: targetGroupId,
    };
  });
}

export function focusGroup(groupId: EditorGroupId) {
  editorLayout.value = activateGroup(editorLayout.value, groupId);
}

export function focusOtherGroup() {
  const layout = editorLayout.value;
  const other: EditorGroupId =
    layout.activeGroupId === "primary" ? "secondary" : "primary";
  if (!groupState(other)) return;
  editorLayout.value = activateGroup(layout, other);
}

export function setSplitRatio(ratio: number) {
  editorLayout.value = updateSplitRatio(editorLayout.value, ratio);
}

export function resetSplitRatio() {
  editorLayout.value = updateSplitRatio(editorLayout.value, 0.5);
}

export function setGroupViewMode(groupId: EditorGroupId, mode: ViewMode) {
  const group = groupState(groupId);
  if (!group || group.viewMode === mode) return;
  const layout = editorLayout.value;
  const updatedGroup: EditorGroupState = { ...group, viewMode: mode };
  editorLayout.value = {
    ...layout,
    groups: {
      primary: groupId === "primary" ? updatedGroup : layout.groups.primary,
      secondary:
        groupId === "secondary" ? updatedGroup : layout.groups.secondary,
    },
  };
}

function regionOf(group: EditorGroupState, pinned: boolean): string[] {
  return pinned
    ? group.pinnedPaths
    : group.tabPaths.filter((path) => !group.pinnedPaths.includes(path));
}

function applyReorderedRegion(
  groupId: EditorGroupId,
  group: EditorGroupState,
  pinned: boolean,
  reorderedRegion: string[],
) {
  const pinnedPaths = pinned ? reorderedRegion : group.pinnedPaths;
  const tabPaths = pinned
    ? [...reorderedRegion, ...regionOf(group, false)]
    : [...group.pinnedPaths, ...reorderedRegion];
  const updatedGroup: EditorGroupState = { ...group, tabPaths, pinnedPaths };
  const layout = editorLayout.value;
  editorLayout.value = {
    ...layout,
    groups: {
      primary: groupId === "primary" ? updatedGroup : layout.groups.primary,
      secondary:
        groupId === "secondary" ? updatedGroup : layout.groups.secondary,
    },
  };
}

export function reorderTabWithinGroup(
  path: string,
  direction: "left" | "right",
) {
  const groupId = groupOwning(path);
  const group = groupState(groupId);
  if (!group || !group.tabPaths.includes(path)) return;
  const pinned = group.pinnedPaths.includes(path);
  const region = regionOf(group, pinned);
  const index = region.indexOf(path);
  const targetIndex = direction === "left" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= region.length) return;
  const reordered = [...region];
  [reordered[index], reordered[targetIndex]] = [
    reordered[targetIndex],
    reordered[index],
  ];
  applyReorderedRegion(groupId, group, pinned, reordered);
}

export function moveTabWithinGroup(path: string, beforePath: string | null) {
  const groupId = groupOwning(path);
  const group = groupState(groupId);
  if (!group || !group.tabPaths.includes(path) || path === beforePath) return;
  const pinned = group.pinnedPaths.includes(path);
  if (beforePath !== null) {
    if (
      !group.tabPaths.includes(beforePath) ||
      group.pinnedPaths.includes(beforePath) !== pinned
    )
      return;
  }
  const region = regionOf(group, pinned);
  const withoutPath = region.filter((candidate) => candidate !== path);
  const insertAt =
    beforePath === null ? withoutPath.length : withoutPath.indexOf(beforePath);
  if (insertAt === -1) return;
  const reordered = [
    ...withoutPath.slice(0, insertAt),
    path,
    ...withoutPath.slice(insertAt),
  ];
  applyReorderedRegion(groupId, group, pinned, reordered);
}

export function setCompactVisibleGroup(groupId: EditorGroupId) {
  const layout = editorLayout.value;
  if (!groupState(groupId)) return;
  if (layout.compactVisibleGroupId === groupId) return;
  editorLayout.value = { ...layout, compactVisibleGroupId: groupId };
}
