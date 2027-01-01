import { describe, expect, it } from "vitest";
import { parseFrontmatterProperties } from "../editor/frontmatterEdits";
import { groupResults } from "./CollectionResults";
import type { NoteRecord } from "./collectionQuery";

function note(path: string, frontmatter = ""): NoteRecord {
  const properties = new Map(
    parseFrontmatterProperties(frontmatter).properties.map((property) => [
      property.key.toLocaleLowerCase(),
      property,
    ]),
  );
  const slash = path.lastIndexOf("/");
  const file = slash === -1 ? path : path.slice(slash + 1);
  return {
    path,
    noteName: file.replace(/\.md$/i, ""),
    folder: slash === -1 ? "" : path.slice(0, slash),
    tags: [],
    hasFrontmatter: properties.size > 0,
    properties,
  };
}

function results(): NoteRecord[] {
  return [
    note("a.md", "---\nstatus: active\n---\n"),
    note("b.md", "---\nstatus: in progress\n---\n"),
    note("c.md", "---\nstatus: done\n---\n"),
    note("d.md", "---\nstatus: done\n---\n"),
    note("e.md", "---\n---\n"),
  ];
}

describe("groupResults: manual groupOrder override", () => {
  it("defaults to alphabetical order when no groupOrder is provided", () => {
    const columns = groupResults(results(), "status");
    expect(columns.map((c) => c.label)).toEqual([
      "active",
      "done",
      "in progress",
      "Unassigned",
    ]);
  });

  it("reorders columns according to the user's manual groupOrder", () => {
    const columns = groupResults(results(), "status", ["done", "in progress"]);
    expect(columns.map((c) => c.label)).toEqual([
      "done",
      "in progress",
      "active",
      "Unassigned",
    ]);
  });

  it("places only the manually-ordered columns and keeps the rest alphabetical", () => {
    const columns = groupResults(results(), "status", ["active"]);
    expect(columns.map((c) => c.label)).toEqual([
      "active",
      "done",
      "in progress",
      "Unassigned",
    ]);
  });

  it("keeps Unassigned at the end even when the user pins it into the order", () => {
    const columns = groupResults(results(), "status", ["Unassigned"]);
    expect(columns.map((c) => c.label)).toEqual([
      "active",
      "done",
      "in progress",
      "Unassigned",
    ]);
  });

  it("ignores groupOrder entries that do not match any column label", () => {
    const columns = groupResults(results(), "status", ["Nonexistent", "done"]);
    expect(columns.map((c) => c.label)).toEqual([
      "done",
      "active",
      "in progress",
      "Unassigned",
    ]);
  });

  it("handles case differences in groupOrder entries case-insensitively", () => {
    const columns = groupResults(results(), "status", ["ACTIVE", "DONE"]);
    expect(columns.map((c) => c.label)).toEqual([
      "active",
      "done",
      "in progress",
      "Unassigned",
    ]);
  });

  it("is a no-op for folder-grouped boards (groupOrder is a no-op)", () => {
    const folderResults: NoteRecord[] = [
      note("Alpha/one.md"),
      note("Beta/two.md"),
      note("Gamma/three.md"),
    ];
    const FOLDER_GROUP_BY = "file.folder";
    const columns = groupResults(folderResults, FOLDER_GROUP_BY, ["Gamma"]);
    expect(columns.map((c) => c.label)).toEqual(["Alpha", "Beta", "Gamma"]);
  });

  it("preserves note membership in each column regardless of manual order", () => {
    const columns = groupResults(results(), "status", ["done", "active"]);
    const byLabel = new Map(columns.map((c) => [c.label, c]));
    expect(
      byLabel
        .get("done")
        ?.notes.map((n) => n.path)
        .sort(),
    ).toEqual(["c.md", "d.md"]);
    expect(byLabel.get("active")?.notes.map((n) => n.path)).toEqual(["a.md"]);
    expect(byLabel.get("in progress")?.notes.map((n) => n.path)).toEqual([
      "b.md",
    ]);
  });

  it("handles an empty groupOrder as equivalent to undefined", () => {
    const columns = groupResults(results(), "status", []);
    expect(columns.map((c) => c.label)).toEqual([
      "active",
      "done",
      "in progress",
      "Unassigned",
    ]);
  });
});
