import type { WorkspaceIcon, WorkspaceProfile } from "./globalConfig";
import { WORKSPACE_ICONS } from "./globalConfig";
import { fuzzyScore } from "../fuzzyMatch";

const MAX_PROFILE_NAME_LENGTH = 80;

export function normalizeProfileName(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === "" || /[\r\n]/.test(trimmed)) return null;
  const scalars = Array.from(trimmed);
  if (scalars.length > MAX_PROFILE_NAME_LENGTH) return null;
  return trimmed;
}

const ANDROID_SYNTHETIC_WORKSPACE_ROOT = "/workspace";

export function defaultProfileName(
  path: string,
  suggestedName?: string,
): string {
  const suggested = suggestedName ? normalizeProfileName(suggestedName) : null;
  if (suggested) return suggested;
  if (path !== ANDROID_SYNTHETIC_WORKSPACE_ROOT) {
    const basename = path.split("/").filter(Boolean).pop();
    const normalized = basename ? normalizeProfileName(basename) : null;
    if (normalized) return normalized;
  }
  return "Workspace";
}

export function isKnownWorkspaceIcon(icon: string): icon is WorkspaceIcon {
  return (WORKSPACE_ICONS as readonly string[]).includes(icon);
}

export function displayWorkspaceIcon(icon: string): WorkspaceIcon {
  return isKnownWorkspaceIcon(icon) ? icon : "folder";
}

export function workspaceLocatorKey(
  path: string,
  token: string | undefined,
): string {
  return token ? `token:${token}` : `path:${path}`;
}

export function findProfileByLocator(
  profiles: readonly WorkspaceProfile[],
  path: string,
  token: string | undefined,
): WorkspaceProfile | undefined {
  const key = workspaceLocatorKey(path, token);
  return profiles.find((p) => workspaceLocatorKey(p.path, p.token) === key);
}

export function sortWorkspaceProfiles(
  profiles: readonly WorkspaceProfile[],
): WorkspaceProfile[] {
  return [...profiles].sort((a, b) => {
    if (a.lastOpenedAt !== b.lastOpenedAt)
      return b.lastOpenedAt - a.lastOpenedAt;
    const nameCompare = a.name
      .toLocaleLowerCase()
      .localeCompare(b.name.toLocaleLowerCase());
    if (nameCompare !== 0) return nameCompare;
    return a.id.localeCompare(b.id);
  });
}

export function matchesWorkspaceSearch(
  profile: WorkspaceProfile,
  query: string,
): boolean {
  const q = query.trim().toLocaleLowerCase();
  if (q === "") return true;
  if (fuzzyScore(q, profile.name.toLocaleLowerCase()) >= 1) return true;
  if (profile.token) return false;
  const basename = profile.path.split("/").filter(Boolean).pop() ?? "";
  return (
    basename.toLocaleLowerCase().includes(q) ||
    profile.path.toLocaleLowerCase().includes(q)
  );
}
