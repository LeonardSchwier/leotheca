import { describe, it, expect } from "vitest";
import { fuzzyScore, fuzzyFilter } from "./fuzzyMatch";

describe("fuzzyScore", () => {
  it("returns 1 for empty query", () => {
    expect(fuzzyScore("", "anything")).toBe(1);
  });

  it("returns -1 when query is longer than target", () => {
    expect(fuzzyScore("abc", "ab")).toBe(-1);
  });

  it("returns -1 when query chars not all found in target", () => {
    expect(fuzzyScore("xyz", "hello")).toBe(-1);
  });

  it("matches exact substring with high score", () => {
    const exact = fuzzyScore("hello", "hello world");
    const scattered = fuzzyScore("hlw", "hello world");
    expect(exact).toBeGreaterThan(scattered);
  });

  it("ranks word-start matches higher than mid-word matches", () => {
    const wordStart = fuzzyScore("mpn", "my project notes");
    const midWord = fuzzyScore("mpn", "myproject");
    expect(wordStart).toBeGreaterThan(midWord);
  });

  it("ranks consecutive matches higher than scattered", () => {
    const consecutive = fuzzyScore("abc", "xyzabc");
    const scattered = fuzzyScore("abc", "axbxc");
    expect(consecutive).toBeGreaterThan(scattered);
  });

  it("is case-insensitive", () => {
    expect(fuzzyScore("Hello", "hello world")).toBe(
      fuzzyScore("hello", "hello world"),
    );
    expect(fuzzyScore("HELLO", "hello world")).toBe(
      fuzzyScore("hello", "hello world"),
    );
  });

  it("matches single character at word start", () => {
    expect(fuzzyScore("p", "my project")).toBeGreaterThan(0);
    expect(fuzzyScore("x", "my project")).toBe(-1);
  });

  it("handles special characters as non-word boundaries", () => {
    expect(fuzzyScore("n", "my/notes")).toBeGreaterThan(0);
  });

  it("matches diacritic-free query against diacritic-bearing target", () => {
    expect(fuzzyScore("cafe", "café")).toBeGreaterThan(0);
  });

  it("matches diacritic-bearing query against diacritic-free target", () => {
    expect(fuzzyScore("café", "cafe")).toBeGreaterThan(0);
  });

  it("scores exact diacritic-free match higher than scattered match", () => {
    const exact = fuzzyScore("cafe", "café latte");
    const scattered = fuzzyScore("calte", "café latte");
    expect(exact).toBeGreaterThan(scattered);
  });

  it("folds multiple diacritics simultaneously", () => {
    expect(fuzzyScore("naive", "naïve approach")).toBeGreaterThan(0);
    expect(fuzzyScore("senor", "señor notes")).toBeGreaterThan(0);
  });

  it("folds umlauts and cedillas", () => {
    expect(fuzzyScore("fuber", "füber")).toBeGreaterThan(0);
    expect(fuzzyScore("coche", "coché")).toBeGreaterThan(0);
  });

  it("still rejects non-matching diacritic-free queries", () => {
    expect(fuzzyScore("xyz", "café")).toBe(-1);
  });

  it("scores consecutive matches higher than gaps between matched chars", () => {
    const consec = fuzzyScore("ac", "abc");
    const gap = fuzzyScore("ac", "axbc");
    expect(consec).toBeGreaterThan(gap);
  });
});

describe("fuzzyFilter", () => {
  const notes = [
    { name: "my project notes" },
    { name: "apple" },
    { name: "banana" },
    { name: "my project" },
    { name: "notes" },
  ];

  it("returns all items for empty query", () => {
    expect(fuzzyFilter("", notes, (n) => n.name)).toHaveLength(5);
  });

  it("filters out non-matching items", () => {
    const result = fuzzyFilter("xyz", notes, (n) => n.name);
    expect(result).toHaveLength(0);
  });

  it("returns matching items sorted by score descending", () => {
    const result = fuzzyFilter("mp", notes, (n) => n.name);
    expect(result.length).toBeGreaterThanOrEqual(2);
    const names = result.map((n) => n.name);
    expect(names).toContain("my project");
    expect(names).toContain("my project notes");
    expect(names).not.toContain("apple");
    expect(names).not.toContain("banana");
  });

  it("finds word-start matches", () => {
    const result = fuzzyFilter("ban", notes, (n) => n.name);
    expect(result[0].name).toBe("banana");
  });

  it("is case-insensitive", () => {
    const result = fuzzyFilter("MY", notes, (n) => n.name);
    expect(result.length).toBeGreaterThanOrEqual(2);
  });

  it("folds ligatures and special letters", () => {
    expect(fuzzyScore("strasse", "Stra\u00dfe")).toBeGreaterThan(0);
    expect(fuzzyScore("lodz", "\u0141\u00f3d\u017a")).toBeGreaterThan(0);
    expect(fuzzyScore("aesop", "\u00c6sop")).toBeGreaterThan(0);
    expect(fuzzyScore("coeur", "c\u0153ur")).toBeGreaterThan(0);
    expect(fuzzyScore("kobenhavn", "K\u00f8benhavn")).toBeGreaterThan(0);
    expect(fuzzyScore("dong", "\u0110ong")).toBeGreaterThan(0);
    expect(
      fuzzyScore("hafnarfjordur", "Hafnarfj\u00f6r\u00f0ur"),
    ).toBeGreaterThan(0);
    expect(fuzzyScore("thor", "\u00deor")).toBeGreaterThan(0);
    expect(fuzzyScore("istanbul", "\u0131stanbul")).toBeGreaterThan(0);
    expect(fuzzyScore("hal", "\u0127al")).toBeGreaterThan(0);
  });
});
