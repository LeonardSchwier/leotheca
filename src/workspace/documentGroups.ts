import type {
  EditorGroupId,
  EditorGroupState,
  EditorLayoutState,
  ViewMode,
} from "./types";

export function createPrimaryEditorLayout(
  tabPaths: readonly string[],
  activePath: string | null,
): EditorLayoutState {
  const uniquePaths = [...new Set(tabPaths)];
  const repairedActivePath =
    activePath && uniquePaths.includes(activePath)
      ? activePath
      : (uniquePaths.at(-1) ?? null);
  const primary: EditorGroupState = {
    id: "primary",
    tabPaths: uniquePaths,
    pinnedPaths: [],
    activePath: repairedActivePath,
    viewMode: "source",
  };
  return {
    activeGroupId: "primary",
    splitEnabled: false,
    preferredRatio: 0.5,
    compactVisibleGroupId: "primary",
    groups: { primary },
  };
}

export function synchronizePrimaryEditorLayout(
  layout: EditorLayoutState,
  tabPaths: readonly string[],
  activePath: string | null,
): EditorLayoutState {
  const repaired = createPrimaryEditorLayout(tabPaths, activePath);
  const pinnedPaths = layout.groups.primary.pinnedPaths.filter((path) =>
    repaired.groups.primary.tabPaths.includes(path),
  );
  const unpinnedPaths = repaired.groups.primary.tabPaths.filter(
    (path) => !pinnedPaths.includes(path),
  );
  return {
    ...repaired,
    splitEnabled: layout.splitEnabled,
    preferredRatio: layout.preferredRatio,
    compactVisibleGroupId: layout.compactVisibleGroupId,
    activeGroupId: "primary",
    groups: {
      primary: {
        ...repaired.groups.primary,
        tabPaths: [...pinnedPaths, ...unpinnedPaths],
        pinnedPaths,
        viewMode: layout.groups.primary.viewMode,
      },
      secondary: layout.groups.secondary,
    },
  };
}

export function restorePrimaryEditorLayout(
  layout: EditorLayoutState,
  persisted: { pinnedPaths: readonly string[]; viewMode: ViewMode },
): EditorLayoutState {
  const primary = layout.groups.primary;
  const pinnedPaths = persisted.pinnedPaths.filter((path) =>
    primary.tabPaths.includes(path),
  );
  const unpinnedPaths = primary.tabPaths.filter(
    (path) => !pinnedPaths.includes(path),
  );
  return {
    ...layout,
    groups: {
      ...layout.groups,
      primary: {
        ...primary,
        pinnedPaths,
        tabPaths: [...pinnedPaths, ...unpinnedPaths],
        viewMode: persisted.viewMode,
      },
    },
  };
}

export function pinPrimaryEditorLayout(
  layout: EditorLayoutState,
  path: string,
): EditorLayoutState {
  const primary = layout.groups.primary;
  if (!primary.tabPaths.includes(path) || primary.pinnedPaths.includes(path))
    return layout;
  const pinnedPaths = [...primary.pinnedPaths, path];
  return {
    ...layout,
    groups: {
      ...layout.groups,
      primary: {
        ...primary,
        pinnedPaths,
        tabPaths: [
          ...pinnedPaths,
          ...primary.tabPaths.filter(
            (tabPath) => !pinnedPaths.includes(tabPath),
          ),
        ],
      },
    },
  };
}

export function unpinPrimaryEditorLayout(
  layout: EditorLayoutState,
  path: string,
): EditorLayoutState {
  const primary = layout.groups.primary;
  if (!primary.pinnedPaths.includes(path)) return layout;
  const pinnedPaths = primary.pinnedPaths.filter(
    (pinnedPath) => pinnedPath !== path,
  );
  return {
    ...layout,
    groups: {
      ...layout.groups,
      primary: {
        ...primary,
        pinnedPaths,
        tabPaths: [
          ...pinnedPaths,
          path,
          ...primary.tabPaths.filter(
            (tabPath) => tabPath !== path && !pinnedPaths.includes(tabPath),
          ),
        ],
      },
    },
  };
}

function getGroup(
  layout: EditorLayoutState,
  groupId: EditorGroupId,
): EditorGroupState | undefined {
  return groupId === "primary"
    ? layout.groups.primary
    : layout.groups.secondary;
}

function updateGroup(
  layout: EditorLayoutState,
  groupId: EditorGroupId,
  updateFn: (group: EditorGroupState) => EditorGroupState,
): EditorLayoutState {
  const group = getGroup(layout, groupId);
  if (!group) return layout;

  const updatedGroup = updateFn(group);
  if (updatedGroup === group) return layout;
  return {
    ...layout,
    groups: {
      primary: groupId === "primary" ? updatedGroup : layout.groups.primary,
      secondary:
        groupId === "secondary" ? updatedGroup : layout.groups.secondary,
    },
  };
}

export function createSplitLayout(
  layout: EditorLayoutState,
  initialTabPath: string | null = null,
): EditorLayoutState {
  const primary = layout.groups.primary;
  const newSecondary: EditorGroupState = {
    id: "secondary",
    tabPaths: initialTabPath ? [initialTabPath] : [],
    pinnedPaths: [],
    activePath: initialTabPath ?? null,
    viewMode: "preview",
  };
  return {
    ...layout,
    splitEnabled: true,
    activeGroupId: initialTabPath ? "secondary" : "primary",
    compactVisibleGroupId: initialTabPath ? "secondary" : "primary",
    groups: {
      primary: {
        ...primary,
        tabPaths: primary.tabPaths.filter((p) => p !== initialTabPath),
        activePath:
          primary.activePath === initialTabPath && primary.tabPaths.length > 1
            ? (primary.tabPaths.find((p) => p !== initialTabPath) ?? null)
            : primary.activePath,
      },
      secondary: newSecondary,
    },
  };
}

function groupContaining(
  layout: EditorLayoutState,
  path: string,
): EditorGroupId {
  return layout.groups.secondary?.tabPaths.includes(path)
    ? "secondary"
    : "primary";
}

export function moveTabToGroup(
  layout: EditorLayoutState,
  path: string,
  targetGroupId: EditorGroupId,
): EditorLayoutState {
  const sourceGroupId = groupContaining(layout, path);
  const sourceGroup = getGroup(layout, sourceGroupId);
  const targetGroup = getGroup(layout, targetGroupId);

  if (!sourceGroup || !targetGroup || !sourceGroup.tabPaths.includes(path)) {
    return layout;
  }

  if (targetGroup.tabPaths.includes(path)) {
    return layout;
  }

  const newSource: EditorGroupState = {
    ...sourceGroup,
    tabPaths: sourceGroup.tabPaths.filter((p) => p !== path),
    pinnedPaths: sourceGroup.pinnedPaths.filter((p) => p !== path),
    activePath:
      sourceGroup.activePath === path && sourceGroup.tabPaths.length > 1
        ? (sourceGroup.tabPaths.find((p) => p !== path) ?? null)
        : sourceGroup.activePath,
  };

  const newTarget: EditorGroupState = {
    ...targetGroup,
    tabPaths: [...targetGroup.tabPaths, path],
    activePath: targetGroup.activePath ?? path,
  };

  return {
    ...layout,
    activeGroupId: targetGroupId,
    compactVisibleGroupId: targetGroupId,
    groups: {
      primary:
        sourceGroupId === "primary"
          ? newSource
          : targetGroupId === "primary"
            ? newTarget
            : layout.groups.primary,
      secondary:
        sourceGroupId === "secondary"
          ? newSource
          : targetGroupId === "secondary"
            ? newTarget
            : layout.groups.secondary,
    },
  };
}

export function mergeSecondaryIntoPrimary(
  layout: EditorLayoutState,
): EditorLayoutState {
  if (!layout.splitEnabled || !layout.groups.secondary) {
    return layout;
  }

  const primary = layout.groups.primary;
  const secondary = layout.groups.secondary;

  const allPinned = [...primary.pinnedPaths, ...(secondary.pinnedPaths || [])];
  const allUnpinned = [
    ...primary.tabPaths.filter((p) => !allPinned.includes(p)),
    ...(secondary.tabPaths || []).filter((p) => !allPinned.includes(p)),
  ];

  const newPrimary: EditorGroupState = {
    ...primary,
    tabPaths: [...allPinned, ...allUnpinned],
    pinnedPaths: allPinned,
    activePath: secondary.activePath ?? primary.activePath,
  };

  return {
    ...layout,
    splitEnabled: false,
    activeGroupId: "primary",
    compactVisibleGroupId: "primary",
    groups: {
      primary: newPrimary,
      secondary: undefined,
    },
  };
}

export function updateSplitRatio(
  layout: EditorLayoutState,
  ratio: number,
): EditorLayoutState {
  return {
    ...layout,
    preferredRatio: Math.max(0.3, Math.min(0.7, ratio)),
  };
}

export function activateGroup(
  layout: EditorLayoutState,
  groupId: EditorGroupId,
): EditorLayoutState {
  if (!getGroup(layout, groupId)) {
    return layout;
  }
  return {
    ...layout,
    activeGroupId: groupId,
  };
}

export function pinGroupTab(
  layout: EditorLayoutState,
  groupId: EditorGroupId,
  path: string,
): EditorLayoutState {
  return updateGroup(layout, groupId, (group) => {
    if (!group.tabPaths.includes(path) || group.pinnedPaths.includes(path))
      return group;
    const pinnedPaths = [...group.pinnedPaths, path];
    return {
      ...group,
      pinnedPaths,
      tabPaths: [
        ...pinnedPaths,
        ...group.tabPaths.filter((tabPath) => !pinnedPaths.includes(tabPath)),
      ],
    };
  });
}

export function unpinGroupTab(
  layout: EditorLayoutState,
  groupId: EditorGroupId,
  path: string,
): EditorLayoutState {
  return updateGroup(layout, groupId, (group) => {
    if (!group.pinnedPaths.includes(path)) return group;
    const pinnedPaths = group.pinnedPaths.filter(
      (pinnedPath) => pinnedPath !== path,
    );
    return {
      ...group,
      pinnedPaths,
      tabPaths: [
        ...pinnedPaths,
        path,
        ...group.tabPaths.filter(
          (tabPath) => tabPath !== path && !pinnedPaths.includes(tabPath),
        ),
      ],
    };
  });
}
