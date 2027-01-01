import { afterEach, describe, expect, it } from "vitest";
import { linkIndex, type LinkIndex } from "../linking/store";
import { parseWikiLinks } from "../linking/wikiSyntax";
import { localMarkdownTargets } from "../linking/markdownLinks";
import { planNoteRename } from "./renamePlan";

function fixture(
  notes: Record<string, string>,
  liveNotes: Record<string, string> = notes,
) {
  const wikiLinksByPath = new Map<string, ReturnType<typeof parseWikiLinks>>();
  const pathsByNoteName = new Map<string, string[]>();
  const markdownTargetsByPath = new Map<string, string[]>();
  for (const [path, content] of Object.entries(notes)) {
    const targets = localMarkdownTargets(content);
    if (targets.length > 0) markdownTargetsByPath.set(path, targets);
    const links = parseWikiLinks(content);
    if (links.length > 0) wikiLinksByPath.set(path, links);
    const name = (path.split("/").pop() ?? path)
      .replace(/\.md$/i, "")
      .toLocaleLowerCase();
    const existing = pathsByNoteName.get(name) ?? [];
    existing.push(path);
    pathsByNoteName.set(name, existing);
  }
  const index: LinkIndex = {
    backlinksByPath: new Map(),
    pathsByNoteName,
    pathsByAlias: new Map(),
    aliasesByPath: new Map(),
    pathsByTag: new Map(),
    tagsByPath: new Map(),
    tasksByPath: new Map(),
    wikiLinksByPath,
    markdownTargetsByPath,
  };
  linkIndex.value = index;
  const readNote = async (path: string): Promise<string> => {
    if (!(path in liveNotes)) throw new Error(`not found: ${path}`);
    return liveNotes[path];
  };
  return { index, readNote };
}

afterEach(() => {
  linkIndex.value = {
    backlinksByPath: new Map(),
    pathsByNoteName: new Map(),
    pathsByAlias: new Map(),
    aliasesByPath: new Map(),
    pathsByTag: new Map(),
    tagsByPath: new Map(),
    tasksByPath: new Map(),
  };
});

describe("planNoteRename", () => {
  it("plans a rewrite for a basename wikilink referencing the renamed note", async () => {
    const { index, readNote } = fixture({
      "/vault/Old Name.md": "content",
      "/vault/Referrer.md": "See [[Old Name]] for details.",
    });
    const plan = await planNoteRename(
      "/vault/Old Name.md",
      "/vault/New Name.md",
      index,
      readNote,
    );
    expect(plan.blocked).toEqual([]);
    expect(plan.edits).toHaveLength(1);
    const [edit] = plan.edits;
    expect(edit.path).toBe("/vault/Referrer.md");
    expect(edit.oldText).toBe("[[Old Name]]");
    expect(edit.newText).toBe("[[New Name]]");
  });

  it("preserves a fragment and label exactly, only rewriting the note target", async () => {
    const { index, readNote } = fixture({
      "/vault/Old.md": "## A heading",
      "/vault/Referrer.md": "See [[Old#A heading|a custom label]] above.",
    });
    const plan = await planNoteRename(
      "/vault/Old.md",
      "/vault/New.md",
      index,
      readNote,
    );
    expect(plan.edits[0].newText).toBe("[[New#A heading|a custom label]]");
  });

  it("plans a rewrite for a same-basename move to a different folder", async () => {
    const { index, readNote } = fixture({
      "/vault/notes/Project.md": "content",
      "/vault/Referrer.md": "See [[Project]].",
    });
    const plan = await planNoteRename(
      "/vault/notes/Project.md",
      "/vault/archive/Project.md",
      index,
      readNote,
    );
    expect(plan.edits).toHaveLength(1);
    expect(plan.edits[0].newText).toBe("[[Project]]");
  });

  it("finds every referring note across the workspace, not just the first", async () => {
    const { index, readNote } = fixture({
      "/vault/Old.md": "content",
      "/vault/A.md": "[[Old]]",
      "/vault/B.md": "Also [[Old]] here.",
      "/vault/C.md": "No reference here.",
    });
    const plan = await planNoteRename(
      "/vault/Old.md",
      "/vault/New.md",
      index,
      readNote,
    );
    expect(plan.edits.map((e) => e.path).sort()).toEqual([
      "/vault/A.md",
      "/vault/B.md",
    ]);
  });

  it("does not plan an edit for a reference in a different note that just happens to share syntax", async () => {
    const { index, readNote } = fixture({
      "/vault/Old.md": "content",
      "/vault/Other.md": "content",
      "/vault/Referrer.md": "[[Other]]",
    });
    const plan = await planNoteRename(
      "/vault/Old.md",
      "/vault/New.md",
      index,
      readNote,
    );
    expect(plan.edits).toEqual([]);
  });

  it("never plans an edit inside the note actually being renamed", async () => {
    const { index, readNote } = fixture({
      "/vault/Old.md": "This note links to [[Old]] itself.",
    });
    const plan = await planNoteRename(
      "/vault/Old.md",
      "/vault/New.md",
      index,
      readNote,
    );
    expect(plan.edits).toEqual([]);
    expect(plan.blocked).toEqual([]);
  });

  it("blocks a reference when the new name would be ambiguous with an existing note", async () => {
    const { index, readNote } = fixture({
      "/vault/Old.md": "content",
      "/vault/other/Taken.md": "content",
      "/vault/Referrer.md": "[[Old]]",
    });
    const plan = await planNoteRename(
      "/vault/Old.md",
      "/vault/moved/Taken.md",
      index,
      readNote,
    );
    expect(plan.edits).toEqual([]);
    expect(plan.blocked).toHaveLength(1);
    expect(plan.blocked[0].reason).toMatch(/ambiguous/i);
    expect(plan.blocked[0].oldText).toBe("[[Old]]");
  });

  it("does not block on a rename that resolves its own former ambiguity", async () => {
    const { index, readNote } = fixture({
      "/vault/Old.md": "content",
      "/vault/Referrer.md": "[[Old]]",
    });
    const plan = await planNoteRename(
      "/vault/Old.md",
      "/vault/Unique New Name.md",
      index,
      readNote,
    );
    expect(plan.blocked).toEqual([]);
    expect(plan.edits).toHaveLength(1);
  });

  it("re-reads fresh content and excludes a reference removed since the index was last built", async () => {
    const stale = {
      "/vault/Old.md": "content",
      "/vault/Referrer.md": "[[Old]]",
    };
    const live = {
      "/vault/Old.md": "content",
      "/vault/Referrer.md": "no longer references it",
    };
    const { index, readNote } = fixture(stale, live);
    const plan = await planNoteRename(
      "/vault/Old.md",
      "/vault/New.md",
      index,
      readNote,
    );
    expect(plan.edits).toEqual([]);
  });

  it("cannot find a reference added to a note that had none at all when the index was last built (disclosed candidate-filter limitation)", async () => {
    const stale = {
      "/vault/Old.md": "content",
      "/vault/Referrer.md": "no reference yet",
    };
    const live = {
      "/vault/Old.md": "content",
      "/vault/Referrer.md": "no reference yet, but now [[Old]] does",
    };
    const { index, readNote } = fixture(stale, live);
    const plan = await planNoteRename(
      "/vault/Old.md",
      "/vault/New.md",
      index,
      readNote,
    );
    expect(plan.edits).toEqual([]);
  });

  it("uses the fresh offset, not a stale cached one, when content shifted since the index was built", async () => {
    const stale = {
      "/vault/Old.md": "content",
      "/vault/Referrer.md": "[[Old]] at the start",
    };
    const live = {
      "/vault/Old.md": "content",
      "/vault/Referrer.md": "Now with a prefix. [[Old]] at the start",
    };
    const { index, readNote } = fixture(stale, live);
    const plan = await planNoteRename(
      "/vault/Old.md",
      "/vault/New.md",
      index,
      readNote,
    );
    expect(plan.edits).toHaveLength(1);
    const [edit] = plan.edits;
    expect(live["/vault/Referrer.md"].slice(edit.from, edit.to)).toBe(
      "[[Old]]",
    );
    expect(edit.from).toBe(live["/vault/Referrer.md"].indexOf("[[Old]]"));
  });

  it("silently skips a candidate note that can no longer be read", async () => {
    const { index } = fixture({
      "/vault/Old.md": "content",
      "/vault/Referrer.md": "[[Old]]",
    });
    const readNote = async (): Promise<string> => {
      throw new Error("permission denied");
    };
    const plan = await planNoteRename(
      "/vault/Old.md",
      "/vault/New.md",
      index,
      readNote,
    );
    expect(plan.edits).toEqual([]);
    expect(plan.blocked).toEqual([]);
  });

  it("returns an empty plan when oldPath and newPath are the same", async () => {
    const { index, readNote } = fixture({
      "/vault/Old.md": "content",
      "/vault/Referrer.md": "[[Old]]",
    });
    const plan = await planNoteRename(
      "/vault/Old.md",
      "/vault/Old.md",
      index,
      readNote,
    );
    expect(plan.edits).toEqual([]);
    expect(plan.blocked).toEqual([]);
  });

  it("returns an empty plan when nothing in the workspace references the renamed note", async () => {
    const { index, readNote } = fixture({
      "/vault/Old.md": "content",
      "/vault/Unrelated.md": "no links here",
    });
    const plan = await planNoteRename(
      "/vault/Old.md",
      "/vault/New.md",
      index,
      readNote,
    );
    expect(plan.edits).toEqual([]);
    expect(plan.blocked).toEqual([]);
  });

  it("matches a reference case-insensitively but rewrites to the note's real new casing", async () => {
    const { index, readNote } = fixture({
      "/vault/Old Name.md": "content",
      "/vault/Referrer.md": "[[old name]]",
    });
    const plan = await planNoteRename(
      "/vault/Old Name.md",
      "/vault/New Name.md",
      index,
      readNote,
    );
    expect(plan.edits[0].newText).toBe("[[New Name]]");
  });
});

describe("planNoteRename Markdown-style link migration (F03 Phase 2b-ii)", () => {
  it("keeps the .md extension when the rename stays in the same folder, instead of stripping it", async () => {
    const { index, readNote } = fixture({
      "/vault/notes.md": "content",
      "/vault/Referrer.md": "[[Unrelated]] and [a link](notes.md).",
    });
    const plan = await planNoteRename(
      "/vault/notes.md",
      "/vault/renamed.md",
      index,
      readNote,
    );
    expect(plan.markdownEdits).toHaveLength(1);
    expect(plan.markdownEdits![0].newText).toBe("[a link](renamed.md)");
  });

  it("keeps the .md extension when the referrer sits above the target's new subfolder", async () => {
    const { index, readNote } = fixture({
      "/vault/sub/notes.md": "content",
      "/vault/Referrer.md": "[[Unrelated]] and [a link](sub/notes.md).",
    });
    const plan = await planNoteRename(
      "/vault/sub/notes.md",
      "/vault/sub/renamed.md",
      index,
      readNote,
    );
    expect(plan.markdownEdits).toHaveLength(1);
    expect(plan.markdownEdits![0].newText).toBe("[a link](sub/renamed.md)");
  });

  it("adds a correct ../ prefix (with extension) when the rename crosses into a sibling folder", async () => {
    const { index, readNote } = fixture({
      "/vault/A/notes.md": "content",
      "/vault/B/Referrer.md": "[[Unrelated]] and [a link](../A/notes.md).",
    });
    const plan = await planNoteRename(
      "/vault/A/notes.md",
      "/vault/A/renamed.md",
      index,
      readNote,
    );
    expect(plan.markdownEdits).toHaveLength(1);
    expect(plan.markdownEdits![0].newText).toBe("[a link](../A/renamed.md)");
  });
});

describe("planNoteRename Markdown link shapes", () => {
  async function editsFor(referrer: string) {
    const { index, readNote } = fixture({
      "/vault/notes.md": "content",
      "/vault/Referrer.md": `[[Unrelated]] ${referrer}`,
    });
    const plan = await planNoteRename(
      "/vault/notes.md",
      "/vault/renamed.md",
      index,
      readNote,
    );
    return plan.markdownEdits!.map((edit) => edit.oldText);
  }

  it("matches a link with a quoted title as one whole link", async () => {
    expect(await editsFor('[a](notes.md "A title")')).toEqual([
      '[a](notes.md "A title")',
    ]);
  });

  it("accepts a title that contains a closing parenthesis", async () => {
    expect(await editsFor('[a](notes.md "x) y") tail')).toEqual([
      '[a](notes.md "x) y")',
    ]);
  });

  it("rewrites an image link and several links on one line", async () => {
    expect(await editsFor("![i](notes.md) and [b](notes.md)")).toEqual([
      "![i](notes.md)",
      "[b](notes.md)",
    ]);
  });

  it("ignores a link whose title is unterminated or not followed by a parenthesis", async () => {
    expect(await editsFor('[a](notes.md "open)')).toEqual([]);
    expect(await editsFor('[a](notes.md "t" x)')).toEqual([]);
    expect(await editsFor("[a](notes.md extra)")).toEqual([]);
  });

  it("finds a later link after a malformed one", async () => {
    expect(await editsFor('[a](notes.md "open) [b](notes.md)')).toEqual([
      "[b](notes.md)",
    ]);
  });

  it("stays fast on very long runs of brackets and quotes", async () => {
    const started = performance.now();
    await editsFor("[".repeat(10000));
    await editsFor(`[a](notes.md ${'"'.repeat(100000)}`);
    await editsFor(`[a](${" ".repeat(100000)}`);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe("planNoteRename Markdown link identity", () => {
  async function newTexts(
    referrer: string,
    referrerPath = "/vault/Referrer.md",
    newName = "renamed.md",
  ) {
    const { index, readNote } = fixture({
      "/vault/Python.md": "content",
      [referrerPath]: `[[Unrelated]] ${referrer}`,
    });
    const plan = await planNoteRename(
      "/vault/Python.md",
      `/vault/${newName}`,
      index,
      readNote,
      "/vault",
    );
    return plan.markdownEdits!.map((edit) => edit.newText);
  }

  it("leaves links with a URI scheme or protocol-relative target alone", async () => {
    expect(
      await newTexts(
        "[a](https://example.org/wiki/Python) [b](http://x/Python.md) [c](mailto:Python.md) [d](//host/Python.md)",
      ),
    ).toEqual([]);
  });

  it("leaves a link to a same-named file in another folder alone", async () => {
    expect(await newTexts("[x](other/Python.md)")).toEqual([]);
    expect(await newTexts("[x](Python.md)", "/vault/sub/Note.md")).toEqual([]);
    expect(await newTexts("[x](../Python.md)", "/vault/sub/Note.md")).toEqual([
      "[x](../renamed.md)",
    ]);
  });

  it("keeps the fragment and query of the target", async () => {
    expect(await newTexts("[x](Python.md#intro) [y](Python.md?v=1)")).toEqual([
      "[x](renamed.md#intro)",
      "[y](renamed.md?v=1)",
    ]);
  });

  it("matches a percent-encoded target and encodes spaces in the new one", async () => {
    expect(
      await newTexts("[x](./Py%74hon.md)", "/vault/Referrer.md", "My Note.md"),
    ).toEqual(["[x](My%20Note.md)"]);
  });

  it("keeps a link title when rewriting the target", async () => {
    expect(await newTexts('[x](Python.md "a (b) title")')).toEqual([
      '[x](renamed.md "a (b) title")',
    ]);
  });

  it("treats a leading slash as the workspace root", async () => {
    expect(
      await newTexts(
        "[x](/Python.md) [y](/sub/Python.md)",
        "/vault/sub/Note.md",
      ),
    ).toEqual(["[x](/renamed.md)"]);
  });
});
