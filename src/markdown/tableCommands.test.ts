import { describe, expect, it } from "vitest";
import { tableEditAtCursor } from "./tableCommands";

function apply(
  source: string,
  cursorText: string,
  command: Parameters<typeof tableEditAtCursor>[2],
): string | null {
  const cursor = source.indexOf(cursorText);
  const change = tableEditAtCursor(source, cursor, command);
  return change
    ? source.slice(0, change.from) + change.insert + source.slice(change.to)
    : null;
}

describe("tableEditAtCursor", () => {
  const source =
    "before\n| Name | Status |\n| :--- | ---: |\n| Ada | Active |\n| Bea | Away |\nafter";

  it("adds a blank row directly below the current body row", () => {
    expect(apply(source, "Ada", "add-row-below")).toContain(
      "| Ada | Active |\n|  |  |\n| Bea | Away |",
    );
  });

  it("adds a blank row after the header when invoked there", () => {
    expect(apply(source, "Name", "add-row-below")).toContain(
      "| Name | Status |\n| :--- | ---: |\n|  |  |\n| Ada | Active |",
    );
  });

  it("deletes only the current body row and leaves the header safe", () => {
    expect(apply(source, "Bea", "delete-row")).not.toContain("Bea");
    expect(apply(source, "Name", "delete-row")).toBeNull();
  });

  it("adds and deletes the current column while retaining alignment and remaining cells", () => {
    expect(apply(source, "Ada", "add-column-right")).toContain(
      "| Ada |  | Active |",
    );
    expect(apply(source, "Active", "delete-column")).toContain("| Ada |");
  });

  it("does not delete the final remaining column or edit outside a table", () => {
    expect(apply("| A |\n| --- |\n| x |", "x", "delete-column")).toBeNull();
    expect(
      tableEditAtCursor(source, source.indexOf("before"), "add-row-below"),
    ).toBeNull();
  });

  it("handles cursor outside table cells but within table range", () => {
    const tableWithGaps = "| A | B |\n| --- | --- |\n| x | y |";
    const cursorOnPipe = tableWithGaps.indexOf("|", 1);

    expect(
      tableEditAtCursor(tableWithGaps, cursorOnPipe, "add-column-right"),
    ).toBeNull();
    expect(
      tableEditAtCursor(tableWithGaps, cursorOnPipe, "delete-column"),
    ).toBeNull();
    expect(
      tableEditAtCursor(tableWithGaps, cursorOnPipe, "add-row-below"),
    ).not.toBeNull();
  });

  it("handles malformed table with missing delimiter", () => {
    const malformed = "| A | B |\n| x | y |";
    expect(tableEditAtCursor(malformed, 0, "add-row-below")).toBeNull();
  });

  it("handles cursor in header row for row operations", () => {
    const cursorInHeader = source.indexOf("Name");
    expect(tableEditAtCursor(source, cursorInHeader, "delete-row")).toBeNull();
    expect(
      tableEditAtCursor(source, cursorInHeader, "add-row-below"),
    ).not.toBeNull();
  });

  it("handles column operations at table boundaries", () => {
    const cursorInName = source.indexOf("Name");
    const result = tableEditAtCursor(source, cursorInName, "add-column-right");
    expect(result).not.toBeNull();

    const cursorInPipe = source.indexOf(" | ", source.indexOf("Name")) + 1;
    expect(source[cursorInPipe]).toBe("|");
    const result2 = tableEditAtCursor(source, cursorInPipe, "add-column-right");
    expect(result2).toBeNull();
  });

  it("resolves the column when the cursor sits right after the cell's text, before its trailing padding", () => {
    const cursorAfterAda = source.indexOf("Ada") + "Ada".length;
    expect(source[cursorAfterAda]).toBe(" ");
    const added = tableEditAtCursor(source, cursorAfterAda, "add-column-right");
    expect(added).not.toBeNull();
    const result =
      source.slice(0, added!.from) + added!.insert + source.slice(added!.to);
    expect(result).toContain("| Ada |  | Active |");

    const deleted = tableEditAtCursor(source, cursorAfterAda, "delete-column");
    expect(deleted).not.toBeNull();
    const deletedResult =
      source.slice(0, deleted!.from) +
      deleted!.insert +
      source.slice(deleted!.to);
    expect(deletedResult).not.toContain("Ada");
  });

  it("inserts the new row below the current row, not at the table's top, when the cursor sits right after the last cell's text", () => {
    const cursorAfterActive = source.indexOf("Active") + "Active".length;
    expect(source[cursorAfterActive]).toBe(" ");
    const added = tableEditAtCursor(source, cursorAfterActive, "add-row-below");
    expect(added).not.toBeNull();
    const result =
      source.slice(0, added!.from) + added!.insert + source.slice(added!.to);
    expect(result).toContain("| Ada | Active |\n|  |  |\n| Bea | Away |");
  });

  it("handles UTF-16 surrogate pairs in cell content", () => {
    const tableWithEmoji =
      "| Name | Status |\n| :--- | ---: |\n| Ada | 🎉 Active |\n| Bea | Away |";
    const emojiStart = tableWithEmoji.indexOf("🎉");
    const result = tableEditAtCursor(
      tableWithEmoji,
      emojiStart,
      "add-column-right",
    );
    expect(result).not.toBeNull();

    const afterEmoji = emojiStart + "🎉".length;
    const result2 = tableEditAtCursor(
      tableWithEmoji,
      afterEmoji,
      "add-column-right",
    );
    expect(result2).not.toBeNull();
  });

  it("handles single-code-unit final characters in cell content", () => {
    const tableWithSingle = "| A |\n| --- |\n| x |";
    const cursorInCell = tableWithSingle.indexOf("x");
    const result = tableEditAtCursor(
      tableWithSingle,
      cursorInCell,
      "add-column-right",
    );
    expect(result).not.toBeNull();
  });
});
