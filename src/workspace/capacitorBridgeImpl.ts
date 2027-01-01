import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { App } from "@capacitor/app";
import { Style, StatusBar } from "@capacitor/status-bar";
import { registerPlugin } from "@capacitor/core";
import type { FsEntry } from "./types";
import type { WorkspaceStats } from "../settings/VaultStatsPanel";
import { buildPrintDocument } from "../export/printNote";
import { buildExportDocument } from "../export/exportNoteHtml";

interface NativeEntry {
  name: string;
  uri: string;
  isDir: boolean;
  mtime?: number;
}

interface NativeMarkdownFile {
  relativePath: string;
  uri: string;
  mtime?: number;
  size?: number;
}

interface WorkspaceWalkResult {
  markdownFiles: NativeMarkdownFile[];
  folderCount: number;
  imageCount: number;
}

interface NativeFile {
  relativePath: string;
  uri: string;
  mtime?: number;
  size?: number;
}

interface NativeAllEntry {
  relativePath: string;
  uri: string;
  isDir: boolean;
  mtime?: number;
}

export interface AndroidStagedAttachment {
  filePath: string;
  fileName: string;
  fileSize: number;
  fingerprint: string;
  mimeType: string;
}

export interface PendingShareData {
  text: string;
  title: string | null;
  hasSingleUri: boolean;
  hasMultipleUris: boolean;
  attachments?: AndroidStagedAttachment[];
}

export interface ShareDataResult {
  data: PendingShareData | null;
  timestamp: number;
  remaining?: number;
}

export interface HasShareDataResult {
  hasData: boolean;
}

export interface FavoritesWidgetEntry {
  label: string;
  path: string;
}

export interface RecentNotesWidgetEntry {
  label: string;
  path: string;
  mtime?: number;
  size?: number;
}

interface FolderAccessPlugin {
  pickFolder(): Promise<{ uri: string | null; name?: string | null }>;
  listDir(options: { uri: string }): Promise<{ entries: NativeEntry[] }>;
  findMarkdownFiles(options: { uri: string }): Promise<WorkspaceWalkResult>;
  findAllFiles(options: { uri: string }): Promise<{ files: NativeFile[] }>;
  findAllEntries(options: {
    uri: string;
  }): Promise<{ entries: NativeAllEntry[] }>;
  readTextFile(options: { uri: string }): Promise<{ content: string }>;
  readTextFilesBatch(options: {
    uris: string[];
  }): Promise<{ contents: (string | null)[] }>;
  writeTextFile(options: {
    uri?: string;
    parentUri?: string;
    name?: string;
    contents: string;
  }): Promise<{ uri: string }>;
  writeBinaryFile(options: {
    uri?: string;
    parentUri?: string;
    name?: string;
    base64Data: string;
  }): Promise<{ uri: string }>;
  createTextFileNew(options: {
    parentUri: string;
    name: string;
    contents: string;
  }): Promise<{ uri: string }>;
  createBinaryFileNew(options: {
    parentUri: string;
    name: string;
    base64Data: string;
  }): Promise<{ uri: string }>;
  createDir(options: {
    parentUri: string;
    name: string;
  }): Promise<{ uri: string }>;
  createDirNew(options: {
    parentUri: string;
    name: string;
  }): Promise<{ uri: string }>;
  renamePath(options: {
    uri: string;
    newName: string;
  }): Promise<{ uri: string }>;
  renamePathNoReplace(options: {
    uri: string;
    parentUri: string;
    newName: string;
  }): Promise<{ uri: string }>;
  movePath(options: {
    uri: string;
    fromParentUri: string;
    toParentUri: string;
  }): Promise<{ uri: string }>;
  deletePath(options: { uri: string }): Promise<void>;
  readFileAsDataUrl(options: { uri: string }): Promise<{ dataUrl: string }>;
  getPendingShareData(): Promise<{
    data: PendingShareData | null;
    timestamp: number;
    remaining?: number;
  }>;
  addListener(
    event: "shareReceived",
    listener: () => void,
  ): Promise<{ remove: () => Promise<void> }>;
  consumeTrustedLaunch(options: { url: string }): Promise<{ trusted: boolean }>;
  hasPendingShareData(): Promise<{ hasData: boolean }>;
  updateFavoritesWidget(options: {
    entries: FavoritesWidgetEntry[];
  }): Promise<void>;
  updateRecentNotesWidget(options: {
    entries: RecentNotesWidgetEntry[];
  }): Promise<void>;
}

const FolderAccess = registerPlugin<FolderAccessPlugin>("FolderAccess");

interface PrintExportPlugin {
  printHtml(options: { html: string; title: string }): Promise<void>;
  exportHtml(options: {
    html: string;
    defaultFileName: string;
  }): Promise<{ saved: boolean }>;
}

const PrintExport = registerPlugin<PrintExportPlugin>("PrintExport");

const APP_DATA_ROOT = "/leotheca-appdata";
export const WORKSPACE_ROOT = "/workspace";

function isWorkspacePath(path: string): boolean {
  return path === WORKSPACE_ROOT || path.startsWith(`${WORKSPACE_ROOT}/`);
}

function toAppDataRelative(path: string): string {
  if (path === APP_DATA_ROOT) return "";
  if (!path.startsWith(`${APP_DATA_ROOT}/`)) {
    throw new Error(`Path "${path}" is outside the app data root.`);
  }
  return path.slice(APP_DATA_ROOT.length + 1);
}

function pathDirname(path: string): string {
  const idx = path.lastIndexOf("/");
  return idx > 0 ? path.slice(0, idx) : path;
}

function pathBasename(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

const pathToUri = new Map<string, string>();

interface CachedWalk<T> {
  timestamp: number;
  items: T[];
}

interface WalkedItem {
  relativePath: string;
  uri: string;
}

const allFilesCache = new Map<string, CachedWalk<NativeFile>>();
const markdownFilesCache = new Map<string, CachedWalk<NativeMarkdownFile>>();
const allEntriesCache = new Map<string, CachedWalk<NativeAllEntry>>();
const WALK_CACHE_TTL_MS = 30_000;
let walkGeneration = 0;

function invalidateWalkCache(): void {
  walkGeneration++;
  allFilesCache.clear();
  markdownFilesCache.clear();
  allEntriesCache.clear();
}

async function mutateWorkspace<T>(mutation: () => Promise<T>): Promise<T> {
  invalidateWalkCache();
  try {
    return await mutation();
  } finally {
    invalidateWalkCache();
  }
}

function getCachedWalk<T>(
  cache: Map<string, CachedWalk<T>>,
  rootPath: string,
): T[] | null {
  const entry = cache.get(rootPath);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > WALK_CACHE_TTL_MS) {
    cache.delete(rootPath);
    return null;
  }
  return entry.items;
}

function rememberUris(rootPath: string, items: WalkedItem[]): void {
  for (const { relativePath, uri } of items) {
    pathToUri.set(`${rootPath}/${relativePath}`, uri);
  }
}

async function walkThroughCache<T extends WalkedItem>(
  cache: Map<string, CachedWalk<T>>,
  rootPath: string,
  walk: () => Promise<T[]>,
): Promise<T[]> {
  const cached = getCachedWalk(cache, rootPath);
  if (cached) {
    rememberUris(rootPath, cached);
    return cached;
  }
  const generation = walkGeneration;
  const items = await walk();
  if (generation === walkGeneration) {
    cache.set(rootPath, { timestamp: Date.now(), items });
    rememberUris(rootPath, items);
  }
  return items;
}

function toFileEntry(
  rootPath: string,
  { relativePath, mtime, size }: NativeFile,
): FsEntry {
  const path = `${rootPath}/${relativePath}`;
  return { name: pathBasename(path), path, isDir: false, mtime, size };
}

function isUriCacheSubtree(path: string, root: string): boolean {
  return path === root || path.startsWith(`${root}/`);
}

function evictUriSubtree(root: string): void {
  for (const path of pathToUri.keys()) {
    if (isUriCacheSubtree(path, root)) pathToUri.delete(path);
  }
}

async function resolveUri(path: string): Promise<string> {
  const cached = pathToUri.get(path);
  if (cached) return cached;
  if (path === WORKSPACE_ROOT) {
    throw new Error("No workspace folder has been selected yet.");
  }
  const parentUri = await resolveUri(pathDirname(path));
  const name = pathBasename(path);
  const { entries } = await FolderAccess.listDir({ uri: parentUri });
  const match = entries.find((e) => e.name === name);
  if (!match) throw new Error(`"${name}" was not found.`);
  pathToUri.set(path, match.uri);
  return match.uri;
}

async function ensureDirUri(path: string): Promise<string> {
  const cached = pathToUri.get(path);
  if (cached) return cached;
  if (path === WORKSPACE_ROOT) {
    throw new Error("No workspace folder has been selected yet.");
  }
  const parentUri = await ensureDirUri(pathDirname(path));
  const name = pathBasename(path);
  const { entries } = await FolderAccess.listDir({ uri: parentUri });
  const existing = entries.find((e) => e.name === name && e.isDir);
  if (existing) {
    pathToUri.set(path, existing.uri);
    return existing.uri;
  }
  const created = await mutateWorkspace(() =>
    FolderAccess.createDir({ parentUri, name }),
  );
  pathToUri.set(path, created.uri);
  return created.uri;
}

export async function pickWorkspaceFolder(): Promise<{
  path: string;
  token?: string;
  name?: string;
} | null> {
  const result = await FolderAccess.pickFolder();
  if (!result.uri) return null;
  pathToUri.clear();
  pathToUri.set(WORKSPACE_ROOT, result.uri);
  invalidateWalkCache();
  return {
    path: WORKSPACE_ROOT,
    token: result.uri,
    name: result.name ?? undefined,
  };
}

export async function restoreWorkspaceAccess(
  path: string,
  token: string | undefined,
): Promise<void> {
  if (path === WORKSPACE_ROOT && token) {
    pathToUri.clear();
    pathToUri.set(WORKSPACE_ROOT, token);
    invalidateWalkCache();
  }
}

export async function listDir(
  workspaceRoot: string,
  path: string,
): Promise<FsEntry[]> {
  void workspaceRoot;
  if (!isWorkspacePath(path)) {
    throw new Error(
      `listDir is only supported for workspace paths, got "${path}".`,
    );
  }
  const uri = await resolveUri(path);
  const { entries } = await FolderAccess.listDir({ uri });
  const result: FsEntry[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const childPath = `${path}/${entry.name}`;
    pathToUri.set(childPath, entry.uri);
    result.push({
      name: entry.name,
      path: childPath,
      isDir: entry.isDir,
      mtime: entry.mtime,
    });
  }
  return result;
}

export async function readTextFile(path: string): Promise<string> {
  if (isWorkspacePath(path)) {
    const uri = await resolveUri(path);
    const { content } = await FolderAccess.readTextFile({ uri });
    return content;
  }
  const result = await Filesystem.readFile({
    path: toAppDataRelative(path),
    directory: Directory.Data,
    encoding: Encoding.UTF8,
  });
  return typeof result.data === "string"
    ? result.data
    : await result.data.text();
}

export async function readBinaryFile(path: string): Promise<Uint8Array> {
  if (isWorkspacePath(path)) {
    const uri = await resolveUri(path);
    const { dataUrl } = await FolderAccess.readFileAsDataUrl({ uri });
    return base64ToBytes(dataUrl.slice(dataUrl.indexOf(",") + 1));
  }
  const result = await Filesystem.readFile({
    path: toAppDataRelative(path),
    directory: Directory.Data,
  });
  return typeof result.data === "string"
    ? base64ToBytes(result.data)
    : new Uint8Array(await result.data.arrayBuffer());
}

export async function readTextFilesBatch(
  paths: string[],
): Promise<(string | null)[]> {
  const uris = await Promise.all(paths.map((path) => resolveUri(path)));
  const { contents } = await FolderAccess.readTextFilesBatch({ uris });
  return contents;
}

export async function writeTextFile(
  path: string,
  contents: string,
): Promise<void> {
  if (isWorkspacePath(path)) {
    const existingUri = pathToUri.get(path);
    if (existingUri) {
      await mutateWorkspace(() =>
        FolderAccess.writeTextFile({ uri: existingUri, contents }),
      );
      return;
    }
    const parentUri = await ensureDirUri(pathDirname(path));
    const name = pathBasename(path);
    const created = await mutateWorkspace(() =>
      FolderAccess.writeTextFile({ parentUri, name, contents }),
    );
    pathToUri.set(path, created.uri);
    return;
  }
  await Filesystem.writeFile({
    path: toAppDataRelative(path),
    directory: Directory.Data,
    data: contents,
    encoding: Encoding.UTF8,
    recursive: true,
  });
}

const BASE64_CHUNK_SIZE = 0x8000;

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK_SIZE) {
    binary += String.fromCharCode(...bytes.subarray(i, i + BASE64_CHUNK_SIZE));
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function writeBinaryFile(
  path: string,
  data: Uint8Array,
): Promise<void> {
  const base64Data = bytesToBase64(data);
  if (isWorkspacePath(path)) {
    const existingUri = pathToUri.get(path);
    if (existingUri) {
      await mutateWorkspace(() =>
        FolderAccess.writeBinaryFile({ uri: existingUri, base64Data }),
      );
      return;
    }
    const parentUri = await ensureDirUri(pathDirname(path));
    const name = pathBasename(path);
    const created = await mutateWorkspace(() =>
      FolderAccess.writeBinaryFile({ parentUri, name, base64Data }),
    );
    pathToUri.set(path, created.uri);
    return;
  }
  await Filesystem.writeFile({
    path: toAppDataRelative(path),
    directory: Directory.Data,
    data: base64Data,
    recursive: true,
  });
}

export async function createDir(path: string): Promise<void> {
  if (isWorkspacePath(path)) {
    await ensureDirUri(path);
    return;
  }
  await Filesystem.mkdir({
    path: toAppDataRelative(path),
    directory: Directory.Data,
    recursive: true,
  });
}

export async function renamePath(from: string, to: string): Promise<void> {
  const uri = await resolveUri(from);
  const newName = pathBasename(to);
  try {
    const renamed = await mutateWorkspace(() =>
      FolderAccess.renamePath({ uri, newName }),
    );
    evictUriSubtree(from);
    evictUriSubtree(to);
    pathToUri.set(to, renamed.uri);
  } catch (error) {
    evictUriSubtree(from);
    evictUriSubtree(to);
    throw error;
  }
}

export async function trashPath(
  workspaceRoot: string,
  path: string,
): Promise<void> {
  if (!path.startsWith(`${workspaceRoot}/`)) {
    throw new Error(
      `"${path}" is not inside workspace root "${workspaceRoot}".`,
    );
  }
  const relativeToWorkspace = path.slice(workspaceRoot.length + 1);
  const segments = relativeToWorkspace.split("/");
  const name = segments.pop()!;
  const trashParentPath = [workspaceRoot, ".trash", ...segments].join("/");
  const trashParentUri = await ensureDirUri(trashParentPath);
  const { entries } = await FolderAccess.listDir({ uri: trashParentUri });
  const finalName = entries.some((e) => e.name === name)
    ? `${Date.now()}-${name}`
    : name;
  const trashTargetPath = `${trashParentPath}/${finalName}`;
  const sourceUri = await resolveUri(path);
  const sourceParentUri = await resolveUri(pathDirname(path));
  const moveToTrash = (uri: string) =>
    mutateWorkspace(() =>
      FolderAccess.movePath({
        uri,
        fromParentUri: sourceParentUri,
        toParentUri: trashParentUri,
      }),
    );
  try {
    if (finalName === name) {
      await moveToTrash(sourceUri);
      return;
    }
    const renamed = await mutateWorkspace(() =>
      FolderAccess.renamePath({ uri: sourceUri, newName: finalName }),
    );
    try {
      await moveToTrash(renamed.uri);
    } catch (error) {
      await restoreNameAfterFailedTrash(renamed.uri, name, finalName);
      throw error;
    }
  } finally {
    evictUriSubtree(path);
    evictUriSubtree(trashTargetPath);
  }
}

async function restoreNameAfterFailedTrash(
  uri: string,
  originalName: string,
  currentName: string,
): Promise<void> {
  try {
    await mutateWorkspace(() =>
      FolderAccess.renamePath({ uri, newName: originalName }),
    );
  } catch {
    throw new Error(
      `"${originalName}" could not be moved to the trash and is now named "${currentName}".`,
    );
  }
}

export async function deletePathPermanent(path: string): Promise<void> {
  const uri = await resolveUri(path);
  try {
    await mutateWorkspace(() => FolderAccess.deletePath({ uri }));
    evictUriSubtree(path);
  } catch (error) {
    evictUriSubtree(path);
    throw error;
  }
}

export async function writeWorkspaceTextFile(
  workspaceRoot: string,
  relativePath: string,
  contents: string,
): Promise<void> {
  return writeTextFile(`${workspaceRoot}/${relativePath}`, contents);
}

export async function writeWorkspaceBinaryFile(
  workspaceRoot: string,
  relativePath: string,
  data: Uint8Array,
): Promise<void> {
  return writeBinaryFile(`${workspaceRoot}/${relativePath}`, data);
}

export async function createWorkspaceTextFileNew(
  workspaceRoot: string,
  relativePath: string,
  contents: string,
): Promise<void> {
  const path = `${workspaceRoot}/${relativePath}`;
  const parentUri = await ensureDirUri(pathDirname(path));
  const created = await mutateWorkspace(() =>
    FolderAccess.createTextFileNew({
      parentUri,
      name: pathBasename(path),
      contents,
    }),
  );
  pathToUri.set(path, created.uri);
}

export async function createWorkspaceBinaryFileNew(
  workspaceRoot: string,
  relativePath: string,
  data: Uint8Array,
): Promise<void> {
  const path = `${workspaceRoot}/${relativePath}`;
  const parentUri = await ensureDirUri(pathDirname(path));
  const created = await mutateWorkspace(() =>
    FolderAccess.createBinaryFileNew({
      parentUri,
      name: pathBasename(path),
      base64Data: bytesToBase64(data),
    }),
  );
  pathToUri.set(path, created.uri);
}

export async function createWorkspaceDir(
  workspaceRoot: string,
  relativePath: string,
): Promise<void> {
  return createDir(`${workspaceRoot}/${relativePath}`);
}

export async function createWorkspaceDirNew(
  workspaceRoot: string,
  relativePath: string,
): Promise<void> {
  const path = `${workspaceRoot}/${relativePath}`;
  const parentUri = await ensureDirUri(pathDirname(path));
  const created = await mutateWorkspace(() =>
    FolderAccess.createDirNew({ parentUri, name: pathBasename(path) }),
  );
  pathToUri.set(path, created.uri);
}

export async function renameWorkspacePath(
  workspaceRoot: string,
  from: string,
  to: string,
): Promise<void> {
  return renamePath(`${workspaceRoot}/${from}`, `${workspaceRoot}/${to}`);
}

export async function renameWorkspacePathNoReplace(
  workspaceRoot: string,
  from: string,
  to: string,
): Promise<void> {
  const fromPath = `${workspaceRoot}/${from}`;
  const toPath = `${workspaceRoot}/${to}`;
  const uri = await resolveUri(fromPath);
  const parentUri = await resolveUri(pathDirname(fromPath));
  try {
    const renamed = await mutateWorkspace(() =>
      FolderAccess.renamePathNoReplace({
        uri,
        parentUri,
        newName: pathBasename(toPath),
      }),
    );
    evictUriSubtree(fromPath);
    evictUriSubtree(toPath);
    pathToUri.set(toPath, renamed.uri);
  } catch (error) {
    evictUriSubtree(fromPath);
    evictUriSubtree(toPath);
    throw error;
  }
}

export async function deleteWorkspacePathPermanent(
  workspaceRoot: string,
  relativePath: string,
): Promise<void> {
  return deletePathPermanent(`${workspaceRoot}/${relativePath}`);
}

export async function getAppConfigFilePath(filename: string): Promise<string> {
  return `${APP_DATA_ROOT}/${filename}`;
}

export async function getAppVersion(): Promise<string> {
  const info = await App.getInfo();
  return info.version;
}

export async function fileSrc(path: string): Promise<string> {
  const uri = await resolveUri(path);
  const { dataUrl } = await FolderAccess.readFileAsDataUrl({ uri });
  return dataUrl;
}

async function walkWorkspace(rootPath: string): Promise<WorkspaceWalkResult> {
  const uri = await resolveUri(rootPath);
  return FolderAccess.findMarkdownFiles({ uri });
}

export async function findMarkdownFiles(
  rootPath: string,
  deps: { walk: typeof walkWorkspace } = { walk: walkWorkspace },
): Promise<FsEntry[]> {
  const cachedFiles = getCachedWalk(allFilesCache, rootPath);
  if (cachedFiles) {
    const markdownFiles = cachedFiles.filter((f) =>
      f.relativePath.toLowerCase().endsWith(".md"),
    );
    rememberUris(rootPath, markdownFiles);
    return markdownFiles.map((f) => toFileEntry(rootPath, f));
  }
  const files = await walkThroughCache(
    markdownFilesCache,
    rootPath,
    async () => (await deps.walk(rootPath)).markdownFiles,
  );
  return files.map((f) => toFileEntry(rootPath, f));
}

async function walkWorkspaceAllFiles(
  rootPath: string,
): Promise<{ files: NativeFile[] }> {
  const uri = await resolveUri(rootPath);
  return FolderAccess.findAllFiles({ uri });
}

export async function findAllFiles(
  rootPath: string,
  deps: { walk: typeof walkWorkspaceAllFiles } = {
    walk: walkWorkspaceAllFiles,
  },
): Promise<FsEntry[]> {
  const files = await walkThroughCache(
    allFilesCache,
    rootPath,
    async () => (await deps.walk(rootPath)).files,
  );
  return files.map((f) => toFileEntry(rootPath, f));
}

async function walkWorkspaceAllEntries(
  rootPath: string,
): Promise<{ entries: NativeAllEntry[] }> {
  const uri = await resolveUri(rootPath);
  return FolderAccess.findAllEntries({ uri });
}

export async function findAllEntries(
  rootPath: string,
  deps: { walk: typeof walkWorkspaceAllEntries } = {
    walk: walkWorkspaceAllEntries,
  },
): Promise<FsEntry[]> {
  const entries = await walkThroughCache(
    allEntriesCache,
    rootPath,
    async () => (await deps.walk(rootPath)).entries,
  );
  return entries.map(({ relativePath, isDir, mtime }) => {
    const path = `${rootPath}/${relativePath}`;
    return { name: pathBasename(path), path, isDir, mtime };
  });
}

const STATS_BATCH_MAX_BYTES = 8 * 1024 * 1024;
const STATS_BATCH_MAX_FILES = 40;
const STATS_UNKNOWN_FILE_BYTES = 4 * 1024 * 1024;

function batchForReading(files: NativeMarkdownFile[]): NativeMarkdownFile[][] {
  const batches: NativeMarkdownFile[][] = [];
  let batch: NativeMarkdownFile[] = [];
  let batchBytes = 0;
  for (const file of files) {
    const size = file.size ?? STATS_UNKNOWN_FILE_BYTES;
    if (
      batch.length === STATS_BATCH_MAX_FILES ||
      (batch.length > 0 && batchBytes + size >= STATS_BATCH_MAX_BYTES)
    ) {
      batches.push(batch);
      batch = [];
      batchBytes = 0;
    }
    batch.push(file);
    batchBytes += size;
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}

export async function getWorkspaceStats(
  rootPath: string,
  deps: {
    walk: typeof walkWorkspace;
    readTextFilesBatch: typeof readTextFilesBatch;
  } = {
    walk: walkWorkspace,
    readTextFilesBatch,
  },
): Promise<WorkspaceStats> {
  const { markdownFiles, folderCount, imageCount } = await deps.walk(rootPath);
  rememberUris(rootPath, markdownFiles);
  let totalNoteLines = 0;
  for (const batch of batchForReading(markdownFiles)) {
    const contents = await deps.readTextFilesBatch(
      batch.map((note) => `${rootPath}/${note.relativePath}`),
    );
    for (const content of contents) {
      if (content) totalNoteLines += content.split("\n").length;
    }
  }
  return {
    folderCount,
    noteCount: markdownFiles.length,
    imageCount,
    averageLinesPerNote:
      markdownFiles.length === 0 ? 0 : totalNoteLines / markdownFiles.length,
    oldestNoteDate: null,
    newestNoteDate: null,
  };
}

export async function setStatusBarAppearance(
  isDarkBackground: boolean,
): Promise<void> {
  await StatusBar.setStyle({
    style: isDarkBackground ? Style.Dark : Style.Light,
  });
}

export async function getPendingShareData(): Promise<ShareDataResult> {
  try {
    const result = await FolderAccess.getPendingShareData();
    return {
      data: result.data
        ? {
            text: result.data.text ?? "",
            title: result.data.title ?? null,
            hasSingleUri: result.data.hasSingleUri ?? false,
            hasMultipleUris: result.data.hasMultipleUris ?? false,
            attachments: result.data.attachments ?? undefined,
          }
        : null,
      timestamp: result.timestamp ?? 0,
      remaining: result.remaining ?? 0,
    };
  } catch {
    return { data: null, timestamp: 0 };
  }
}

export async function hasPendingShareData(): Promise<HasShareDataResult> {
  try {
    const result = await FolderAccess.hasPendingShareData();
    return { hasData: result.hasData ?? false };
  } catch {
    return { hasData: false };
  }
}

export async function updateFavoritesWidget(
  entries: FavoritesWidgetEntry[],
): Promise<void> {
  try {
    await FolderAccess.updateFavoritesWidget({ entries });
  } catch {}
}

export async function updateRecentNotesWidget(
  entries: RecentNotesWidgetEntry[],
): Promise<void> {
  try {
    await FolderAccess.updateRecentNotesWidget({ entries });
  } catch {}
}

export function onShareReceived(listener: () => void): () => void {
  const handle = FolderAccess.addListener("shareReceived", listener);
  return () => void handle.then((registered) => registered.remove());
}

export async function consumeTrustedLaunch(url: string): Promise<boolean> {
  try {
    return (await FolderAccess.consumeTrustedLaunch({ url })).trusted === true;
  } catch {
    return false;
  }
}

export async function printNote(
  title: string,
  bodyHtml: string,
): Promise<void> {
  await PrintExport.printHtml({
    html: buildPrintDocument(title, bodyHtml),
    title,
  });
}

export async function exportNoteHtml(
  title: string,
  bodyHtml: string,
  defaultFileName: string,
): Promise<boolean> {
  const { saved } = await PrintExport.exportHtml({
    html: buildExportDocument(title, bodyHtml),
    defaultFileName,
  });
  return saved;
}

export async function takePendingExternalFile(): Promise<{
  path: string;
  content: string;
} | null> {
  return null;
}

export function onExternalFileOpen(): () => void {
  return () => {};
}

export async function takePendingQuickCapture(): Promise<boolean> {
  return false;
}

export function onQuickCaptureLaunch(): () => void {
  return () => {};
}
