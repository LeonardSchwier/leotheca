import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const crates = readFileSync("src-tauri/Cargo.lock", "utf8").split(
  "[[package]]",
);
const packages = JSON.parse(readFileSync("package-lock.json", "utf8")).packages;

function versions(name) {
  return crates
    .filter((entry) => entry.includes(`\nname = "${name}"\n`))
    .map((entry) => entry.match(/^version = "([^"]+)"$/m)?.[1]);
}

function line(version) {
  return version.split(".").slice(0, 2).join(".");
}

describe("desktop dependencies", () => {
  it.each([
    ["tauri", "api"],
    ["tauri-plugin-clipboard-manager", "plugin-clipboard-manager"],
    ["tauri-plugin-deep-link", "plugin-deep-link"],
    ["tauri-plugin-dialog", "plugin-dialog"],
  ])("%s matches the JavaScript major and minor", (crate, npm) => {
    const locked = packages[`node_modules/@tauri-apps/${npm}`].version;
    expect(versions(crate).map(line)).toEqual([line(locked)]);
  });

  it("uses the updated Linux bindings throughout the dependency graph", () => {
    for (const [name, major, minor] of [
      ["tauri", 2, 13],
      ["webkit2gtk", 3, 0],
      ["glib", 0, 22],
    ]) {
      const locked = versions(name);
      expect(locked, name).not.toHaveLength(0);
      for (const version of locked) {
        const [first, second] = version.split(".").map(Number);
        expect(
          first > major || (first === major && second >= minor),
          `${name} ${version}`,
        ).toBe(true);
      }
    }
  });
});
