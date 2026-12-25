import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { appConfigDir, join } from "@tauri-apps/api/path";
import { getVersion } from "@tauri-apps/api/app";
import { listen } from "@tauri-apps/api/event";
import type { FsEntry } from "./types";
import type { WorkspaceStats } from "../settings/VaultStatsPanel";

export async function pickWorkspaceFolder(): Promise<{
  path: string;
  token?: string;
  name?: string;
} | null> {
  const path = await invoke<string | null>("pick_workspace_folder");
  return path ? { path } : null;
}

export async function pickHtmlExportPath(
  defaultFileName: string,
): Promise<string | null> {
  return save({
    defaultPath: defaultFileName,
    filters: [{ name: "HTML", extensions: ["html"] }],
  });
}

export async function exportTextFileViaDialog(
  defaultFileName: string,
  contents: string,
): Promise<boolean> {
  return invoke("export_text_file_via_dialog", {
    defaultFileName,
    contents,
  });
}

export async function restoreWorkspaceAccess(
  path: string,
  token: string | undefined,
): Promise<void> {
  void path;
  void token;
}

export async function listDir(
  workspaceRoot: string,
  path: string,
): Promise<FsEntry[]> {
  return invoke<FsEntry[]>("list_dir", { path, workspaceRoot });
}

export async function findMarkdownFiles(path: string): Promise<FsEntry[]> {
  return invoke<FsEntry[]>("find_markdown_files", { path });
}

export async function findAllFiles(path: string): Promise<FsEntry[]> {
  return invoke<FsEntry[]>("find_all_files", { path });
}

export async function findAllEntries(path: string): Promise<FsEntry[]> {
  return invoke<FsEntry[]>("find_all_entries", { path });
}

export async function readTextFile(path: string): Promise<string> {
  return invoke<string>("read_text_file", { path });
}

export async function readBinaryFile(path: string): Promise<Uint8Array> {
  const data = await invoke<ArrayBuffer | number[]>("read_binary_file", {
    path,
  });
  return new Uint8Array(data);
}

export async function readTextFilesBatch(
  paths: string[],
): Promise<(string | null)[]> {
  return invoke<(string | null)[]>("read_text_files_batch", { paths });
}

export async function writeTextFile(
  path: string,
  contents: string,
): Promise<void> {
  return invoke("write_text_file", { path, contents });
}

export async function writeBinaryFile(
  path: string,
  data: Uint8Array,
): Promise<void> {
  return invoke("write_binary_file", { path, data: Array.from(data) });
}

export async function setActiveWorkspaceRoot(
  path: string | null,
): Promise<void> {
  return invoke("set_active_workspace_root", { path });
}

export async function createDir(path: string): Promise<void> {
  return invoke("create_dir", { path });
}

export async function renamePath(from: string, to: string): Promise<void> {
  return invoke("rename_path", { from, to });
}

export async function trashPath(
  workspaceRoot: string,
  path: string,
): Promise<void> {
  return invoke("trash_path", { workspaceRoot, path });
}

export async function deletePathPermanent(path: string): Promise<void> {
  return invoke("delete_path_permanent", { path });
}

export async function writeWorkspaceTextFile(
  workspaceRoot: string,
  relativePath: string,
  contents: string,
): Promise<void> {
  return invoke("write_workspace_text_file", {
    workspaceRoot,
    relativePath,
    contents,
  });
}

export async function writeWorkspaceBinaryFile(
  workspaceRoot: string,
  relativePath: string,
  data: Uint8Array,
): Promise<void> {
  return invoke("write_workspace_binary_file", {
    workspaceRoot,
    relativePath,
    data: Array.from(data),
  });
}

export async function createWorkspaceTextFileNew(
  workspaceRoot: string,
  relativePath: string,
  contents: string,
): Promise<void> {
  return invoke("create_workspace_text_file_new", {
    workspaceRoot,
    relativePath,
    contents,
  });
}

export async function createWorkspaceBinaryFileNew(
  workspaceRoot: string,
  relativePath: string,
  data: Uint8Array,
): Promise<void> {
  return invoke("create_workspace_binary_file_new", {
    workspaceRoot,
    relativePath,
    data: Array.from(data),
  });
}

export async function createWorkspaceDir(
  workspaceRoot: string,
  relativePath: string,
): Promise<void> {
  return invoke("create_workspace_dir", { workspaceRoot, relativePath });
}

export async function createWorkspaceDirNew(
  workspaceRoot: string,
  relativePath: string,
): Promise<void> {
  return invoke("create_workspace_dir_new", { workspaceRoot, relativePath });
}

export async function renameWorkspacePath(
  workspaceRoot: string,
  from: string,
  to: string,
): Promise<void> {
  return invoke("rename_workspace_path", { workspaceRoot, from, to });
}

export async function renameWorkspacePathNoReplace(
  workspaceRoot: string,
  from: string,
  to: string,
): Promise<void> {
  return invoke("rename_workspace_path_no_replace", {
    workspaceRoot,
    from,
    to,
  });
}

export async function deleteWorkspacePathPermanent(
  workspaceRoot: string,
  relativePath: string,
): Promise<void> {
  return invoke("delete_workspace_path_permanent", {
    workspaceRoot,
    relativePath,
  });
}

export async function getAppConfigFilePath(filename: string): Promise<string> {
  return join(await appConfigDir(), filename);
}

export async function getAppVersion(): Promise<string> {
  return getVersion();
}

export async function fileSrc(path: string): Promise<string> {
  return convertFileSrc(path);
}

export async function getWorkspaceStats(path: string): Promise<WorkspaceStats> {
  return invoke<WorkspaceStats>("workspace_stats", { path });
}

export async function setStatusBarAppearance(
  isDarkBackground: boolean,
): Promise<void> {
  void isDarkBackground;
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

export async function getPendingShareData(): Promise<ShareDataResult> {
  return { data: null, timestamp: 0 };
}

export function onShareReceived(listener: () => void): () => void {
  void listener;
  return () => {};
}

export async function consumeTrustedLaunch(url: string): Promise<boolean> {
  void url;
  return false;
}

export async function hasPendingShareData(): Promise<HasShareDataResult> {
  return { hasData: false };
}

export interface FavoritesWidgetEntry {
  label: string;
  path: string;
}

export async function updateFavoritesWidget(): Promise<void> {}

export interface ExternalMarkdownFile {
  path: string;
  content: string;
}

export async function openExternalFileFolder(path: string): Promise<string> {
  return invoke<string>("grant_external_file_folder", { path });
}

export async function openExternalLink(url: string): Promise<void> {
  return invoke("open_external_link", { url });
}

export async function takePendingExternalFile(): Promise<ExternalMarkdownFile | null> {
  return invoke("take_pending_open_file");
}

export function onExternalFileOpen(
  callback: (file: ExternalMarkdownFile) => void,
): () => void {
  let unlisten: (() => void) | null = null;
  let cancelled = false;
  void listen<ExternalMarkdownFile>("open-external-file", (event) =>
    callback(event.payload),
  ).then((fn) => {
    if (cancelled) fn();
    else unlisten = fn;
  });
  return () => {
    cancelled = true;
    unlisten?.();
  };
}

export async function takePendingQuickCapture(): Promise<boolean> {
  return invoke<boolean>("take_pending_quick_capture");
}

export function onQuickCaptureLaunch(callback: () => void): () => void {
  let unlisten: (() => void) | null = null;
  let cancelled = false;
  void listen("quick-capture-launch", () => callback()).then((fn) => {
    if (cancelled) fn();
    else unlisten = fn;
  });
  return () => {
    cancelled = true;
    unlisten?.();
  };
}

export async function pickMarkdownFileToOpen(): Promise<ExternalMarkdownFile | null> {
  try {
    return await invoke<ExternalMarkdownFile | null>(
      "pick_and_read_external_markdown_file",
    );
  } catch {
    return null;
  }
}
