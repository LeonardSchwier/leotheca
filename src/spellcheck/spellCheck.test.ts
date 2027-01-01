import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import {
  checkSpelling,
  createNspellChecker,
  spellCheckExtension,
  type SpellChecker,
} from "./spellCheck";

function mockChecker(correctWords: Set<string>): SpellChecker {
  return {
    isCorrect(word: string) {
      return correctWords.has(word.toLowerCase());
    },
  };
}

describe("checkSpelling", () => {
  const correct = new Set(["hello", "world", "don't", "well-known"]);

  it("flags misspelled words", () => {
    const results = checkSpelling("hlello mesage", 0, mockChecker(correct));
    expect(results).toHaveLength(2);
    expect(results.map((r) => r.word)).toEqual(["hlello", "mesage"]);
  });

  it("passes through correctly spelled words", () => {
    const results = checkSpelling("hello world", 0, mockChecker(correct));
    expect(results).toHaveLength(0);
  });

  it("respects the line offset for positions", () => {
    const results = checkSpelling("teh", 100, mockChecker(correct));
    expect(results).toHaveLength(1);
    expect(results[0].from).toBe(100);
    expect(results[0].to).toBe(103);
  });

  it("handles words with internal apostrophes", () => {
    const results = checkSpelling("don't stop", 0, mockChecker(correct));
    expect(results.find((r) => r.word === "don't")).toBeUndefined();
    expect(results).toHaveLength(1);
  });

  it("handles hyphenated words", () => {
    const results = checkSpelling("a well-known fact", 0, mockChecker(correct));
    expect(results.find((r) => r.word === "well-known")).toBeUndefined();
    expect(results).toHaveLength(2);
  });

  it("skips pure digits", () => {
    const results = checkSpelling("value 12345 ok", 0, mockChecker(correct));
    expect(results.find((r) => r.word === "12345")).toBeUndefined();
  });

  it("handles accented characters (Unicode-aware)", () => {
    const accented = new Set(["café", "naïve", "über"]);
    const results = checkSpelling("café naïve über", 0, mockChecker(accented));
    expect(results).toHaveLength(0);
  });

  it("flags unknown accented words", () => {
    const results = checkSpelling(
      "café cffet",
      0,
      mockChecker(new Set(["café"])),
    );
    expect(results).toHaveLength(1);
    expect(results[0].word).toBe("cffet");
  });

  it("handles empty string", () => {
    expect(checkSpelling("", 0, mockChecker(new Set()))).toHaveLength(0);
  });

  it("handles single-character words", () => {
    const results = checkSpelling("a a", 0, mockChecker(new Set(["a"])));
    expect(results).toHaveLength(0);
  });

  it("handles mixed-case words", () => {
    const results = checkSpelling(
      "Hello WORLD",
      0,
      mockChecker(new Set(["hello", "world"])),
    );
    expect(results).toHaveLength(0);
  });

  it("handles markdown inline syntax correctly", () => {
    const results = checkSpelling(
      "**bold** *italic*",
      0,
      mockChecker(new Set(["bold", "italic"])),
    );
    expect(results).toHaveLength(0);
  });

  it("does not flag words inside URLs embedded in prose (lintSource filters them)", () => {});
});

describe("createNspellChecker", () => {
  const aff = "SET L\n";
  const dic = "EN\nt\nthe\na\nand\nword\nhello\n";

  it("creates a working checker from dictionary content", () => {
    const checker = createNspellChecker(aff, dic);
    expect(checker).not.toBeNull();
    expect(checker!.isCorrect("the")).toBe(true);
    expect(checker!.isCorrect("word")).toBe(true);
    expect(checker!.isCorrect("teh")).toBe(false);
    expect(checker!.isCorrect("xyz")).toBe(false);
  });

  it("returns null for empty aff content", () => {
    expect(createNspellChecker("", dic)).toBeNull();
  });

  it("returns null for empty dic content", () => {
    expect(createNspellChecker(aff, "")).toBeNull();
  });
});

function viewWithDoc(text: string) {
  const state = EditorState.create({ doc: text });
  return { state };
}

function extractLinterSource(
  extensions: unknown,
): (view: unknown) => Promise<{ message: string }[]> {
  const linterExt = (extensions as unknown[])[0] as unknown[];
  const facetProvider = linterExt[0] as {
    value: { source: (v: unknown) => Promise<{ message: string }[]> };
  };
  return facetProvider.value.source;
}

describe("spellCheckExtension linter race (rm-f506e6522fb79cba)", () => {
  it("produces diagnostics on a later pass after the first pass had no dictionary", async () => {
    let pass = 0;
    const workingChecker = mockChecker(new Set(["brown", "fox"]));
    const extensions = spellCheckExtension(() => {
      pass += 1;
      if (pass === 1) return null;
      return workingChecker;
    }, true);

    const lintSource = extractLinterSource(extensions) as (
      view: unknown,
    ) => Promise<{ message: string }[]>;

    const doc = "teh quik brown fox";

    const first = await lintSource(viewWithDoc(doc));
    expect(first).toEqual([]);

    const second = await lintSource(viewWithDoc(doc));
    const messages = second.map((d) => d.message);
    expect(messages).toContain("Misspelled word: teh");
    expect(messages).toContain("Misspelled word: quik");
    expect(messages).not.toContain("Misspelled word: brown");
  });

  it("stays silently off (no crash) when the dictionary is permanently absent", async () => {
    let callCount = 0;
    const extensions = spellCheckExtension(() => {
      callCount += 1;
      return null;
    }, true);
    const lintSource = extractLinterSource(extensions) as (
      view: unknown,
    ) => Promise<unknown[]>;
    const first = await lintSource(viewWithDoc("teh quik"));
    const second = await lintSource(viewWithDoc("teh quik"));
    const third = await lintSource(viewWithDoc("teh quik"));
    expect(first).toEqual([]);
    expect(second).toEqual([]);
    expect(third).toEqual([]);
    expect(callCount).toBe(3);
  });

  it("does not flag words inside URLs embedded in prose", async () => {
    const extensions = spellCheckExtension(
      () => mockChecker(new Set(["visit", "for", "info"])),
      true,
    );
    const lintSource = extractLinterSource(extensions) as (
      view: unknown,
    ) => Promise<{ message: string }[]>;

    const doc = "visit https://example.com for info";
    const results = await lintSource(viewWithDoc(doc));
    const messages = results.map((d) => d.message);
    expect(messages).not.toContain("Misspelled word: example");
    expect(messages).not.toContain("Misspelled word: com");
    expect(messages).not.toContain("Misspelled word: https");
  });
});
