import * as bridge from "./tauriBridge";

interface SaveEntry {
  revision: number;
  latestContent: string;
  inFlight: boolean;
  inFlightRevision: number | null;
  savedRevision: number;
  timer: ReturnType<typeof setTimeout> | null;
  lastError: string | null;
  waiters: Set<() => void>;
}

function sessionKey(session: string | number | null): string {
  return session === null ? "<null>" : String(session);
}

export function makeKey(session: string | number | null, path: string): string {
  return `${sessionKey(session)}::${path}`;
}

export interface SaveCoordinatorCallbacks {
  onSaveStart?: (path: string) => void;
  onSaved?: (path: string) => void;
  onError?: (path: string, error: string) => void;
}

export interface SaveCoordinator {
  change(session: string | number | null, path: string, content: string): void;
  flush(session: string | number | null, path: string): Promise<void>;
  flushAll(session: string | number | null): Promise<void>;
  discard(session: string | number | null, path: string): Promise<void>;
  waitForInflight(session: string | number | null, path: string): Promise<void>;
  prepareForTransition(
    session: string | number | null,
    options?: { discard?: boolean },
  ): Promise<void>;
  resetForSession(currentSession: string | number | null): void;
  retry(session: string | number | null, path: string): Promise<void>;
  holdPath(
    session: string | number | null,
    path: string,
  ): (renamedPath: string | null) => void;
  getError(session: string | number | null, path: string): string | null;
  hasUnsavedWork(session: string | number | null): boolean;
  unsavedPaths(session: string | number | null): string[];
  entryCount(): number;
  debugEntries(): Array<{
    key: string;
    entry: Omit<SaveEntry, "timer" | "waiters">;
  }>;
}

let activeCoordinator: SaveCoordinator | null = null;

export function getActiveSaveCoordinator(): SaveCoordinator | null {
  return activeCoordinator;
}

export async function prepareActiveSavesForTransition(
  session: string | number | null,
  options?: { discard?: boolean },
): Promise<void> {
  await activeCoordinator?.prepareForTransition(session, options);
}

export function hasActiveUnsavedWork(session: string | number | null): boolean {
  return activeCoordinator?.hasUnsavedWork(session) ?? false;
}

function writeWorkspaceRevision(path: string, content: string): Promise<void> {
  const writers = bridge as unknown as {
    writeTextFile: typeof bridge.writeTextFile;
    writeActiveWorkspaceTextFile?: typeof bridge.writeTextFile;
  };
  const writer =
    "writeActiveWorkspaceTextFile" in writers
      ? writers.writeActiveWorkspaceTextFile!
      : writers.writeTextFile;
  return writer(path, content);
}

export function createSaveCoordinator(
  cbs?: SaveCoordinatorCallbacks,
): SaveCoordinator {
  const entries = new Map<string, SaveEntry>();
  const blockedSessions = new Set<string>();

  function isBlocked(session: string | number | null): boolean {
    return blockedSessions.has(sessionKey(session));
  }

  const heldKeys = new Set<string>();

  function covers(heldKey: string, key: string): boolean {
    return key === heldKey || key.startsWith(`${heldKey}/`);
  }

  function isHeld(session: string | number | null, path: string): boolean {
    const key = makeKey(session, path);
    return [...heldKeys].some((heldKey) => covers(heldKey, key));
  }

  function getOrCreate(
    session: string | number | null,
    path: string,
  ): SaveEntry {
    const key = makeKey(session, path);
    let entry = entries.get(key);
    if (!entry) {
      entry = {
        revision: 0,
        latestContent: "",
        inFlight: false,
        inFlightRevision: null,
        savedRevision: 0,
        timer: null,
        lastError: null,
        waiters: new Set(),
      };
      entries.set(key, entry);
    }
    return entry;
  }

  function resolveWaiters(entry: SaveEntry): void {
    for (const resolve of entry.waiters) resolve();
    entry.waiters.clear();
  }

  function waitForEntry(entry: SaveEntry): Promise<void> {
    if (!entry.inFlight) return Promise.resolve();
    return new Promise((resolve) => entry.waiters.add(resolve));
  }

  function schedule(
    session: string | number | null,
    path: string,
    entry: SaveEntry,
    revision: number,
  ): void {
    if (isBlocked(session) || isHeld(session, path)) return;
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = setTimeout(() => {
      entry.timer = null;
      if (isBlocked(session) || entry.inFlight || entry.revision !== revision)
        return;
      void writeRevision(session, path, entry, revision);
    }, 400);
  }

  async function writeRevision(
    session: string | number | null,
    path: string,
    entry: SaveEntry,
    revision: number,
    bypassBlockGate = false,
  ): Promise<void> {
    if (!bypassBlockGate && (isBlocked(session) || isHeld(session, path)))
      return;
    entry.inFlight = true;
    entry.inFlightRevision = revision;
    if (!isBlocked(session)) cbs?.onSaveStart?.(path);
    const content = entry.latestContent;
    try {
      await writeWorkspaceRevision(path, content);
      if (entry.revision === revision) {
        entry.savedRevision = revision;
        entry.lastError = null;
        if (!isBlocked(session)) cbs?.onSaved?.(path);
      }
    } catch (error) {
      entry.lastError = error instanceof Error ? error.message : String(error);
      if (!isBlocked(session)) cbs?.onError?.(path, entry.lastError);
    } finally {
      entry.inFlight = false;
      entry.inFlightRevision = null;
      resolveWaiters(entry);
      if (!isBlocked(session) && entry.revision > revision && !entry.timer) {
        schedule(session, path, entry, entry.revision);
      }
    }
  }

  function change(
    session: string | number | null,
    path: string,
    content: string,
  ): void {
    if (isBlocked(session)) return;
    const entry = getOrCreate(session, path);
    entry.latestContent = content;
    entry.revision += 1;
    if (entry.inFlight) return;
    schedule(session, path, entry, entry.revision);
  }

  async function flush(
    session: string | number | null,
    path: string,
  ): Promise<void> {
    if (isBlocked(session)) return;
    const entry = getOrCreate(session, path);
    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    await waitForEntry(entry);
    if (isBlocked(session)) return;
    if (entry.revision === 0) return;
    const revision = entry.revision;
    await writeRevision(session, path, entry, revision);
  }

  async function flushAll(session: string | number | null): Promise<void> {
    await Promise.all(
      unsavedPaths(session).map((path) => flush(session, path)),
    );
  }

  async function discard(
    session: string | number | null,
    path: string,
  ): Promise<void> {
    const key = makeKey(session, path);
    const entry = entries.get(key);
    if (!entry) return;
    const discardedRevision = entry.revision;
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = null;
    await waitForEntry(entry);
    if (entry.revision !== discardedRevision) return;
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = null;
    if (entries.get(key) === entry) entries.delete(key);
  }

  function waitForInflight(
    session: string | number | null,
    path: string,
  ): Promise<void> {
    const entry = entries.get(makeKey(session, path));
    return entry ? waitForEntry(entry) : Promise.resolve();
  }

  async function prepareForTransition(
    session: string | number | null,
    options?: { discard?: boolean },
  ): Promise<void> {
    const prefix = `${sessionKey(session)}::`;
    const pending: Array<[string, SaveEntry]> = [];
    const wasInFlight: Array<[string, SaveEntry, number | null]> = [];
    for (const [key, entry] of entries) {
      if (!key.startsWith(prefix)) continue;
      if (entry.timer) {
        clearTimeout(entry.timer);
        entry.timer = null;
      }
      pending.push([key, entry]);
      if (entry.inFlight)
        wasInFlight.push([key, entry, entry.inFlightRevision]);
    }
    blockedSessions.add(sessionKey(session));

    if (options?.discard) {
      await Promise.all(wasInFlight.map(([, entry]) => waitForEntry(entry)));
      for (const [key] of pending) entries.delete(key);
      return;
    }

    await Promise.all(
      pending.map(([key, entry]) =>
        entry.inFlight
          ? waitForEntry(entry)
          : entry.revision !== entry.savedRevision
            ? writeRevision(
                session,
                key.slice(prefix.length),
                entry,
                entry.revision,
                true,
              )
            : undefined,
      ),
    );

    await Promise.all(
      wasInFlight
        .filter(
          ([, entry, waitedForRevision]) =>
            !entry.inFlight &&
            entry.revision !== entry.savedRevision &&
            entry.revision !== waitedForRevision,
        )
        .map(([key, entry]) =>
          writeRevision(
            session,
            key.slice(prefix.length),
            entry,
            entry.revision,
            true,
          ),
        ),
    );

    const failedPaths = pending
      .filter(([, entry]) => entry.revision !== entry.savedRevision)
      .map(([key]) => key.slice(prefix.length));

    if (failedPaths.length > 0) {
      blockedSessions.delete(sessionKey(session));
      throw new Error(
        failedPaths.length === 1
          ? `Could not save "${failedPaths[0]}".`
          : `Could not save ${failedPaths.length} notes: ${failedPaths.join(", ")}.`,
      );
    }

    for (const [key] of pending) entries.delete(key);
  }

  function resetForSession(currentSession: string | number | null): void {
    const currentPrefix = `${sessionKey(currentSession)}::`;
    for (const [key, entry] of entries) {
      if (key.startsWith(currentPrefix)) continue;
      const oldSession = key.slice(0, key.indexOf("::"));
      blockedSessions.add(oldSession);
      if (entry.timer) clearTimeout(entry.timer);
      entry.timer = null;
      entries.delete(key);
    }
  }

  async function retry(
    session: string | number | null,
    path: string,
  ): Promise<void> {
    if (isBlocked(session)) return;
    const entry = getOrCreate(session, path);
    await waitForEntry(entry);
    if (isBlocked(session)) return;
    entry.lastError = null;
    const revision = ++entry.revision;
    await writeRevision(session, path, entry, revision);
  }

  function holdPath(
    session: string | number | null,
    path: string,
  ): (renamedPath: string | null) => void {
    const heldKey = makeKey(session, path);
    const prefix = `${sessionKey(session)}::`;
    const heldEntries = () =>
      [...entries].filter(([key]) => covers(heldKey, key));
    const cancelTimer = (entry: SaveEntry) => {
      if (entry.timer) clearTimeout(entry.timer);
      entry.timer = null;
    };
    heldKeys.add(heldKey);
    for (const [, entry] of heldEntries()) cancelTimer(entry);

    return (renamedPath) => {
      heldKeys.delete(heldKey);
      for (const [key, entry] of heldEntries()) {
        const heldPath = key.slice(prefix.length);
        cancelTimer(entry);
        if (renamedPath !== null) entries.delete(key);
        if (entry.revision === entry.savedRevision) continue;
        if (renamedPath === null) {
          schedule(session, heldPath, entry, entry.revision);
        } else {
          const movedPath = renamedPath + heldPath.slice(path.length);
          change(session, movedPath, entry.latestContent);
        }
      }
    };
  }

  function getError(
    session: string | number | null,
    path: string,
  ): string | null {
    return entries.get(makeKey(session, path))?.lastError ?? null;
  }

  function hasUnsavedWork(session: string | number | null): boolean {
    return unsavedPaths(session).length > 0;
  }

  function unsavedPaths(session: string | number | null): string[] {
    const prefix = `${sessionKey(session)}::`;
    return [...entries]
      .filter(
        ([key, entry]) =>
          key.startsWith(prefix) && entry.revision !== entry.savedRevision,
      )
      .map(([key]) => key.slice(prefix.length));
  }

  function entryCount(): number {
    return entries.size;
  }

  function debugEntries(): Array<{
    key: string;
    entry: Omit<SaveEntry, "timer" | "waiters">;
  }> {
    return Array.from(entries, ([key, entry]) => ({
      key,
      entry: {
        revision: entry.revision,
        latestContent: entry.latestContent,
        inFlight: entry.inFlight,
        inFlightRevision: entry.inFlightRevision,
        savedRevision: entry.savedRevision,
        lastError: entry.lastError,
      },
    }));
  }

  const api: SaveCoordinator = {
    change,
    flush,
    flushAll,
    discard,
    waitForInflight,
    prepareForTransition,
    resetForSession,
    retry,
    holdPath,
    getError,
    hasUnsavedWork,
    unsavedPaths,
    entryCount,
    debugEntries,
  };
  activeCoordinator = api;
  return api;
}
