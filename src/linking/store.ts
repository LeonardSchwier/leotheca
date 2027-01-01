import { signal } from "@preact/signals";
import {
  findMarkdownFiles as walkMarkdownFiles,
  isNativePlatform,
  readTextFile,
  writeWorkspaceTextFile,
} from "../workspace/tauriBridge";
import { mapWithConcurrency } from "../workspace/concurrency";
import type { FsEntry } from "../workspace/types";
import { extractAliases } from "./frontmatter";
import { extractTags } from "../tags/tags";
import { scanTasks, type TaskRecord } from "../markdown/tasks";
import {
  hasFrontmatterBlock,
  parseFrontmatterProperties,
  type FrontmatterProperty,
} from "../editor/frontmatterEdits";
import { parseWikiLinks, type WikiLinkRecord } from "./wikiSyntax";
import { localMarkdownTargets } from "./markdownLinks";
import { scanHeadings, type HeadingRecord } from "../markdown/headings";
import { scanBlockIds, type BlockRecord } from "../markdown/blocks";

export interface LinkIndex {
  backlinksByPath: Map<string, string[]>;
  pathsByNoteName: Map<string, string[]>;
  pathsByAlias: Map<string, string[]>;
  aliasesByPath: Map<string, string[]>;
  pathsByTag: Map<string, string[]>;
  tagsByPath: Map<string, string[]>;
  tasksByPath: Map<string, TaskRecord[]>;
  mtimeByPath?: Map<string, number>;
  hasFrontmatterByPath?: Set<string>;
  frontmatterPropertiesByPath?: Map<string, FrontmatterProperty[]>;
  wikiLinksByPath?: Map<string, WikiLinkRecord[]>;
  headingsByPath?: Map<string, HeadingRecord[]>;
  blocksByPath?: Map<string, BlockRecord[]>;
  markdownTargetsByPath?: Map<string, string[]>;
  noteCount?: number;
}

const emptyLinkIndex = (): LinkIndex => ({
  backlinksByPath: new Map(),
  pathsByNoteName: new Map(),
  pathsByAlias: new Map(),
  aliasesByPath: new Map(),
  pathsByTag: new Map(),
  tagsByPath: new Map(),
  tasksByPath: new Map(),
  mtimeByPath: new Map(),
  hasFrontmatterByPath: new Set(),
  frontmatterPropertiesByPath: new Map(),
  wikiLinksByPath: new Map(),
  headingsByPath: new Map(),
  blocksByPath: new Map(),
  markdownTargetsByPath: new Map(),
  noteCount: 0,
});

export const linkIndex = signal<LinkIndex>(emptyLinkIndex());
export const linkIndexBuilding = signal(false);
export const linkIndexUnreadablePaths = signal<string[]>([]);

function noteTargets(links: WikiLinkRecord[]): string[] {
  return links.map((link) => link.noteTarget).filter(Boolean);
}

export function extractWikilinks(source: string): string[] {
  return noteTargets(parseWikiLinks(source));
}

function noteNameFromPath(path: string): string {
  return path.split("/").pop()?.replace(/\.md$/i, "") ?? path;
}

async function findMarkdownFiles(rootPath: string): Promise<FsEntry[]> {
  const files = await walkMarkdownFiles(rootPath);
  return files.slice().sort((a, b) => a.path.localeCompare(b.path));
}

const DESKTOP_LINK_INDEX_READ_CONCURRENCY = 24;
const ANDROID_LINK_INDEX_READ_CONCURRENCY = 8;

function linkIndexReadConcurrency(): number {
  return isNativePlatform()
    ? ANDROID_LINK_INDEX_READ_CONCURRENCY
    : DESKTOP_LINK_INDEX_READ_CONCURRENCY;
}

function isValidTaskRecord(raw: unknown): raw is TaskRecord {
  if (typeof raw !== "object" || raw === null) return false;
  const record = raw as Record<string, unknown>;
  const isFiniteNumber = (v: unknown): v is number =>
    typeof v === "number" && Number.isFinite(v);
  return (
    typeof record.checked === "boolean" &&
    (record.marker === " " || record.marker === "x" || record.marker === "X") &&
    typeof record.text === "string" &&
    typeof record.displayText === "string" &&
    isFiniteNumber(record.indentationColumns) &&
    isFiniteNumber(record.nestingDepth) &&
    isFiniteNumber(record.line) &&
    isFiniteNumber(record.column) &&
    isFiniteNumber(record.sourceFrom) &&
    isFiniteNumber(record.sourceTo) &&
    isFiniteNumber(record.markerFrom) &&
    isFiniteNumber(record.markerTo) &&
    isFiniteNumber(record.textFrom) &&
    isFiniteNumber(record.textTo)
  );
}

function isValidSourceRange(
  raw: unknown,
): raw is { start: number; end: number } {
  if (typeof raw !== "object" || raw === null) return false;
  const range = raw as Record<string, unknown>;
  return (
    typeof range.start === "number" &&
    Number.isFinite(range.start) &&
    typeof range.end === "number" &&
    Number.isFinite(range.end)
  );
}

function isValidFrontmatterProperty(raw: unknown): raw is FrontmatterProperty {
  if (typeof raw !== "object" || raw === null) return false;
  const record = raw as Record<string, unknown>;
  if (typeof record.key !== "string") return false;
  const isStringArray = (v: unknown): v is string[] =>
    Array.isArray(v) && v.every((item) => typeof item === "string");
  if (record.kind === "readonly") {
    return (
      record.editable === false &&
      typeof record.value === "string" &&
      isValidSourceRange(record.removeRange)
    );
  }
  if (record.kind === "scalar") {
    return (
      record.editable === true &&
      typeof record.value === "string" &&
      (record.style === "plain" ||
        record.style === "single" ||
        record.style === "double") &&
      isValidSourceRange(record.replaceRange) &&
      isValidSourceRange(record.removeRange)
    );
  }
  if (record.kind === "list") {
    return (
      record.editable === true &&
      isStringArray(record.value) &&
      isValidSourceRange(record.replaceRange) &&
      isValidSourceRange(record.removeRange)
    );
  }
  return false;
}

function isValidWikiLinkRecord(raw: unknown): raw is WikiLinkRecord {
  if (typeof raw !== "object" || raw === null) return false;
  const record = raw as Record<string, unknown>;
  const isFiniteNumber = (v: unknown): v is number =>
    typeof v === "number" && Number.isFinite(v);
  const isOptionalFiniteNumber = (v: unknown): boolean =>
    v === undefined || isFiniteNumber(v);
  const isOptionalString = (v: unknown): boolean =>
    v === undefined || typeof v === "string";
  let fragmentValid = record.fragment === undefined;
  if (
    !fragmentValid &&
    typeof record.fragment === "object" &&
    record.fragment !== null
  ) {
    const fragment = record.fragment as Record<string, unknown>;
    fragmentValid =
      (fragment.kind === "heading" || fragment.kind === "block") &&
      typeof fragment.value === "string";
  }
  return (
    (record.kind === "link" || record.kind === "embed") &&
    typeof record.raw === "string" &&
    typeof record.noteTarget === "string" &&
    fragmentValid &&
    isOptionalString(record.label) &&
    isFiniteNumber(record.sourceFrom) &&
    isFiniteNumber(record.sourceTo) &&
    isFiniteNumber(record.targetFrom) &&
    isFiniteNumber(record.targetTo) &&
    isOptionalFiniteNumber(record.fragmentFrom) &&
    isOptionalFiniteNumber(record.fragmentTo) &&
    isOptionalFiniteNumber(record.labelFrom) &&
    isOptionalFiniteNumber(record.labelTo) &&
    (record.parseStatus === "valid" ||
      record.parseStatus === "malformed" ||
      record.parseStatus === "legacy-fallback") &&
    typeof record.legacyRaw === "string"
  );
}

function isValidHeadingRecord(raw: unknown): raw is HeadingRecord {
  if (typeof raw !== "object" || raw === null) return false;
  const record = raw as Record<string, unknown>;
  const isFiniteNumber = (v: unknown): v is number =>
    typeof v === "number" && Number.isFinite(v);
  const blockId = record.blockId;
  const hasValidBlockId =
    blockId === undefined ||
    (typeof blockId === "object" &&
      blockId !== null &&
      typeof (blockId as Record<string, unknown>).id === "string" &&
      isFiniteNumber((blockId as Record<string, unknown>).idFrom) &&
      isFiniteNumber((blockId as Record<string, unknown>).idTo));
  return (
    hasValidBlockId &&
    typeof record.key === "string" &&
    isFiniteNumber(record.occurrence) &&
    isFiniteNumber(record.level) &&
    record.level >= 1 &&
    record.level <= 6 &&
    typeof record.rawText === "string" &&
    typeof record.displayText === "string" &&
    isFiniteNumber(record.sourceFrom) &&
    isFiniteNumber(record.sourceTo) &&
    isFiniteNumber(record.contentFrom) &&
    isFiniteNumber(record.contentTo) &&
    isFiniteNumber(record.line) &&
    isFiniteNumber(record.column) &&
    isFiniteNumber(record.sectionFrom) &&
    isFiniteNumber(record.sectionTo) &&
    (record.parentIndex === undefined || isFiniteNumber(record.parentIndex)) &&
    Array.isArray(record.childIndexes) &&
    record.childIndexes.every(isFiniteNumber)
  );
}

function isValidBlockRecord(raw: unknown): raw is BlockRecord {
  if (typeof raw !== "object" || raw === null) return false;
  const record = raw as Record<string, unknown>;
  const isFiniteNumber = (v: unknown): v is number =>
    typeof v === "number" && Number.isFinite(v);
  return (
    typeof record.id === "string" &&
    typeof record.key === "string" &&
    isFiniteNumber(record.occurrence) &&
    (record.kind === "paragraph" ||
      record.kind === "list-item" ||
      record.kind === "blockquote" ||
      record.kind === "fenced-code" ||
      record.kind === "heading") &&
    isFiniteNumber(record.sourceFrom) &&
    isFiniteNumber(record.sourceTo) &&
    isFiniteNumber(record.contentFrom) &&
    isFiniteNumber(record.contentTo) &&
    isFiniteNumber(record.idFrom) &&
    isFiniteNumber(record.idTo) &&
    isFiniteNumber(record.line) &&
    isFiniteNumber(record.column)
  );
}

function isValidCachedNote(raw: unknown): raw is CachedNote {
  if (typeof raw !== "object" || raw === null) return false;
  const record = raw as Record<string, unknown>;
  if (typeof record.mtime !== "number" || !Number.isFinite(record.mtime)) {
    return false;
  }
  if (
    record.size !== undefined &&
    (typeof record.size !== "number" || !Number.isFinite(record.size))
  ) {
    return false;
  }
  const isStringArray = (v: unknown): v is string[] =>
    Array.isArray(v) && v.every((item) => typeof item === "string");
  return (
    isStringArray(record.wikilinks) &&
    isStringArray(record.markdownTargets) &&
    isStringArray(record.aliases) &&
    isStringArray(record.tags) &&
    Array.isArray(record.tasks) &&
    record.tasks.every(isValidTaskRecord) &&
    typeof record.hasFrontmatter === "boolean" &&
    Array.isArray(record.frontmatterProperties) &&
    record.frontmatterProperties.every(isValidFrontmatterProperty) &&
    Array.isArray(record.wikiLinks) &&
    record.wikiLinks.every(isValidWikiLinkRecord) &&
    Array.isArray(record.headings) &&
    record.headings.every(isValidHeadingRecord) &&
    Array.isArray(record.blocks) &&
    record.blocks.every(isValidBlockRecord)
  );
}

function decodePersistedLinkIndexCache(
  raw: unknown,
): Record<string, CachedNote> | null {
  if (typeof raw !== "object" || raw === null) return null;
  const record = raw as Record<string, unknown>;
  if (record.version !== LINK_INDEX_CACHE_VERSION) return null;
  if (
    typeof record.entries !== "object" ||
    record.entries === null ||
    Array.isArray(record.entries)
  ) {
    return null;
  }
  const entries: Record<string, CachedNote> = {};
  for (const [path, value] of Object.entries(
    record.entries as Record<string, unknown>,
  )) {
    if (isValidCachedNote(value)) entries[path] = value;
  }
  return entries;
}

interface CachedNote {
  mtime: number;
  size?: number;
  wikilinks: string[];
  aliases: string[];
  tags: string[];
  tasks: TaskRecord[];
  hasFrontmatter: boolean;
  frontmatterProperties: FrontmatterProperty[];
  wikiLinks: WikiLinkRecord[];
  headings: HeadingRecord[];
  blocks: BlockRecord[];
  markdownTargets: string[];
}

const LINK_INDEX_CACHE_VERSION = 10;
const LINK_INDEX_CACHE_FILENAME = ".leotheca/link-index-cache.json";

let wikilinkCache = new Map<string, CachedNote>();
const loadedCacheRoots = new Set<string>();
let latestIndexRequest = 0;

function cacheFilePath(rootPath: string): string {
  return `${rootPath}/${LINK_INDEX_CACHE_FILENAME}`;
}

async function loadPersistedCacheIfNeeded(rootPath: string): Promise<void> {
  if (loadedCacheRoots.has(rootPath)) return;
  loadedCacheRoots.add(rootPath);
  try {
    const raw = await readTextFile(cacheFilePath(rootPath));
    const entries = decodePersistedLinkIndexCache(JSON.parse(raw));
    if (entries) {
      for (const [path, cached] of Object.entries(entries)) {
        wikilinkCache.set(path, cached);
      }
    }
  } catch {}
}

async function savePersistedCache(
  rootPath: string,
  entries: Map<string, CachedNote>,
): Promise<void> {
  try {
    await writeWorkspaceTextFile(
      rootPath,
      LINK_INDEX_CACHE_FILENAME,
      JSON.stringify(
        {
          version: LINK_INDEX_CACHE_VERSION,
          entries: Object.fromEntries(entries),
        },
        null,
        2,
      ),
    );
  } catch {}
}

export function resetLinkIndexCache(): void {
  latestIndexRequest += 1;
  linkIndexBuilding.value = false;
  linkIndex.value = emptyLinkIndex();
  wikilinkCache = new Map();
  loadedCacheRoots.clear();
  linkIndexUnreadablePaths.value = [];
}

let newestRebuild: Promise<void> = Promise.resolve();

export function rebuildLinkIndex(
  rootPath: string,
  aliasesEnabled = true,
  tagsEnabled = true,
): Promise<void> {
  newestRebuild = runLinkIndexRebuild(rootPath, aliasesEnabled, tagsEnabled);
  return newestRebuild;
}

export async function ensureFreshLinkIndex(
  rootPath: string,
  aliasesEnabled = true,
  tagsEnabled = true,
): Promise<void> {
  let awaited = rebuildLinkIndex(rootPath, aliasesEnabled, tagsEnabled);
  await awaited;
  while (awaited !== newestRebuild) {
    awaited = newestRebuild;
    await awaited;
  }
}

async function runLinkIndexRebuild(
  rootPath: string,
  aliasesEnabled: boolean,
  tagsEnabled: boolean,
): Promise<void> {
  const request = ++latestIndexRequest;
  const isCurrentRequest = () => request === latestIndexRequest;
  linkIndexBuilding.value = true;
  try {
    await loadPersistedCacheIfNeeded(rootPath);
    if (!isCurrentRequest()) return;

    const noteEntries = await findMarkdownFiles(rootPath);
    if (!isCurrentRequest()) return;
    const pathsByNoteName = new Map<string, string[]>();
    const backlinksByPath = new Map<string, string[]>();
    const pathsByAlias = new Map<string, string[]>();
    const aliasesByPath = new Map<string, string[]>();
    const pathsByTag = new Map<string, string[]>();
    const tagsByPath = new Map<string, string[]>();
    const tasksByPath = new Map<string, TaskRecord[]>();
    const mtimeByPath = new Map<string, number>();
    const hasFrontmatterByPath = new Set<string>();
    const frontmatterPropertiesByPath = new Map<
      string,
      FrontmatterProperty[]
    >();
    const wikiLinksByPath = new Map<string, WikiLinkRecord[]>();
    const headingsByPath = new Map<string, HeadingRecord[]>();
    const blocksByPath = new Map<string, BlockRecord[]>();
    const markdownTargetsByPath = new Map<string, string[]>();

    for (const entry of noteEntries) {
      const key = noteNameFromPath(entry.path).toLocaleLowerCase();
      const paths = pathsByNoteName.get(key) ?? [];
      paths.push(entry.path);
      pathsByNoteName.set(key, paths);
      backlinksByPath.set(entry.path, []);
      if (entry.mtime !== undefined) mtimeByPath.set(entry.path, entry.mtime);
    }

    const freshCache = new Map<string, CachedNote>();
    const wikilinksByPath = new Map<string, string[]>();
    const unreadablePaths: string[] = [];

    await mapWithConcurrency(
      noteEntries,
      linkIndexReadConcurrency(),
      async (entry) => {
        if (!isCurrentRequest()) return;
        const cached = wikilinkCache.get(entry.path);
        let wikilinks: string[];
        let aliases: string[];
        let tags: string[];
        let tasks: TaskRecord[];
        let hasFrontmatter: boolean;
        let frontmatterProperties: FrontmatterProperty[];
        let wikiLinks: WikiLinkRecord[];
        let headings: HeadingRecord[];
        let blocks: BlockRecord[];
        let markdownTargets: string[];
        if (
          cached &&
          entry.mtime !== undefined &&
          cached.mtime === entry.mtime &&
          entry.size !== undefined &&
          cached.size === entry.size
        ) {
          wikilinks = cached.wikilinks;
          aliases = cached.aliases;
          tags = cached.tags;
          tasks = cached.tasks;
          hasFrontmatter = cached.hasFrontmatter;
          frontmatterProperties = cached.frontmatterProperties;
          wikiLinks = cached.wikiLinks;
          headings = cached.headings;
          blocks = cached.blocks;
          markdownTargets = cached.markdownTargets;
        } else {
          let source: string;
          try {
            source = await readTextFile(entry.path);
          } catch {
            if (!isCurrentRequest()) return;
            unreadablePaths.push(entry.path);
            if (cached) freshCache.set(entry.path, cached);
            wikilinksByPath.set(entry.path, cached?.wikilinks ?? []);
            if (aliasesEnabled && cached?.aliases.length) {
              aliasesByPath.set(entry.path, cached.aliases);
              for (const alias of cached.aliases) {
                const key = alias.toLocaleLowerCase();
                const paths = pathsByAlias.get(key) ?? [];
                paths.push(entry.path);
                pathsByAlias.set(key, paths);
              }
            }
            if (tagsEnabled && cached?.tags.length) {
              tagsByPath.set(entry.path, cached.tags);
              for (const tag of cached.tags) {
                const paths = pathsByTag.get(tag) ?? [];
                paths.push(entry.path);
                pathsByTag.set(tag, paths);
              }
            }
            if (cached?.tasks.length) tasksByPath.set(entry.path, cached.tasks);
            if (cached?.hasFrontmatter) hasFrontmatterByPath.add(entry.path);
            if (cached?.frontmatterProperties.length) {
              frontmatterPropertiesByPath.set(
                entry.path,
                cached.frontmatterProperties,
              );
            }
            if (cached?.wikiLinks.length)
              wikiLinksByPath.set(entry.path, cached.wikiLinks);
            if (cached?.headings.length)
              headingsByPath.set(entry.path, cached.headings);
            if (cached?.blocks.length)
              blocksByPath.set(entry.path, cached.blocks);
            if (cached?.markdownTargets.length)
              markdownTargetsByPath.set(entry.path, cached.markdownTargets);
            return;
          }
          if (!isCurrentRequest()) return;
          aliases = extractAliases(source);
          tags = extractTags(source);
          tasks = scanTasks(source);
          hasFrontmatter = hasFrontmatterBlock(source);
          frontmatterProperties = parseFrontmatterProperties(source).properties;
          wikiLinks = parseWikiLinks(source);
          wikilinks = noteTargets(wikiLinks);
          headings = scanHeadings(source);
          blocks = scanBlockIds(source);
          markdownTargets = localMarkdownTargets(source);
        }
        if (entry.mtime !== undefined && entry.size !== undefined) {
          freshCache.set(entry.path, {
            mtime: entry.mtime,
            size: entry.size,
            wikilinks,
            aliases,
            tags,
            tasks,
            hasFrontmatter,
            frontmatterProperties,
            wikiLinks,
            headings,
            blocks,
            markdownTargets,
          });
        }
        wikilinksByPath.set(entry.path, wikilinks);
        if (tasks.length > 0) tasksByPath.set(entry.path, tasks);
        if (hasFrontmatter) hasFrontmatterByPath.add(entry.path);
        if (frontmatterProperties.length > 0) {
          frontmatterPropertiesByPath.set(entry.path, frontmatterProperties);
        }
        if (wikiLinks.length > 0) wikiLinksByPath.set(entry.path, wikiLinks);
        if (headings.length > 0) headingsByPath.set(entry.path, headings);
        if (blocks.length > 0) blocksByPath.set(entry.path, blocks);
        if (markdownTargets.length > 0)
          markdownTargetsByPath.set(entry.path, markdownTargets);

        if (aliasesEnabled && aliases.length > 0) {
          aliasesByPath.set(entry.path, aliases);
          for (const alias of aliases) {
            const key = alias.toLocaleLowerCase();
            const paths = pathsByAlias.get(key) ?? [];
            paths.push(entry.path);
            pathsByAlias.set(key, paths);
          }
        }

        if (tagsEnabled && tags.length > 0) {
          tagsByPath.set(entry.path, tags);
          for (const tag of tags) {
            const paths = pathsByTag.get(tag) ?? [];
            paths.push(entry.path);
            pathsByTag.set(tag, paths);
          }
        }
      },
    );

    if (!isCurrentRequest()) return;

    for (const [path, wikilinks] of wikilinksByPath) {
      const records = wikiLinksByPath.get(path);
      const targets = records
        ? records
            .map((link) => {
              const key = link.noteTarget.toLocaleLowerCase();
              if (
                key &&
                link.parseStatus !== "malformed" &&
                (link.fragment || link.label) &&
                !pathsByNoteName.has(key) &&
                !pathsByAlias.has(key)
              ) {
                return link.legacyRaw;
              }
              return link.noteTarget;
            })
            .filter(Boolean)
        : wikilinks;
      for (const targetName of targets) {
        const key = targetName.toLocaleLowerCase();
        const targetPaths =
          pathsByNoteName.get(key) ?? pathsByAlias.get(key) ?? [];
        for (const targetPath of targetPaths) {
          const backlinks = backlinksByPath.get(targetPath);
          if (backlinks && !backlinks.includes(path)) backlinks.push(path);
        }
      }
    }

    wikilinkCache = freshCache;
    linkIndex.value = {
      backlinksByPath,
      pathsByNoteName,
      pathsByAlias,
      aliasesByPath,
      pathsByTag,
      tagsByPath,
      tasksByPath,
      mtimeByPath,
      hasFrontmatterByPath,
      frontmatterPropertiesByPath,
      wikiLinksByPath,
      headingsByPath,
      blocksByPath,
      markdownTargetsByPath,
      noteCount: noteEntries.length,
    };
    linkIndexUnreadablePaths.value = unreadablePaths;
    await savePersistedCache(rootPath, freshCache);
  } finally {
    if (isCurrentRequest()) linkIndexBuilding.value = false;
  }
}

export function resolveWikilink(target: string): string | null {
  const key = target.trim().toLocaleLowerCase();
  return (
    linkIndex.value.pathsByNoteName.get(key)?.[0] ??
    linkIndex.value.pathsByAlias.get(key)?.[0] ??
    null
  );
}

export function fileNameFromPath(path: string): string {
  return path.split("/").pop() ?? path;
}
