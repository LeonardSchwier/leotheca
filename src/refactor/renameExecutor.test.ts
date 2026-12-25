import { describe, expect, it, beforeEach, vi } from "vitest";
import { resetRenameExecutor, applyRenamePlan } from "./renameExecutor";
import type {
  RenamePlan,
  PlannedWikiLinkEdit,
  BlockedWikiLinkEdit,
} from "./renamePlan";

function createMockRenamePlan(
  oldPath: string,
  newPath: string,
  edits: PlannedWikiLinkEdit[] = [],
  blocked: BlockedWikiLinkEdit[] = [],
): RenamePlan {
  return {
    oldPath,
    newPath,
    edits,
    blocked,
  };
}

describe("applyRenamePlan - Rollback", () => {
  beforeEach(() => {
    resetRenameExecutor();
  });

  it("rolls back both occurrences in one note when a later file's write fails", async () => {
    const contentA = "[[old]] and again [[old]] end";
    const firstFrom = contentA.indexOf("[[old]]");
    const firstTo = firstFrom + "[[old]]".length;
    const secondFrom = contentA.indexOf("[[old]]", firstTo);
    const secondTo = secondFrom + "[[old]]".length;
    const newText = "[[much-longer-new-name]]";

    const contentB = "before [[old]] after";
    const fromB = contentB.indexOf("[[old]]");
    const toB = fromB + "[[old]]".length;

    const edits: PlannedWikiLinkEdit[] = [
      {
        path: "a.md",
        from: firstFrom,
        to: firstTo,
        oldText: "[[old]]",
        newText,
      },
      {
        path: "a.md",
        from: secondFrom,
        to: secondTo,
        oldText: "[[old]]",
        newText,
      },
      { path: "b.md", from: fromB, to: toB, oldText: "[[old]]", newText },
    ];

    const store: Record<string, string> = {
      "a.md": contentA,
      "b.md": contentB,
    };
    const mockOptions = {
      readNote: vi.fn(async (path: string) => store[path]),
      writeNote: vi.fn(async (path: string, content: string) => {
        if (path === "b.md") throw new Error("disk full");
        store[path] = content;
      }),
    };

    const result = await applyRenamePlan(
      createMockRenamePlan("old.md", "new.md", edits, []),
      mockOptions,
    );

    expect(result.success).toBe(false);
    expect(store["a.md"]).toBe(contentA);
  });
});

describe("applyRenamePlan - wikilink and Markdown link edits in one note", () => {
  const original = "See [[Old]] then [x](Old.md) end.";

  function editFor(oldText: string, newText: string) {
    const from = original.indexOf(oldText);
    return {
      path: "a.md",
      from,
      to: from + oldText.length,
      oldText,
      newText,
    };
  }

  function plan() {
    return {
      ...createMockRenamePlan(
        "Old.md",
        "MuchLongerName.md",
        [editFor("[[Old]]", "[[MuchLongerName]]")],
        [],
      ),
      markdownEdits: [
        {
          ...editFor("[x](Old.md)", "[x](MuchLongerName.md)"),
          isImage: false,
        },
      ],
    };
  }

  beforeEach(() => {
    resetRenameExecutor();
  });

  it("applies both edit kinds at the offsets of the original text", async () => {
    const store: Record<string, string> = { "a.md": original };

    const result = await applyRenamePlan(plan(), {
      readNote: async (path) => store[path],
      writeNote: async (path, content) => {
        store[path] = content;
      },
    });

    expect(result.success).toBe(true);
    expect(store["a.md"]).toBe(
      "See [[MuchLongerName]] then [x](MuchLongerName.md) end.",
    );
  });

  it("writes nothing when a note no longer matches the planned text", async () => {
    const writeNote = vi.fn(async () => {});

    const result = await applyRenamePlan(plan(), {
      readNote: async () => `Added. ${original}`,
      writeNote,
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("a.md");
    expect(writeNote).not.toHaveBeenCalled();
  });
});
