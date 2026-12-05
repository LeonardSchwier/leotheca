import type { EditorGroupState, EditorLayoutState } from "../workspace/types";
import type { Bookmark } from "../bookmarks/types";
import type { WorkspaceSettings } from "../settings/workspaceSettings";

export interface MetadataPathMigrator<T> {
  id: string;

  migrate: (metadata: T, oldPath: string, newPath: string) => T;

  canHandle: (metadata: unknown) => metadata is T;
}

const editorLayoutMigrator: MetadataPathMigrator<EditorLayoutState> = {
  id: "editor-layout",

  canHandle: (metadata): metadata is EditorLayoutState => {
    return (
      typeof metadata === "object" &&
      metadata !== null &&
      "groups" in metadata &&
      typeof (metadata as EditorLayoutState).groups === "object" &&
      (metadata as EditorLayoutState).groups !== null
    );
  },

  migrate: (layout, oldPath, newPath) => {
    const migrateGroup = (group: EditorGroupState): EditorGroupState => ({
      ...group,
      tabPaths: group.tabPaths.map((path) =>
        path === oldPath ? newPath : path,
      ),
      pinnedPaths: group.pinnedPaths.map((path) =>
        path === oldPath ? newPath : path,
      ),
      activePath: group.activePath === oldPath ? newPath : group.activePath,
    });

    return {
      ...layout,
      groups: {
        ...layout.groups,
        primary: migrateGroup(layout.groups.primary),
        ...(layout.groups.secondary
          ? { secondary: migrateGroup(layout.groups.secondary) }
          : {}),
      },
    };
  },
};

const bookmarksMigrator: MetadataPathMigrator<Bookmark[]> = {
  id: "bookmarks",

  canHandle: (metadata): metadata is Bookmark[] => {
    return (
      Array.isArray(metadata) &&
      metadata.every(
        (item) =>
          typeof item === "object" &&
          item !== null &&
          "id" in item &&
          "kind" in item &&
          "label" in item,
      )
    );
  },

  migrate: (bookmarks, oldPath, newPath) => {
    return bookmarks.map((bookmark) => {
      if (bookmark.kind === "file" && bookmark.path === oldPath) {
        return { ...bookmark, path: newPath };
      }
      return bookmark;
    });
  },
};

const workspaceSettingsMigrator: MetadataPathMigrator<WorkspaceSettings> = {
  id: "workspace-settings",

  canHandle: (metadata): metadata is WorkspaceSettings => {
    return (
      typeof metadata === "object" &&
      metadata !== null &&
      "version" in metadata &&
      "sortOrder" in metadata &&
      "fontSize" in metadata &&
      "defaultViewMode" in metadata
    );
  },

  migrate: (settings, oldPath, newPath) => {
    const migratedOpenPaths = settings.lastOpenPaths.map((path) =>
      path === oldPath ? newPath : path,
    );

    const migratedActivePath =
      settings.lastActivePath === oldPath ? newPath : settings.lastActivePath;

    const migratedEditorLayout = settings.editorLayout
      ? editorLayoutMigrator.migrate(settings.editorLayout, oldPath, newPath)
      : undefined;

    return {
      ...settings,
      lastOpenPaths: migratedOpenPaths,
      lastActivePath: migratedActivePath,
      editorLayout: migratedEditorLayout,
    };
  },
};

const migratorRegistry = [
  editorLayoutMigrator,
  bookmarksMigrator,
  workspaceSettingsMigrator,
] as const;

export function findMigrator<T>(
  metadata: T,
): MetadataPathMigrator<T> | undefined {
  for (const migrator of migratorRegistry) {
    if (migrator.canHandle(metadata)) {
      return migrator as unknown as MetadataPathMigrator<T>;
    }
  }
  return undefined;
}

export function migrateMetadata(
  metadata: unknown,
  oldPath: string,
  newPath: string,
): unknown {
  const migrator = findMigrator(metadata);
  if (migrator) {
    return migrator.migrate(metadata, oldPath, newPath);
  }

  if (Array.isArray(metadata)) {
    return metadata.map((item) => migrateMetadata(item, oldPath, newPath));
  }

  return metadata;
}

export function migrateMetadataCollection(
  collection: Record<string, unknown>,
  oldPath: string,
  newPath: string,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(collection)) {
    result[key] = migrateMetadata(value, oldPath, newPath);
  }

  return result;
}

export interface MetadataMigrationPlan {
  editorLayout: EditorLayoutState;
  bookmarks: Bookmark[];
  workspaceSettings: WorkspaceSettings;
}

export function createMetadataMigrationPlan(
  currentLayout: EditorLayoutState,
  currentBookmarks: Bookmark[],
  currentSettings: WorkspaceSettings,
  oldPath: string,
  newPath: string,
): MetadataMigrationPlan {
  return {
    editorLayout: editorLayoutMigrator.migrate(currentLayout, oldPath, newPath),
    bookmarks: bookmarksMigrator.migrate(currentBookmarks, oldPath, newPath),
    workspaceSettings: workspaceSettingsMigrator.migrate(
      currentSettings,
      oldPath,
      newPath,
    ),
  };
}

export { editorLayoutMigrator, bookmarksMigrator, workspaceSettingsMigrator };
