import { resolvePathWithinWorkspace } from "../workspace/paths";

const URL_SCHEME = /^([a-z][a-z0-9+.-]*):/i;
const EXTERNAL_SCHEMES = new Set(["http", "https", "mailto"]);

export type PreviewLink =
  | { kind: "in-page" }
  | { kind: "external"; url: string }
  | { kind: "note"; path: string; headingKey?: string; blockId?: string }
  | { kind: "blocked" };

function decodeUrlPart(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

export function classifyPreviewLink(
  href: string,
  noteDir: string | null,
  workspaceRoot: string | null,
): PreviewLink {
  const target = href.trim();
  if (target.startsWith("#")) return { kind: "in-page" };
  if (target.startsWith("//")) {
    return { kind: "external", url: `https:${target}` };
  }
  const scheme = URL_SCHEME.exec(target)?.[1].toLowerCase();
  if (scheme) {
    return EXTERNAL_SCHEMES.has(scheme)
      ? { kind: "external", url: target }
      : { kind: "blocked" };
  }
  if (!noteDir || !workspaceRoot) return { kind: "blocked" };

  const hashAt = target.indexOf("#");
  const beforeHash = hashAt === -1 ? target : target.slice(0, hashAt);
  const fragment =
    hashAt === -1 ? "" : decodeUrlPart(target.slice(hashAt + 1)).trim();
  const relativePath = decodeUrlPart(beforeHash.split("?")[0]);
  const path = resolvePathWithinWorkspace(workspaceRoot, noteDir, relativePath);
  if (!path) return { kind: "blocked" };
  if (fragment.startsWith("^")) {
    return { kind: "note", path, blockId: fragment.slice(1) };
  }
  return { kind: "note", path, headingKey: fragment || undefined };
}
