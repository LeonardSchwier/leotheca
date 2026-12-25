import { signal } from "@preact/signals";
import { isMissingFileError } from "../settings/globalConfig";
import { workspacePath } from "../settings/store";
import { readTextFile, writeWorkspaceTextFile } from "../workspace/tauriBridge";
import { workspaceTransitions } from "../workspace/workspaceTransition";
import { decodeCollectionsFile } from "./collectionDecode";
import { withMovedPaths } from "./collectionPaths";
import {
  emptyCollectionsFile,
  type CollectionSortV1,
  type CollectionViewV1,
  type CollectionsFileV1,
  type QueryNodeV1,
  type SmartCollectionV1,
} from "./collectionTypes";

const COLLECTIONS_RELATIVE_PATH = ".leotheca/collections.json";

function collectionsFilePath(rootPath: string): string {
  return `${rootPath}/${COLLECTIONS_RELATIVE_PATH}`;
}

export const collectionsFile = signal<CollectionsFileV1>(
  emptyCollectionsFile(),
);
export const collectionsFileCorrupt = signal(false);

export function orderedCollections(
  file: CollectionsFileV1,
): SmartCollectionV1[] {
  const byId = new Map(
    file.collections.map((collection) => [collection.id, collection]),
  );
  return file.order
    .map((id) => byId.get(id))
    .filter((c): c is SmartCollectionV1 => !!c);
}

let loadSequence = 0;

export function resetCollections(): void {
  loadSequence += 1;
  collectionsFile.value = emptyCollectionsFile();
  collectionsFileCorrupt.value = false;
}
workspaceTransitions.registerReset(resetCollections);

export async function loadCollections(rootPath: string): Promise<void> {
  const sequence = ++loadSequence;
  collectionsFile.value = emptyCollectionsFile();
  collectionsFileCorrupt.value = false;
  let raw: string;
  try {
    raw = await readTextFile(collectionsFilePath(rootPath));
  } catch {
    return;
  }
  if (sequence !== loadSequence) return;
  const { file, corrupt } = decodeCollectionsFile(raw);
  if (sequence !== loadSequence) return;
  collectionsFile.value = file;
  collectionsFileCorrupt.value = corrupt;
}

let collectionsWriteTail: Promise<void> = Promise.resolve();

function saveCollections(): Promise<void> {
  const root = workspacePath.value;
  if (!root) return Promise.resolve();
  const write = collectionsWriteTail.then(async () => {
    await writeWorkspaceTextFile(
      root,
      COLLECTIONS_RELATIVE_PATH,
      JSON.stringify(collectionsFile.value, null, 2),
    );
    collectionsFileCorrupt.value = false;
  });
  collectionsWriteTail = write.then(
    () => undefined,
    () => undefined,
  );
  return write;
}

export function moveCollectionPaths(
  root: string,
  oldPath: string,
  newPath: string,
): Promise<void> {
  const write = collectionsWriteTail.then(async () => {
    let raw: string;
    try {
      raw = await readTextFile(collectionsFilePath(root));
    } catch (error) {
      if (isMissingFileError(error)) return;
      throw error;
    }
    const stored: unknown = JSON.parse(raw);
    const moved = withMovedPaths(stored, oldPath, newPath);
    if (moved === stored) return;
    await writeWorkspaceTextFile(
      root,
      COLLECTIONS_RELATIVE_PATH,
      JSON.stringify(moved, null, 2),
    );
    if (workspacePath.value === root) {
      collectionsFile.value = withMovedPaths(
        collectionsFile.value,
        oldPath,
        newPath,
      );
    }
  });
  collectionsWriteTail = write.then(
    () => undefined,
    () => undefined,
  );
  return write;
}

function newId(): string {
  return crypto.randomUUID();
}

function nowIso(): string {
  return new Date().toISOString();
}

export async function createCollection(
  name: string,
  query: QueryNodeV1,
  description = "",
): Promise<SmartCollectionV1> {
  const timestamp = nowIso();
  const collection: SmartCollectionV1 = {
    id: newId(),
    name: name.trim(),
    description,
    query,
    view: { mode: "list" },
    sort: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  collectionsFile.value = {
    ...collectionsFile.value,
    collections: [...collectionsFile.value.collections, collection],
    order: [...collectionsFile.value.order, collection.id],
  };
  await saveCollections();
  return collection;
}

export interface CollectionEdits {
  name?: string;
  description?: string;
  query?: QueryNodeV1;
  view?: CollectionViewV1;
  sort?: CollectionSortV1[];
}

export async function updateCollection(
  id: string,
  edits: CollectionEdits,
): Promise<void> {
  const timestamp = nowIso();
  collectionsFile.value = {
    ...collectionsFile.value,
    collections: collectionsFile.value.collections.map((collection) =>
      collection.id === id
        ? {
            ...collection,
            ...(edits.name !== undefined ? { name: edits.name.trim() } : {}),
            ...(edits.description !== undefined
              ? { description: edits.description }
              : {}),
            ...(edits.query !== undefined ? { query: edits.query } : {}),
            ...(edits.view !== undefined ? { view: edits.view } : {}),
            ...(edits.sort !== undefined ? { sort: edits.sort } : {}),
            updatedAt: timestamp,
          }
        : collection,
    ),
  };
  await saveCollections();
}

export async function deleteCollection(id: string): Promise<void> {
  collectionsFile.value = {
    ...collectionsFile.value,
    collections: collectionsFile.value.collections.filter(
      (collection) => collection.id !== id,
    ),
    order: collectionsFile.value.order.filter((entryId) => entryId !== id),
  };
  await saveCollections();
}
