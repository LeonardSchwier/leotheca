import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const PACKAGING_FILES = [
  "flatpak/com.leonardschwier.leotheca.yml",
  "snap/snapcraft.yaml",
  "scripts/build-appimage.sh",
];

const releaseBuildLines = (file) =>
  readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => /\bcargo build\b/.test(line));

describe("packaging builds that call cargo without the Tauri CLI", () => {
  it.each(PACKAGING_FILES)("%s embeds the frontend", (file) => {
    const lines = releaseBuildLines(file);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line).toContain("--features tauri/custom-protocol");
    }
  });
});
