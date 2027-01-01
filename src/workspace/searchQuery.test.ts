import { describe, expect, it, vi } from "vitest";
import {
  compareSearchResults,
  FUZZY_NAME_MAX_RESULTS,
  fuzzyNameQuery,
  fuzzyNameScore,
  hasTypoWord,
  isOneEditAway,
  typoNameMatches,
  typoQuery,
  TYPO_MAX_RESULTS,
  isExcludedDir,
  matchesSearchQuery,
  parseSearchQuery,
  relevanceBonus,
  scoreSearchResult,
  type SearchContext,
} from "./searchQuery";

describe("parseSearchQuery", () => {
  it("returns no groups at all for a blank query", () => {
    expect(parseSearchQuery("")).toEqual([]);
    expect(parseSearchQuery("   ")).toEqual([]);
  });

  it("parses a single plain term as one positive text clause, lowercased", () => {
    expect(parseSearchQuery("Foo")).toEqual([
      [{ kind: "text", value: "foo", negate: false }],
    ]);
  });

  it("ANDs space-separated terms into one group", () => {
    expect(parseSearchQuery("foo bar")).toEqual([
      [
        { kind: "text", value: "foo", negate: false },
        { kind: "text", value: "bar", negate: false },
      ],
    ]);
  });

  it("parses a quoted phrase as one clause, spaces and all", () => {
    expect(parseSearchQuery('"foo bar"')).toEqual([
      [{ kind: "text", value: "foo bar", negate: false }],
    ]);
  });

  it("parses tag: and path: prefixes case-insensitively", () => {
    expect(parseSearchQuery("tag:work")).toEqual([
      [{ kind: "tag", value: "work", negate: false }],
    ]);
    expect(parseSearchQuery("TAG:Work")).toEqual([
      [{ kind: "tag", value: "work", negate: false }],
    ]);
    expect(parseSearchQuery("path:journal")).toEqual([
      [{ kind: "path", value: "journal", negate: false }],
    ]);
  });

  it("parses a negated text, tag:, or path: term", () => {
    expect(parseSearchQuery("-foo")).toEqual([
      [{ kind: "text", value: "foo", negate: true }],
    ]);
    expect(parseSearchQuery("-tag:archived")).toEqual([
      [{ kind: "tag", value: "archived", negate: true }],
    ]);
    expect(parseSearchQuery("-path:old")).toEqual([
      [{ kind: "path", value: "old", negate: true }],
    ]);
  });

  it("parses a negated quoted phrase", () => {
    expect(parseSearchQuery('-"foo bar"')).toEqual([
      [{ kind: "text", value: "foo bar", negate: true }],
    ]);
  });

  it("treats a bare 'tag:' with nothing after it as literal text", () => {
    expect(parseSearchQuery("tag:")).toEqual([
      [{ kind: "text", value: "tag:", negate: false }],
    ]);
  });

  it("treats a lone '-' as literal text, not an empty negation", () => {
    expect(parseSearchQuery("-")).toEqual([
      [{ kind: "text", value: "-", negate: false }],
    ]);
  });

  it("combines text, tag, and path terms in one AND group", () => {
    expect(parseSearchQuery("foo tag:work path:journal")).toEqual([
      [
        { kind: "text", value: "foo", negate: false },
        { kind: "tag", value: "work", negate: false },
        { kind: "path", value: "journal", negate: false },
      ],
    ]);
  });

  it("splits on a whitespace-delimited OR into separate groups", () => {
    expect(parseSearchQuery("foo OR bar")).toEqual([
      [{ kind: "text", value: "foo", negate: false }],
      [{ kind: "text", value: "bar", negate: false }],
    ]);
  });

  it("combines AND-within-group and OR-between-groups", () => {
    expect(parseSearchQuery("tag:work foo OR bar")).toEqual([
      [
        { kind: "tag", value: "work", negate: false },
        { kind: "text", value: "foo", negate: false },
      ],
      [{ kind: "text", value: "bar", negate: false }],
    ]);
  });

  it("collapses extra whitespace between tokens", () => {
    expect(parseSearchQuery("  foo    bar  ")).toEqual([
      [
        { kind: "text", value: "foo", negate: false },
        { kind: "text", value: "bar", negate: false },
      ],
    ]);
  });

  it("tolerates an unterminated quote by taking the rest of the token", () => {
    expect(parseSearchQuery('"unterminated')).toEqual([
      [{ kind: "text", value: "unterminated", negate: false }],
    ]);
  });

  it("keeps a quoted phrase containing a literal ' OR ' as one clause, not an OR split", () => {
    expect(parseSearchQuery('"foo OR bar"')).toEqual([
      [{ kind: "text", value: "foo or bar", negate: false }],
    ]);
  });

  it("still splits on a real OR when one side is a quoted phrase containing a literal ' OR '", () => {
    expect(parseSearchQuery('"foo OR bar" OR baz')).toEqual([
      [{ kind: "text", value: "foo or bar", negate: false }],
      [{ kind: "text", value: "baz", negate: false }],
    ]);
  });
});

function contextFor(
  overrides: Partial<SearchContext> & { content?: string | null } = {},
): SearchContext {
  const { content, ...rest } = overrides;
  return {
    nameLower: "note.md",
    pathLower: "note.md",
    tagsLower: [],
    getContentLower: vi.fn(async () => content ?? null),
    ...rest,
  };
}

describe("matchesSearchQuery", () => {
  it("matches nothing for an empty parsed query", async () => {
    expect(await matchesSearchQuery([], contextFor())).toBe(false);
  });

  it("matches a text clause against the name", async () => {
    const ctx = contextFor({ nameLower: "groceries.md" });
    expect(await matchesSearchQuery(parseSearchQuery("groc"), ctx)).toBe(true);
  });

  it("falls back to content when the name doesn't match", async () => {
    const ctx = contextFor({
      nameLower: "diary.md",
      content: "bought some milk today",
    });
    expect(await matchesSearchQuery(parseSearchQuery("milk"), ctx)).toBe(true);
  });

  it("does not match a text clause when neither name nor content contain it", async () => {
    const ctx = contextFor({ nameLower: "diary.md", content: "goodbye" });
    expect(await matchesSearchQuery(parseSearchQuery("milk"), ctx)).toBe(false);
  });

  it("does not call getContentLower when the name already matches", async () => {
    const ctx = contextFor({ nameLower: "groceries.md" });
    await matchesSearchQuery(parseSearchQuery("groc"), ctx);
    expect(ctx.getContentLower).not.toHaveBeenCalled();
  });

  it("does not call getContentLower for a tag/path-only query", async () => {
    const ctx = contextFor({ tagsLower: ["work"], pathLower: "work/note.md" });
    await matchesSearchQuery(parseSearchQuery("tag:work path:work"), ctx);
    expect(ctx.getContentLower).not.toHaveBeenCalled();
  });

  it("excludes a note whose real content contains a negated term", async () => {
    const ctx = contextFor({
      nameLower: "diary.md",
      content: "this note mentions badword right here",
    });
    expect(await matchesSearchQuery(parseSearchQuery("-badword"), ctx)).toBe(
      false,
    );
  });

  it("includes a note whose content genuinely does not contain a negated term", async () => {
    const ctx = contextFor({
      nameLower: "diary.md",
      content: "a perfectly ordinary day",
    });
    expect(await matchesSearchQuery(parseSearchQuery("-badword"), ctx)).toBe(
      true,
    );
  });

  it("a negated term combined with an already-satisfied metadata clause still checks real content", async () => {
    const ctx = contextFor({
      tagsLower: ["work"],
      content: "contains badword",
    });
    expect(
      await matchesSearchQuery(parseSearchQuery("tag:work -badword"), ctx),
    ).toBe(false);
  });

  it("matches tag: against an exact tag", async () => {
    const ctx = contextFor({ tagsLower: ["work"] });
    expect(await matchesSearchQuery(parseSearchQuery("tag:work"), ctx)).toBe(
      true,
    );
    expect(await matchesSearchQuery(parseSearchQuery("tag:other"), ctx)).toBe(
      false,
    );
  });

  it("matches tag: against a nested tag the same way the Tags panel aggregates", async () => {
    const ctx = contextFor({ tagsLower: ["work/project"] });
    expect(await matchesSearchQuery(parseSearchQuery("tag:work"), ctx)).toBe(
      true,
    );
  });

  it("does not let tag:work match a tag that merely starts with the same letters", async () => {
    const ctx = contextFor({ tagsLower: ["workshop"] });
    expect(await matchesSearchQuery(parseSearchQuery("tag:work"), ctx)).toBe(
      false,
    );
  });

  it("excludes a note carrying a negated tag", async () => {
    expect(
      await matchesSearchQuery(
        parseSearchQuery("-tag:archived"),
        contextFor({ tagsLower: ["archived"] }),
      ),
    ).toBe(false);
    expect(
      await matchesSearchQuery(
        parseSearchQuery("-tag:archived"),
        contextFor({ tagsLower: ["active"] }),
      ),
    ).toBe(true);
  });

  it("matches path: against a substring of the path", async () => {
    const ctx = contextFor({ pathLower: "journal/2026/note.md" });
    expect(
      await matchesSearchQuery(parseSearchQuery("path:journal"), ctx),
    ).toBe(true);
    expect(await matchesSearchQuery(parseSearchQuery("path:work"), ctx)).toBe(
      false,
    );
  });

  it("excludes a note whose path matches a negated path: filter", async () => {
    const ctx = contextFor({ pathLower: "archive/old.md" });
    expect(
      await matchesSearchQuery(parseSearchQuery("-path:archive"), ctx),
    ).toBe(false);
  });

  it("requires every clause within a group (AND)", async () => {
    const ctx = contextFor({
      tagsLower: ["work"],
      nameLower: "note.md",
      content: "no match here",
    });
    expect(
      await matchesSearchQuery(parseSearchQuery("tag:work foo"), ctx),
    ).toBe(false);
  });

  it("matches if any OR group is fully satisfied", async () => {
    const ctx = contextFor({ tagsLower: ["personal"], nameLower: "note.md" });
    expect(
      await matchesSearchQuery(
        parseSearchQuery("tag:work OR tag:personal"),
        ctx,
      ),
    ).toBe(true);
  });

  it("checks a tag:/path: clause before a text clause regardless of the order typed", async () => {
    const ctx = contextFor({ tagsLower: ["journal"], nameLower: "note.md" });
    await matchesSearchQuery(parseSearchQuery("deadline tag:work"), ctx);
    expect(ctx.getContentLower).not.toHaveBeenCalled();
  });

  it("only ever reads content through the caller's own getContentLower, never bypassing it", async () => {
    let reads = 0;
    let cached: Promise<string | null> | null = null;
    const getContentLower = () => {
      if (!cached) {
        reads++;
        cached = Promise.resolve("foo bar");
      }
      return cached;
    };
    const ctx = contextFor({ nameLower: "note.md", getContentLower });
    expect(await matchesSearchQuery(parseSearchQuery("foo bar"), ctx)).toBe(
      true,
    );
    expect(reads).toBe(1);
  });
});

describe("isExcludedDir", () => {
  const clauses = parseSearchQuery("-archive");

  it("returns false when there are no negated text clauses", () => {
    expect(
      isExcludedDir(parseSearchQuery("foo"), "archive/note.md", "note.md"),
    ).toBe(false);
    expect(
      isExcludedDir(parseSearchQuery("tag:work"), "archive/note.md", "note.md"),
    ).toBe(false);
  });

  it("excludes a file directly inside the matching folder", () => {
    expect(isExcludedDir(clauses, "archive/note.md", "note.md")).toBe(true);
  });

  it("excludes a file in a subfolder of the matching folder", () => {
    expect(isExcludedDir(clauses, "archive/sub/deep.md", "deep.md")).toBe(true);
  });

  it("excludes the matching folder itself", () => {
    expect(isExcludedDir(clauses, "archive", "archive")).toBe(true);
  });

  it("does NOT exclude a file whose folder name merely contains the term as a substring", () => {
    expect(isExcludedDir(clauses, "archivex/note.md", "note.md")).toBe(false);
  });

  it("does NOT exclude a file at the root level (no folder in path)", () => {
    expect(isExcludedDir(clauses, "note.md", "note.md")).toBe(false);
  });

  it("does NOT exclude a file whose name (not folder) matches the negated term", () => {
    expect(isExcludedDir(clauses, "archive.md", "archive.md")).toBe(false);
  });

  it("handles case-insensitivity", () => {
    const upper = parseSearchQuery("-Archive");
    expect(isExcludedDir(upper, "archive/note.md", "note.md")).toBe(true);
  });

  it("handles multiple negated terms (any one triggers exclusion)", () => {
    const multi = parseSearchQuery("-archive -tmp");
    expect(isExcludedDir(multi, "archive/note.md", "note.md")).toBe(true);
    expect(isExcludedDir(multi, "tmp/scratch.md", "scratch.md")).toBe(true);
    expect(isExcludedDir(multi, "projects/note.md", "note.md")).toBe(false);
  });

  it("handles a negated term that matches a middle path segment", () => {
    const mid = parseSearchQuery("-middle");
    expect(isExcludedDir(mid, "top/middle/bottom.md", "bottom.md")).toBe(true);
    expect(isExcludedDir(mid, "top/other/bottom.md", "bottom.md")).toBe(false);
  });
});

describe("scoreSearchResult", () => {
  const OLD = 1700000000000;
  const NEW = 1762500000000;

  it("scores a name match (10) higher than a content-only match (2) for the same term", () => {
    const query = parseSearchQuery("milk");
    const nameHit = scoreSearchResult(
      query,
      "milk list.md",
      "lists/milk list.md",
      [],
      null,
      OLD,
    );
    const contentHit = scoreSearchResult(
      query,
      "diary.md",
      "diary.md",
      [],
      "bought some milk today",
      OLD,
    );
    expect(nameHit).toBe(10 + OLD / 1e10);
    expect(contentHit).toBe(2 + OLD / 1e10);
    expect(nameHit).toBeGreaterThan(contentHit);
  });

  it("scores a path: clause (5) between a name and a content hit", () => {
    const query = parseSearchQuery("path:journal");
    const pathHit = scoreSearchResult(
      query,
      "entry.md",
      "journal/entry.md",
      [],
      null,
      OLD,
    );
    expect(pathHit).toBe(5 + OLD / 1e10);
  });

  it("scores a matching tag: clause (5), including a nested child tag", () => {
    const query = parseSearchQuery("tag:work");
    const exact = scoreSearchResult(
      query,
      "note.md",
      "notes/note.md",
      ["work"],
      null,
      OLD,
    );
    const nested = scoreSearchResult(
      query,
      "note.md",
      "notes/note.md",
      ["work/project"],
      null,
      OLD,
    );
    const unrelated = scoreSearchResult(
      query,
      "note.md",
      "notes/note.md",
      ["other"],
      null,
      OLD,
    );
    expect(exact).toBe(5 + OLD / 1e10);
    expect(nested).toBe(5 + OLD / 1e10);
    expect(unrelated).toBe(OLD / 1e10);
  });

  it("adds every matched clause's score rather than taking the best one", () => {
    const query = parseSearchQuery("milk path:lists");
    const score = scoreSearchResult(
      query,
      "milk list.md",
      "lists/milk list.md",
      [],
      null,
      OLD,
    );
    expect(score).toBe(15 + OLD / 1e10);
  });

  it("gives negated clauses zero ranking points, they only exclude", () => {
    const score = scoreSearchResult(
      parseSearchQuery("-milk"),
      "milk list.md",
      "lists/milk list.md",
      [],
      "milk milk",
      OLD,
    );
    expect(score).toBe(OLD / 1e10);
  });

  it("breaks ties on recency: a newer file with an equal term score wins", () => {
    const query = parseSearchQuery("milk");
    const older = scoreSearchResult(
      query,
      "a.md",
      "a.md",
      [],
      "some milk",
      OLD,
    );
    const newer = scoreSearchResult(
      query,
      "b.md",
      "b.md",
      [],
      "some milk",
      NEW,
    );
    expect(older).toBe(2 + OLD / 1e10);
    expect(newer).toBe(2 + NEW / 1e10);
    expect(newer).toBeGreaterThan(older);
  });

  it("keeps the term signal above the recency signal: a name match on an old file beats a content match on a new one", () => {
    const query = parseSearchQuery("milk");
    const oldNameHit = scoreSearchResult(
      query,
      "milk list.md",
      "lists/milk list.md",
      [],
      null,
      OLD,
    );
    const newContentHit = scoreSearchResult(
      query,
      "diary.md",
      "diary.md",
      [],
      "some milk",
      NEW,
    );
    expect(oldNameHit).toBeGreaterThan(newContentHit);
  });

  it("scores a term that appears in both name and content as a name hit (strongest signal), not both", () => {
    const query = parseSearchQuery("milk");
    const score = scoreSearchResult(
      query,
      "milk list.md",
      "lists/milk list.md",
      [],
      "extra milk",
      OLD,
    );
    expect(score).toBe(10 + OLD / 1e10);
  });

  it("treats a missing mtime as zero recency without crashing", () => {
    const score = scoreSearchResult(
      parseSearchQuery("milk"),
      "milk list.md",
      "lists/milk list.md",
      [],
      null,
      undefined,
    );
    expect(score).toBe(10);
  });
});

describe("relevanceBonus", () => {
  const q = parseSearchQuery("milk");

  it("ranks an exact name above a name prefix above a word start above a mid-word hit", () => {
    const exact = relevanceBonus(q, "milk.md", null);
    const prefix = relevanceBonus(q, "milk list.md", null);
    const wordStart = relevanceBonus(q, "oat milk.md", null);
    const middle = relevanceBonus(q, "buttermilk.md", null);
    expect(exact).toBeGreaterThan(prefix);
    expect(prefix).toBeGreaterThan(wordStart);
    expect(wordStart).toBeGreaterThan(middle);
    expect(middle).toBe(0);
  });

  it("gives a content hit at a word start more than one inside a word", () => {
    expect(relevanceBonus(q, "a.md", "got some milk")).toBeGreaterThan(
      relevanceBonus(q, "a.md", "got buttermilk"),
    );
  });

  it("rewards repeated content hits but only up to a cap", () => {
    const once = relevanceBonus(q, "a.md", "milk");
    const thrice = relevanceBonus(q, "a.md", "milk milk milk");
    const many = relevanceBonus(q, "a.md", "milk ".repeat(50));
    const capped = relevanceBonus(q, "a.md", "milk ".repeat(5));
    expect(thrice).toBeGreaterThan(once);
    expect(many).toBe(capped);
  });

  it("never lets a content-only hit outrank a plain name hit", () => {
    const best = relevanceBonus(q, "a.md", "milk ".repeat(50));
    expect(2 + best).toBeLessThan(10);
  });

  it("ignores negated, path and tag clauses", () => {
    expect(
      relevanceBonus(
        parseSearchQuery("-milk path:milk tag:milk"),
        "milk.md",
        "milk",
      ),
    ).toBe(0);
  });
});

describe("compareSearchResults", () => {
  const base = { score: 5, mtime: 100, name: "b.md", path: "x/b.md" };

  it("orders by score, then newer, then name, then path", () => {
    expect(compareSearchResults({ ...base, score: 6 }, base)).toBeLessThan(0);
    expect(compareSearchResults({ ...base, mtime: 200 }, base)).toBeLessThan(0);
    expect(compareSearchResults({ ...base, name: "a.md" }, base)).toBeLessThan(
      0,
    );
    expect(
      compareSearchResults({ ...base, path: "a/b.md" }, base),
    ).toBeLessThan(0);
    expect(compareSearchResults(base, { ...base })).toBe(0);
  });

  it("gives the same order for any input order of equal scores", () => {
    const items = ["c", "a", "b"].map((n) => ({
      ...base,
      name: `${n}.md`,
      path: `${n}.md`,
    }));
    const forward = [...items].sort(compareSearchResults);
    const backward = [...items].reverse().sort(compareSearchResults);
    expect(forward.map((i) => i.name)).toEqual(["a.md", "b.md", "c.md"]);
    expect(backward).toEqual(forward);
  });
});

describe("fuzzyNameQuery", () => {
  it("accepts only one positive text term of at least three characters", () => {
    expect(fuzzyNameQuery(parseSearchQuery("mlk"))).toBe("mlk");
    expect(fuzzyNameQuery(parseSearchQuery("ml"))).toBeNull();
    expect(fuzzyNameQuery(parseSearchQuery("mlk list"))).toBeNull();
    expect(fuzzyNameQuery(parseSearchQuery("mlk OR tea"))).toBeNull();
    expect(fuzzyNameQuery(parseSearchQuery("-mlk"))).toBeNull();
    expect(fuzzyNameQuery(parseSearchQuery("tag:mlk"))).toBeNull();
    expect(fuzzyNameQuery(parseSearchQuery("path:mlk"))).toBeNull();
    expect(fuzzyNameQuery(parseSearchQuery('"mlk list"'))).toBeNull();
  });
});

describe("fuzzyNameScore", () => {
  it("accepts a dense subsequence of the name without its extension", () => {
    expect(fuzzyNameScore("mlk", "milk list.md")).toBeGreaterThan(0);
    expect(fuzzyNameScore("grcery", "grocery.md")).toBeGreaterThan(0);
  });

  it("rejects scattered letters across a long name", () => {
    expect(fuzzyNameScore("mlk", "my little keepsake.md")).toBe(-1);
    expect(fuzzyNameScore("mdx", "readme.md")).toBe(-1);
  });
});

describe("fuzzy name cap", () => {
  it("is a small fixed number", () => {
    expect(FUZZY_NAME_MAX_RESULTS).toBe(20);
  });
});

describe("typoQuery", () => {
  it("accepts one plain word of at least four letters", () => {
    expect(typoQuery(parseSearchQuery("mlik"), "mlik")).toBe("mlik");
    expect(typoQuery(parseSearchQuery("mlk"), "mlk")).toBeNull();
  });

  it("rejects operators, negation, several words and quotes", () => {
    for (const raw of [
      "mlik OR tea",
      "-mlik",
      "tag:mlik",
      "path:mlik",
      "mlik list",
      '"mlik"',
      "mlik-list",
    ]) {
      expect(typoQuery(parseSearchQuery(raw), raw)).toBeNull();
    }
  });
});

describe("isOneEditAway", () => {
  it("accepts a transposition, substitution, insertion and deletion", () => {
    expect(isOneEditAway("milk", "mlik")).toBe(true);
    expect(isOneEditAway("milk", "mulk")).toBe(true);
    expect(isOneEditAway("milk", "milks")).toBe(true);
    expect(isOneEditAway("milk", "mil")).toBe(true);
    expect(isOneEditAway("milk", "ilmk")).toBe(false);
  });

  it("rejects equal words and two edits", () => {
    expect(isOneEditAway("milk", "milk")).toBe(false);
    expect(isOneEditAway("milk", "mlkx")).toBe(false);
    expect(isOneEditAway("milk", "mi")).toBe(false);
    expect(isOneEditAway("milk", "mliks")).toBe(false);
  });
});

describe("typo word and name matching", () => {
  it("finds a mistyped word in text and in a name", () => {
    expect(hasTypoWord("grocery", "buy groecry and tea")).toBe(true);
    expect(hasTypoWord("grocery", "buy tea")).toBe(false);
    expect(typoNameMatches("grocery", "my grocry list.md")).toBe(true);
    expect(typoNameMatches("grocery", "diary.md")).toBe(false);
  });
});

describe("typo cap", () => {
  it("is a small fixed number", () => {
    expect(TYPO_MAX_RESULTS).toBe(20);
  });
});
