import { beforeEach, describe, expect, it, vi } from "vitest";

const { readTextFile, writeWorkspaceTextFile } = vi.hoisted(() => ({
  readTextFile: vi.fn<(path: string) => Promise<string>>(async () => {
    throw new Error("not found");
  }),
  writeWorkspaceTextFile: vi.fn<
    (root: string, relativePath: string, contents: string) => Promise<void>
  >(async () => {}),
}));

vi.mock("../workspace/tauriBridge", () => ({
  readTextFile,
  writeWorkspaceTextFile,
  getAppVersion: vi.fn(async () => "1.0"),
  listDir: vi.fn(async () => []),
  restoreWorkspaceAccess: vi.fn(async () => {}),
  setStatusBarAppearance: vi.fn(async () => {}),
  getAppConfigFilePath: vi.fn(async (name: string) => `/config/${name}`),
}));

window.matchMedia = vi.fn().mockImplementation((query: string) => ({
  matches: false,
  media: query,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
})) as unknown as typeof window.matchMedia;

const { workspacePath } = await import("../settings/store");
const { collectionsFile, createCollection, resetCollections } =
  await import("./collectionStore");
const { emptyQueryGroup } = await import("./collectionTypes");

describe("collectionStore: concurrent saves", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    workspacePath.value = "/workspace";
    resetCollections();
  });

  it("serializes overlapping saves so a later mutation's write never starts until the earlier one finishes", async () => {
    let resolveFirstWrite!: () => void;
    let firstWriteStarted = false;
    let secondWriteStarted = false;

    writeWorkspaceTextFile.mockImplementationOnce(() => {
      firstWriteStarted = true;
      return new Promise<void>((resolve) => {
        resolveFirstWrite = resolve;
      });
    });
    writeWorkspaceTextFile.mockImplementationOnce(
      (_root, _path, content: string) => {
        secondWriteStarted = true;
        expect(JSON.parse(content).collections).toHaveLength(2);
        return Promise.resolve();
      },
    );

    const p1 = createCollection("First", emptyQueryGroup());
    await Promise.resolve();
    await Promise.resolve();
    expect(firstWriteStarted).toBe(true);

    const p2 = createCollection("Second", emptyQueryGroup());
    await Promise.resolve();
    await Promise.resolve();

    expect(secondWriteStarted).toBe(false);

    resolveFirstWrite();
    await p1;
    await p2;

    expect(secondWriteStarted).toBe(true);
    expect(collectionsFile.value.collections).toHaveLength(2);
  });
});
