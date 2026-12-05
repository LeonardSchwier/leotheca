import { isLanguagePreference, type LanguagePreference } from "../i18n";
import {
  anyCorrupt,
  decodeBoolean,
  decodeEnum,
  decodeNullableString,
  decodeNumberInRange,
  decodeString,
} from "./decode";
import {
  getAppConfigFilePath,
  readTextFile,
  writeTextFile,
} from "../workspace/tauriBridge";

const NEWEST_READABLE_VERSION = 2;

export type ThemePreference = "system" | "light" | "dark";
const THEME_PREFERENCES: readonly ThemePreference[] = [
  "system",
  "light",
  "dark",
];

export type WorkspaceIcon =
  | "folder"
  | "book"
  | "journal"
  | "briefcase"
  | "school"
  | "code"
  | "home"
  | "archive";

export const WORKSPACE_ICONS: readonly WorkspaceIcon[] = [
  "folder",
  "book",
  "journal",
  "briefcase",
  "school",
  "code",
  "home",
  "archive",
];

export interface WorkspaceProfile {
  id: string;
  name: string;
  icon: WorkspaceIcon | string;
  path: string;
  token?: string;
  lastOpenedAt: number;
}

export interface GlobalConfigV2 {
  version: 2;
  theme: ThemePreference;
  language: LanguagePreference;
  activeWorkspaceId: string | null;
  workspaceProfiles: WorkspaceProfile[];

  lastWorkspacePath: string | null;
  workspaceToken?: string;

  externalFileOpenEnabled: boolean;
}

const DEFAULT_GLOBAL_CONFIG: GlobalConfigV2 = {
  version: 2,
  theme: "system",
  language: "system",
  activeWorkspaceId: null,
  workspaceProfiles: [],
  lastWorkspacePath: null,
  externalFileOpenEnabled: true,
};

const MODELED_KEY_FLAGS: Record<keyof GlobalConfigV2, true> = {
  version: true,
  theme: true,
  language: true,
  activeWorkspaceId: true,
  workspaceProfiles: true,
  lastWorkspacePath: true,
  workspaceToken: true,
  externalFileOpenEnabled: true,
};
const MODELED_KEYS: ReadonlySet<string> = new Set(
  Object.keys(MODELED_KEY_FLAGS),
);

export interface PreservedGlobalConfig {
  fields: Record<string, unknown>;
  language?: string;
}

function emptyPreserved(): PreservedGlobalConfig {
  return { fields: {} };
}

function collectPreserved(
  record: Record<string, unknown>,
): PreservedGlobalConfig {
  const fields = Object.fromEntries(
    Object.entries(record).filter(([key]) => !MODELED_KEYS.has(key)),
  );
  const language = record.language;
  return typeof language === "string" && !isLanguagePreference(language)
    ? { fields, language }
    : { fields };
}

function decodeLanguage(raw: unknown): {
  value: LanguagePreference;
  corrupt: boolean;
} {
  if (raw === undefined) return { value: "system", corrupt: false };
  if (typeof raw !== "string") return { value: "system", corrupt: true };
  return { value: isLanguagePreference(raw) ? raw : "system", corrupt: false };
}

async function globalConfigPath(): Promise<string> {
  return getAppConfigFilePath("config.json");
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decodeWorkspaceProfile(raw: unknown): WorkspaceProfile | null {
  if (!isPlainObject(raw)) return null;
  const id = decodeString(raw.id, "");
  const path = decodeString(raw.path, "");
  const name = decodeString(raw.name, "");
  const icon = decodeString(raw.icon, "folder");
  const lastOpenedAt = decodeNumberInRange(
    raw.lastOpenedAt,
    0,
    Number.MAX_SAFE_INTEGER,
    0,
  );
  const tokenCorrupt = raw.token !== undefined && typeof raw.token !== "string";
  if (id.corrupt || id.value === "") return null;
  if (path.corrupt || path.value === "") return null;
  if (name.corrupt || name.value === "") return null;
  if (lastOpenedAt.corrupt) return null;
  if (tokenCorrupt) return null;

  return {
    ...raw,
    id: id.value,
    name: name.value,
    icon: icon.value,
    path: path.value,
    token: raw.token as string | undefined,
    lastOpenedAt: lastOpenedAt.value,
  } as WorkspaceProfile;
}

function decodeWorkspaceProfiles(raw: unknown): {
  value: WorkspaceProfile[];
  corrupt: boolean;
} {
  if (raw === undefined) return { value: [], corrupt: false };
  if (!Array.isArray(raw)) return { value: [], corrupt: true };
  const decoded = raw.map(decodeWorkspaceProfile);
  const kept = decoded.filter((p): p is WorkspaceProfile => p !== null);
  return { value: kept, corrupt: kept.length !== decoded.length };
}

export function decodeGlobalConfig(raw: string): {
  config: GlobalConfigV2;
  corrupt: boolean;
  preserved: PreservedGlobalConfig;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      config: DEFAULT_GLOBAL_CONFIG,
      corrupt: true,
      preserved: emptyPreserved(),
    };
  }
  if (!isPlainObject(parsed)) {
    return {
      config: DEFAULT_GLOBAL_CONFIG,
      corrupt: true,
      preserved: emptyPreserved(),
    };
  }
  const record = parsed;
  if (
    typeof record.version === "number" &&
    record.version > NEWEST_READABLE_VERSION
  ) {
    return {
      config: DEFAULT_GLOBAL_CONFIG,
      corrupt: true,
      preserved: collectPreserved(record),
    };
  }

  const lastWorkspacePath = decodeNullableString(
    record.lastWorkspacePath,
    null,
  );
  const theme = decodeEnum(
    record.theme,
    THEME_PREFERENCES,
    DEFAULT_GLOBAL_CONFIG.theme,
  );
  const language = decodeLanguage(record.language);
  const workspaceTokenCorrupt =
    record.workspaceToken !== undefined &&
    typeof record.workspaceToken !== "string";
  const hasV2Catalog =
    record.version === 2 && Array.isArray(record.workspaceProfiles);
  const profiles = decodeWorkspaceProfiles(record.workspaceProfiles);
  const activeWorkspaceId = decodeNullableString(
    record.activeWorkspaceId,
    null,
  );
  const externalFileOpenEnabled = decodeBoolean(
    record.externalFileOpenEnabled,
    DEFAULT_GLOBAL_CONFIG.externalFileOpenEnabled,
  );

  let workspaceProfiles = profiles.value;
  let resolvedActiveWorkspaceId = activeWorkspaceId.value;

  if (!hasV2Catalog && lastWorkspacePath.value) {
    const isAndroidSyntheticRoot = lastWorkspacePath.value === "/workspace";
    const basename = isAndroidSyntheticRoot
      ? undefined
      : lastWorkspacePath.value.split("/").filter(Boolean).pop();
    const name = basename ?? "Workspace";
    const migratedId = crypto.randomUUID();
    workspaceProfiles = [
      {
        id: migratedId,
        name,
        icon: "folder",
        path: lastWorkspacePath.value,
        token:
          typeof record.workspaceToken === "string"
            ? record.workspaceToken
            : undefined,
        lastOpenedAt: Date.now(),
      },
    ];
    resolvedActiveWorkspaceId = migratedId;
  }

  const config: GlobalConfigV2 = {
    ...record,
    version: 2,
    theme: theme.value,
    language: language.value,
    activeWorkspaceId: resolvedActiveWorkspaceId,
    workspaceProfiles,
    lastWorkspacePath: lastWorkspacePath.value,
    externalFileOpenEnabled: externalFileOpenEnabled.value,
    ...(workspaceTokenCorrupt ? { workspaceToken: undefined } : {}),
  } as GlobalConfigV2;

  return {
    config,
    preserved: collectPreserved(record),
    corrupt:
      anyCorrupt(
        lastWorkspacePath,
        theme,
        language,
        activeWorkspaceId,
        externalFileOpenEnabled,
      ) ||
      workspaceTokenCorrupt ||
      profiles.corrupt,
  };
}

export type GlobalConfigFile = Omit<GlobalConfigV2, "language"> & {
  language: string;
};

export interface GlobalConfigLoadResult {
  config: GlobalConfigV2;
  corrupt: boolean;
  preserved: PreservedGlobalConfig;
}

const MISSING_FILE_TEXT: readonly RegExp[] = [
  /\(os error (?:2|3)\)/,
  /no such file or directory/i,
  /cannot find the (?:file|path)/i,
  /does not exist/i,
  /^".+" was not found\.$/,
];

function rejectionText(error: unknown): string | null {
  if (typeof error === "string") return error;
  if (typeof error === "object" && error !== null) {
    const { message } = error as { message?: unknown };
    return typeof message === "string" ? message : null;
  }
  return null;
}

export function isMissingFileError(error: unknown): boolean {
  try {
    if (
      typeof error === "object" &&
      error !== null &&
      (error as { code?: unknown }).code === "ENOENT"
    ) {
      return true;
    }
    const text = rejectionText(error);
    return (
      text !== null && MISSING_FILE_TEXT.some((pattern) => pattern.test(text))
    );
  } catch {
    return false;
  }
}

export async function loadGlobalConfig(): Promise<GlobalConfigLoadResult> {
  let raw: string;
  try {
    raw = await readTextFile(await globalConfigPath());
  } catch (error) {
    return {
      config: DEFAULT_GLOBAL_CONFIG,
      corrupt: !isMissingFileError(error),
      preserved: emptyPreserved(),
    };
  }
  return decodeGlobalConfig(raw);
}

export async function saveGlobalConfig(
  config: GlobalConfigFile,
): Promise<void> {
  await writeTextFile(
    await globalConfigPath(),
    JSON.stringify(config, null, 2),
  );
}
