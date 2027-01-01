import { useEffect, useRef } from "preact/hooks";
import {
  Compartment,
  EditorSelection,
  EditorState,
  Transaction,
} from "@codemirror/state";
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  drawSelection,
} from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import {
  searchKeymap,
  search,
  setSearchQuery,
  SearchQuery,
} from "@codemirror/search";
import { markdown } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { copyTextToClipboard } from "../lib/clipboard";
import {
  syntaxHighlighting,
  defaultHighlightStyle,
} from "@codemirror/language";
import {
  autocompletion,
  completionKeymap,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import { linkIndex, resolveWikilink } from "../linking/store";
import { escapeWikiLinkText } from "../linking/wikiSyntax";
import { fuzzyScore } from "../fuzzyMatch";
import { scanHeadings, type HeadingRecord } from "../markdown/headings";
import { scanBlockIds, type BlockRecord } from "../markdown/blocks";
import { readTextFile } from "../workspace/tauriBridge";
import {
  livePreviewExtension,
  highlightMarkdownExtension,
} from "./livePreview";
import { textDirectionExtension } from "./textDirection";
import {
  attachmentsInsertText,
  positionAfterEdits,
  type PastedOrDroppedFile,
} from "./attachments";
import { t } from "../i18n";
import { minimalChange } from "./textDiff";
import { parseSnippets, snippetExpansion } from "./snippets";
import {
  HIGHLIGHT_COLOR_CHOICES,
  insertHighlightColor,
} from "./highlightColors";
import { resolveBlockLinkAtCursor } from "./blockLinkActions";
import type {
  BlockLinkCopyRequest,
  BlockLinkCreateRequest,
} from "./blockLinkRequest";
import {
  tableEditAtCursor,
  type MarkdownTableCommand,
} from "../markdown/tableCommands";
import { slashCommandCompletions } from "./slashCommands";
import type { TableCommandRequest } from "./tableCommandRequest";
import {
  getDocumentViewState,
  saveDocumentViewState,
} from "../editorGroups/documentViewState";
import {
  spellCheckExtension,
  createNspellChecker,
} from "../spellcheck/spellCheck";

export interface MarkdownEditorProps {
  path: string;
  value: string;
  onChange: (value: string) => void;
  workspaceRoot: string;
  attachmentsFolder: string;
  pasteImagesEnabled: boolean;
  snippetsEnabled: boolean;
  snippets: string;
  spellcheckEnabled?: boolean;
  workspaceRootPath?: string;
  reveal?: { from: number; to: number; requestId: number } | null;
  insertRequest?: { text: string; requestId: number } | null;
  blockLinkCopyRequest?: BlockLinkCopyRequest | null;
  blockLinkCreateRequest?: BlockLinkCreateRequest | null;
  tableCommandRequest?: TableCommandRequest | null;
  onCursorChange?: (pos: number) => void;
  searchQuery?: string;
}

export function wikilinkCompletions(
  context: CompletionContext,
): CompletionResult | null {
  const match = context.matchBefore(/\[\[([^[\]\n#]*)$/);
  if (!match) return null;

  const query = match.text.slice(2).toLowerCase();
  const from = match.from + 2;

  const seenLabels = new Set<string>();
  const scored: {
    label: string;
    apply: string;
    type: string;
    score: number;
  }[] = [];
  const addOption = (label: string | undefined) => {
    if (!label || seenLabels.has(label)) return;
    const lower = label.toLowerCase();
    const score = query ? fuzzyScore(query, lower) : 1;
    if (score < 1) return;
    seenLabels.add(label);
    scored.push({ label, apply: `${label}]]`, type: "text", score });
  };

  for (const paths of linkIndex.value.pathsByNoteName.values()) {
    addOption(paths[0]?.split("/").pop()?.replace(/\.md$/i, ""));
  }
  for (const aliases of linkIndex.value.aliasesByPath.values()) {
    for (const alias of aliases) addOption(alias);
  }

  if (scored.length === 0) return null;
  scored.sort((a, b) => b.score - a.score);
  return {
    from,
    options: scored.map(({ label, apply, type }) => ({ label, apply, type })),
    filter: false,
  };
}

const HEADING_LINK_TRIGGER = /\[\[([^[\]\n#]*)#(?!\^)([^[\]\n]*)$/;

function headingCompletionOption(heading: HeadingRecord, isDuplicate: boolean) {
  return {
    label: heading.displayText,
    apply: `${escapeWikiLinkText(heading.displayText)}]]`,
    type: "text",
    detail: `H${heading.level} · line ${heading.line}${isDuplicate ? " · duplicate" : ""}`,
  };
}

export function headingLinkCompletions(path: string) {
  return async function (
    context: CompletionContext,
  ): Promise<CompletionResult | null> {
    const match = context.matchBefore(HEADING_LINK_TRIGGER);
    if (!match) return null;
    const groups = HEADING_LINK_TRIGGER.exec(match.text);
    if (!groups) return null;
    const [, noteName, headingQuery] = groups;
    const from = context.pos - headingQuery.length;

    let headings: HeadingRecord[];
    if (noteName === "") {
      headings = scanHeadings(context.state.doc.toString());
    } else {
      const targetPath = resolveWikilink(noteName);
      if (!targetPath) return null;
      if (targetPath === path) {
        headings = scanHeadings(context.state.doc.toString());
      } else {
        try {
          headings = scanHeadings(await readTextFile(targetPath));
        } catch {
          return null;
        }
      }
    }

    const query = headingQuery.trim().toLowerCase();
    const occurrenceCounts = new Map<string, number>();
    for (const heading of headings) {
      occurrenceCounts.set(
        heading.key,
        (occurrenceCounts.get(heading.key) ?? 0) + 1,
      );
    }

    const options = headings
      .filter((heading) => heading.displayText.toLowerCase().includes(query))
      .map((heading) =>
        headingCompletionOption(
          heading,
          (occurrenceCounts.get(heading.key) ?? 0) > 1,
        ),
      );

    if (options.length === 0) return null;
    return { from, options, filter: false };
  };
}

const BLOCK_LINK_TRIGGER = /\[\[([^[\]\n#]*)#\^([^[\]\n]*)$/;

function blockCompletionOption(
  block: BlockRecord,
  previewText: string,
  isDuplicate: boolean,
) {
  const preview =
    previewText.length > 60 ? `${previewText.slice(0, 60)}…` : previewText;
  return {
    label: block.id,
    apply: `${block.id}]]`,
    type: "text",
    detail: `${preview} · line ${block.line}${isDuplicate ? " · duplicate" : ""}`,
  };
}

export function blockLinkCompletions(path: string) {
  return async function (
    context: CompletionContext,
  ): Promise<CompletionResult | null> {
    const match = context.matchBefore(BLOCK_LINK_TRIGGER);
    if (!match) return null;
    const groups = BLOCK_LINK_TRIGGER.exec(match.text);
    if (!groups) return null;
    const [, noteName, idQuery] = groups;
    const from = context.pos - idQuery.length;

    let docText: string;
    if (noteName === "") {
      docText = context.state.doc.toString();
    } else {
      const targetPath = resolveWikilink(noteName);
      if (!targetPath) return null;
      if (targetPath === path) {
        docText = context.state.doc.toString();
      } else {
        try {
          docText = await readTextFile(targetPath);
        } catch {
          return null;
        }
      }
    }

    const blocks = scanBlockIds(docText);
    const query = idQuery.trim().toLowerCase();
    const occurrenceCounts = new Map<string, number>();
    for (const block of blocks) {
      occurrenceCounts.set(
        block.key,
        (occurrenceCounts.get(block.key) ?? 0) + 1,
      );
    }

    const options = blocks
      .filter((block) => block.id.toLowerCase().includes(query))
      .map((block) =>
        blockCompletionOption(
          block,
          docText.slice(block.contentFrom, block.contentTo).trim(),
          (occurrenceCounts.get(block.key) ?? 0) > 1,
        ),
      );

    if (options.length === 0) return null;
    return { from, options, filter: false };
  };
}

export function highlightColorCompletions() {
  return function (context: CompletionContext): CompletionResult | null {
    const m = context.state.sliceDoc(
      Math.max(0, context.pos - 40),
      context.pos,
    );
    const match = /(^|\s)==([^=\s]*)$/u.exec(m);
    if (!match) return null;
    const typed = match[2];
    const from = context.pos - (2 + typed.length);

    const options: CompletionResult["options"] = [
      {
        label: "Highlight (plain)",
        apply: insertHighlightColor(typed, undefined).text,
        type: "text",
      },
      ...HIGHLIGHT_COLOR_CHOICES.map((choice) => ({
        label: `Highlight (${choice.label})`,
        apply: insertHighlightColor(typed, choice.color).text,
        type: "text",
      })),
    ];

    return { from, options, filter: false };
  };
}

async function fileToBytes(file: File): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer());
}
function pasteImageFiles(clipboardData: DataTransfer): File[] {
  return Array.from(clipboardData.items)
    .filter((item) => item.type.startsWith("image/"))
    .map((item) => item.getAsFile())
    .filter((file): file is File => file !== null);
}

function droppedImageFiles(dataTransfer: DataTransfer): File[] {
  return Array.from(dataTransfer.files).filter((file) =>
    file.type.startsWith("image/"),
  );
}

interface AttachmentSettings {
  workspaceRoot: string;
  attachmentsFolder: string;
  pasteImagesEnabled: boolean;
}

interface SnippetSettings {
  enabled: boolean;
  source: string;
}

function snippetKeymap(settingsRef: { current: SnippetSettings }) {
  return keymap.of([
    {
      key: "Tab",
      run(view) {
        if (!settingsRef.current.enabled || !view.state.selection.main.empty)
          return false;
        const cursor = view.state.selection.main.from;
        const expansion = snippetExpansion(
          view.state.doc.sliceString(0, cursor),
          parseSnippets(settingsRef.current.source),
        );
        if (!expansion) return false;
        const from = expansion.from;
        view.dispatch({
          changes: { from, to: cursor, insert: expansion.replacement },
          selection: { anchor: from + expansion.replacement.length },
        });
        return true;
      },
    },
  ]);
}

function imageAttachmentExtension(
  path: string,
  settingsRef: { current: AttachmentSettings },
  onChangeRef: { current: (value: string) => void },
  shownPathRef: { current: string },
) {
  async function insertFiles(view: EditorView, files: File[], atPos: number) {
    if (files.length === 0) return;
    const { workspaceRoot, attachmentsFolder } = settingsRef.current;
    const changeNote = onChangeRef.current;
    const textAtPaste = view.state.doc.toString();
    const pastedFiles: PastedOrDroppedFile[] = await Promise.all(
      files.map(async (file) => ({
        bytes: await fileToBytes(file),
        mimeType: file.type,
        originalName: file.name,
      })),
    );
    const insertText = await attachmentsInsertText(pastedFiles, {
      notePath: path,
      workspaceRoot,
      attachmentsFolder,
      now: Date.now(),
    });
    if (!insertText) return;

    if (view.dom.isConnected && shownPathRef.current === path) {
      const pos = positionAfterEdits(
        textAtPaste,
        view.state.doc.toString(),
        atPos,
      );
      view.dispatch({
        changes: { from: pos, insert: insertText },
        selection: { anchor: pos + insertText.length },
      });
      return;
    }
    let content: string;
    try {
      const { latestNoteContent } =
        await import("../workspace/latestNoteContent");
      content = await latestNoteContent(path);
    } catch {
      window.alert(t("editor.imageNotInserted", { note: path }));
      return;
    }
    const pos = positionAfterEdits(textAtPaste, content, atPos);
    changeNote(content.slice(0, pos) + insertText + content.slice(pos));
  }

  return EditorView.domEventHandlers({
    paste(event, view) {
      if (!settingsRef.current.pasteImagesEnabled || !event.clipboardData)
        return false;
      const files = pasteImageFiles(event.clipboardData);
      if (files.length === 0) return false;

      event.preventDefault();
      void insertFiles(view, files, view.state.selection.main.from);
      return true;
    },
    drop(event, view) {
      if (!settingsRef.current.pasteImagesEnabled || !event.dataTransfer)
        return false;
      const files = droppedImageFiles(event.dataTransfer);
      if (files.length === 0) return false;

      event.preventDefault();
      const pos =
        view.posAtCoords({ x: event.clientX, y: event.clientY }) ??
        view.state.selection.main.from;
      void insertFiles(view, files, pos);
      return true;
    },
  });
}

function buildExtensions(
  path: string,
  onChangeRef: { current: (value: string) => void },
  attachmentSettingsRef: { current: AttachmentSettings },
  snippetSettingsRef: { current: SnippetSettings },
  onCursorChangeRef: { current: ((pos: number) => void) | undefined },
  readOnlyCompartment: Compartment,
  searchCompartment: Compartment,
  shownPathRef: { current: string },
  spellcheckEnabled: boolean,
  spellcheckAffRef: { current: string },
  spellcheckDicRef: { current: string },
) {
  return [
    readOnlyCompartment.of([
      EditorState.readOnly.of(false),
      EditorView.editable.of(true),
    ]),
    searchCompartment.of([search()]),
    EditorState.transactionFilter.of((transaction) => {
      if (
        transaction.docChanged &&
        transaction.startState.facet(EditorState.readOnly) &&
        !transaction.annotation(Transaction.remote)
      ) {
        return [];
      }
      return transaction;
    }),
    lineNumbers(),
    highlightActiveLine(),
    drawSelection(),
    history(),
    autocompletion({
      override: [
        slashCommandCompletions,
        wikilinkCompletions,
        headingLinkCompletions(path),
        blockLinkCompletions(path),
        highlightColorCompletions(),
      ],
    }),
    keymap.of([
      ...defaultKeymap,
      ...historyKeymap,
      ...searchKeymap,
      ...completionKeymap,
    ]),
    markdown({
      codeLanguages: languages,
      extensions: [highlightMarkdownExtension],
    }),
    syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
    livePreviewExtension,
    textDirectionExtension,
    imageAttachmentExtension(
      path,
      attachmentSettingsRef,
      onChangeRef,
      shownPathRef,
    ),
    snippetKeymap(snippetSettingsRef),
    EditorView.lineWrapping,
    EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        onChangeRef.current(update.state.doc.toString());
      }
      if (update.docChanged || update.selectionSet) {
        onCursorChangeRef.current?.(update.state.selection.main.head);
      }
    }),
    EditorView.theme({
      "&": { height: "100%", fontSize: "var(--content-font-size)" },
      "&.cm-focused": { outlineColor: "var(--color-focus)" },
      ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.6" },
      ".cm-content": {
        padding: "var(--space-4)",
        caretColor: "var(--color-focus)",
      },
      ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--color-focus)" },
      ".cm-gutters": {
        backgroundColor: "var(--bg-sunken) !important",
        color: "var(--text-faint) !important",
        border: "none !important",
      },
      ".cm-activeLineGutter, .cm-activeLine": {
        backgroundColor: "var(--bg-hover) !important",
      },
      ".cm-selectionBackground": {
        backgroundColor: "var(--color-accent-soft) !important",
      },
      ".cm-searchMatch": {
        backgroundColor: "var(--color-accent-soft) !important",
      },
      ".cm-searchMatch.cm-searchMatch-selected": {
        backgroundColor: "var(--color-accent) !important",
        color: "var(--color-on-accent) !important",
      },
      ".cm-selectionMatch": {
        backgroundColor: "var(--color-accent-soft) !important",
      },
      ".cm-matchingBracket, .cm-nonmatchingBracket": {
        backgroundColor: "var(--bg-hover) !important",
      },
    }),
    spellCheckExtension(() => {
      const aff = spellcheckAffRef.current;
      const dic = spellcheckDicRef.current;
      if (!aff || !dic) return null;
      return createNspellChecker(aff, dic);
    }, spellcheckEnabled),
  ];
}

export function MarkdownEditor({
  path,
  value,
  onChange,
  workspaceRoot,
  attachmentsFolder,
  pasteImagesEnabled,
  snippetsEnabled,
  snippets,
  spellcheckEnabled = false,
  workspaceRootPath,
  reveal,
  insertRequest,
  blockLinkCopyRequest,
  blockLinkCreateRequest,
  tableCommandRequest,
  onCursorChange,
  searchQuery,
}: MarkdownEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const pathRef = useRef(path);
  pathRef.current = path;
  const shownPathRef = useRef(path);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onCursorChangeRef = useRef(onCursorChange);
  onCursorChangeRef.current = onCursorChange;
  const attachmentSettingsRef = useRef<AttachmentSettings>({
    workspaceRoot,
    attachmentsFolder,
    pasteImagesEnabled,
  });
  attachmentSettingsRef.current = {
    workspaceRoot,
    attachmentsFolder,
    pasteImagesEnabled,
  };
  const readOnlyCompartmentRef = useRef(new Compartment());
  const searchCompartmentRef = useRef(new Compartment());
  const snippetSettingsRef = useRef<SnippetSettings>({
    enabled: snippetsEnabled,
    source: snippets,
  });
  snippetSettingsRef.current = { enabled: snippetsEnabled, source: snippets };
  const spellcheckAffRef = useRef("");
  const spellcheckDicRef = useRef("");

  useEffect(() => {
    if (!spellcheckEnabled || !workspaceRootPath) return;
    const affPath = `${workspaceRootPath}/.leotheca/dictionary.aff`;
    const dicPath = `${workspaceRootPath}/.leotheca/dictionary.dic`;
    let cancelled = false;
    void (async () => {
      try {
        const [aff, dic] = await Promise.all([
          readTextFile(affPath),
          readTextFile(dicPath),
        ]);
        if (!cancelled) {
          spellcheckAffRef.current = aff;
          spellcheckDicRef.current = dic;
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [spellcheckEnabled, workspaceRootPath]);

  useEffect(() => {
    if (!hostRef.current) return;

    const state = EditorState.create({
      doc: value,
      extensions: buildExtensions(
        path,
        onChangeRef,
        attachmentSettingsRef,
        snippetSettingsRef,
        onCursorChangeRef,
        readOnlyCompartmentRef.current,
        searchCompartmentRef.current,
        shownPathRef,
        spellcheckEnabled,
        spellcheckAffRef,
        spellcheckDicRef,
      ),
    });

    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;

    const initialCached = getDocumentViewState(path, value.length);
    if (initialCached) {
      view.dispatch({
        selection: EditorSelection.single(
          initialCached.anchor,
          initialCached.head,
        ),
      });
      view.scrollDOM.scrollTop = initialCached.scrollTop;
    }

    onCursorChangeRef.current?.(view.state.selection.main.head);

    if (searchQuery) {
      view.dispatch({
        effects: setSearchQuery.of(new SearchQuery({ search: searchQuery })),
      });
    }

    return () => {
      saveDocumentViewState(pathRef.current, {
        anchor: view.state.selection.main.anchor,
        head: view.state.selection.main.head,
        scrollTop: view.scrollDOM.scrollTop,
        docLength: view.state.doc.length,
      });
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  const isFirstPathRef = useRef(true);
  useEffect(() => {
    if (isFirstPathRef.current) {
      isFirstPathRef.current = false;
      return;
    }
    const view = viewRef.current;
    if (!view) return;

    saveDocumentViewState(shownPathRef.current, {
      anchor: view.state.selection.main.anchor,
      head: view.state.selection.main.head,
      scrollTop: view.scrollDOM.scrollTop,
      docLength: view.state.doc.length,
    });

    view.setState(
      EditorState.create({
        doc: value,
        extensions: buildExtensions(
          path,
          onChangeRef,
          attachmentSettingsRef,
          snippetSettingsRef,
          onCursorChangeRef,
          readOnlyCompartmentRef.current,
          searchCompartmentRef.current,
          shownPathRef,
          spellcheckEnabled,
          spellcheckAffRef,
          spellcheckDicRef,
        ),
      }),
    );

    const cached = getDocumentViewState(path, value.length);
    if (cached) {
      view.dispatch({
        selection: EditorSelection.single(cached.anchor, cached.head),
      });
      view.scrollDOM.scrollTop = cached.scrollTop;
    }

    onCursorChangeRef.current?.(view.state.selection.main.head);

    if (searchQuery) {
      view.dispatch({
        effects: setSearchQuery.of(new SearchQuery({ search: searchQuery })),
      });
    }
    shownPathRef.current = path;
  }, [path]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: readOnlyCompartmentRef.current.reconfigure([
        EditorState.readOnly.of(false),
        EditorView.editable.of(true),
      ]),
    });
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === value) return;
    const change = minimalChange(current, value);
    view.dispatch({
      changes: change,
      annotations: Transaction.remote.of(true),
    });
  }, [value]);

  const lastRevealIdRef = useRef<number | null>(null);
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !reveal || reveal.requestId === lastRevealIdRef.current)
      return;
    lastRevealIdRef.current = reveal.requestId;
    const docLength = view.state.doc.length;
    const from = Math.min(Math.max(reveal.from, 0), docLength);
    const to = Math.min(Math.max(reveal.to, from), docLength);
    view.dispatch({
      selection: EditorSelection.range(from, to),
      scrollIntoView: true,
    });
  }, [reveal]);

  const lastInsertIdRef = useRef<number | null>(null);
  useEffect(() => {
    const view = viewRef.current;
    if (
      !view ||
      !insertRequest ||
      insertRequest.requestId === lastInsertIdRef.current
    )
      return;
    lastInsertIdRef.current = insertRequest.requestId;
    const { from, to } = view.state.selection.main;
    view.dispatch({
      changes: { from, to, insert: insertRequest.text },
      selection: { anchor: from + insertRequest.text.length },
      scrollIntoView: true,
    });
  }, [insertRequest]);

  const lastBlockLinkRequestIdRef = useRef<number | null>(null);
  useEffect(() => {
    const view = viewRef.current;
    if (
      !view ||
      !blockLinkCopyRequest ||
      blockLinkCopyRequest.requestId === lastBlockLinkRequestIdRef.current
    ) {
      return;
    }
    lastBlockLinkRequestIdRef.current = blockLinkCopyRequest.requestId;
    const cursor = view.state.selection.main.head;
    const resolution = resolveBlockLinkAtCursor(
      view.state.doc.toString(),
      cursor,
    );
    if (!resolution) return;
    if (resolution.insertion) {
      view.dispatch({
        changes: {
          from: resolution.insertion.from,
          insert: resolution.insertion.text,
        },
      });
    }
    void copyTextToClipboard(resolution.linkText);
  }, [blockLinkCopyRequest]);

  const lastBlockLinkCreateRequestIdRef = useRef<number | null>(null);
  useEffect(() => {
    const view = viewRef.current;
    if (
      !view ||
      !blockLinkCreateRequest ||
      blockLinkCreateRequest.requestId ===
        lastBlockLinkCreateRequestIdRef.current
    ) {
      return;
    }
    lastBlockLinkCreateRequestIdRef.current = blockLinkCreateRequest.requestId;
    const cursor = view.state.selection.main.head;
    const resolution = resolveBlockLinkAtCursor(
      view.state.doc.toString(),
      cursor,
    );
    if (!resolution?.insertion) return;
    view.dispatch({
      changes: {
        from: resolution.insertion.from,
        insert: resolution.insertion.text,
      },
    });
  }, [blockLinkCreateRequest]);

  const lastTableCommandRequestIdRef = useRef<number | null>(null);
  useEffect(() => {
    const view = viewRef.current;
    if (
      !view ||
      !tableCommandRequest ||
      tableCommandRequest.requestId === lastTableCommandRequestIdRef.current
    ) {
      return;
    }
    lastTableCommandRequestIdRef.current = tableCommandRequest.requestId;
    const edit = tableEditAtCursor(
      view.state.doc.toString(),
      view.state.selection.main.head,
      tableCommandRequest.command as MarkdownTableCommand,
    );
    if (edit) view.dispatch({ changes: edit, scrollIntoView: true });
  }, [tableCommandRequest]);

  return <div class="markdown-editor" ref={hostRef} />;
}
