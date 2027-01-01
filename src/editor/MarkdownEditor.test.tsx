import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/preact";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { undo } from "@codemirror/commands";
import { CompletionContext } from "@codemirror/autocomplete";
import {
  MarkdownEditor,
  blockLinkCompletions,
  headingLinkCompletions,
  wikilinkCompletions,
} from "./MarkdownEditor";
import { linkIndex } from "../linking/store";
import {
  __resetDocumentViewStateForTests,
  saveDocumentViewState,
} from "../editorGroups/documentViewState";

const { writeWorkspaceBinaryFile, readTextFile } = vi.hoisted(() => ({
  writeWorkspaceBinaryFile: vi.fn<
    (root: string, relativePath: string, bytes: Uint8Array) => Promise<void>
  >(async () => {}),
  readTextFile: vi.fn<(path: string) => Promise<string>>(),
}));

vi.mock("../workspace/tauriBridge", () => ({
  listDir: vi.fn(),
  readTextFile,
  writeWorkspaceBinaryFile,
  setStatusBarAppearance: vi.fn(async () => {}),
}));

window.matchMedia = vi.fn().mockImplementation((query: string) => ({
  matches: false,
  media: query,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
})) as unknown as typeof window.matchMedia;

afterEach(() => {
  cleanup();
  __resetDocumentViewStateForTests();
});

function baseEditorProps() {
  return {
    onChange: vi.fn(),
    workspaceRoot: "/vault",
    attachmentsFolder: "",
    pasteImagesEnabled: true,
    snippetsEnabled: false,
    snippets: "",
  };
}

function editorView(container: Element): EditorView {
  const host = container.querySelector(".markdown-editor") as HTMLElement;
  const view = EditorView.findFromDOM(host);
  if (!view) throw new Error("no EditorView mounted");
  return view;
}

function contextAt(doc: string, pos: number): CompletionContext {
  const state = EditorState.create({ doc });
  return new CompletionContext(state, pos, false);
}

function setNotes(names: string[]) {
  const pathsByNoteName = new Map<string, string[]>();
  for (const name of names)
    pathsByNoteName.set(name.toLowerCase(), [`/workspace/${name}.md`]);
  linkIndex.value = {
    backlinksByPath: new Map(),
    pathsByNoteName,
    pathsByAlias: new Map(),
    aliasesByPath: new Map(),
    pathsByTag: new Map(),
    tagsByPath: new Map(),
    tasksByPath: new Map(),
  };
}

describe("wikilinkCompletions", () => {
  it("returns null when not typing a wikilink", () => {
    setNotes(["Alpha"]);
    const doc = "just some text";
    expect(wikilinkCompletions(contextAt(doc, doc.length))).toBeNull();
  });

  it("returns null while only a single [ has been typed", () => {
    setNotes(["Alpha"]);
    const doc = "see [";
    expect(wikilinkCompletions(contextAt(doc, doc.length))).toBeNull();
  });

  it("suggests every known note right after [[", () => {
    setNotes(["Alpha", "Beta"]);
    const doc = "see [[";
    const result = wikilinkCompletions(contextAt(doc, doc.length));
    expect(result).not.toBeNull();
    expect(result!.options.map((o) => o.label).sort()).toEqual([
      "Alpha",
      "Beta",
    ]);
    expect(result!.from).toBe(doc.length);
  });

  it("filters suggestions by the partial text already typed", () => {
    setNotes(["Alpha", "Beta", "Alphabet"]);
    const doc = "see [[alp";
    const result = wikilinkCompletions(contextAt(doc, doc.length));
    expect(result!.options.map((o) => o.label).sort()).toEqual([
      "Alpha",
      "Alphabet",
    ]);
  });

  it("returns null when nothing matches the partial text", () => {
    setNotes(["Alpha"]);
    const doc = "see [[zzz";
    expect(wikilinkCompletions(contextAt(doc, doc.length))).toBeNull();
  });

  it("applies the closing ]] when a suggestion is accepted", () => {
    setNotes(["Alpha"]);
    const doc = "see [[alp";
    const result = wikilinkCompletions(contextAt(doc, doc.length));
    expect(result!.options[0].apply).toBe("Alpha]]");
  });

  it("de-duplicates when two paths share the same note name", () => {
    linkIndex.value = {
      backlinksByPath: new Map(),
      pathsByNoteName: new Map([
        [
          "duplicate",
          ["/workspace/a/Duplicate.md", "/workspace/b/Duplicate.md"],
        ],
      ]),
      pathsByAlias: new Map(),
      aliasesByPath: new Map(),
      pathsByTag: new Map(),
      tagsByPath: new Map(),
      tasksByPath: new Map(),
    };
    const doc = "see [[dup";
    const result = wikilinkCompletions(contextAt(doc, doc.length));
    expect(result!.options.map((o) => o.label)).toEqual(["Duplicate"]);
  });

  it("also suggests a note's aliases, alongside its file name", () => {
    setNotes(["Alpha"]);
    linkIndex.value = {
      ...linkIndex.value,
      aliasesByPath: new Map([["/workspace/Alpha.md", ["Ay", "First Letter"]]]),
    };
    const doc = "see [[";
    const result = wikilinkCompletions(contextAt(doc, doc.length));
    expect(result!.options.map((o) => o.label).sort()).toEqual([
      "Alpha",
      "Ay",
      "First Letter",
    ]);
  });

  it("applies an alias itself (not the note's file name) when that suggestion is accepted", () => {
    setNotes(["Alpha"]);
    linkIndex.value = {
      ...linkIndex.value,
      aliasesByPath: new Map([["/workspace/Alpha.md", ["Ay"]]]),
    };
    const doc = "see [[ay";
    const result = wikilinkCompletions(contextAt(doc, doc.length));
    expect(result!.options.map((o) => o.apply)).toEqual(["Ay]]"]);
  });

  it("does not duplicate a suggestion when an alias happens to match the file name of another note", () => {
    setNotes(["Alpha", "Beta"]);
    linkIndex.value = {
      ...linkIndex.value,
      aliasesByPath: new Map([["/workspace/Alpha.md", ["Beta"]]]),
    };
    const doc = "see [[";
    const result = wikilinkCompletions(contextAt(doc, doc.length));
    expect(result!.options.map((o) => o.label).sort()).toEqual([
      "Alpha",
      "Beta",
    ]);
  });
});

describe("headingLinkCompletions", () => {
  afterEach(() => {
    readTextFile.mockReset();
  });

  it("returns null when there is no # after [[", async () => {
    setNotes(["Alpha"]);
    const doc = "see [[Alp";
    const result = await headingLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result).toBeNull();
  });

  it("returns null for a block-reference fragment ([[Note#^), routed to blockLinkCompletions instead", async () => {
    setNotes(["Alpha"]);
    const doc = "see [[Alpha#^";
    const result = await headingLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result).toBeNull();
    expect(readTextFile).not.toHaveBeenCalled();
  });

  it("suggests the current note's own headings for a same-note [[#", async () => {
    const doc = "# Intro\n\n## Setup\n\nsee [[#";
    const result = await headingLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result).not.toBeNull();
    expect(result!.options.map((o) => o.label).sort()).toEqual([
      "Intro",
      "Setup",
    ]);
    expect(readTextFile).not.toHaveBeenCalled();
  });

  it("filters same-note headings by the partial text already typed", async () => {
    const doc = "# Intro\n\n## Setup\n\nsee [[#se";
    const result = await headingLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result!.options.map((o) => o.label)).toEqual(["Setup"]);
  });

  it("applies the heading's display text and closing ]] when a same-note suggestion is accepted", async () => {
    const doc = "# Intro\n\nsee [[#";
    const result = await headingLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result!.options[0].apply).toBe("Intro]]");
    expect(result!.from).toBe(doc.length);
  });

  it("reads a different, already-existing note's file to suggest its headings", async () => {
    setNotes(["Alpha"]);
    readTextFile.mockResolvedValueOnce("# Foo\n\n## Bar");
    const doc = "see [[Alpha#";
    const result = await headingLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(readTextFile).toHaveBeenCalledWith("/workspace/Alpha.md");
    expect(result!.options.map((o) => o.label).sort()).toEqual(["Bar", "Foo"]);
  });

  it("uses the live in-memory document, not a file read, when the note portion names the currently open note", async () => {
    setNotes(["Alpha"]);
    const doc = "# Foo\n\nsee [[Alpha#";
    const result = await headingLinkCompletions("/workspace/Alpha.md")(
      contextAt(doc, doc.length),
    );
    expect(readTextFile).not.toHaveBeenCalled();
    expect(result!.options.map((o) => o.label)).toEqual(["Foo"]);
  });

  it("returns null when the note portion does not resolve to any note", async () => {
    setNotes(["Alpha"]);
    const doc = "see [[Nope#";
    const result = await headingLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result).toBeNull();
  });

  it("returns null when the target note fails to read", async () => {
    setNotes(["Alpha"]);
    readTextFile.mockRejectedValueOnce(new Error("boom"));
    const doc = "see [[Alpha#";
    const result = await headingLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result).toBeNull();
  });

  it("marks every occurrence of a duplicate heading name in its detail text", async () => {
    const doc = "# Setup\n\n# Setup\n\nsee [[#";
    const result = await headingLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result!.options).toHaveLength(2);
    for (const option of result!.options)
      expect(option.detail).toContain("duplicate");
  });

  it("does not mark a unique heading name as a duplicate", async () => {
    const doc = "# Intro\n\nsee [[#";
    const result = await headingLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result!.options[0].detail).not.toContain("duplicate");
  });

  it("escapes a heading whose own text contains a fragment-delimiter character", async () => {
    const doc = "# Issue #12\n\nsee [[#";
    const result = await headingLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result!.options[0].label).toBe("Issue #12");
    expect(result!.options[0].apply).toBe("Issue \\#12]]");
  });

  it("returns null when no heading exists at all", async () => {
    const doc = "Just a paragraph.\n\nsee [[#";
    const result = await headingLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result).toBeNull();
  });
});

describe("blockLinkCompletions", () => {
  afterEach(() => {
    readTextFile.mockReset();
  });

  it("returns null when there is no #^ after [[", async () => {
    setNotes(["Alpha"]);
    const doc = "see [[Alp";
    const result = await blockLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result).toBeNull();
  });

  it("returns null for a plain heading fragment ([[Note#), routed to headingLinkCompletions instead", async () => {
    setNotes(["Alpha"]);
    const doc = "see [[Alpha#";
    const result = await blockLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result).toBeNull();
    expect(readTextFile).not.toHaveBeenCalled();
  });

  it("suggests the current note's own block ids for a same-note [[#^", async () => {
    const doc = "First. ^first-id\n\nSecond. ^second-id\n\nsee [[#^";
    const result = await blockLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result).not.toBeNull();
    expect(result!.options.map((o) => o.label).sort()).toEqual([
      "first-id",
      "second-id",
    ]);
    expect(readTextFile).not.toHaveBeenCalled();
  });

  it("filters same-note block ids by the partial text already typed", async () => {
    const doc = "First. ^first-id\n\nSecond. ^second-id\n\nsee [[#^first";
    const result = await blockLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result!.options.map((o) => o.label)).toEqual(["first-id"]);
  });

  it("applies the block id and closing ]] when a same-note suggestion is accepted", async () => {
    const doc = "First. ^first-id\n\nsee [[#^";
    const result = await blockLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result!.options[0].apply).toBe("first-id]]");
    expect(result!.from).toBe(doc.length);
  });

  it("includes a content preview and line number in the option's detail", async () => {
    const doc = "The decision is final. ^decision\n\nsee [[#^";
    const result = await blockLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result!.options[0].detail).toContain("The decision is final.");
    expect(result!.options[0].detail).toContain("line 1");
  });

  it("reads a different, already-existing note's file to suggest its block ids", async () => {
    setNotes(["Alpha"]);
    readTextFile.mockResolvedValueOnce("Foo. ^foo-id\n\nBar. ^bar-id");
    const doc = "see [[Alpha#^";
    const result = await blockLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(readTextFile).toHaveBeenCalledWith("/workspace/Alpha.md");
    expect(result!.options.map((o) => o.label).sort()).toEqual([
      "bar-id",
      "foo-id",
    ]);
  });

  it("uses the live in-memory document, not a file read, when the note portion names the currently open note", async () => {
    setNotes(["Alpha"]);
    const doc = "Foo. ^foo-id\n\nsee [[Alpha#^";
    const result = await blockLinkCompletions("/workspace/Alpha.md")(
      contextAt(doc, doc.length),
    );
    expect(readTextFile).not.toHaveBeenCalled();
    expect(result!.options.map((o) => o.label)).toEqual(["foo-id"]);
  });

  it("returns null when the note portion does not resolve to any note", async () => {
    setNotes(["Alpha"]);
    const doc = "see [[Nope#^";
    const result = await blockLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result).toBeNull();
  });

  it("returns null when the target note fails to read", async () => {
    setNotes(["Alpha"]);
    readTextFile.mockRejectedValueOnce(new Error("boom"));
    const doc = "see [[Alpha#^";
    const result = await blockLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result).toBeNull();
  });

  it("marks every occurrence of a duplicate block id in its detail text", async () => {
    const doc = "One. ^dup\n\nTwo. ^dup\n\nsee [[#^";
    const result = await blockLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result!.options).toHaveLength(2);
    for (const option of result!.options)
      expect(option.detail).toContain("duplicate");
  });

  it("does not mark a unique block id as a duplicate", async () => {
    const doc = "First. ^first-id\n\nsee [[#^";
    const result = await blockLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result!.options[0].detail).not.toContain("duplicate");
  });

  it("returns null when no block id exists at all", async () => {
    const doc = "Just a paragraph.\n\nsee [[#^";
    const result = await blockLinkCompletions("/vault/current.md")(
      contextAt(doc, doc.length),
    );
    expect(result).toBeNull();
  });
});

describe("MarkdownEditor: reusing the editor view across a file switch", () => {
  it("shows the newly opened file's content when path and value change together", () => {
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="first file"
        {...baseEditorProps()}
      />,
    );
    expect(editorView(container).state.doc.toString()).toBe("first file");

    rerender(
      <MarkdownEditor
        path="/vault/b.md"
        value="second file"
        {...baseEditorProps()}
      />,
    );
    expect(editorView(container).state.doc.toString()).toBe("second file");
  });

  it("does not let undo reach back into the previous file's content", () => {
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="first file"
        {...baseEditorProps()}
      />,
    );
    rerender(
      <MarkdownEditor
        path="/vault/b.md"
        value="second file"
        {...baseEditorProps()}
      />,
    );
    const view = editorView(container);

    undo(view);
    expect(view.state.doc.toString()).toBe("second file");
  });

  it("rebuilds the paste-attachment extension for the newly opened file, not the previous one", async () => {
    writeWorkspaceBinaryFile.mockClear();
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/folderA/a.md"
        value=""
        {...baseEditorProps()}
      />,
    );
    rerender(
      <MarkdownEditor
        path="/vault/folderB/b.md"
        value=""
        {...baseEditorProps()}
      />,
    );
    const view = editorView(container);

    const file = new File([new Uint8Array([1, 2, 3])], "pic.png", {
      type: "image/png",
    });
    const clipboardData = {
      items: [{ type: "image/png", getAsFile: () => file }],
    };
    fireEvent.paste(view.contentDOM, { clipboardData });
    await vi.waitFor(() => expect(writeWorkspaceBinaryFile).toHaveBeenCalled());

    expect(writeWorkspaceBinaryFile.mock.calls[0][1]).toMatch(/^folderB\//);
  });
});

describe("MarkdownEditor: image paste while the user moves on", () => {
  async function pasteThen(move: "tab" | "unmount" | "type") {
    let finishWrite = () => {};
    writeWorkspaceBinaryFile.mockImplementationOnce(
      () => new Promise<void>((resolve) => (finishWrite = resolve)),
    );
    readTextFile.mockResolvedValue("first note");
    const onChangeA = vi.fn();
    const onChangeB = vi.fn();
    const props = baseEditorProps();
    const rendered = render(
      <MarkdownEditor
        {...props}
        path="/vault/a.md"
        value="first note"
        onChange={onChangeA}
      />,
    );
    const view = editorView(rendered.container);
    view.dispatch({ selection: { anchor: 5 } });
    const file = new File([new Uint8Array([1])], "pic.png", {
      type: "image/png",
    });
    fireEvent.paste(view.contentDOM, {
      clipboardData: {
        items: [{ type: "image/png", getAsFile: () => file }],
      },
    });
    await vi.waitFor(() => expect(writeWorkspaceBinaryFile).toHaveBeenCalled());
    if (move === "tab")
      rendered.rerender(
        <MarkdownEditor
          {...props}
          path="/vault/b.md"
          value="second note"
          onChange={onChangeB}
        />,
      );
    if (move === "unmount") rendered.unmount();
    if (move === "type")
      view.dispatch({ changes: { from: 0, insert: "new " } });
    finishWrite();
    return { view, onChangeA, onChangeB };
  }

  const inserted = /^first!\[\]\(pic-\w+\.png\) note$/;

  it("inserts into the note that was active at the paste after a tab change", async () => {
    writeWorkspaceBinaryFile.mockClear();
    const { view, onChangeA, onChangeB } = await pasteThen("tab");

    await vi.waitFor(() => expect(onChangeA).toHaveBeenCalled(), 5000);
    expect(onChangeA.mock.calls.at(-1)?.[0]).toMatch(inserted);
    expect(onChangeB).not.toHaveBeenCalled();
    expect(view.state.doc.toString()).toBe("second note");
  });

  it("inserts into the note after its editor was closed", async () => {
    writeWorkspaceBinaryFile.mockClear();
    const { onChangeA } = await pasteThen("unmount");

    await vi.waitFor(() => expect(onChangeA).toHaveBeenCalled(), 5000);
    expect(onChangeA.mock.calls.at(-1)?.[0]).toMatch(inserted);
  });

  it("keeps the paste position when text is typed before it", async () => {
    writeWorkspaceBinaryFile.mockClear();
    const { view } = await pasteThen("type");

    await vi.waitFor(() =>
      expect(view.state.doc.toString()).toMatch(
        /^new first!\[\]\(pic-\w+\.png\) note$/,
      ),
    );
  });
});

describe("MarkdownEditor: reveal", () => {
  it("moves the selection to the requested range and does not affect undo history", () => {
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="one two three"
        {...baseEditorProps()}
        reveal={null}
      />,
    );
    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value="one two three"
        {...baseEditorProps()}
        reveal={{ from: 4, to: 7, requestId: 1 }}
      />,
    );
    const view = editorView(container);
    expect(view.state.selection.main.from).toBe(4);
    expect(view.state.selection.main.to).toBe(7);

    undo(view);
    expect(view.state.doc.toString()).toBe("one two three");
  });

  it("re-applies a reveal to the same range when requestId changes", () => {
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="one two three"
        {...baseEditorProps()}
        reveal={{ from: 4, to: 7, requestId: 1 }}
      />,
    );
    const view = editorView(container);
    view.dispatch({ selection: { anchor: 0 } });
    expect(view.state.selection.main.from).toBe(0);

    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value="one two three"
        {...baseEditorProps()}
        reveal={{ from: 4, to: 7, requestId: 2 }}
      />,
    );
    expect(editorView(container).state.selection.main.from).toBe(4);
  });

  it("clamps an out-of-range reveal to the document's actual length", () => {
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="short"
        {...baseEditorProps()}
        reveal={null}
      />,
    );
    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value="short"
        {...baseEditorProps()}
        reveal={{ from: 4, to: 999, requestId: 1 }}
      />,
    );
    const view = editorView(container);
    expect(view.state.selection.main.to).toBe(5);
  });
});

describe("MarkdownEditor: insertRequest (F06 Phase 3's insert-heading-link action)", () => {
  it("inserts the requested text, replacing the current selection", () => {
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="one two three"
        {...baseEditorProps()}
        insertRequest={null}
      />,
    );
    const view = editorView(container);
    view.dispatch({ selection: { anchor: 4, head: 7 } });

    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value="one two three"
        {...baseEditorProps()}
        insertRequest={{ text: "[[#Heading]]", requestId: 1 }}
      />,
    );
    expect(editorView(container).state.doc.toString()).toBe(
      "one [[#Heading]] three",
    );
  });

  it("places the cursor right after the inserted text", () => {
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value=""
        {...baseEditorProps()}
        insertRequest={null}
      />,
    );
    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value=""
        {...baseEditorProps()}
        insertRequest={{ text: "[[#Heading]]", requestId: 1 }}
      />,
    );
    const view = editorView(container);
    expect(view.state.selection.main.head).toBe("[[#Heading]]".length);
    expect(view.state.selection.main.anchor).toBe("[[#Heading]]".length);
  });

  it("is undo-tracked like normal typed input, unlike reveal", () => {
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="one two three"
        {...baseEditorProps()}
        insertRequest={null}
      />,
    );
    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value="one two three"
        {...baseEditorProps()}
        insertRequest={{ text: "XXX", requestId: 1 }}
      />,
    );
    const view = editorView(container);
    expect(view.state.doc.toString()).toBe("XXXone two three");
    undo(view);
    expect(view.state.doc.toString()).toBe("one two three");
  });

  it("re-applies an insert when requestId changes, even for identical text", () => {
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value=""
        {...baseEditorProps()}
        insertRequest={{ text: "X", requestId: 1 }}
      />,
    );
    expect(editorView(container).state.doc.toString()).toBe("X");

    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value=""
        {...baseEditorProps()}
        insertRequest={{ text: "X", requestId: 2 }}
      />,
    );
    expect(editorView(container).state.doc.toString()).toBe("XX");
  });

  it("does not insert again when the same requestId is passed twice", () => {
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value=""
        {...baseEditorProps()}
        insertRequest={{ text: "X", requestId: 1 }}
      />,
    );
    const view = editorView(container);
    view.dispatch({ selection: { anchor: 0 } });

    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value=""
        {...baseEditorProps()}
        insertRequest={{ text: "X", requestId: 1 }}
      />,
    );
    expect(editorView(container).state.doc.toString()).toBe("X");
  });
});

describe("MarkdownEditor: blockLinkCopyRequest (F04 Phase 5d's Copy block link action)", () => {
  it("creates a new block id at the block containing the cursor and copies its link, without moving the selection", async () => {
    const writeText = vi.fn();
    Object.assign(navigator, { clipboard: { writeText } });
    const value = "First paragraph.\n\nSecond paragraph, no marker yet.";
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        blockLinkCopyRequest={null}
      />,
    );
    const view = editorView(container);
    const cursorPos = value.indexOf("Second") + 3;
    view.dispatch({ selection: { anchor: cursorPos } });

    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        blockLinkCopyRequest={{ requestId: 1 }}
      />,
    );

    const finalView = editorView(container);
    const doc = finalView.state.doc.toString();
    expect(doc).toMatch(/Second paragraph, no marker yet\. \^b-[a-f0-9]{8}$/);
    expect(
      doc.startsWith("First paragraph.\n\nSecond paragraph, no marker yet."),
    ).toBe(true);
    expect(writeText).toHaveBeenCalledTimes(1);
    const [linkText] = writeText.mock.calls[0] as [string];
    const insertedId = doc.slice(doc.lastIndexOf("^") + 1);
    expect(linkText).toBe(`[[#^${insertedId}]]`);
    expect(finalView.state.selection.main.head).toBe(cursorPos);
  });

  it("reuses an existing unique block id without inserting a second marker", async () => {
    const writeText = vi.fn();
    Object.assign(navigator, { clipboard: { writeText } });
    const value = "A paragraph with an id already. ^existing-id";
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        blockLinkCopyRequest={null}
      />,
    );
    const view = editorView(container);
    view.dispatch({ selection: { anchor: value.indexOf("with") } });

    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        blockLinkCopyRequest={{ requestId: 1 }}
      />,
    );

    expect(editorView(container).state.doc.toString()).toBe(value);
    expect(writeText).toHaveBeenCalledWith("[[#^existing-id]]");
  });

  it("does nothing when the cursor is not inside any eligible block", async () => {
    const writeText = vi.fn();
    Object.assign(navigator, { clipboard: { writeText } });
    const value = "<!-- hidden -->\n\nA paragraph.";
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        blockLinkCopyRequest={null}
      />,
    );
    const view = editorView(container);
    view.dispatch({ selection: { anchor: value.indexOf("hidden") } });

    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        blockLinkCopyRequest={{ requestId: 1 }}
      />,
    );

    expect(editorView(container).state.doc.toString()).toBe(value);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("does not re-apply the same requestId twice", async () => {
    const writeText = vi.fn();
    Object.assign(navigator, { clipboard: { writeText } });
    const value = "A paragraph.";
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        blockLinkCopyRequest={{ requestId: 1 }}
      />,
    );
    expect(writeText).toHaveBeenCalledTimes(1);

    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value={editorView(container).state.doc.toString()}
        {...baseEditorProps()}
        blockLinkCopyRequest={{ requestId: 1 }}
      />,
    );
    expect(writeText).toHaveBeenCalledTimes(1);
  });
});

describe("MarkdownEditor: blockLinkCreateRequest (F04 Phase 5e3's Create block link action)", () => {
  it("creates a new block id at the block containing the cursor, without touching the clipboard or the selection", async () => {
    const writeText = vi.fn();
    Object.assign(navigator, { clipboard: { writeText } });
    const value = "First paragraph.\n\nSecond paragraph, no marker yet.";
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        blockLinkCreateRequest={null}
      />,
    );
    const view = editorView(container);
    const cursorPos = value.indexOf("Second") + 3;
    view.dispatch({ selection: { anchor: cursorPos } });

    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        blockLinkCreateRequest={{ requestId: 1 }}
      />,
    );

    const finalView = editorView(container);
    const doc = finalView.state.doc.toString();
    expect(doc).toMatch(/Second paragraph, no marker yet\. \^b-[a-f0-9]{8}$/);
    expect(
      doc.startsWith("First paragraph.\n\nSecond paragraph, no marker yet."),
    ).toBe(true);
    expect(writeText).not.toHaveBeenCalled();
    expect(finalView.state.selection.main.head).toBe(cursorPos);
  });

  it("does nothing when the block at the cursor already has a unique id", async () => {
    const writeText = vi.fn();
    Object.assign(navigator, { clipboard: { writeText } });
    const value = "A paragraph with an id already. ^existing-id";
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        blockLinkCreateRequest={null}
      />,
    );
    const view = editorView(container);
    view.dispatch({ selection: { anchor: value.indexOf("with") } });

    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        blockLinkCreateRequest={{ requestId: 1 }}
      />,
    );

    expect(editorView(container).state.doc.toString()).toBe(value);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("does nothing when the cursor is not inside any eligible block", async () => {
    const writeText = vi.fn();
    Object.assign(navigator, { clipboard: { writeText } });
    const value = "<!-- hidden -->\n\nA paragraph.";
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        blockLinkCreateRequest={null}
      />,
    );
    const view = editorView(container);
    view.dispatch({ selection: { anchor: value.indexOf("hidden") } });

    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        blockLinkCreateRequest={{ requestId: 1 }}
      />,
    );

    expect(editorView(container).state.doc.toString()).toBe(value);
  });

  it("does not re-apply the same requestId twice", async () => {
    const value = "A paragraph.";
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        blockLinkCreateRequest={{ requestId: 1 }}
      />,
    );
    const firstDoc = editorView(container).state.doc.toString();
    expect(firstDoc).toMatch(/^A paragraph\. \^b-[a-f0-9]{8}$/);

    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value={firstDoc}
        {...baseEditorProps()}
        blockLinkCreateRequest={{ requestId: 1 }}
      />,
    );
    expect(editorView(container).state.doc.toString()).toBe(firstDoc);
  });

  it("copy and create requests are independent: creating does not consume a pending copy requestId or vice versa", async () => {
    const writeText = vi.fn();
    Object.assign(navigator, { clipboard: { writeText } });
    const value = "A paragraph.";
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        blockLinkCopyRequest={{ requestId: 1 }}
        blockLinkCreateRequest={null}
      />,
    );
    expect(writeText).toHaveBeenCalledTimes(1);

    const afterCopy = editorView(container).state.doc.toString();
    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value={afterCopy}
        {...baseEditorProps()}
        blockLinkCopyRequest={{ requestId: 1 }}
        blockLinkCreateRequest={{ requestId: 1 }}
      />,
    );

    expect(editorView(container).state.doc.toString()).toBe(afterCopy);
    expect(writeText).toHaveBeenCalledTimes(1);
  });
});

describe("MarkdownEditor: table command requests", () => {
  it("rewrites the scanner-confirmed table at the live cursor and does not repeat a request", () => {
    const value = "| A | B |\n| --- | --- |\n| one | two |";
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        tableCommandRequest={null}
      />,
    );
    const view = editorView(container);
    view.dispatch({ selection: { anchor: value.indexOf("one") } });

    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value={value}
        {...baseEditorProps()}
        tableCommandRequest={{ command: "add-column-right", requestId: 1 }}
      />,
    );
    const afterFirst = editorView(container).state.doc.toString();
    expect(afterFirst).toContain("| one |  | two |");

    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value={afterFirst}
        {...baseEditorProps()}
        tableCommandRequest={{ command: "add-column-right", requestId: 1 }}
      />,
    );
    expect(editorView(container).state.doc.toString()).toBe(afterFirst);
  });
});

describe("MarkdownEditor: onCursorChange", () => {
  it("reports the initial cursor position on mount", () => {
    const onCursorChange = vi.fn();
    render(
      <MarkdownEditor
        path="/vault/a.md"
        value="hello"
        {...baseEditorProps()}
        onCursorChange={onCursorChange}
      />,
    );
    expect(onCursorChange).toHaveBeenCalledWith(0);
  });

  it("reports the new cursor position after typing", () => {
    const onCursorChange = vi.fn();
    const { container } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="hello"
        {...baseEditorProps()}
        onCursorChange={onCursorChange}
      />,
    );
    const view = editorView(container);
    onCursorChange.mockClear();
    view.dispatch({
      changes: { from: 5, insert: "!" },
      selection: { anchor: 6 },
    });
    expect(onCursorChange).toHaveBeenCalledWith(6);
  });

  it("reports the new cursor position after a pure selection move", () => {
    const onCursorChange = vi.fn();
    const { container } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="hello world"
        {...baseEditorProps()}
        onCursorChange={onCursorChange}
      />,
    );
    const view = editorView(container);
    onCursorChange.mockClear();
    view.dispatch({ selection: { anchor: 8 } });
    expect(onCursorChange).toHaveBeenCalledWith(8);
  });

  it("reports the reset cursor position after switching files", () => {
    const onCursorChange = vi.fn();
    const { rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="first file"
        {...baseEditorProps()}
        onCursorChange={onCursorChange}
      />,
    );
    onCursorChange.mockClear();
    rerender(
      <MarkdownEditor
        path="/vault/b.md"
        value="second file"
        {...baseEditorProps()}
        onCursorChange={onCursorChange}
      />,
    );
    expect(onCursorChange).toHaveBeenCalledWith(0);
  });
});

describe("MarkdownEditor: RTL text direction", () => {
  function cmLines(container: Element): HTMLElement[] {
    return Array.from(editorView(container).dom.querySelectorAll(".cm-line"));
  }

  it("applies direction: rtl to a Hebrew line and leaves an English line unstyled", () => {
    const { container } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value={"Hello world\nשלום עולם"}
        {...baseEditorProps()}
      />,
    );
    const [line1, line2] = cmLines(container);
    expect(line1.style.direction).toBe("");
    expect(line2.style.direction).toBe("rtl");
    expect(line2.style.textAlign).toBe("right");
  });

  it("applies direction: rtl to an Arabic Markdown heading line", () => {
    const { container } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="# مرحبا بالعالم"
        {...baseEditorProps()}
      />,
    );
    const [line1] = cmLines(container);
    expect(line1.style.direction).toBe("rtl");
  });

  it("re-evaluates direction per line independently in a mixed-direction note", () => {
    const { container } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value={"שלום\nHello\nעולם"}
        {...baseEditorProps()}
      />,
    );
    const [line1, line2, line3] = cmLines(container);
    expect(line1.style.direction).toBe("rtl");
    expect(line2.style.direction).toBe("");
    expect(line3.style.direction).toBe("rtl");
  });

  it("keeps the editor perLineTextDirection facet enabled", () => {
    const { container } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="Hello"
        {...baseEditorProps()}
      />,
    );
    const view = editorView(container);
    expect(view.state.facet(EditorView.perLineTextDirection)).toBe(true);
  });
});

describe("MarkdownEditor: remembers cursor position across a file switch (F07 Phase 3 follow-up)", () => {
  it("restores the exact cursor position when switching back to a file with unchanged content", () => {
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="hello world"
        {...baseEditorProps()}
      />,
    );
    const view = editorView(container);
    view.dispatch({ selection: { anchor: 5, head: 5 } });

    rerender(
      <MarkdownEditor
        path="/vault/b.md"
        value="second file"
        {...baseEditorProps()}
      />,
    );
    expect(editorView(container).state.selection.main.head).toBe(0);

    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value="hello world"
        {...baseEditorProps()}
      />,
    );
    expect(editorView(container).state.selection.main.head).toBe(5);
    expect(editorView(container).state.selection.main.anchor).toBe(5);
  });

  it("restores a non-empty selection range, not just a collapsed cursor", () => {
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="hello world"
        {...baseEditorProps()}
      />,
    );
    editorView(container).dispatch({ selection: { anchor: 0, head: 5 } });

    rerender(
      <MarkdownEditor
        path="/vault/b.md"
        value="other"
        {...baseEditorProps()}
      />,
    );
    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value="hello world"
        {...baseEditorProps()}
      />,
    );

    const restored = editorView(container).state.selection.main;
    expect(restored.anchor).toBe(0);
    expect(restored.head).toBe(5);
  });

  it("ignores a cached position when the content length has changed since (stale guard)", () => {
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="hello world"
        {...baseEditorProps()}
      />,
    );
    editorView(container).dispatch({ selection: { anchor: 8, head: 8 } });

    rerender(
      <MarkdownEditor
        path="/vault/b.md"
        value="other"
        {...baseEditorProps()}
      />,
    );
    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value="hello world, edited"
        {...baseEditorProps()}
      />,
    );

    expect(editorView(container).state.selection.main.head).toBe(0);
  });

  it("restores a cursor position on initial mount when a prior instance already cached one for this exact path/content", () => {
    saveDocumentViewState("/vault/a.md", {
      anchor: 3,
      head: 3,
      scrollTop: 0,
      docLength: 11,
    });

    const { container } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="hello world"
        {...baseEditorProps()}
      />,
    );

    expect(editorView(container).state.selection.main.head).toBe(3);
  });

  it("does not let undo history preservation regress: the fresh-history-per-file guarantee still holds", () => {
    const { container, rerender } = render(
      <MarkdownEditor
        path="/vault/a.md"
        value="first file"
        {...baseEditorProps()}
      />,
    );
    rerender(
      <MarkdownEditor
        path="/vault/b.md"
        value="second file"
        {...baseEditorProps()}
      />,
    );
    rerender(
      <MarkdownEditor
        path="/vault/a.md"
        value="first file"
        {...baseEditorProps()}
      />,
    );

    const view = editorView(container);
    undo(view);
    expect(view.state.doc.toString()).toBe("first file");
  });
});

describe("MarkdownEditor: Copy block link with a denied clipboard", () => {
  it("does not leak an unhandled rejection and still inserts the block id", async () => {
    let writes = 0;
    const writeText = () => {
      writes += 1;
      return Promise.reject(new DOMException("denied", "NotAllowedError"));
    };
    Object.assign(navigator, { clipboard: { writeText } });
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", onUnhandled);
    try {
      const value = "Only paragraph.";
      const { container, rerender } = render(
        <MarkdownEditor
          path="/vault/a.md"
          value={value}
          {...baseEditorProps()}
          blockLinkCopyRequest={null}
        />,
      );
      rerender(
        <MarkdownEditor
          path="/vault/a.md"
          value={value}
          {...baseEditorProps()}
          blockLinkCopyRequest={{ requestId: 1 }}
        />,
      );
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(writes).toBe(1);
      expect(editorView(container).state.doc.toString()).toMatch(
        /\^b-[a-f0-9]{8}$/,
      );
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});
