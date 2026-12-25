import { Capacitor } from "@capacitor/core";
import * as desktop from "./tauriBridgeImpl";
import * as android from "./capacitorBridgeImpl";
import { isPathWithinWorkspace, relativePathBetween } from "./paths";

const impl = Capacitor.isNativePlatform() ? android : desktop;

export type WorkspaceMutationErrorCode =
  | "invalid_name"
  | "outside_workspace"
  | "already_exists"
  | "permission_denied"
  | "io_failure";

export class WorkspaceMutationError extends Error {
  constructor(
    public readonly code: WorkspaceMutationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "WorkspaceMutationError";
  }
}

const MUTATION_CODES = new Set<WorkspaceMutationErrorCode>([
  "invalid_name",
  "outside_workspace",
  "already_exists",
  "permission_denied",
  "io_failure",
]);

function normalizeMutationError(error: unknown): WorkspaceMutationError {
  if (error instanceof WorkspaceMutationError) return error;
  const raw = error instanceof Error ? error.message : String(error);
  const match = /^([a-z_]+):\s*(.*)$/.exec(raw);
  if (match && MUTATION_CODES.has(match[1] as WorkspaceMutationErrorCode)) {
    return new WorkspaceMutationError(
      match[1] as WorkspaceMutationErrorCode,
      match[2] || match[1],
    );
  }
  return new WorkspaceMutationError("io_failure", raw);
}

export function isWorkspaceMutationError(
  error: unknown,
  code: WorkspaceMutationErrorCode,
): error is WorkspaceMutationError {
  return error instanceof WorkspaceMutationError && error.code === code;
}

function trackMutation(operation: Promise<void>): Promise<void> {
  return trackWorkspaceOperation(operation).catch((error) => {
    throw normalizeMutationError(error);
  });
}

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform();
}

let activeWorkspaceOperations = 0;
const workspaceOperationDrainWaiters = new Set<() => void>();

function trackWorkspaceOperation<T>(operation: Promise<T>): Promise<T> {
  activeWorkspaceOperations += 1;
  return operation.finally(() => {
    activeWorkspaceOperations -= 1;
    if (activeWorkspaceOperations === 0) {
      for (const resolve of workspaceOperationDrainWaiters) resolve();
      workspaceOperationDrainWaiters.clear();
    }
  });
}

export function drainWorkspaceOperations(): Promise<void> {
  if (activeWorkspaceOperations === 0) return Promise.resolve();
  return new Promise((resolve) => workspaceOperationDrainWaiters.add(resolve));
}

export const pickWorkspaceFolder = impl.pickWorkspaceFolder;

let activeWorkspaceRoot: string | null = null;

async function syncNativeActiveWorkspaceRoot(
  path: string | null,
): Promise<void> {
  if (Capacitor.isNativePlatform()) return;
  await desktop.setActiveWorkspaceRoot(path);
}

export async function restoreWorkspaceAccess(
  path: string,
  token?: string,
): Promise<void> {
  activeWorkspaceRoot = null;
  await syncNativeActiveWorkspaceRoot(null);
  await impl.restoreWorkspaceAccess(path, token);
  activeWorkspaceRoot = path;
  await syncNativeActiveWorkspaceRoot(path);
}

export const listDir: typeof impl.listDir = (
  workspaceRoot: string,
  path: string,
) => trackWorkspaceOperation(impl.listDir(workspaceRoot, path));
export const findMarkdownFiles: typeof impl.findMarkdownFiles = (
  path: string,
) => trackWorkspaceOperation(impl.findMarkdownFiles(path));
export const findAllFiles: typeof impl.findAllFiles = (path: string) =>
  trackWorkspaceOperation(impl.findAllFiles(path));
export const findAllEntries: typeof impl.findAllEntries = (path: string) =>
  trackWorkspaceOperation(impl.findAllEntries(path));
export const readTextFile: typeof impl.readTextFile = (path: string) =>
  trackWorkspaceOperation(impl.readTextFile(path));
export const readBinaryFile: typeof impl.readBinaryFile = (path: string) =>
  trackWorkspaceOperation(impl.readBinaryFile(path));
export const readTextFilesBatch: typeof impl.readTextFilesBatch = (
  paths: string[],
) => trackWorkspaceOperation(impl.readTextFilesBatch(paths));
export const writeTextFile: typeof impl.writeTextFile = (
  path: string,
  contents: string,
) => trackWorkspaceOperation(impl.writeTextFile(path, contents));
export const writeBinaryFile: typeof impl.writeBinaryFile = (
  path: string,
  data: Uint8Array,
) => trackWorkspaceOperation(impl.writeBinaryFile(path, data));
export const createDir: typeof impl.createDir = (path: string) =>
  trackWorkspaceOperation(impl.createDir(path));
export const renamePath: typeof impl.renamePath = (from: string, to: string) =>
  trackWorkspaceOperation(impl.renamePath(from, to));
export const trashPath: typeof impl.trashPath = (
  workspaceRoot: string,
  path: string,
) => trackWorkspaceOperation(impl.trashPath(workspaceRoot, path));
export const deletePathPermanent: typeof impl.deletePathPermanent = (
  path: string,
) => trackWorkspaceOperation(impl.deletePathPermanent(path));

export const writeWorkspaceTextFile: typeof impl.writeWorkspaceTextFile = (
  workspaceRoot: string,
  relativePath: string,
  contents: string,
) =>
  trackWorkspaceOperation(
    impl.writeWorkspaceTextFile(workspaceRoot, relativePath, contents),
  );
export const writeWorkspaceBinaryFile: typeof impl.writeWorkspaceBinaryFile = (
  workspaceRoot: string,
  relativePath: string,
  data: Uint8Array,
) =>
  trackWorkspaceOperation(
    impl.writeWorkspaceBinaryFile(workspaceRoot, relativePath, data),
  );
export const createWorkspaceTextFileNew: typeof impl.createWorkspaceTextFileNew =
  (workspaceRoot: string, relativePath: string, contents: string) =>
    trackMutation(
      impl.createWorkspaceTextFileNew(workspaceRoot, relativePath, contents),
    );
export const createWorkspaceBinaryFileNew: typeof impl.createWorkspaceBinaryFileNew =
  (workspaceRoot: string, relativePath: string, data: Uint8Array) =>
    trackMutation(
      impl.createWorkspaceBinaryFileNew(workspaceRoot, relativePath, data),
    );
export const createWorkspaceDir: typeof impl.createWorkspaceDir = (
  workspaceRoot: string,
  relativePath: string,
) =>
  trackWorkspaceOperation(impl.createWorkspaceDir(workspaceRoot, relativePath));
export const createWorkspaceDirNew: typeof impl.createWorkspaceDirNew = (
  workspaceRoot: string,
  relativePath: string,
) => trackMutation(impl.createWorkspaceDirNew(workspaceRoot, relativePath));
export const renameWorkspacePath: typeof impl.renameWorkspacePath = (
  workspaceRoot: string,
  from: string,
  to: string,
) => trackWorkspaceOperation(impl.renameWorkspacePath(workspaceRoot, from, to));
export const renameWorkspacePathNoReplace: typeof impl.renameWorkspacePathNoReplace =
  (workspaceRoot: string, from: string, to: string) =>
    trackMutation(impl.renameWorkspacePathNoReplace(workspaceRoot, from, to));
export const deleteWorkspacePathPermanent: typeof impl.deleteWorkspacePathPermanent =
  (workspaceRoot: string, relativePath: string) =>
    trackWorkspaceOperation(
      impl.deleteWorkspacePathPermanent(workspaceRoot, relativePath),
    );

export function writeActiveWorkspaceTextFile(
  path: string,
  contents: string,
): Promise<void> {
  const workspaceRoot = activeWorkspaceRoot;
  if (!workspaceRoot) {
    return Promise.reject(
      new Error("No active workspace is available for this write."),
    );
  }
  if (path === workspaceRoot || !isPathWithinWorkspace(workspaceRoot, path)) {
    return Promise.reject(
      new Error(
        `Cannot save "${path}" outside workspace root "${workspaceRoot}".`,
      ),
    );
  }
  return writeWorkspaceTextFile(
    workspaceRoot,
    relativePathBetween(workspaceRoot, path),
    contents,
  );
}

export function writeActiveWorkspaceBinaryFile(
  path: string,
  data: Uint8Array,
): Promise<void> {
  const workspaceRoot = activeWorkspaceRoot;
  if (!workspaceRoot) {
    return Promise.reject(
      new Error("No active workspace is available for this write."),
    );
  }
  if (path === workspaceRoot || !isPathWithinWorkspace(workspaceRoot, path)) {
    return Promise.reject(
      new Error(
        `Cannot save "${path}" outside workspace root "${workspaceRoot}".`,
      ),
    );
  }
  return writeWorkspaceBinaryFile(
    workspaceRoot,
    relativePathBetween(workspaceRoot, path),
    data,
  );
}

export const getAppConfigFilePath = impl.getAppConfigFilePath;
export const getAppVersion = impl.getAppVersion;
export const fileSrc: typeof impl.fileSrc = (path: string) =>
  trackWorkspaceOperation(impl.fileSrc(path));
export const getWorkspaceStats: typeof impl.getWorkspaceStats = (
  path: string,
) => trackWorkspaceOperation(impl.getWorkspaceStats(path));
export const setStatusBarAppearance = impl.setStatusBarAppearance;
export const openExternalLink = (url: string): Promise<void> =>
  desktop.openExternalLink(url);

export type {
  AndroidStagedAttachment,
  PendingShareData,
  ShareDataResult,
  HasShareDataResult,
} from "./tauriBridgeImpl";
export const getPendingShareData = impl.getPendingShareData;
export const hasPendingShareData = impl.hasPendingShareData;
export const onShareReceived: typeof impl.onShareReceived = (
  listener: () => void,
) => impl.onShareReceived(listener);
export const consumeTrustedLaunch: typeof impl.consumeTrustedLaunch = (
  url: string,
) => impl.consumeTrustedLaunch(url);

export type { FavoritesWidgetEntry } from "./tauriBridgeImpl";
export const updateFavoritesWidget = impl.updateFavoritesWidget;

export type { ExternalMarkdownFile } from "./tauriBridgeImpl";
export const takePendingExternalFile = impl.takePendingExternalFile;
export const onExternalFileOpen = impl.onExternalFileOpen;
export const takePendingQuickCapture = impl.takePendingQuickCapture;
export const onQuickCaptureLaunch = impl.onQuickCaptureLaunch;
