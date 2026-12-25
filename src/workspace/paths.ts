function normalizeSegments(path: string): string[] {
  const segments: string[] = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (segments.length > 0) segments.pop();
      continue;
    }
    segments.push(part);
  }
  return segments;
}

interface AbsolutePathParts {
  prefix: string;
  segments: string[];
}

function splitAbsolutePath(path: string): AbsolutePathParts | null {
  const forward = path.replace(/\\/g, "/");
  const drive = /^([A-Za-z]:)\//.exec(forward);
  if (drive) {
    return {
      prefix: drive[1].toUpperCase(),
      segments: normalizeSegments(forward.slice(drive[0].length)),
    };
  }
  if (!forward.startsWith("/")) return null;
  return { prefix: "", segments: normalizeSegments(forward) };
}

function joinAbsolutePath(parts: AbsolutePathParts): string {
  const suffix = parts.segments.join("/");
  if (parts.prefix)
    return suffix ? `${parts.prefix}/${suffix}` : `${parts.prefix}/`;
  return suffix ? `/${suffix}` : "/";
}

function sameVolume(a: AbsolutePathParts, b: AbsolutePathParts): boolean {
  return a.prefix.toUpperCase() === b.prefix.toUpperCase();
}

function isAbsoluteTarget(target: string): boolean {
  const forward = target.replace(/\\/g, "/");
  return forward.startsWith("/") || /^[A-Za-z]:\//.test(forward);
}

function pathIsWithin(
  root: AbsolutePathParts,
  candidate: AbsolutePathParts,
): boolean {
  if (!sameVolume(root, candidate)) return false;
  if (candidate.segments.length < root.segments.length) return false;
  const caseInsensitive = root.prefix !== "";
  return root.segments.every((segment, index) => {
    const other = candidate.segments[index];
    return caseInsensitive
      ? segment.toLowerCase() === other.toLowerCase()
      : segment === other;
  });
}

export function dirname(path: string): string {
  const idx = path.lastIndexOf("/");
  return idx > 0 ? path.slice(0, idx) : path;
}

export function movedPath(
  path: string,
  oldPath: string,
  newPath: string,
): string | null {
  if (path === oldPath) return newPath;
  return path.startsWith(`${oldPath}/`)
    ? newPath + path.slice(oldPath.length)
    : null;
}

export function isPathWithinWorkspace(
  workspaceRoot: string,
  path: string,
): boolean {
  const root = splitAbsolutePath(workspaceRoot);
  const candidate = splitAbsolutePath(path);
  return root !== null && candidate !== null && pathIsWithin(root, candidate);
}

export function resolvePath(baseDir: string, target: string): string {
  if (target.startsWith("/")) return target;
  return "/" + normalizeSegments(`${baseDir}/${target}`).join("/");
}

export function resolvePathWithinWorkspace(
  workspaceRoot: string,
  baseDir: string,
  target: string,
): string | null {
  if (!target || isAbsoluteTarget(target)) return null;

  const root = splitAbsolutePath(workspaceRoot);
  const base = splitAbsolutePath(baseDir);
  if (!root || !base || !pathIsWithin(root, base)) return null;

  const targetSegments = target.replace(/\\/g, "/").split("/");
  const candidate: AbsolutePathParts = {
    prefix: base.prefix,
    segments: [...base.segments],
  };
  for (const part of targetSegments) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (candidate.segments.length > 0) candidate.segments.pop();
      continue;
    }
    candidate.segments.push(part);
  }

  return pathIsWithin(root, candidate) ? joinAbsolutePath(candidate) : null;
}

export function relativePathBetween(fromDir: string, toPath: string): string {
  const fromSegments = normalizeSegments(fromDir);
  const toSegments = normalizeSegments(toPath);

  let common = 0;
  while (
    common < fromSegments.length &&
    common < toSegments.length &&
    fromSegments[common] === toSegments[common]
  ) {
    common++;
  }

  const ups = fromSegments.length - common;
  const downs = toSegments.slice(common);
  const parts = [...Array<string>(ups).fill(".."), ...downs];
  return parts.length > 0 ? parts.join("/") : ".";
}
