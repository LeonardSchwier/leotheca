import { batch, effect, signal } from "@preact/signals";
import {
  drainWorkspaceOperations,
  getAppVersion,
  isNativePlatform,
  listDir,
  pickWorkspaceFolder,
  readTextFile,
  restoreWorkspaceAccess,
  setStatusBarAppearance,
} from "../workspace/tauriBridge";
import {
  activeLocale,
  languagePreference,
  type LanguagePreference,
} from "../i18n";
import {
  loadGlobalConfig,
  saveGlobalConfig,
  type GlobalConfigFile,
  type PreservedGlobalConfig,
  type ThemePreference,
  type WorkspaceIcon,
  type WorkspaceProfile,
} from "./globalConfig";
import {
  defaultProfileName,
  findProfileByLocator,
  isKnownWorkspaceIcon,
  normalizeProfileName,
  sortWorkspaceProfiles,
} from "./workspaceProfiles";
import {
  activeTabPath,
  closeAllTabs,
  editorLayout,
  focusTab,
  openOrFocusTab,
  openTabs,
  restoreEditorLayout,
} from "../workspace/store";
import { classifyWorkspaceResource } from "../workspace/types";
import { workspaceSaves } from "../workspace/workspaceSaves";
import { workspaceTransitions } from "../workspace/workspaceTransition";
import {
  classifyTransitionErrorKind,
  recoveryActionsFor,
  type WorkspaceTransitionErrorKind,
  type WorkspaceTransitionRecoveryAction,
} from "../workspace/workspaceTransitionRecovery";
import {
  DEFAULT_WORKSPACE_SETTINGS,
  loadWorkspaceSettings,
  saveWorkspaceSettings,
  type ReadingFont,
  type ViewMode,
  type WorkspaceSettings,
} from "./workspaceSettings";
import { applyCustomCss, removeCustomCss } from "./customCss";

export const workspacePath = signal<string | null>(null);
export const workspaceSession = signal(0);
const workspaceToken = signal<string | undefined>(undefined);
export const workspaceProfiles = signal<WorkspaceProfile[]>([]);
export const activeWorkspaceId = signal<string | null>(null);
export const workspaceSettings = signal<WorkspaceSettings>(
  DEFAULT_WORKSPACE_SETTINGS,
);
export const settingsLoaded = signal(false);

export function waitForSettingsLoaded(): Promise<void> {
  if (settingsLoaded.value) return Promise.resolve();
  return new Promise((resolve) => {
    const dispose = effect(() => {
      if (settingsLoaded.value) {
        dispose();
        resolve();
      }
    });
  });
}
export const workspaceSettingsSaveError = signal<string | null>(null);
export const workspaceSettingsSaving = signal(false);
export const workspaceSelectionError = signal<string | null>(null);
export const workspaceSettingsCorrupted = signal(false);
export const globalConfigCorrupted = signal(false);
export const settingsPanelOpen = signal(false);
export const appVersion = signal("");
export const theme = signal<ThemePreference>("system");
export const externalFileOpenEnabled = signal(true);
export const viewMode = signal<ViewMode>(
  DEFAULT_WORKSPACE_SETTINGS.defaultViewMode,
);

export interface WorkspaceTransitionRecoveryInfo {
  targetProfileId: string;
  targetProfileName: string;
  kind: WorkspaceTransitionErrorKind;
  message: string;
  actions: WorkspaceTransitionRecoveryAction[];
  retry: () => Promise<unknown>;
  discard?: () => Promise<unknown>;
  relink?: () => Promise<unknown>;
  openAnother?: () => Promise<unknown>;
  forget?: () => Promise<unknown>;
}

export const workspaceTransitionRecovery =
  signal<WorkspaceTransitionRecoveryInfo | null>(null);

effect(() => {
  const transition = workspaceTransitions.state.value;
  if (transition.status !== "error" || transition.targetProfileId === null) {
    workspaceTransitionRecovery.value = null;
    return;
  }
  const targetProfileId = transition.targetProfileId;
  const profile = workspaceProfiles.value.find((p) => p.id === targetProfileId);
  if (!profile) {
    workspaceTransitionRecovery.value = null;
    return;
  }
  const kind = classifyTransitionErrorKind(
    transition.phase,
    isNativePlatform(),
  );
  const actions = recoveryActionsFor(kind);
  const has = (id: WorkspaceTransitionRecoveryAction["id"]) =>
    actions.some((action) => action.id === id);
  workspaceTransitionRecovery.value = {
    targetProfileId,
    targetProfileName: profile.name,
    kind,
    message: transition.message,
    actions,
    retry: () => activateWorkspaceProfile(targetProfileId),
    discard: has("discard")
      ? () =>
          setWorkspacePath(profile.path, profile.token, profile, {
            discardUnsaved: true,
          })
      : undefined,
    relink:
      has("relink") || has("grant-access")
        ? () => relinkWorkspaceProfile(targetProfileId)
        : undefined,
    openAnother: has("open-another")
      ? () => addWorkspaceFromPicker()
      : undefined,
    forget: has("forget")
      ? () => forgetWorkspaceProfile(targetProfileId)
      : undefined,
  };
});

if (typeof document !== "undefined") {
  effect(() => {
    document.documentElement.style.setProperty(
      "--content-font-size",
      `${workspaceSettings.value.fontSize}px`,
    );
  });
}

if (typeof document !== "undefined") {
  effect(() => {
    document.documentElement.style.setProperty(
      "--ui-zoom",
      `${workspaceSettings.value.uiZoom / 100}`,
    );
  });
}

const READING_FONT_VARS: Record<ReadingFont, string> = {
  sans: "var(--font-reading-sans)",
  serif: "var(--font-reading-serif)",
  mono: "var(--font-reading-mono)",
};
if (typeof document !== "undefined") {
  effect(() => {
    document.documentElement.style.setProperty(
      "--font-reading",
      READING_FONT_VARS[workspaceSettings.value.readingFont],
    );
  });
}

let isRestoringTabs = false;
let lastPersistedTabsKey = "";

export async function restoreLastOpenTabs(
  isCurrent: () => boolean = () => true,
): Promise<void> {
  const {
    lastOpenPaths,
    lastActivePath,
    editorLayout: persistedLayout,
  } = workspaceSettings.value;
  isRestoringTabs = true;
  try {
    for (const path of lastOpenPaths) {
      if (!isCurrent()) return;
      const name = path.split("/").pop() ?? path;
      const kind = classifyWorkspaceResource(path);
      try {
        const content = kind === "image" ? "" : await readTextFile(path);
        if (!isCurrent()) return;
        openOrFocusTab(path, name, content, kind);
      } catch {
        if (!isCurrent()) return;
      }
    }
    if (!isCurrent()) return;
    const restoredPaths = new Set(openTabs.value.map((tab) => tab.path));
    const restoredActivePath =
      lastActivePath && restoredPaths.has(lastActivePath)
        ? lastActivePath
        : (openTabs.value.at(-1)?.path ?? null);
    if (restoredActivePath) focusTab(restoredActivePath);
    if (persistedLayout) {
      restoreEditorLayout({
        pinnedPaths: persistedLayout.groups.primary.pinnedPaths,
        viewMode: persistedLayout.groups.primary.viewMode,
      });
    }
    lastPersistedTabsKey = JSON.stringify([
      openTabs.value.map((tab) => tab.path),
      activeTabPath.value,
      editorLayout.value.groups.primary.pinnedPaths,
      editorLayout.value.groups.primary.viewMode,
    ]);
  } finally {
    isRestoringTabs = false;
  }
}

effect(() => {
  if (!workspacePath.value || !settingsLoaded.value) return;
  const paths = openTabs.value.map((t) => t.path);
  const pinnedPaths = editorLayout.value.groups.primary.pinnedPaths;
  const groupViewMode = editorLayout.value.groups.primary.viewMode;
  const key = JSON.stringify([
    paths,
    activeTabPath.value,
    pinnedPaths,
    groupViewMode,
  ]);
  if (isRestoringTabs || key === lastPersistedTabsKey) return;
  lastPersistedTabsKey = key;
  void updateWorkspaceSettings({
    lastOpenPaths: paths,
    lastActivePath: activeTabPath.value,
    editorLayout: editorLayout.value,
  });
});

function resolvesToDarkBackground(pref: ThemePreference): boolean {
  if (pref === "dark") return true;
  if (pref === "light") return false;
  if (typeof window !== "undefined") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  return false;
}

if (typeof document !== "undefined") {
  effect(() => {
    const root = document.documentElement;
    if (theme.value === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme.value);
    void setStatusBarAppearance(resolvesToDarkBackground(theme.value));
  });
}

if (typeof document !== "undefined") {
  effect(() => {
    document.documentElement.lang = activeLocale.value;
  });
}

if (typeof window !== "undefined") {
  window
    .matchMedia("(prefers-color-scheme: dark)")
    .addEventListener("change", () => {
      if (theme.value === "system") {
        void setStatusBarAppearance(resolvesToDarkBackground("system"));
      }
    });
}

let globalConfigWriteTail: Promise<void> = Promise.resolve();
type GlobalConfigWriteFailureHandler = (error: unknown) => void;

let preservedGlobalConfig: PreservedGlobalConfig = { fields: {} };

function readCurrentGlobalConfig(): GlobalConfigFile {
  const active = activeWorkspaceId.value
    ? workspaceProfiles.value.find((p) => p.id === activeWorkspaceId.value)
    : undefined;
  return {
    version: 2,
    ...preservedGlobalConfig.fields,
    theme: theme.value,
    language: preservedGlobalConfig.language ?? languagePreference.value,
    activeWorkspaceId: activeWorkspaceId.value,
    workspaceProfiles: workspaceProfiles.value,
    lastWorkspacePath: active?.path ?? null,
    workspaceToken: active?.token,
    externalFileOpenEnabled: externalFileOpenEnabled.value,
  };
}

function saveGlobalConfigOrdered(
  readConfig: () => GlobalConfigFile,
  onFailure?: GlobalConfigWriteFailureHandler,
): Promise<void> {
  const write = globalConfigWriteTail.then(async () => {
    try {
      await saveGlobalConfig(readConfig());
    } catch (error) {
      onFailure?.(error);
      throw error;
    }
  });
  globalConfigWriteTail = write.catch(() => {});
  return write;
}

function persistGlobalConfig(
  onFailure?: GlobalConfigWriteFailureHandler,
): Promise<void> {
  if (globalConfigCorrupted.value) return Promise.resolve();
  return saveGlobalConfigOrdered(readCurrentGlobalConfig, onFailure);
}

export async function repairGlobalConfigFile(): Promise<void> {
  if (!globalConfigCorrupted.value) return;
  await saveGlobalConfigOrdered(readCurrentGlobalConfig);
  globalConfigCorrupted.value = false;
}

function markProfileOpened(profile: WorkspaceProfile): void {
  const opened: WorkspaceProfile = { ...profile, lastOpenedAt: Date.now() };
  workspaceProfiles.value = sortWorkspaceProfiles([
    ...workspaceProfiles.value.filter((p) => p.id !== opened.id),
    opened,
  ]);
  activeWorkspaceId.value = opened.id;
}

export async function initSettings(): Promise<void> {
  appVersion.value = await getAppVersion();
  const {
    config: global,
    corrupt: globalCorrupt,
    preserved,
  } = await loadGlobalConfig();
  preservedGlobalConfig = preserved;
  globalConfigCorrupted.value = globalCorrupt;
  theme.value = global.theme;
  languagePreference.value = global.language;
  externalFileOpenEnabled.value = global.externalFileOpenEnabled;
  workspaceProfiles.value = sortWorkspaceProfiles(global.workspaceProfiles);
  activeWorkspaceId.value = global.activeWorkspaceId;
  const activeProfile = global.activeWorkspaceId
    ? global.workspaceProfiles.find((p) => p.id === global.activeWorkspaceId)
    : undefined;
  if (activeProfile) {
    try {
      await restoreWorkspaceAccess(activeProfile.path, activeProfile.token);
      const { settings: loadedWorkspaceSettings, corrupt } =
        await loadWorkspaceSettings(activeProfile.path);
      const {
        lastOpenPaths,
        lastActivePath,
        editorLayout: persistedLayout,
      } = loadedWorkspaceSettings;
      lastPersistedTabsKey = JSON.stringify([lastOpenPaths, lastActivePath]);
      isRestoringTabs = true;
      try {
        batch(() => {
          workspaceSettings.value = loadedWorkspaceSettings;
          workspaceSettingsCorrupted.value = corrupt;
          viewMode.value = loadedWorkspaceSettings.defaultViewMode;
          workspacePath.value = activeProfile.path;
          workspaceToken.value = activeProfile.token;
          workspaceSession.value++;
          markProfileOpened(activeProfile);
        });
        if (loadedWorkspaceSettings.customCssEnabled) {
          void applyCustomCss(
            activeProfile.path,
            loadedWorkspaceSettings.customCssPath,
          );
        }
        const active = lastActivePath ?? lastOpenPaths[0] ?? null;
        if (active) {
          const name = active.split("/").pop() ?? active;
          const kind = classifyWorkspaceResource(active);
          try {
            const content = kind === "image" ? "" : await readTextFile(active);
            openOrFocusTab(active, name, content, kind);
          } catch {}
        }
        const pinnedPaths = persistedLayout?.groups.primary.pinnedPaths ?? [];
        for (const path of pinnedPaths) {
          if (openTabs.value.some((tab) => tab.path === path)) continue;
          const name = path.split("/").pop() ?? path;
          const kind = classifyWorkspaceResource(path);
          try {
            const content = kind === "image" ? "" : await readTextFile(path);
            openOrFocusTab(path, name, content, kind);
          } catch {}
        }
        if (active && openTabs.value.some((tab) => tab.path === active))
          focusTab(active);
        if (persistedLayout) {
          restoreEditorLayout({
            pinnedPaths,
            viewMode: persistedLayout.groups.primary.viewMode,
          });
        }
        lastPersistedTabsKey = JSON.stringify([
          openTabs.value.map((t) => t.path),
          activeTabPath.value,
          editorLayout.value.groups.primary.pinnedPaths,
          editorLayout.value.groups.primary.viewMode,
        ]);
      } finally {
        isRestoringTabs = false;
      }
      await persistGlobalConfig();
    } catch {
      workspacePath.value = null;
    }
  }
  settingsLoaded.value = true;
}

async function tryRestoreWorkspaceAccess(
  path: string,
  token: string | undefined,
): Promise<boolean> {
  try {
    await restoreWorkspaceAccess(path, token);
    return true;
  } catch (error) {
    console.warn(error);
    return false;
  }
}

export async function setWorkspacePath(
  path: string,
  token?: string,
  profile?: WorkspaceProfile,
  options?: { discardUnsaved?: boolean },
): Promise<void> {
  settingsLoaded.value = true;
  workspaceSelectionError.value = null;
  const outgoingPath = workspacePath.value;
  const outgoingToken = workspaceToken.value;
  const outgoingSession = workspaceSession.value;
  const targetProfileId = profile?.id ?? null;
  const discard = options?.discardUnsaved ?? false;

  await workspaceTransitions.run(
    {
      prepareOutgoing: async () => {
        if (outgoingPath)
          await restoreWorkspaceAccess(outgoingPath, outgoingToken);
        await Promise.all([
          workspaceSaves.prepareForTransition(outgoingSession, { discard }),
          drainWorkspaceSettingsWrites(),
        ]);
        await drainWorkspaceOperations();

        lastPersistedTabsKey = JSON.stringify([
          [],
          null,
          [],
          editorLayout.value.groups.primary.viewMode,
        ]);
        closeAllTabs();
      },
      connectIncoming: async () => {
        await restoreWorkspaceAccess(path, token);
        await listDir(path, path);
      },
      loadIncoming: () => loadWorkspaceSettings(path),
      publishIncoming: ({ settings: loadedWorkspaceSettings, corrupt }) => {
        batch(() => {
          workspaceSettings.value = loadedWorkspaceSettings;
          workspaceSettingsCorrupted.value = corrupt;
          viewMode.value = loadedWorkspaceSettings.defaultViewMode;
          workspacePath.value = path;
          workspaceToken.value = token;
          workspaceSession.value++;
        });
      },
      publishFailure: async (error, phase, isCurrent) => {
        const message =
          error instanceof Error && error.message
            ? `Could not open that workspace: ${error.message}`
            : "Could not open that workspace. Choose the folder again or select another folder.";
        const regained =
          outgoingPath !== null &&
          (await tryRestoreWorkspaceAccess(outgoingPath, outgoingToken));
        if (!isCurrent()) return;
        if (outgoingPath && (regained || phase === "save")) {
          batch(() => {
            workspacePath.value = outgoingPath;
            workspaceToken.value = outgoingToken;
            workspaceSession.value++;
            workspaceSelectionError.value = message;
          });
          void (async () => {
            await restoreLastOpenTabs(isCurrent);
          })();
          return;
        }
        lastPersistedTabsKey = JSON.stringify([
          [],
          null,
          [],
          editorLayout.value.groups.primary.viewMode,
        ]);
        closeAllTabs();
        batch(() => {
          workspaceSettings.value = DEFAULT_WORKSPACE_SETTINGS;
          workspaceSettingsCorrupted.value = false;
          viewMode.value = DEFAULT_WORKSPACE_SETTINGS.defaultViewMode;
          workspacePath.value = null;
          workspaceToken.value = undefined;
          workspaceSession.value++;
          workspaceSelectionError.value = message;
        });
      },
      afterPublish: async (isCurrent) => {
        if (profile) markProfileOpened(profile);
        await persistGlobalConfig();
        if (!isCurrent()) return;
        await restoreLastOpenTabs(isCurrent);
      },
    },
    targetProfileId,
  );
}

export async function setTheme(next: ThemePreference): Promise<void> {
  theme.value = next;
  await persistGlobalConfig();
}

export async function setLanguage(next: LanguagePreference): Promise<void> {
  preservedGlobalConfig = { fields: preservedGlobalConfig.fields };
  languagePreference.value = next;
  await persistGlobalConfig();
}

export async function setExternalFileOpenEnabled(next: boolean): Promise<void> {
  externalFileOpenEnabled.value = next;
  await persistGlobalConfig();
}

export async function activateWorkspaceProfile(id: string): Promise<void> {
  if (id === activeWorkspaceId.value && workspacePath.value !== null) return;
  const profile = workspaceProfiles.value.find((p) => p.id === id);
  if (!profile) return;
  await setWorkspacePath(profile.path, profile.token, profile);
}

async function addOrActivateWorkspaceFolder(folder: {
  path: string;
  token?: string;
  name?: string;
}): Promise<void> {
  const existing = findProfileByLocator(
    workspaceProfiles.value,
    folder.path,
    folder.token,
  );
  if (existing) {
    await activateWorkspaceProfile(existing.id);
    return;
  }
  const candidate: WorkspaceProfile = {
    id: crypto.randomUUID(),
    name: defaultProfileName(folder.path, folder.name),
    icon: "folder",
    path: folder.path,
    token: folder.token,
    lastOpenedAt: 0,
  };
  await setWorkspacePath(candidate.path, candidate.token, candidate);
}

export async function addWorkspaceFromPicker(): Promise<void> {
  const folder = await pickWorkspaceFolder();
  if (!folder) return;
  await addOrActivateWorkspaceFolder(folder);
}

export async function addWorkspaceFromPath(path: string): Promise<void> {
  await addOrActivateWorkspaceFolder({ path });
}

export async function renameWorkspaceProfile(
  id: string,
  rawName: string,
): Promise<boolean> {
  const name = normalizeProfileName(rawName);
  if (!name) return false;
  const index = workspaceProfiles.value.findIndex(
    (profile) => profile.id === id,
  );
  if (index < 0) return false;
  const current = workspaceProfiles.value[index];
  if (current.name === name) return true;
  const next = [...workspaceProfiles.value];
  next[index] = { ...current, name };
  workspaceProfiles.value = sortWorkspaceProfiles(next);
  await persistGlobalConfig(() => {
    const latest = workspaceProfiles.value.find((profile) => profile.id === id);
    if (latest?.name !== name) return;
    workspaceProfiles.value = sortWorkspaceProfiles([
      ...workspaceProfiles.value.filter((profile) => profile.id !== id),
      { ...latest, name: current.name },
    ]);
  });
  return true;
}

export async function setWorkspaceProfileIcon(
  id: string,
  icon: WorkspaceIcon,
): Promise<boolean> {
  if (!isKnownWorkspaceIcon(icon)) return false;
  const index = workspaceProfiles.value.findIndex(
    (profile) => profile.id === id,
  );
  if (index < 0) return false;
  const current = workspaceProfiles.value[index];
  if (current.icon === icon) return true;
  const next = [...workspaceProfiles.value];
  next[index] = { ...current, icon };
  workspaceProfiles.value = sortWorkspaceProfiles(next);
  await persistGlobalConfig(() => {
    const latest = workspaceProfiles.value.find((profile) => profile.id === id);
    if (latest?.icon !== icon) return;
    workspaceProfiles.value = sortWorkspaceProfiles([
      ...workspaceProfiles.value.filter((profile) => profile.id !== id),
      { ...latest, icon: current.icon },
    ]);
  });
  return true;
}

export class WorkspaceForgetUnsavedWorkError extends Error {
  constructor() {
    super("This workspace has changes that have not been saved yet.");
    this.name = "WorkspaceForgetUnsavedWorkError";
  }
}

export async function forgetWorkspaceProfile(
  id: string,
  options?: { discardUnsaved?: boolean },
): Promise<void> {
  if (id !== activeWorkspaceId.value) {
    const removed = workspaceProfiles.value.find(
      (profile) => profile.id === id,
    );
    if (!removed) return;
    workspaceProfiles.value = workspaceProfiles.value.filter(
      (profile) => profile.id !== id,
    );
    await persistGlobalConfig(() => {
      if (workspaceProfiles.value.some((profile) => profile.id === id)) return;
      workspaceProfiles.value = sortWorkspaceProfiles([
        ...workspaceProfiles.value,
        removed,
      ]);
    });
    return;
  }

  if (
    !options?.discardUnsaved &&
    workspaceSaves.hasUnsavedWork(workspaceSession.value)
  ) {
    throw new WorkspaceForgetUnsavedWorkError();
  }

  await workspaceTransitions.run({
    prepareOutgoing: async () => {
      const outgoingSession = workspaceSession.value;
      await Promise.all([
        workspaceSaves.prepareForTransition(outgoingSession),
        drainWorkspaceSettingsWrites(),
      ]);
      await drainWorkspaceOperations();
      lastPersistedTabsKey = JSON.stringify([
        [],
        null,
        [],
        editorLayout.value.groups.primary.viewMode,
      ]);
      closeAllTabs();
    },
    connectIncoming: async () => {},
    loadIncoming: async () => undefined,
    publishIncoming: () => {
      batch(() => {
        workspaceSettings.value = DEFAULT_WORKSPACE_SETTINGS;
        workspaceSettingsCorrupted.value = false;
        viewMode.value = DEFAULT_WORKSPACE_SETTINGS.defaultViewMode;
        workspacePath.value = null;
        workspaceToken.value = undefined;
        workspaceSession.value++;
        activeWorkspaceId.value = null;
        workspaceProfiles.value = workspaceProfiles.value.filter(
          (profile) => profile.id !== id,
        );
      });
    },
    afterPublish: async () => {
      await persistGlobalConfig();
    },
  });
}

export class WorkspaceRelinkConflictError extends Error {
  constructor(public readonly conflictingProfileName: string) {
    super(
      `This folder is already used by workspace "${conflictingProfileName}".`,
    );
    this.name = "WorkspaceRelinkConflictError";
  }
}

export async function relinkWorkspaceProfile(id: string): Promise<boolean> {
  if (!workspaceProfiles.value.some((profile) => profile.id === id))
    return false;
  const folder = await pickWorkspaceFolder();
  if (!folder) return false;

  const conflict = findProfileByLocator(
    workspaceProfiles.value,
    folder.path,
    folder.token,
  );
  if (conflict && conflict.id !== id) {
    throw new WorkspaceRelinkConflictError(conflict.name);
  }

  const current = workspaceProfiles.value.find((profile) => profile.id === id);
  if (!current) return false;

  if (id === activeWorkspaceId.value) {
    await setWorkspacePath(folder.path, folder.token, {
      ...current,
      path: folder.path,
      token: folder.token,
    });
    return true;
  }

  if (!isNativePlatform()) {
    await listDir(folder.path, folder.path);
    await loadWorkspaceSettings(folder.path);
  }

  const relinked: WorkspaceProfile = {
    ...current,
    path: folder.path,
    token: folder.token,
  };
  workspaceProfiles.value = sortWorkspaceProfiles([
    ...workspaceProfiles.value.filter((profile) => profile.id !== id),
    relinked,
  ]);
  await persistGlobalConfig(() => {
    const latest = workspaceProfiles.value.find((profile) => profile.id === id);
    if (latest?.path !== relinked.path || latest.token !== relinked.token)
      return;
    workspaceProfiles.value = sortWorkspaceProfiles([
      ...workspaceProfiles.value.filter((profile) => profile.id !== id),
      { ...latest, path: current.path, token: current.token },
    ]);
  });
  return true;
}

interface PendingWorkspaceSettingsWrite {
  path: string;
  settings: WorkspaceSettings;
  resolvers: Array<{ resolve: () => void; reject: (error: unknown) => void }>;
}

let pendingWorkspaceSettingsWrite: PendingWorkspaceSettingsWrite | null = null;
let workspaceSettingsWriteInFlight = false;
const workspaceSettingsDrainWaiters = new Set<() => void>();

function resolveWorkspaceSettingsDrainWaiters(): void {
  if (workspaceSettingsWriteInFlight || pendingWorkspaceSettingsWrite) return;
  workspaceSettingsSaving.value = false;
  for (const resolve of workspaceSettingsDrainWaiters) resolve();
  workspaceSettingsDrainWaiters.clear();
}

function drainWorkspaceSettingsWrites(): Promise<void> {
  if (!workspaceSettingsWriteInFlight && !pendingWorkspaceSettingsWrite)
    return Promise.resolve();
  return new Promise((resolve) => workspaceSettingsDrainWaiters.add(resolve));
}

function flushWorkspaceSettingsWrites(): void {
  if (workspaceSettingsWriteInFlight || !pendingWorkspaceSettingsWrite) {
    resolveWorkspaceSettingsDrainWaiters();
    return;
  }
  const pending = pendingWorkspaceSettingsWrite;
  pendingWorkspaceSettingsWrite = null;
  workspaceSettingsWriteInFlight = true;
  void saveWorkspaceSettings(pending.path, pending.settings)
    .then(
      () => pending.resolvers.forEach(({ resolve }) => resolve()),
      (error) => pending.resolvers.forEach(({ reject }) => reject(error)),
    )
    .finally(() => {
      workspaceSettingsWriteInFlight = false;
      flushWorkspaceSettingsWrites();
      resolveWorkspaceSettingsDrainWaiters();
    });
}

function queueWorkspaceSettingsWrite(
  path: string,
  settings: WorkspaceSettings,
): Promise<void> {
  workspaceSettingsSaving.value = true;
  return new Promise((resolve, reject) => {
    if (pendingWorkspaceSettingsWrite?.path === path) {
      pendingWorkspaceSettingsWrite.settings = settings;
      pendingWorkspaceSettingsWrite.resolvers.push({ resolve, reject });
      return;
    }
    pendingWorkspaceSettingsWrite = {
      path,
      settings,
      resolvers: [{ resolve, reject }],
    };
    flushWorkspaceSettingsWrites();
  });
}

export async function updateWorkspaceSettings(
  patch: Partial<WorkspaceSettings>,
): Promise<void> {
  if (!workspacePath.value) return;
  const prev = workspaceSettings.value;
  workspaceSettings.value = { ...prev, ...patch };

  if (
    patch.customCssEnabled !== undefined ||
    patch.customCssPath !== undefined
  ) {
    const next = workspaceSettings.value;
    if (next.customCssEnabled) {
      void applyCustomCss(workspacePath.value, next.customCssPath);
    } else {
      removeCustomCss();
    }
  }

  if (workspaceSettingsCorrupted.value) return;
  const path = workspacePath.value;
  try {
    await queueWorkspaceSettingsWrite(path, workspaceSettings.value);
    workspaceSettingsSaveError.value = null;
  } catch (error) {
    workspaceSettingsSaveError.value =
      "Could not save workspace settings. Retry to keep your latest changes.";
    throw error;
  }
}

export async function retryWorkspaceSettingsSave(): Promise<void> {
  if (!workspacePath.value || !workspaceSettingsSaveError.value) return;
  await updateWorkspaceSettings({});
}

export async function repairWorkspaceSettingsFile(): Promise<void> {
  if (!workspacePath.value || !workspaceSettingsCorrupted.value) return;
  workspaceSettingsCorrupted.value = false;
  await updateWorkspaceSettings({});
}
