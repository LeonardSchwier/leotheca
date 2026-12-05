import { describe, it, expect } from "vitest";
import {
  SLASH_COMMANDS,
  filterCommands,
  slashCommandCompletions,
  SLASH_TRIGGER,
} from "./slashCommands";
import { EditorState } from "@codemirror/state";
import type { CompletionContext } from "@codemirror/autocomplete";

function makeContext(doc: string, pos: number): CompletionContext {
  const state = EditorState.create({ doc });
  return {
    state,
    pos,
    matchBefore: () => null,
  } as unknown as CompletionContext;
}

describe("SLASH_TRIGGER", () => {
  it("matches / followed by a valid command name at start of line", () => {
    expect("/".match(SLASH_TRIGGER)).toBeNull();
    expect(" /".match(SLASH_TRIGGER)).toBeNull();
    expect("/table".match(SLASH_TRIGGER)?.[1]).toBe("table");
    expect("/t".match(SLASH_TRIGGER)?.[1]).toBe("t");
    expect("/task".match(SLASH_TRIGGER)?.[1]).toBe("task");
  });

  it("does not match mid-line /", () => {
    expect("word /table".match(SLASH_TRIGGER)).toBeNull();
  });

  it("does not match / with spaces after the name", () => {
    expect("/table ".match(SLASH_TRIGGER)).toBeNull();
  });

  it("does not match /123 (must start with a letter)", () => {
    expect("/123".match(SLASH_TRIGGER)).toBeNull();
  });
});

describe("filterCommands", () => {
  it("returns all commands for an empty query", () => {
    expect(filterCommands("")).toHaveLength(SLASH_COMMANDS.length);
  });

  it("matches commands by description substring, not just label prefix", () => {
    const result = filterCommands("quote");
    expect(result.some((c) => c.label === "quote")).toBe(true);

    const result2 = filterCommands("column");
    expect(result2.some((c) => c.label === "table")).toBe(true);

    const result3 = filterCommands("text snippet");
    expect(result3.some((c) => c.label === "bold")).toBe(true);
  });

  it("does not match a command whose label and description both exclude the query", () => {
    const result = filterCommands("nonexistent-xyz-123");
    expect(result).toHaveLength(0);
  });

  it("filters by label prefix", () => {
    const results = filterCommands("ta");
    expect(results.map((c) => c.label)).toContain("table");
    expect(results.map((c) => c.label)).toContain("task");
  });

  it("filters by description substring", () => {
    const results = filterCommands("heading");
    expect(results.map((c) => c.label)).toContain("heading");
    expect(results.map((c) => c.label)).toContain("h1");
    expect(results.map((c) => c.label)).toContain("h2");
    expect(results.map((c) => c.label)).toContain("h3");
  });

  it("returns empty array when nothing matches", () => {
    expect(filterCommands("zzzzz")).toHaveLength(0);
  });

  it("is case-insensitive", () => {
    const results = filterCommands("TABLE");
    expect(results.map((c) => c.label)).toContain("table");
  });
});

describe("SLASH_COMMANDS", () => {
  it("has unique labels", () => {
    const labels = SLASH_COMMANDS.map((c) => c.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("every snippet is non-empty", () => {
    for (const cmd of SLASH_COMMANDS) {
      expect(cmd.snippet.length).toBeGreaterThan(0);
    }
  });

  it("table snippet has correct structure", () => {
    const table = SLASH_COMMANDS.find((c) => c.label === "table")!;
    const lines = table.snippet.trim().split("\n");
    expect(lines).toHaveLength(5);
    expect(lines[0].split("|").filter(Boolean)).toHaveLength(3);
    expect(lines[1]).toMatch(/-{4,}/);
  });

  it("task snippet is a valid task-list item", () => {
    const task = SLASH_COMMANDS.find((c) => c.label === "task")!;
    expect(task.snippet).toMatch(/^- \[ \] /);
  });

  it("code snippet has matching fences", () => {
    const code = SLASH_COMMANDS.find((c) => c.label === "code")!;
    const fenceCount = (code.snippet.match(/```/g) || []).length;
    expect(fenceCount).toBe(2);
  });

  it("callout snippet uses the `> [!type]` callout syntax", () => {
    const callout = SLASH_COMMANDS.find((c) => c.label === "callout")!;
    expect(callout.snippet).toContain("> [!note]");
  });
});

describe("slashCommandCompletions", () => {
  it("returns null when not at start of a /command", () => {
    const ctx = makeContext("hello world", 5);
    expect(slashCommandCompletions(ctx)).toBeNull();
  });

  it("returns null for / in the middle of a line", () => {
    const doc = "some text /table";
    const pos = doc.length;
    const ctx = makeContext(doc, pos);
    expect(slashCommandCompletions(ctx)).toBeNull();
  });

  it("returns null for a bare / with no command name", () => {
    const doc = "/";
    const pos = 1;
    const ctx = makeContext(doc, pos);
    expect(slashCommandCompletions(ctx)).toBeNull();
  });

  it("returns all commands for / followed by the first letter", () => {
    const doc = "/t";
    const pos = 2;
    const ctx = makeContext(doc, pos);
    const result = slashCommandCompletions(ctx);
    expect(result).not.toBeNull();
    const labels = result!.options.map((o) => o.label);
    expect(labels).toContain("table");
    expect(labels).toContain("task");
  });

  it("narrows results as more letters are typed", () => {
    const doc = "/tab";
    const pos = 4;
    const ctx = makeContext(doc, pos);
    const result = slashCommandCompletions(ctx);
    expect(result).not.toBeNull();
    const labels = result!.options.map((o) => o.label);
    expect(labels).toContain("table");
    expect(labels).not.toContain("task");
  });

  it("returns null when no command matches the query", () => {
    const doc = "/zzzz";
    const pos = 5;
    const ctx = makeContext(doc, pos);
    expect(slashCommandCompletions(ctx)).toBeNull();
  });

  it("from position is the start of the line", () => {
    const doc = "previous line\n/table";
    const pos = doc.length;
    const ctx = makeContext(doc, pos);
    const result = slashCommandCompletions(ctx);
    expect(result).not.toBeNull();
    expect(result!.from).toBe("previous line\n".length);
  });

  it("options include the snippet in apply", () => {
    const doc = "/tab";
    const pos = 4;
    const ctx = makeContext(doc, pos);
    const result = slashCommandCompletions(ctx);
    expect(result).not.toBeNull();
    const tableOption = result!.options.find((o) => o.label === "table");
    expect(tableOption).toBeDefined();
    expect(tableOption!.apply).toContain("| Column 1 |");
  });

  it("options include a description in detail", () => {
    const doc = "/tab";
    const pos = 4;
    const ctx = makeContext(doc, pos);
    const result = slashCommandCompletions(ctx);
    expect(result).not.toBeNull();
    const tableOption = result!.options.find((o) => o.label === "table");
    expect(tableOption!.detail).toMatch(/table/i);
  });
});

describe("slashCommandCompletions (cursor position edge cases)", () => {
  it("does not throw when the cursor is at the very end of a one-character doc", () => {
    const ctx = makeContext("a", 1);
    expect(() => slashCommandCompletions(ctx)).not.toThrow();
    expect(slashCommandCompletions(ctx)).toBeNull();
  });

  it("does not throw when the cursor is at end of doc on an empty document", () => {
    const ctx = makeContext("", 0);
    expect(() => slashCommandCompletions(ctx)).not.toThrow();
  });

  it("does not throw when the cursor sits just past the last line of a multi-line doc", () => {
    const ctx = makeContext("hello\n", 7);
    expect(() => slashCommandCompletions(ctx)).not.toThrow();
  });
});
