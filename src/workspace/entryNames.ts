import { dirname } from "./paths";
import { listDir } from "./tauriBridge";

export function alreadyExistsMessage(name: string): Error {
  return new Error(`"${name}" already exists in this folder.`);
}

export function assertValidEntryName(name: string): void {
  if (name.includes("/") || name.includes("\\")) {
    throw new Error(`"${name}" may not contain "/" or "\\".`);
  }
}

export async function assertRenameAllowed(
  root: string,
  oldPath: string,
  newName: string,
): Promise<void> {
  assertValidEntryName(newName);
  const siblings = await listDir(root, dirname(oldPath));
  if (siblings.some((entry) => entry.name === newName)) {
    throw alreadyExistsMessage(newName);
  }
}
