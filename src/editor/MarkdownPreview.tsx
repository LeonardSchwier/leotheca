import { useEffect, useMemo, useRef } from "preact/hooks";
import { marked, type Tokens } from "marked";
import { copyTextToClipboard } from "../lib/clipboard";
import DOMPurify from "dompurify";
import katex from "katex";
import "katex/dist/katex.min.css";
import {
  setMermaidRenderingEnabled,
  renderMermaidToSvg,
  mermaidErrorHtml,
  watchAppMermaidTheme,
  type MermaidTheme,
} from "../markdown/mermaid";
import { mountMermaidFigure } from "../markdown/mermaidFigure";
import { fileNameFromPath, resolveWikilink } from "../linking/store";
import {
  parseWikiLinks,
  type WikiLinkFragment,
  type WikiLinkRecord,
} from "../linking/wikiSyntax";
import {
  crossNoteBlocksFor,
  crossNoteHeadingsFor,
  resolveBlockFragment,
  resolveHeadingFragment,
  resolveWikiLinkTarget,
} from "../linking/wikiResolver";
import { scanHeadings, type HeadingRecord } from "../markdown/headings";
import { scanBlockIds, type BlockRecord } from "../markdown/blocks";
import {
  detectHighlightColor,
  highlightClassName,
} from "../markdown/highlight";
import { frontmatterBodyStart } from "./frontmatterEdits";
import { requestOutlineReveal } from "../outline/outlineNavigation";
import { workspacePath } from "../settings/store";
import { dirname, resolvePathWithinWorkspace } from "../workspace/paths";
import {
  fileSrc,
  isNativePlatform,
  openExternalLink,
  readTextFile,
} from "../workspace/tauriBridge";
import { classifyPreviewLink } from "./previewLinks";
import { t } from "../i18n";
import {
  PREVIEW_SANITIZE_OPTIONS,
  addPreviewHooks,
  sanitizePreviewHtml,
} from "./previewSanitizer";
import { addAutoTextDirection } from "./textDirection";
import "../linking/linking.css";

marked.setOptions({ gfm: true, breaks: false });

const previewPurifier = DOMPurify(window);
addPreviewHooks(previewPurifier);

function wrapCaseInsensitiveMatches(
  text: string,
  query: string,
  foldedQuery: string,
): string {
  const length = query.length;
  let result = "";
  let copiedUpTo = 0;
  let index = 0;
  while (index + length <= text.length) {
    if (text.slice(index, index + length).toLowerCase() === foldedQuery) {
      result += text.slice(copiedUpTo, index);
      result += `<span class="search-highlight">${escapeHtml(text.slice(index, index + length))}</span>`;
      index += length;
      copiedUpTo = index;
    } else {
      index += 1;
    }
  }
  return result + text.slice(copiedUpTo);
}

function highlightSearchMatches(html: string, query: string): string {
  if (!query) return html;

  const foldedQuery = query.toLowerCase();

  const parts = html.split(
    /(<[^>]+>|&(?:[a-zA-Z][a-zA-Z0-9]*|#\d+|#x[0-9a-fA-F]+);)/g,
  );

  return parts
    .map((part) => {
      if (part.startsWith("<") || part.startsWith("&")) {
        return part;
      }
      return wrapCaseInsensitiveMatches(part, query, foldedQuery);
    })
    .join("");
}

let mathRenderingActive = true;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function parseMarkdownSafely(text: string): string {
  try {
    return marked.parse(text, { async: false }) as string;
  } catch (error) {
    console.warn(
      "Markdown preview fell back to plain text",
      error instanceof Error ? error.name : "parse error",
    );
    return `<pre class="preview-parse-fallback">${escapeHtml(text)}</pre>`;
  }
}

function renderMath(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, { throwOnError: false, displayMode });
  } catch {
    return escapeHtml(displayMode ? `$$${tex}$$` : `$${tex}$`);
  }
}

const BLOCK_MATH = /^\$\$([\s\S]+?)\$\$/;

const INLINE_MATH = /^\$((?!\s)(?:\\\$|[^$\n])+?)(?<!\s)\$(?!\$)/;

interface FootnoteState {
  definitions: Map<string, string>;
  order: string[];
  numbers: Map<string, number>;
}

let footnoteState: FootnoteState = {
  definitions: new Map(),
  order: [],
  numbers: new Map(),
};

function resetFootnoteState(definitions: Map<string, string>): void {
  footnoteState = { definitions, order: [], numbers: new Map() };
}

function slugifyFootnoteId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "-");
}

const FOOTNOTE_DEFINITION_START = /^\[\^([^\]\s]+)\]:[ \t]?(.*)$/;

const HIGHLIGHT_INLINE = /^==(?!=)(?!\s)([\s\S]+?)(?<!\s)==(?!=)/;

const FOOTNOTE_FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;

function extractFootnoteDefinitions(text: string): {
  text: string;
  definitions: Map<string, string>;
} {
  const lines = text.split("\n");
  const definitions = new Map<string, string>();
  const keptLines: string[] = [];

  let index = 0;
  let inFence = false;
  let fenceChar = "";
  let fenceLength = 0;
  while (index < lines.length) {
    const line = lines[index];

    if (inFence) {
      keptLines.push(line);
      const close = FOOTNOTE_FENCE_RE.exec(line);
      if (
        close &&
        close[1][0] === fenceChar &&
        close[1].length >= fenceLength &&
        line.trim() === close[1]
      ) {
        inFence = false;
      }
      index += 1;
      continue;
    }
    const open = FOOTNOTE_FENCE_RE.exec(line);
    if (open) {
      keptLines.push(line);
      inFence = true;
      fenceChar = open[1][0];
      fenceLength = open[1].length;
      index += 1;
      continue;
    }

    const start = FOOTNOTE_DEFINITION_START.exec(line);
    if (!start) {
      keptLines.push(line);
      index += 1;
      continue;
    }

    const [, rawId, firstLine] = start;
    const bodyLines = [firstLine];
    index += 1;
    let pendingBlankLines = 0;
    while (index < lines.length) {
      const candidate = lines[index];
      if (candidate.trim() === "") {
        pendingBlankLines += 1;
        index += 1;
        continue;
      }
      if (/^(?: {4}|\t)/.test(candidate)) {
        for (let blank = 0; blank < pendingBlankLines; blank += 1)
          bodyLines.push("");
        pendingBlankLines = 0;
        bodyLines.push(candidate.replace(/^(?: {4}|\t)/, ""));
        index += 1;
        continue;
      }
      break;
    }
    for (let blank = 0; blank < pendingBlankLines; blank += 1)
      keptLines.push("");

    if (!definitions.has(rawId)) {
      definitions.set(rawId, bodyLines.join("\n").trim());
    }
  }

  return { text: keptLines.join("\n"), definitions };
}

function renderFootnotesSection(): string {
  if (footnoteState.order.length === 0) return "";

  const items = footnoteState.order
    .map((id) => {
      const slug = slugifyFootnoteId(id);
      const body = footnoteState.definitions.get(id) ?? "";
      const bodyHtml = parseMarkdownSafely(body).trim();
      const singleParagraph = /^<p>([\s\S]*)<\/p>$/.exec(bodyHtml);
      const backref = `<a href="#fnref-${slug}" class="footnote-backref" aria-label="Back to reference">↩</a>`;
      const content = singleParagraph
        ? `<p>${singleParagraph[1]} ${backref}</p>`
        : `${bodyHtml}<p>${backref}</p>`;
      return `<li id="fn-${slug}">${content}</li>`;
    })
    .join("");

  return `<section class="footnotes"><hr />\n<ol>${items}</ol>\n</section>`;
}

marked.use({
  extensions: [
    {
      name: "blockMath",
      level: "block",
      start: (src: string) => src.match(/\$\$/)?.index,
      tokenizer(src: string) {
        if (!mathRenderingActive) return undefined;
        const match = BLOCK_MATH.exec(src);
        if (!match) return undefined;
        return { type: "blockMath", raw: match[0], text: match[1].trim() };
      },
      renderer: (token: Tokens.Generic) =>
        renderMath(token.text as string, true),
    },
    {
      name: "inlineMath",
      level: "inline",
      start: (src: string) => src.indexOf("$"),
      tokenizer(src: string) {
        if (!mathRenderingActive) return undefined;
        const match = INLINE_MATH.exec(src);
        if (!match) return undefined;
        return { type: "inlineMath", raw: match[0], text: match[1] };
      },
      renderer: (token: Tokens.Generic) =>
        renderMath(token.text as string, false),
    },
    {
      name: "footnoteRef",
      level: "inline",
      start: (src: string) => src.indexOf("[^"),
      tokenizer(src: string) {
        const match = /^\[\^([^\]\s]+)\]/.exec(src);
        if (!match) return undefined;
        const id = match[1];
        if (!footnoteState.definitions.has(id)) return undefined;
        return { type: "footnoteRef", raw: match[0], id };
      },
      renderer(token: Tokens.Generic) {
        const id = token.id as string;
        let number = footnoteState.numbers.get(id);
        if (number === undefined) {
          number = footnoteState.numbers.size + 1;
          footnoteState.numbers.set(id, number);
          footnoteState.order.push(id);
        }
        const slug = slugifyFootnoteId(id);
        return `<sup class="footnote-ref"><a href="#fn-${slug}" id="fnref-${slug}">${number}</a></sup>`;
      },
    },
    {
      name: "highlight",
      level: "inline",
      start: (src: string) => src.indexOf("=="),
      tokenizer(src: string) {
        const match = HIGHLIGHT_INLINE.exec(src);
        if (!match) return undefined;
        const { color, text } = detectHighlightColor(match[1]);
        return {
          type: "highlight",
          raw: match[0],
          color,
          tokens: this.lexer.inlineTokens(text),
        };
      },
      renderer(token: Tokens.Generic) {
        const inner = this.parser.parseInline(
          (token.tokens as Tokens.Generic[]) ?? [],
        );
        const className = highlightClassName(
          "lt-highlight",
          token.color as string | undefined,
        );
        return `<mark class="${className}">${inner}</mark>`;
      },
    },
  ],
});

export interface MarkdownPreviewProps {
  source: string;
  onOpenFile?: (
    path: string,
    name: string,
    options?: {
      headingKey?: string;
      blockId?: string;
      otherGroup?: boolean;
      sourceNotePath?: string;
    },
  ) => void;
  mathRenderingEnabled?: boolean;
  mermaidRenderingEnabled?: boolean;
  headingLinksEnabled?: boolean;
  notePath?: string;
  onActiveHeadingChange?: (index: number | undefined) => void;
  onDirectInteraction?: () => void;
  searchQuery?: string;
  onImageClick?: (src: string, alt: string) => void;
}

const READING_THRESHOLD_FRACTION = 0.25;

const ATTACHMENT_SRC_PREFIX = "#leotheca-attachment=";
const ATTACHMENT_READ_CONCURRENCY = 6;

const MAX_EMBED_DEPTH = 3;
const MAX_EMBED_INSTANCES = 25;
const MAX_EMBED_BYTES = 1024 * 1024;

const EMBED_LOAD_TIMEOUT_MS = 8000;
const BLOCK_COPY_LONG_PRESS_MS = 550;
const BLOCK_COPY_LONG_PRESS_MOVE_PX = 8;

function readEmbedNoteWithTimeout(
  path: string,
  timeoutMs: number,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`embed load timed out after ${timeoutMs}ms: ${path}`));
    }, timeoutMs);
    readTextFile(path).then(
      (content) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(content);
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

function isLocalRelativeTarget(target: string): boolean {
  return !/^[a-z][a-z0-9+.-]*:/i.test(target) && !target.startsWith("//");
}

const QUOTED_TITLE_SUFFIX = /^\s+"[^"]*"$/;
const IMAGE_MARKDOWN = /!\[([^\]]*)\]\(([^)]+)\)/g;

function decodeLinkDestination(destination: string): string {
  try {
    return decodeURIComponent(destination);
  } catch {
    return destination;
  }
}

function encodeAttachmentSrc(path: string): string {
  return encodeURIComponent(path).replace(/\(/g, "%28").replace(/\)/g, "%29");
}

function markLocalImageAttachments(
  source: string,
  noteDir: string | null,
  workspaceRoot: string | null,
): string {
  if (!noteDir || !workspaceRoot) return source;
  return source.replace(
    IMAGE_MARKDOWN,
    (match, alt: string, rawTarget: string) => {
      const trimmed = rawTarget.trim();
      const targetEnd = trimmed.search(/\s/);
      const target = targetEnd === -1 ? trimmed : trimmed.slice(0, targetEnd);
      const titleSuffix = targetEnd === -1 ? "" : trimmed.slice(targetEnd);
      if (!target) return match;
      if (titleSuffix && !QUOTED_TITLE_SUFFIX.test(titleSuffix)) return match;
      if (!isLocalRelativeTarget(target)) return match;

      const containedPath = resolvePathWithinWorkspace(
        workspaceRoot,
        noteDir,
        decodeLinkDestination(target),
      );
      if (!containedPath) return match;
      return `![${alt}](${ATTACHMENT_SRC_PREFIX}${encodeAttachmentSrc(containedPath)}${titleSuffix})`;
    },
  );
}

function escapeWikilinkLabel(text: string): string {
  return text.replace(/([\\[\]])/g, "\\$1");
}

function renderWikilinksLegacy(source: string): string {
  return source.replace(/\[\[([^\]]+)\]\]/g, (match, rawTarget: string) => {
    const target = rawTarget.trim();
    if (!target) return match;

    const label = escapeWikilinkLabel(target);
    const resolved = resolveWikilink(target);
    const href = `#leotheca-wikilink=${encodeURIComponent(target)}${resolved ? "&resolved=1" : ""}`;
    return `[${label}](${href})`;
  });
}

function buildWikilinkHref(fields: {
  target: string;
  resolved: boolean;
  fragmentKind?: "heading" | "block";
  fragment?: string;
  headingStatus?: "resolved" | "missing" | "ambiguous";
  blockStatus?: "resolved" | "missing" | "ambiguous";
}): string {
  const params = new URLSearchParams();
  params.set("leotheca-wikilink", fields.target);
  if (fields.resolved) params.set("resolved", "1");
  if (fields.fragmentKind) params.set("fragmentKind", fields.fragmentKind);
  if (fields.fragment !== undefined) params.set("fragment", fields.fragment);
  if (fields.headingStatus) params.set("headingStatus", fields.headingStatus);
  if (fields.blockStatus) params.set("blockStatus", fields.blockStatus);
  return `#${params.toString()}`;
}

interface ParsedWikilinkHref {
  target: string;
  resolved: boolean;
  fragmentKind?: "heading" | "block";
  fragment?: string;
  headingStatus?: "resolved" | "missing" | "ambiguous";
  blockStatus?: "resolved" | "missing" | "ambiguous";
}

function parseWikilinkHref(href: string): ParsedWikilinkHref {
  const raw = href.startsWith("#") ? href.slice(1) : href;
  const params = new URLSearchParams(raw);
  const fragmentKind = params.get("fragmentKind");
  const headingStatus = params.get("headingStatus");
  const blockStatus = params.get("blockStatus");
  const asStatus = (value: string | null) =>
    value === "resolved" || value === "missing" || value === "ambiguous"
      ? value
      : undefined;
  return {
    target: params.get("leotheca-wikilink") ?? "",
    resolved: params.get("resolved") === "1",
    fragmentKind:
      fragmentKind === "heading" || fragmentKind === "block"
        ? fragmentKind
        : undefined,
    fragment: params.get("fragment") ?? undefined,
    headingStatus: asStatus(headingStatus),
    blockStatus: asStatus(blockStatus),
  };
}

function defaultWikilinkLabel(
  record: WikiLinkRecord,
  headingStatus: "resolved" | "missing" | "ambiguous" | undefined,
): string {
  if (!record.fragment) return record.noteTarget;
  if (record.fragment.kind === "heading" && headingStatus === "resolved")
    return record.fragment.value;
  const marker = record.fragment.kind === "block" ? "^" : "";
  return record.noteTarget
    ? `${record.noteTarget}#${marker}${record.fragment.value}`
    : `#${marker}${record.fragment.value}`;
}

function escapeAttr(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

interface EmbedBudget {
  instancesRemaining: number;
  bytesRemaining: number;
}

function createEmbedBudget(): EmbedBudget {
  return {
    instancesRemaining: MAX_EMBED_INSTANCES,
    bytesRemaining: MAX_EMBED_BYTES,
  };
}

interface EmbedRecursionState {
  embedDepth: number;
  embedAncestryPaths: readonly string[];
  embedBudget: EmbedBudget;
  crossNoteEmbedsOut: CrossNoteEmbedRequest[];
}

interface RenderContext {
  currentHeadings: HeadingRecord[];
  currentBlocks: BlockRecord[];
  currentNotePath: string | undefined;
  pristineNoteSource: string;
  noteDir: string | null;
  workspaceRoot: string | null;
  embedRecursion: EmbedRecursionState;
}

interface CrossNoteEmbedRequest {
  notePath: string;
  fragment?: WikiLinkFragment;
  nextRecursion: EmbedRecursionState;
}

type EmbedExtraction =
  | { status: "ok"; text: string; sectionLabel?: string }
  | { status: "missing-heading" }
  | { status: "ambiguous-heading" }
  | { status: "missing-block" }
  | { status: "ambiguous-block" };

function extractEmbedSection(
  content: string,
  fragment: WikiLinkFragment | undefined,
  headings: HeadingRecord[],
  blocks: BlockRecord[],
): EmbedExtraction {
  if (!fragment) {
    return {
      status: "ok",
      text: content.slice(frontmatterBodyStart(content)).trim(),
    };
  }
  if (fragment.kind === "heading") {
    const result = resolveHeadingFragment(headings, fragment.value);
    if (result.status === "missing-fragment")
      return { status: "missing-heading" };
    if (result.status === "ambiguous-fragment")
      return { status: "ambiguous-heading" };
    return {
      status: "ok",
      text: content
        .slice(result.heading.sourceFrom, result.heading.sectionTo)
        .trim(),
      sectionLabel: result.heading.displayText,
    };
  }
  const result = resolveBlockFragment(blocks, fragment.value);
  if (result.status === "missing-fragment") return { status: "missing-block" };
  if (result.status === "ambiguous-fragment")
    return { status: "ambiguous-block" };
  return {
    status: "ok",
    text: content
      .slice(result.block.contentFrom, result.block.contentTo)
      .trim(),
  };
}

function renderEmbeddedMarkdownToHtml(
  text: string,
  notePath: string,
  noteDir: string | null,
  workspaceRoot: string | null,
  recursion: EmbedRecursionState,
): string {
  if (text.trim() === "") {
    return '<p class="embed-frame-message">This section is empty</p>';
  }
  const headings = scanHeadings(text);
  const blocks = scanBlockIds(text);
  const withoutBlockMarkers = stripBlockIdMarkers(text, blocks);
  const withAttachments = markLocalImageAttachments(
    withoutBlockMarkers,
    noteDir,
    workspaceRoot,
  );
  const withWikilinks = renderWikilinksStructured(withAttachments, {
    currentHeadings: headings,
    currentBlocks: blocks,
    currentNotePath: notePath,
    pristineNoteSource: text,
    noteDir,
    workspaceRoot,
    embedRecursion: recursion,
  });
  resetFootnoteState(new Map());
  return parseMarkdownSafely(withWikilinks);
}

function embedExtractionHtml(
  extraction: EmbedExtraction,
  notePath: string,
  noteDir: string | null,
  workspaceRoot: string | null,
  nextRecursion: EmbedRecursionState,
): string {
  switch (extraction.status) {
    case "missing-heading":
      return '<p class="embed-frame-message">Embedded heading not found</p>';
    case "ambiguous-heading":
      return '<p class="embed-frame-message">Embedded heading matches more than one heading in the note</p>';
    case "missing-block":
      return '<p class="embed-frame-message">Embedded block not found</p>';
    case "ambiguous-block":
      return '<p class="embed-frame-message">Embedded block matches more than one block in the note</p>';
    case "ok": {
      const { embedBudget } = nextRecursion;
      const textBytes = new TextEncoder().encode(extraction.text).length;
      if (
        embedBudget.instancesRemaining <= 0 ||
        embedBudget.bytesRemaining <= 0
      ) {
        return '<p class="embed-frame-message">Embed limit reached</p>';
      }
      embedBudget.instancesRemaining -= 1;
      embedBudget.bytesRemaining -= textBytes;
      return renderEmbeddedMarkdownToHtml(
        extraction.text,
        notePath,
        noteDir,
        workspaceRoot,
        nextRecursion,
      );
    }
  }
}

function embedFrameHtml(params: {
  embedId?: number;
  labelName: string;
  openHref?: string;
  sectionLabel?: string;
  bodyHtml: string;
}): string {
  const idAttr =
    params.embedId !== undefined ? ` data-lt-embed-id="${params.embedId}"` : "";
  const openLink = params.openHref
    ? `<a href="${escapeAttr(params.openHref)}" class="embed-frame-open">Open source note</a>`
    : "";
  const sectionSuffix = params.sectionLabel
    ? ` &middot; ${escapeHtml(params.sectionLabel)}`
    : "";
  return (
    `\n\n<div class="embed-frame"${idAttr} aria-label="${escapeAttr(`Embedded content from ${params.labelName}`)}">` +
    `<div class="embed-frame-header"><span class="embed-frame-label">${escapeHtml(params.labelName)}${sectionSuffix}</span>${openLink}</div>` +
    `<div class="embed-frame-body">${params.bodyHtml}</div>` +
    `</div>\n\n`
  );
}

function embedIdentity(
  notePath: string,
  fragment: WikiLinkFragment | undefined,
): string {
  return fragment ? `${notePath}#${fragment.kind}:${fragment.value}` : notePath;
}

function renderWikilinksStructured(
  source: string,
  context: RenderContext,
): string {
  const {
    currentHeadings,
    currentBlocks,
    currentNotePath,
    pristineNoteSource,
    noteDir,
    workspaceRoot,
    embedRecursion,
  } = context;
  const records = parseWikiLinks(source);
  if (records.length === 0) return source;

  let result = "";
  let cursor = 0;
  for (const record of records) {
    result += source.slice(cursor, record.sourceFrom);
    cursor = record.sourceTo;

    if (record.parseStatus === "malformed") {
      result += record.raw;
      continue;
    }

    const sameNote = record.noteTarget === "";
    const target = resolveWikiLinkTarget(record, {
      currentNotePath,
      targetHeadings: sameNote ? currentHeadings : crossNoteHeadingsFor(record),
      targetBlocks: sameNote ? currentBlocks : crossNoteBlocksFor(record),
    });

    if (
      record.kind === "embed" &&
      embedRecursion.embedDepth < MAX_EMBED_DEPTH
    ) {
      if (target.status === "missing-note" || !target.notePath) {
        result += embedFrameHtml({
          labelName: record.noteTarget || "this note",
          bodyHtml:
            '<p class="embed-frame-message">Embedded note not found</p>',
        });
        continue;
      }

      const notePath = target.notePath;
      const labelName = fileNameFromPath(notePath);
      const openHref = buildWikilinkHref({
        target: target.legacyFallback ? record.legacyRaw : record.noteTarget,
        resolved: true,
        fragmentKind: record.fragment?.kind,
        fragment: record.fragment?.value,
      });

      const identity = embedIdentity(notePath, record.fragment);
      if (embedRecursion.embedAncestryPaths.includes(identity)) {
        result += embedFrameHtml({
          labelName,
          openHref,
          bodyHtml: '<p class="embed-frame-message">Embed cycle stopped</p>',
        });
        continue;
      }

      const nextRecursion: EmbedRecursionState = {
        embedDepth: embedRecursion.embedDepth + 1,
        embedAncestryPaths: [...embedRecursion.embedAncestryPaths, identity],
        embedBudget: embedRecursion.embedBudget,
        crossNoteEmbedsOut: embedRecursion.crossNoteEmbedsOut,
      };

      if (sameNote) {
        const extraction = extractEmbedSection(
          pristineNoteSource,
          record.fragment,
          currentHeadings,
          currentBlocks,
        );
        result += embedFrameHtml({
          labelName,
          openHref,
          sectionLabel:
            extraction.status === "ok" ? extraction.sectionLabel : undefined,
          bodyHtml: embedExtractionHtml(
            extraction,
            notePath,
            noteDir,
            workspaceRoot,
            nextRecursion,
          ),
        });
      } else {
        const embedId = embedRecursion.crossNoteEmbedsOut.length;
        embedRecursion.crossNoteEmbedsOut.push({
          notePath,
          fragment: record.fragment,
          nextRecursion,
        });
        result += embedFrameHtml({
          embedId,
          labelName,
          openHref,
          bodyHtml:
            '<p class="embed-frame-message embed-frame-loading">Loading&hellip;</p>',
        });
      }
      continue;
    }

    const legacyFallback = Boolean(target.legacyFallback);
    let headingStatus: "resolved" | "missing" | "ambiguous" | undefined;
    let blockStatus: "resolved" | "missing" | "ambiguous" | undefined;
    if (!legacyFallback && record.fragment?.kind === "heading") {
      if (target.heading) headingStatus = "resolved";
      else if (target.status === "missing-fragment") headingStatus = "missing";
      else if (target.status === "ambiguous-fragment")
        headingStatus = "ambiguous";
    } else if (!legacyFallback && record.fragment?.kind === "block") {
      if (target.block) blockStatus = "resolved";
      else if (target.status === "missing-fragment") blockStatus = "missing";
      else if (target.status === "ambiguous-fragment")
        blockStatus = "ambiguous";
    }

    const overallResolved =
      target.status === "resolved" &&
      (headingStatus === undefined || headingStatus === "resolved") &&
      (blockStatus === undefined || blockStatus === "resolved");

    const label = legacyFallback
      ? record.legacyRaw
      : (record.label ?? defaultWikilinkLabel(record, headingStatus));

    const href = buildWikilinkHref({
      target: legacyFallback ? record.legacyRaw : record.noteTarget,
      resolved: overallResolved,
      fragmentKind: legacyFallback ? undefined : record.fragment?.kind,
      fragment: legacyFallback ? undefined : record.fragment?.value,
      headingStatus,
      blockStatus,
    });

    const title =
      headingStatus === "missing"
        ? ' "Heading not found in this note"'
        : headingStatus === "ambiguous"
          ? ' "More than one heading matches this name"'
          : blockStatus === "missing"
            ? ' "Block reference not found in this note"'
            : blockStatus === "ambiguous"
              ? ' "More than one block matches this id"'
              : "";

    result += `[${escapeWikilinkLabel(label)}](${href}${title})`;
  }
  result += source.slice(cursor);
  return result;
}

function blockAnchorTag(kind: BlockRecord["kind"]): "div" | "span" {
  return kind === "fenced-code" ? "div" : "span";
}

function blockAnchorMarkerHtml(id: string, kind: BlockRecord["kind"]): string {
  const tag = blockAnchorTag(kind);
  return `<${tag} data-lt-block-anchor="${escapeAttr(id)}" data-lt-block-kind="${kind}" style="display:none"></${tag}>`;
}

function stripBlockIdMarkers(source: string, blocks: BlockRecord[]): string {
  if (blocks.length === 0) return source;
  const keyCounts = new Map<string, number>();
  for (const block of blocks)
    keyCounts.set(block.key, (keyCounts.get(block.key) ?? 0) + 1);

  let result = "";
  let cursor = 0;
  for (const block of blocks) {
    result += source.slice(cursor, block.contentTo);
    cursor = block.kind === "heading" ? block.idTo : block.sourceTo;
    if ((keyCounts.get(block.key) ?? 0) === 1) {
      result += block.kind === "fenced-code" ? "\n\n" : "";
      result += blockAnchorMarkerHtml(block.id, block.kind);
    }
  }
  result += source.slice(cursor);
  return result;
}

async function resolveAttachmentImages(
  images: HTMLImageElement[],
  isCancelled: () => boolean,
): Promise<void> {
  const imagesByPath = new Map<string, HTMLImageElement[]>();
  for (const img of images) {
    const absolutePath = decodeURIComponent(
      img.getAttribute("src")!.slice(ATTACHMENT_SRC_PREFIX.length),
    );
    const group = imagesByPath.get(absolutePath);
    if (group) group.push(img);
    else imagesByPath.set(absolutePath, [img]);
  }
  const uniquePaths = Array.from(imagesByPath.keys());
  let nextPathIndex = 0;

  const resolveNext = async () => {
    while (!isCancelled()) {
      const path = uniquePaths[nextPathIndex];
      if (path === undefined) return;
      nextPathIndex += 1;

      try {
        const resolved = await fileSrc(path);
        if (isCancelled()) return;
        for (const img of imagesByPath.get(path)!) img.src = resolved;
      } catch {}
    }
  };

  const workerCount = Math.min(ATTACHMENT_READ_CONCURRENCY, uniquePaths.length);
  await Promise.allSettled(
    Array.from({ length: workerCount }, () => resolveNext()),
  );
}

export function MarkdownPreview({
  source,
  onOpenFile,
  mathRenderingEnabled = true,
  mermaidRenderingEnabled = true,
  headingLinksEnabled = true,
  notePath,
  onActiveHeadingChange,
  onDirectInteraction,
  searchQuery,
  onImageClick,
}: MarkdownPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const noteDir = notePath ? dirname(notePath) : null;
  const workspaceRoot = workspacePath.value;
  const onActiveHeadingChangeRef = useRef(onActiveHeadingChange);
  onActiveHeadingChangeRef.current = onActiveHeadingChange;
  const onDirectInteractionRef = useRef(onDirectInteraction);
  onDirectInteractionRef.current = onDirectInteraction;

  const currentHeadings = useMemo(() => scanHeadings(source), [source]);
  const currentBlocks = useMemo(() => scanBlockIds(source), [source]);

  const { html: unsanitizedHtml, crossNoteEmbeds } = useMemo(() => {
    mathRenderingActive = mathRenderingEnabled;
    setMermaidRenderingEnabled(mermaidRenderingEnabled);
    const withoutBlockMarkers = headingLinksEnabled
      ? stripBlockIdMarkers(source, currentBlocks)
      : source;
    const withAttachments = markLocalImageAttachments(
      withoutBlockMarkers,
      noteDir,
      workspaceRoot,
    );
    const crossNoteEmbedsOut: CrossNoteEmbedRequest[] = [];
    const embedRecursion: EmbedRecursionState = {
      embedDepth: 0,
      embedAncestryPaths: [],
      embedBudget: createEmbedBudget(),
      crossNoteEmbedsOut,
    };
    const withWikilinks = headingLinksEnabled
      ? renderWikilinksStructured(withAttachments, {
          currentHeadings,
          currentBlocks,
          currentNotePath: notePath,
          pristineNoteSource: source,
          noteDir,
          workspaceRoot,
          embedRecursion,
        })
      : renderWikilinksLegacy(withAttachments);
    const {
      text: withoutFootnoteDefinitions,
      definitions: footnoteDefinitions,
    } = extractFootnoteDefinitions(withWikilinks);
    resetFootnoteState(footnoteDefinitions);
    const rendered = parseMarkdownSafely(withoutFootnoteDefinitions);
    const renderedWithFootnotes = rendered + renderFootnotesSection();
    return {
      html: addAutoTextDirection(renderedWithFootnotes),
      crossNoteEmbeds: crossNoteEmbedsOut,
    };
  }, [
    source,
    mathRenderingEnabled,
    mermaidRenderingEnabled,
    headingLinksEnabled,
    noteDir,
    workspaceRoot,
    currentHeadings,
    currentBlocks,
    notePath,
  ]);

  const html = useMemo(() => {
    return searchQuery
      ? highlightSearchMatches(unsanitizedHtml, searchQuery)
      : unsanitizedHtml;
  }, [unsanitizedHtml, searchQuery]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    const images = Array.from(
      container.querySelectorAll<HTMLImageElement>(
        `img[src^="${ATTACHMENT_SRC_PREFIX}"]`,
      ),
    );
    void resolveAttachmentImages(images, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [html]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const cleanups: Array<() => void> = [];
    const install = () => {
      for (const host of Array.from(
        container.querySelectorAll<HTMLElement>("[data-lt-block-id]"),
      )) {
        if (host.querySelector(".block-link-copy")) continue;
        const id = host.dataset.ltBlockId;
        if (!id) continue;
        const copy = () => void copyTextToClipboard(`[[#^${id}]]`);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "block-link-copy";
        button.setAttribute("aria-label", `Copy link to block ${id}`);
        button.title = "Copy block link";
        button.addEventListener("click", copy);
        host.append(button);

        let timer: ReturnType<typeof setTimeout> | undefined;
        let startX = 0;
        let startY = 0;
        const cancel = () => {
          if (timer !== undefined) clearTimeout(timer);
          timer = undefined;
        };
        const onPointerDown = (event: PointerEvent) => {
          if (event.pointerType !== "touch" && event.pointerType !== "pen")
            return;
          startX = event.clientX;
          startY = event.clientY;
          timer = setTimeout(() => {
            timer = undefined;
            copy();
          }, BLOCK_COPY_LONG_PRESS_MS);
        };
        const onPointerMove = (event: PointerEvent) => {
          if (
            Math.hypot(event.clientX - startX, event.clientY - startY) >
            BLOCK_COPY_LONG_PRESS_MOVE_PX
          )
            cancel();
        };
        host.addEventListener("pointerdown", onPointerDown);
        host.addEventListener("pointermove", onPointerMove);
        host.addEventListener("pointerup", cancel);
        host.addEventListener("pointercancel", cancel);
        cleanups.push(() => {
          cancel();
          button.removeEventListener("click", copy);
          host.removeEventListener("pointerdown", onPointerDown);
          host.removeEventListener("pointermove", onPointerMove);
          host.removeEventListener("pointerup", cancel);
          host.removeEventListener("pointercancel", cancel);
        });
      }
    };
    install();
    container.addEventListener("leotheca-block-anchors-ready", install);
    return () => {
      container.removeEventListener("leotheca-block-anchors-ready", install);
      cleanups.forEach((cleanup) => cleanup());
    };
  }, [html]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !onImageClick) return;

    const handleImageClick = (event: MouseEvent) => {
      const img = (event.target as HTMLElement).closest("img");
      if (!img) return;

      const src = img.getAttribute("src");
      if (src && src.startsWith(ATTACHMENT_SRC_PREFIX)) {
        const alt = img.getAttribute("alt") || "";
        event.preventDefault();
        event.stopPropagation();
        onImageClick(src, alt);
      }
    };

    container.addEventListener("click", handleImageClick, { capture: true });
    return () => {
      container.removeEventListener("click", handleImageClick, {
        capture: true,
      });
    };
  }, [onImageClick]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const anchors = Array.from(
      container.querySelectorAll<HTMLElement>("[data-lt-block-anchor]"),
    );
    for (const anchor of anchors) {
      const id = anchor.getAttribute("data-lt-block-anchor")!;
      const kind = anchor.getAttribute("data-lt-block-kind");
      const host: HTMLElement | null =
        kind === "fenced-code"
          ? (anchor.previousElementSibling as HTMLElement | null)
          : anchor.closest<HTMLElement>(
              kind === "list-item"
                ? "li"
                : kind === "blockquote"
                  ? "blockquote"
                  : kind === "heading"
                    ? "h1,h2,h3,h4,h5,h6"
                    : "p",
            );
      if (host) {
        host.id = `lt-block-${id}`;
        host.setAttribute("data-lt-block-id", id);
      }
      anchor.remove();
    }
    container.dispatchEvent(new Event("leotheca-block-anchors-ready"));
  }, [html]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || crossNoteEmbeds.length === 0) return;
    let cancelled = false;

    const resolveOne = async (
      embedId: number,
      request: CrossNoteEmbedRequest,
    ) => {
      const body = container.querySelector<HTMLElement>(
        `[data-lt-embed-id="${embedId}"] .embed-frame-body`,
      );
      if (!body) return;

      let content: string;
      try {
        content = await readEmbedNoteWithTimeout(
          request.notePath,
          EMBED_LOAD_TIMEOUT_MS,
        );
      } catch {
        if (cancelled) return;
        body.innerHTML = sanitizePreviewHtml(
          '<p class="embed-frame-message">Could not read embedded note</p>',
        );
        return;
      }
      if (cancelled) return;

      const extraction = extractEmbedSection(
        content,
        request.fragment,
        scanHeadings(content),
        scanBlockIds(content),
      );
      const embedNoteDir = dirname(request.notePath);
      const bodyHtml = embedExtractionHtml(
        extraction,
        request.notePath,
        embedNoteDir,
        workspaceRoot,
        request.nextRecursion,
      );
      body.innerHTML = sanitizePreviewHtml(addAutoTextDirection(bodyHtml));

      const newImages = Array.from(
        body.querySelectorAll<HTMLImageElement>(
          `img[src^="${ATTACHMENT_SRC_PREFIX}"]`,
        ),
      );
      if (newImages.length > 0)
        void resolveAttachmentImages(newImages, () => cancelled);
    };

    let nextIndex = 0;
    const worker = async () => {
      while (!cancelled) {
        const index = nextIndex;
        if (index >= crossNoteEmbeds.length) return;
        nextIndex += 1;
        await resolveOne(index, crossNoteEmbeds[index]);
      }
    };
    const workerCount = Math.min(
      ATTACHMENT_READ_CONCURRENCY,
      crossNoteEmbeds.length,
    );
    void Promise.allSettled(
      Array.from({ length: workerCount }, () => worker()),
    );

    return () => {
      cancelled = true;
    };
  }, [html, crossNoteEmbeds, workspaceRoot]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const headingElements = Array.from(
      container.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6"),
    );

    const update = () => {
      if (headingElements.length === 0) {
        onActiveHeadingChangeRef.current?.(undefined);
        return;
      }
      const containerRect = container.getBoundingClientRect();
      const thresholdY =
        containerRect.top + containerRect.height * READING_THRESHOLD_FRACTION;
      let active: number | undefined;
      for (let i = 0; i < headingElements.length; i++) {
        if (headingElements[i].getBoundingClientRect().top <= thresholdY)
          active = i;
        else break;
      }
      onActiveHeadingChangeRef.current?.(active);
    };

    const handleScroll = () => {
      update();
      onDirectInteractionRef.current?.();
    };

    update();
    container.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      container.removeEventListener("scroll", handleScroll);
    };
  }, [html]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    const renderInto = (el: HTMLElement, theme?: MermaidTheme) => {
      const encoded = el.getAttribute("data-mermaid-source") ?? "";
      if (!encoded) return;
      let source: string;
      try {
        source = decodeURIComponent(encoded);
      } catch {
        el.outerHTML = mermaidErrorHtml(
          "",
          "The diagram source is not valid text.",
        );
        return;
      }
      void renderMermaidToSvg(source, theme)
        .then((svg: string) => {
          if (cancelled || !el.isConnected) return;
          if (svg.startsWith("<svg")) mountMermaidFigure(el, svg, source);
          else el.outerHTML = svg;
        })
        .catch(() => {
          if (cancelled || !el.isConnected) return;
          el.outerHTML = mermaidErrorHtml(source);
        });
    };
    for (const el of Array.from(
      container.querySelectorAll<HTMLElement>(".mermaid-placeholder"),
    )) {
      renderInto(el);
    }
    const stopWatching = watchAppMermaidTheme((theme) => {
      for (const fig of Array.from(
        container.querySelectorAll<HTMLElement>(".mermaid-figure"),
      )) {
        renderInto(fig, theme);
      }
    });
    return () => {
      cancelled = true;
      stopWatching();
    };
  }, [html]);

  const followPreviewLink = (event: MouseEvent, href: string | null) => {
    if (href === null) {
      event.preventDefault();
      return;
    }
    const link = classifyPreviewLink(href, noteDir, workspaceRoot);
    if (link.kind === "in-page") return;
    if (link.kind === "external" && isNativePlatform()) return;
    event.preventDefault();
    if (link.kind === "external") {
      openExternalLink(link.url).catch(() =>
        window.alert(t("preview.linkNotOpened")),
      );
      return;
    }
    if (link.kind !== "note") return;

    const options = {
      ...(link.headingKey ? { headingKey: link.headingKey } : {}),
      ...(link.blockId ? { blockId: link.blockId } : {}),
      ...(event.ctrlKey || event.metaKey
        ? { otherGroup: true as const, sourceNotePath: notePath }
        : {}),
    };
    if (Object.keys(options).length > 0) {
      onOpenFile?.(link.path, fileNameFromPath(link.path), options);
    } else {
      onOpenFile?.(link.path, fileNameFromPath(link.path));
    }
  };

  return (
    <div
      class="markdown-preview"
      dir="auto"
      ref={containerRef}
      dangerouslySetInnerHTML={{
        __html: previewPurifier.sanitize(html, PREVIEW_SANITIZE_OPTIONS),
      }}
      onClick={(event) => {
        onDirectInteractionRef.current?.();

        const anchor = (event.target as Element).closest("a, area");
        if (!anchor) return;
        const href =
          anchor.getAttribute("href") ?? anchor.getAttribute("xlink:href");
        if (!href?.startsWith("#leotheca-wikilink=")) {
          followPreviewLink(event, href);
          return;
        }

        event.preventDefault();
        const parsed = parseWikilinkHref(href);

        if (parsed.target === "") {
          if (parsed.fragmentKind === "heading" && parsed.fragment) {
            const match = resolveHeadingFragment(
              currentHeadings,
              parsed.fragment,
            );
            if (match.status === "resolved") {
              requestOutlineReveal(
                match.heading.contentFrom,
                match.heading.contentTo,
              );
            }
          } else if (parsed.fragmentKind === "block" && parsed.fragment) {
            const match = resolveBlockFragment(currentBlocks, parsed.fragment);
            if (match.status === "resolved") {
              requestOutlineReveal(
                match.block.contentFrom,
                match.block.contentTo,
              );
            }
          }
          return;
        }

        const path = resolveWikilink(parsed.target);
        if (!path) return;

        const otherGroup =
          event.ctrlKey || event.metaKey
            ? { otherGroup: true as const, sourceNotePath: notePath }
            : undefined;
        if (parsed.fragmentKind === "heading" && parsed.fragment) {
          onOpenFile?.(path, fileNameFromPath(path), {
            headingKey: parsed.fragment,
            ...otherGroup,
          });
        } else if (parsed.fragmentKind === "block" && parsed.fragment) {
          onOpenFile?.(path, fileNameFromPath(path), {
            blockId: parsed.fragment,
            ...otherGroup,
          });
        } else if (otherGroup) {
          onOpenFile?.(path, fileNameFromPath(path), otherGroup);
        } else {
          onOpenFile?.(path, fileNameFromPath(path));
        }
      }}
      onKeyDown={() => onDirectInteractionRef.current?.()}
    />
  );
}
