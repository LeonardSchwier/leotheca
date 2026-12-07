import type {
  PlannedWikiLinkEdit,
  BlockedWikiLinkEdit,
  RenamePlan,
} from "./renamePlan";

export interface FilePathMove {
  originalPath: string;
  finalPath: string;
}

export interface FolderRenamePlan {
  oldFolderPath: string;
  newFolderPath: string;
  fileMoves: FilePathMove[];
  allEdits: PlannedWikiLinkEdit[];
  allBlocked: BlockedWikiLinkEdit[];
  validationErrors: string[];
}

function normalizePath(path: string): string {
  let result = path.replace(/\\/g, "/");
  while (result.endsWith("/")) {
    result = result.slice(0, -1);
  }
  return result;
}

function removeLeadingSlashes(path: string): string {
  while (path.startsWith("/")) {
    path = path.substring(1);
  }
  return path;
}

function isPathDescendantOrSame(newPath: string, oldPath: string): boolean {
  const normalizedNew = normalizePath(newPath);
  const normalizedOld = normalizePath(oldPath);

  if (normalizedNew === normalizedOld) {
    return true;
  }

  return normalizedNew.startsWith(normalizedOld + "/");
}

function folderExistsAtPath(
  folderPath: string,
  getFilePathsInFolder: (folderPath: string) => string[],
): boolean {
  try {
    const filePaths = getFilePathsInFolder(folderPath);
    return filePaths.length > 0;
  } catch {
    return false;
  }
}

function isPathInWorkspace(path: string, workspacePath: string): boolean {
  const normalizedPath = removeLeadingSlashes(normalizePath(path));
  const normalizedWorkspace = removeLeadingSlashes(
    normalizePath(workspacePath),
  );

  return (
    normalizedPath.startsWith(normalizedWorkspace + "/") ||
    normalizedPath === normalizedWorkspace
  );
}

function isMarkdownOrCanvasFile(filePath: string): boolean {
  return filePath.endsWith(".md") || filePath.endsWith(".canvas");
}

export function computeFolderRenamePlan(
  oldFolderPath: string,
  newFolderPath: string,
  workspacePath: string,
  getFilePathsInFolder: (folderPath: string) => string[],
): FolderRenamePlan {
  const validationErrors: string[] = [];
  const fileMoves: FilePathMove[] = [];
  const allEdits: PlannedWikiLinkEdit[] = [];
  const allBlocked: BlockedWikiLinkEdit[] = [];

  if (isPathDescendantOrSame(newFolderPath, oldFolderPath)) {
    validationErrors.push(
      `Cannot move folder into itself or descendant: ${oldFolderPath} -> ${newFolderPath}`,
    );
  }

  if (folderExistsAtPath(newFolderPath, getFilePathsInFolder)) {
    validationErrors.push(`Destination already exists: ${newFolderPath}`);
  }

  if (!isPathInWorkspace(newFolderPath, workspacePath)) {
    validationErrors.push(`Path outside workspace: ${newFolderPath}`);
  }

  if (newFolderPath.includes("/.leotheca/") || newFolderPath === ".leotheca") {
    validationErrors.push(
      `Cannot use reserved .leotheca/ path: ${newFolderPath}`,
    );
  }

  if (validationErrors.length === 0) {
    const filePaths = getFilePathsInFolder(oldFolderPath);

    for (const filePath of filePaths) {
      if (isMarkdownOrCanvasFile(filePath)) {
        const oldNormalized = normalizePath(oldFolderPath);
        const fileNormalized = normalizePath(filePath);
        const relativePath = fileNormalized.slice(oldNormalized.length + 1);
        const newFilePath = normalizePath(newFolderPath) + "/" + relativePath;

        fileMoves.push({
          originalPath: filePath,
          finalPath: newFilePath,
        });

        const renamePlan: RenamePlan = {
          oldPath: filePath,
          newPath: newFilePath,
          edits: [],
          blocked: [],
        };

        allEdits.push(...renamePlan.edits);
        allBlocked.push(...renamePlan.blocked);
      }
    }
  }

  return {
    oldFolderPath,
    newFolderPath,
    fileMoves,
    allEdits,
    allBlocked,
    validationErrors,
  };
}

export function getTotalChangeCount(plan: FolderRenamePlan): number {
  return plan.fileMoves.length + plan.allEdits.length + plan.allBlocked.length;
}

export function exceedsSafetyLimits(
  plan: FolderRenamePlan,
  maxFileMoves: number = 100,
  maxEdits: number = 1000,
): boolean {
  return (
    plan.fileMoves.length > maxFileMoves ||
    plan.allEdits.length > maxEdits ||
    getTotalChangeCount(plan) > maxFileMoves + maxEdits
  );
}

export function convertFolderPlanToIndividualPlans(
  folderPlan: FolderRenamePlan,
): RenamePlan[] {
  const individualPlans: RenamePlan[] = [];

  for (const fileMove of folderPlan.fileMoves) {
    const renamePlan: RenamePlan = {
      oldPath: fileMove.originalPath,
      newPath: fileMove.finalPath,
      edits: [],
      blocked: [],
    };
    individualPlans.push(renamePlan);
  }

  return individualPlans;
}

export function validateFolderOperation(
  oldFolderPath: string,
  newFolderPath: string,
  workspacePath: string,
  getFilePathsInFolder: (folderPath: string) => string[],
  maxFileCount: number = 1000,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  const filePaths = getFilePathsInFolder(oldFolderPath);
  if (filePaths.length === 0) {
    errors.push(`Source folder is empty or doesn't exist: ${oldFolderPath}`);
  }

  const markdownFiles = filePaths.filter(isMarkdownOrCanvasFile);
  if (markdownFiles.length > maxFileCount) {
    errors.push(
      `Too many files in folder: ${markdownFiles.length} (max: ${maxFileCount})`,
    );
  }

  if (oldFolderPath === newFolderPath) {
    errors.push("Source and destination are the same");
  }

  if (isPathDescendantOrSame(newFolderPath, oldFolderPath)) {
    errors.push("Cannot move folder into itself or a descendant");
  }

  if (!isPathInWorkspace(newFolderPath, workspacePath)) {
    errors.push("Destination path is outside workspace");
  }

  if (newFolderPath.includes("/.leotheca/") || newFolderPath === ".leotheca") {
    errors.push("Cannot use reserved .leotheca/ path");
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
