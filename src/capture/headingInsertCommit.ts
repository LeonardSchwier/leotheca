import { readTextFile, writeWorkspaceTextFile } from "../workspace/tauriBridge";
import { insertUnderHeading } from "../headingInsert";
import { isMissingFileError } from "../settings/globalConfig";

export interface HeadingInsertCommitOptions {
  path: string;
  heading: string;
  content: string;
  position?: "prepend" | "append";
  exactLevel?: number;
  workspaceRoot?: string;
}

export async function headingInsertCommit(
  options: HeadingInsertCommitOptions,
): Promise<{ path: string; name: string }> {
  const {
    path,
    heading,
    content,
    position = "append",
    exactLevel,
    workspaceRoot,
  } = options;

  let existing: string;
  try {
    existing = await readTextFile(path);
  } catch (error) {
    if (!isMissingFileError(error)) throw error;
    throw new Error(`headingInsertCommit: note not found: ${path}`, {
      cause: error,
    });
  }

  const result = insertUnderHeading({
    document: existing,
    heading,
    content,
    position,
    exactLevel,
  });

  if (workspaceRoot) {
    const relative = path.startsWith(workspaceRoot)
      ? path.slice(workspaceRoot.length).replace(/^\//, "")
      : path;
    await writeWorkspaceTextFile(workspaceRoot, relative, result.content);
  } else {
    const { writeTextFile } = await import("../workspace/tauriBridge");
    await writeTextFile(path, result.content);
  }

  return { path, name: path.split("/").pop() || "" };
}
