import { fuzzyScore } from "../fuzzyMatch";

export type SearchClauseKind = "text" | "path" | "tag";

export interface SearchClause {
  kind: SearchClauseKind;
  value: string;
  negate: boolean;
}

export type SearchQuery = SearchClause[][];

const PREFIX_PATTERN = /^(tag|path):/i;

function tokenize(text: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  while (i < text.length) {
    while (i < text.length && /\s/.test(text[i])) i++;
    if (i >= text.length) break;
    let token = "";
    while (i < text.length && !/\s/.test(text[i])) {
      if (text[i] === '"') {
        const end = text.indexOf('"', i + 1);
        const stop = end === -1 ? text.length : end + 1;
        token += text.slice(i, stop);
        i = stop;
      } else {
        token += text[i];
        i++;
      }
    }
    tokens.push(token);
  }
  return tokens;
}

function parseToken(token: string): SearchClause | null {
  let rest = token;
  let negate = false;
  if (rest.startsWith("-") && rest.length > 1) {
    negate = true;
    rest = rest.slice(1);
  }

  let kind: SearchClauseKind = "text";
  const prefixMatch = PREFIX_PATTERN.exec(rest);
  if (prefixMatch && rest.length > prefixMatch[0].length) {
    kind = prefixMatch[1].toLowerCase() as SearchClauseKind;
    rest = rest.slice(prefixMatch[0].length);
  }

  if (rest.startsWith('"')) {
    const end = rest.indexOf('"', 1);
    rest = end !== -1 ? rest.slice(1, end) : rest.slice(1);
  }

  const value = rest.toLowerCase();
  if (!value) return null;
  return { kind, value, negate };
}

export function parseSearchQuery(raw: string): SearchQuery {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  const query: SearchQuery = [];
  let groupTokens: string[] = [];
  const flush = () => {
    const clauses = groupTokens
      .map(parseToken)
      .filter((clause): clause is SearchClause => clause !== null);
    if (clauses.length > 0) query.push(clauses);
    groupTokens = [];
  };
  for (const token of tokenize(trimmed)) {
    if (token === "OR") {
      flush();
    } else {
      groupTokens.push(token);
    }
  }
  flush();
  return query;
}

export function isExcludedDir(
  clauses: SearchClause[][],
  pathLower: string,
  nameLower: string,
): boolean {
  const negatedTerms = new Set<string>();
  for (const group of clauses) {
    for (const clause of group) {
      if (clause.negate && clause.kind === "text") {
        negatedTerms.add(clause.value);
      }
    }
  }
  if (negatedTerms.size === 0) return false;

  if (negatedTerms.has(nameLower)) return true;

  const segments = pathLower.split("/");
  const folderSegments = segments.slice(0, -1);
  return folderSegments.some((seg) => negatedTerms.has(seg));
}

export interface SearchContext {
  nameLower: string;
  pathLower: string;
  tagsLower: string[];
  getContentLower: () => Promise<string | null>;
}

async function clauseMatches(
  clause: SearchClause,
  ctx: SearchContext,
): Promise<boolean> {
  let matched: boolean;
  switch (clause.kind) {
    case "tag":
      matched = ctx.tagsLower.some(
        (tag) => tag === clause.value || tag.startsWith(`${clause.value}/`),
      );
      break;
    case "path":
      matched = ctx.pathLower.includes(clause.value);
      break;
    case "text":
    default:
      matched =
        ctx.nameLower.includes(clause.value) ||
        ((await ctx.getContentLower())?.includes(clause.value) ?? false);
      break;
  }
  return clause.negate ? !matched : matched;
}

function cheapestFirst(group: SearchClause[]): SearchClause[] {
  return [...group].sort(
    (a, b) => Number(a.kind === "text") - Number(b.kind === "text"),
  );
}

export async function matchesSearchQuery(
  query: SearchQuery,
  ctx: SearchContext,
): Promise<boolean> {
  for (const group of query) {
    let groupMatches = true;
    for (const clause of cheapestFirst(group)) {
      if (!(await clauseMatches(clause, ctx))) {
        groupMatches = false;
        break;
      }
    }
    if (groupMatches) return true;
  }
  return false;
}

export function queryNeedsContentForScoring(
  query: SearchQuery,
  nameLower: string,
): boolean {
  for (const group of query) {
    for (const clause of group) {
      if (clause.negate || clause.kind !== "text") continue;
      if (!nameLower.includes(clause.value)) return true;
    }
  }
  return false;
}

export function scoreSearchResult(
  query: SearchQuery,
  nameLower: string,
  pathLower: string,
  tagsLower: string[],
  contentLower: string | null,
  mtime: number | undefined,
): number {
  let score = 0;

  for (const group of query) {
    for (const clause of group) {
      if (clause.negate) continue;

      switch (clause.kind) {
        case "text": {
          if (nameLower.includes(clause.value)) {
            score += 10;
          } else if (
            contentLower !== null &&
            contentLower.includes(clause.value)
          ) {
            score += 2;
          }
          break;
        }
        case "path":
          if (pathLower.includes(clause.value)) score += 5;
          break;
        case "tag":
          if (
            tagsLower.some(
              (tag) =>
                tag === clause.value || tag.startsWith(`${clause.value}/`),
            )
          ) {
            score += 5;
          }
          break;
      }
    }
  }

  score += (mtime ?? 0) / 1e10;

  return score;
}

const WORD_CHAR = /[\p{L}\p{N}_]/u;
const MAX_COUNTED_OCCURRENCES = 5;

function isWordStart(text: string, index: number): boolean {
  return index === 0 || !WORD_CHAR.test(text[index - 1]);
}

function hasWordStartMatch(text: string, value: string): boolean {
  let from = 0;
  for (;;) {
    const at = text.indexOf(value, from);
    if (at === -1) return false;
    if (isWordStart(text, at)) return true;
    from = at + 1;
  }
}

function countOccurrences(text: string, value: string, cap: number): number {
  let count = 0;
  let from = 0;
  while (count < cap) {
    const at = text.indexOf(value, from);
    if (at === -1) break;
    count++;
    from = at + value.length;
  }
  return count;
}

function stemOf(nameLower: string): string {
  const dot = nameLower.lastIndexOf(".");
  return dot > 0 ? nameLower.slice(0, dot) : nameLower;
}

export function relevanceBonus(
  query: SearchQuery,
  nameLower: string,
  contentLower: string | null,
): number {
  const stem = stemOf(nameLower);
  let bonus = 0;
  for (const group of query) {
    for (const clause of group) {
      if (clause.negate || clause.kind !== "text") continue;
      const { value } = clause;
      if (nameLower.includes(value)) {
        if (stem === value || nameLower === value) bonus += 4;
        else if (nameLower.startsWith(value)) bonus += 3;
        else if (hasWordStartMatch(nameLower, value)) bonus += 2;
      } else if (contentLower !== null && contentLower.includes(value)) {
        if (hasWordStartMatch(contentLower, value)) bonus += 1;
        const count = countOccurrences(
          contentLower,
          value,
          MAX_COUNTED_OCCURRENCES,
        );
        bonus += (count - 1) * 0.2;
      }
    }
  }
  return bonus;
}

export interface RankedSearchResult {
  score: number;
  mtime?: number | undefined;
  name: string;
  path: string;
}

export function compareSearchResults(
  a: RankedSearchResult,
  b: RankedSearchResult,
): number {
  if (a.score !== b.score) return b.score - a.score;
  const byTime = (b.mtime ?? 0) - (a.mtime ?? 0);
  if (byTime !== 0) return byTime;
  const byName = a.name.localeCompare(b.name, undefined, {
    sensitivity: "base",
    numeric: true,
    caseFirst: "lower",
  });
  if (byName !== 0) return byName;
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

export const FUZZY_NAME_MIN_QUERY_LENGTH = 3;
export const FUZZY_NAME_MAX_RESULTS = 20;

export function fuzzyNameQuery(query: SearchQuery): string | null {
  if (query.length !== 1 || query[0].length !== 1) return null;
  const clause = query[0][0];
  if (clause.kind !== "text" || clause.negate) return null;
  if (clause.value.length < FUZZY_NAME_MIN_QUERY_LENGTH) return null;
  if (/\s/.test(clause.value)) return null;
  return clause.value;
}

export function fuzzyNameScore(value: string, nameLower: string): number {
  const dot = nameLower.lastIndexOf(".");
  const stem = dot > 0 ? nameLower.slice(0, dot) : nameLower;
  const score = fuzzyScore(value, stem);
  return score >= 2 * value.length - 1 ? score : -1;
}

export const TYPO_MIN_QUERY_LENGTH = 4;
export const TYPO_MAX_RESULTS = 20;

const TYPO_TERM = /^[\p{L}\p{N}_]+$/u;
const WORD_RUN = /[\p{L}\p{N}_]+/gu;

export function typoQuery(query: SearchQuery, raw: string): string | null {
  if (raw.includes('"')) return null;
  const value = fuzzyNameQuery(query);
  if (value === null) return null;
  if (value.length < TYPO_MIN_QUERY_LENGTH) return null;
  return TYPO_TERM.test(value) ? value : null;
}

export function isOneEditAway(term: string, word: string): boolean {
  const diff = term.length - word.length;
  if (diff > 1 || diff < -1) return false;
  let start = 0;
  const shortest = Math.min(term.length, word.length);
  while (start < shortest && term[start] === word[start]) start++;
  if (start === term.length && start === word.length) return false;
  if (diff === 0) {
    if (term.slice(start + 1) === word.slice(start + 1)) return true;
    return (
      term[start] === word[start + 1] &&
      term[start + 1] === word[start] &&
      term.slice(start + 2) === word.slice(start + 2)
    );
  }
  if (diff === 1) return term.slice(start + 1) === word.slice(start);
  return term.slice(start) === word.slice(start + 1);
}

export function hasTypoWord(term: string, textLower: string): boolean {
  for (const match of textLower.matchAll(WORD_RUN)) {
    const word = match[0];
    if (Math.abs(word.length - term.length) > 1) continue;
    if (isOneEditAway(term, word)) return true;
  }
  return false;
}

export function typoNameMatches(term: string, nameLower: string): boolean {
  return hasTypoWord(term, stemOf(nameLower));
}
