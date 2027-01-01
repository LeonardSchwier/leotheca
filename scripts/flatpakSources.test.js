import { execFileSync } from "node:child_process";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  findCargoSourceProblems,
  findNpmInventoryProblems,
  submissionCommit,
  findFlatpakSourceProblems,
  findIndexProblems,
  sha512Hex,
} from "./flatpakSources.js";

const URL = "https://registry.npmjs.org/a/-/a-1.0.0.tgz";
const INTEGRITY = `sha512-${Buffer.from("abcd".repeat(16), "hex").toString("base64")}`;
const HEX = "abcd".repeat(16);
const lockfile = (extra = {}) => ({
  packages: {
    "": { name: "root" },
    "node_modules/a": { resolved: URL, integrity: INTEGRITY, ...extra },
  },
});
const goodEntry = {
  type: "file",
  url: URL,
  sha512: HEX,
  dest: "flatpak-node/npm-cache/_cacache/content-v2/sha512/ab/cd",
  "dest-filename": HEX.slice(4),
};

describe("findFlatpakSourceProblems", () => {
  it("accepts an entry at the path npm's cache reads", () => {
    expect(findFlatpakSourceProblems(lockfile(), [goodEntry])).toEqual([]);
  });

  it("reports a locked package with no source entry", () => {
    expect(findFlatpakSourceProblems(lockfile(), [])[0]).toContain(
      "no source entry",
    );
  });

  it("reports the wrong cache layout that broke the Flatpak build", () => {
    const handPatched = {
      ...goodEntry,
      dest: "flatpak-node/npm-cache/_cacache/content-v2/sha512/ab",
      "dest-filename": HEX,
    };
    expect(findFlatpakSourceProblems(lockfile(), [handPatched])[0]).toContain(
      "npm looks in",
    );
  });

  it("reports a hash that no longer matches the lockfile", () => {
    const stale = { ...goodEntry, sha512: "0".repeat(128) };
    expect(findFlatpakSourceProblems(lockfile(), [stale])[0]).toContain(
      "sha512 differs",
    );
  });

  it("skips bundled, local and integrity-less packages", () => {
    expect(findFlatpakSourceProblems(lockfile({ inBundle: true }), [])).toEqual(
      [],
    );
    expect(
      findFlatpakSourceProblems(lockfile({ resolved: "src/local" }), []),
    ).toEqual([]);
    expect(
      findFlatpakSourceProblems(lockfile({ integrity: undefined }), []),
    ).toEqual([]);
  });
});

describe("sha512Hex", () => {
  it("returns null for missing or non-sha512 integrity", () => {
    expect(sha512Hex(undefined)).toBeNull();
    expect(sha512Hex("sha1-abc")).toBeNull();
  });
});

describe("findIndexProblems", () => {
  const indexEntry = (
    overrides = {},
    key = `make-fetch-happen:request-cache:${URL}`,
  ) => {
    const json = JSON.stringify({
      key,
      integrity: INTEGRITY,
      time: 0,
      size: 1,
      metadata: { url: URL },
    });
    const keyHash = createHash("sha256").update(key).digest("hex");
    return {
      type: "inline",
      contents: `${createHash("sha1").update(json).digest("hex")}\t${json}`,
      "dest-filename": keyHash.slice(4),
      dest: `flatpak-node/npm-cache/_cacache/index-v5/${keyHash.slice(0, 2)}/${keyHash.slice(2, 4)}`,
      ...overrides,
    };
  };

  it("requires exactly one cache file and one index per locked URL", () => {
    const index = indexEntry();
    const valid = [goodEntry, index];
    expect(findNpmInventoryProblems(lockfile(), valid)).toEqual([]);
    for (const broken of [
      [],
      [goodEntry],
      [index],
      [...valid, goodEntry],
      [...valid, index],
      [...valid, { ...goodEntry, url: URL + ".old" }],
      [...valid, { type: "archive", url: URL, sha512: "00" }],
      [...valid, { type: "archive", url: URL + ".old", sha512: HEX }],
      [goodEntry, indexEntry({}, "unrelated")],
    ])
      expect(
        findNpmInventoryProblems(lockfile(), broken).length,
      ).toBeGreaterThan(0);
    expect(
      findNpmInventoryProblems({ packages: {} }, []).length,
    ).toBeGreaterThan(0);
  });
  it("accepts a consistent index entry next to its file entry", () => {
    expect(findIndexProblems([goodEntry, indexEntry()])).toEqual([]);
  });
  it("reports an index entry written to the wrong path", () => {
    const found = findIndexProblems([
      goodEntry,
      indexEntry({ dest: "flatpak-node/npm-cache/_cacache/index-v5/00/00" }),
    ]);
    expect(found.join("\n")).toMatch(/npm looks in/);
  });
  it("reports a wrong sha1 prefix", () => {
    const entry = indexEntry();
    const tampered = {
      ...entry,
      contents: `${"0".repeat(40)}\t${entry.contents.split("\t")[1]}`,
    };
    expect(findIndexProblems([goodEntry, tampered]).join("\n")).toMatch(
      /sha1 prefix/,
    );
  });
  it("reports an index entry without a file entry", () => {
    expect(findIndexProblems([indexEntry()]).join("\n")).toMatch(
      /no matching file entry/,
    );
  });
  it("reports an index integrity that differs from the file entry", () => {
    const other = { ...goodEntry, sha512: "00".repeat(64) };
    expect(findIndexProblems([other, indexEntry()]).join("\n")).toMatch(
      /index integrity differs/,
    );
  });
});

describe("checked-in sources", () => {
  it("match the checked-in lockfile", () => {
    const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
    const sources = JSON.parse(
      readFileSync("flatpak/node-sources.json", "utf8"),
    );
    expect(findFlatpakSourceProblems(lock, sources)).toEqual([]);
  });
  it("have consistent cache index entries", () => {
    const sources = JSON.parse(
      readFileSync("flatpak/node-sources.json", "utf8"),
    );
    expect(findIndexProblems(sources)).toEqual([]);
  });
});

describe("Flatpak build inputs", () => {
  const name = "flatpak/com.leonardschwier.leotheca.yml";
  const stable = readFileSync(name, "utf8");

  it("uses the pinned sources for submissions and the checkout sources for development", () => {
    const dev = execFileSync("bash", ["flatpak/dev-manifest.sh"], {
      encoding: "utf8",
    });
    expect(stable).toMatch(/^ +commit: [a-f0-9]{40}$/m);
    expect(dev).not.toMatch(/^ +(?:commit:|- type: git)/m);
    expect(dev).toMatch(/^ +- type: dir\n +path: \.\.$/m);
    for (const kind of ["node", "cargo"]) {
      const file = `${kind}-sources.json`;
      expect(stable.split("\n")).toContain(`      - pinned/${file}`);
      expect(dev.split("\n")).toContain(`      - ${file}`);
      expect(dev).not.toContain(`pinned/${file}`);
      const pinned = JSON.parse(readFileSync(`flatpak/pinned/${file}`, "utf8"));
      expect(pinned.length).toBeGreaterThan(0);
    }
    const workflow = readFileSync(".github/workflows/release.yml", "utf8");
    expect(workflow).toContain(
      "bash flatpak/dev-manifest.sh > flatpak/com.leonardschwier.leotheca.dev.yml",
    );
  });

  it("vendors the exact set of registry crates in the current Rust lockfile", () => {
    const lock = readFileSync("src-tauri/Cargo.lock", "utf8");
    const crates = lock
      .split("[[package]]")
      .filter((entry) => entry.includes('source = "registry+'));
    const sources = JSON.parse(
      readFileSync("flatpak/cargo-sources.json", "utf8"),
    );
    const archives = sources.filter((source) => source.type === "archive");
    expect(crates.length).toBeGreaterThan(0);
    expect(archives).toHaveLength(crates.length);
    const byPath = new Map(archives.map((source) => [source.dest, source]));
    for (const entry of crates) {
      const [, name] = entry.match(/^name = "([^"]+)"$/m);
      const [, version] = entry.match(/^version = "([^"]+)"$/m);
      const [, checksum] = entry.match(/^checksum = "([0-9a-f]{64})"$/m);
      const archive = byPath.get(`cargo/vendor/${name}-${version}`);
      expect(archive?.sha256, `${name} ${version}`).toBe(checksum);
    }
  });
});

describe("Flatpak submission verification", () => {
  const cargo = `[[package]]
name = "a"
version = "1.0.0"
source = "registry+https://github.com/rust-lang/crates.io-index"
checksum = "${HEX}"
`;
  const archive = {
    type: "archive",
    "archive-type": "tar-gzip",
    url: "https://static.crates.io/crates/a/a-1.0.0.crate",
    sha256: HEX,
    dest: "cargo/vendor/a-1.0.0",
  };
  const receipt = {
    type: "inline",
    dest: archive.dest,
    "dest-filename": ".cargo-checksum.json",
    contents: JSON.stringify({ package: HEX, files: {} }),
  };
  const manifest = readFileSync(
    "flatpak/com.leonardschwier.leotheca.yml",
    "utf8",
  );

  it("runs the check when the pinned lists change and before either submission build", () => {
    const workflow = readFileSync(
      ".github/workflows/flathub-submission-verify.yml",
      "utf8",
    );
    expect(workflow).toContain("flatpak/pinned/**");
    expect(workflow).toContain("node flatpak/verify-pinned.mjs");
    expect(workflow).toMatch(/submission-build:\n +needs: verify-inputs/);
    expect(workflow).toContain("fetch-depth: 0");
  });
  it("uses the only full commit from the Leotheca git source", () => {
    expect(submissionCommit(manifest)).toMatch(/^[a-f0-9]{40}$/);
    expect(() =>
      submissionCommit(manifest.replace("commit: ", "commit: main # ")),
    ).toThrow();
    expect(() =>
      submissionCommit(manifest.replace("LeonardSchwier", "elsewhere")),
    ).toThrow();
    expect(() => submissionCommit(manifest + manifest)).toThrow();
  });
  it("rejects a stale, missing, duplicated or redirected crate and checksum file", () => {
    const valid = [archive, receipt];
    expect(findCargoSourceProblems(cargo, valid)).toEqual([]);
    for (const broken of [
      [],
      [archive],
      [receipt],
      [...valid, archive],
      [...valid, receipt],
      [{ ...archive, sha256: "1".repeat(64) }, receipt],
      [{ ...archive, url: archive.url + ".old" }, receipt],
      [{ ...archive, dest: "cargo/vendor/b-1.0.0" }, receipt],
      [archive, { ...receipt, contents: "{}" }],
      [archive, { ...receipt, contents: "{" }],
    ])
      expect(findCargoSourceProblems(cargo, broken).length).toBeGreaterThan(0);
    expect(
      findCargoSourceProblems(cargo.replace("1.0.0", "2.0.0"), valid).length,
    ).toBeGreaterThan(0);
    expect(findCargoSourceProblems("", []).length).toBeGreaterThan(0);
  });
  it.each([
    "removed",
    "duplicated",
    "redirected",
    "wrong architecture",
    "wrong strip",
    "wrong command",
  ])("rejects a %s esbuild input", (change) => {
    const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
    const inputs = JSON.parse(
      readFileSync("flatpak/node-sources.json", "utf8"),
    );
    const entry = inputs.find((source) => source.type === "archive");
    const setup = inputs.find(
      (source) =>
        source.type === "shell" &&
        source.dest &&
        source["only-arches"][0] === entry["only-arches"][0],
    );
    if (change === "removed") inputs.splice(inputs.indexOf(entry), 1);
    if (change === "duplicated") inputs.push(entry);
    if (change === "redirected") entry.dest += ".old";
    if (change === "wrong architecture") entry["only-arches"] = ["unsupported"];
    if (change === "wrong strip") entry["strip-components"] = 0;
    if (change === "wrong command") setup.commands = [];
    expect(findNpmInventoryProblems(lock, inputs).join("\n")).toMatch(
      /esbuild/,
    );
  });
  it("checks every registry dependency of the rolling builds", () => {
    const lock = readFileSync("src-tauri/Cargo.lock", "utf8");
    const crates = JSON.parse(
      readFileSync("flatpak/cargo-sources.json", "utf8"),
    );
    expect(findCargoSourceProblems(lock, crates)).toEqual([]);
    const npm = JSON.parse(readFileSync("package-lock.json", "utf8"));
    const sources = JSON.parse(
      readFileSync("flatpak/node-sources.json", "utf8"),
    );
    expect(findNpmInventoryProblems(npm, sources)).toEqual([]);
  });
});
