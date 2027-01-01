import { isDeepStrictEqual } from "node:util";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";

export function sha512Hex(integrity) {
  const match = /(?:^|\s)sha512-([A-Za-z0-9+/=]+)/.exec(integrity ?? "");
  return match ? Buffer.from(match[1], "base64").toString("hex") : null;
}

export function findFlatpakSourceProblems(lockfile, sources) {
  const byUrl = new Map();
  for (const entry of sources) {
    if (entry.type === "file" && entry.url) byUrl.set(entry.url, entry);
  }

  const problems = [];
  for (const [path, pkg] of Object.entries(lockfile.packages ?? {})) {
    if (!pkg.resolved?.startsWith("https://") || pkg.inBundle) continue;
    const hex = sha512Hex(pkg.integrity);
    if (!hex) continue;

    const entry = byUrl.get(pkg.resolved);
    if (!entry) {
      problems.push(`${path}: no source entry for ${pkg.resolved}`);
      continue;
    }
    if (entry.sha512 !== hex) {
      problems.push(`${path}: sha512 differs from package-lock.json integrity`);
    }
    const expectedDest = `flatpak-node/npm-cache/_cacache/content-v2/sha512/${hex.slice(0, 2)}/${hex.slice(2, 4)}`;
    if (
      entry.dest !== expectedDest ||
      entry["dest-filename"] !== hex.slice(4)
    ) {
      problems.push(
        `${path}: cached at ${entry.dest}, npm looks in ${expectedDest}`,
      );
    }
  }
  return problems;
}

const INDEX_KEY_PREFIX = "make-fetch-happen:request-cache:";

export function findIndexProblems(sources) {
  const files = new Map();
  for (const entry of sources) {
    if (entry.type === "file" && entry.url) files.set(entry.url, entry);
  }
  const problems = [];
  for (const entry of sources) {
    if (
      entry.type !== "inline" ||
      !String(entry.dest ?? "").includes("/_cacache/index-v5/")
    )
      continue;
    const tab = String(entry.contents ?? "").indexOf("\t");
    if (tab < 0) {
      problems.push(`${entry.dest}: index entry has no tab-separated hash`);
      continue;
    }
    const sha1 = entry.contents.slice(0, tab);
    const json = entry.contents.slice(tab + 1);
    let parsed;
    try {
      parsed = JSON.parse(json);
    } catch {
      problems.push(`${entry.dest}: index entry is not valid JSON`);
      continue;
    }
    if (createHash("sha1").update(json).digest("hex") !== sha1) {
      problems.push(`${parsed.key}: sha1 prefix does not match the entry json`);
    }
    const keyHash = createHash("sha256")
      .update(String(parsed.key))
      .digest("hex");
    const expectedDest = `flatpak-node/npm-cache/_cacache/index-v5/${keyHash.slice(0, 2)}/${keyHash.slice(2, 4)}`;
    if (
      entry.dest !== expectedDest ||
      entry["dest-filename"] !== keyHash.slice(4)
    ) {
      problems.push(
        `${parsed.key}: indexed at ${entry.dest}, npm looks in ${expectedDest}`,
      );
    }
    if (!String(parsed.key).startsWith(INDEX_KEY_PREFIX)) continue;
    const url = parsed.key.slice(INDEX_KEY_PREFIX.length);
    const file = files.get(url);
    if (!file) {
      problems.push(`${url}: index entry has no matching file entry`);
    } else if (sha512Hex(parsed.integrity) !== file.sha512) {
      problems.push(
        `${url}: index integrity differs from the file entry sha512`,
      );
    }
  }
  return problems;
}

export function submissionCommit(manifest) {
  const lines = manifest.split(/\r?\n/);
  const position = lines.indexOf("      - type: git");
  const source = "        url: https://github.com/LeonardSchwier/leotheca.git";
  const revision = /^ {8}commit: ([a-f0-9]{40})$/.exec(lines[position + 2]);
  if (
    position < 0 ||
    lines[position + 1] !== source ||
    !revision ||
    lines.filter((line) => line.trim() === "- type: git").length !== 1 ||
    lines.filter((line) => line.trimStart().startsWith("commit:")).length !== 1
  )
    throw Error("Expected one pinned Leotheca Git source");
  for (const name of ["node", "cargo"]) {
    const path = "      - pinned/" + name + "-sources.json";
    if (lines.filter((line) => line === path).length !== 1)
      throw Error("Missing or repeated source list " + name);
  }
  return revision[1];
}

export function findCargoSourceProblems(lock, sources) {
  const problems = [];
  const expected = new Map();
  for (const entry of lock.split("[[package]]")) {
    if (!entry.includes('source = "registry+')) continue;
    const name = /^name = "([^"]+)"$/m.exec(entry)?.[1];
    const version = /^version = "([^"]+)"$/m.exec(entry)?.[1];
    const sha = /^checksum = "([0-9a-f]{64})"$/m.exec(entry)?.[1];
    if (!name || !version || !sha) {
      problems.push("Invalid Cargo registry package");
      continue;
    }
    const key = name + "-" + version;
    const url =
      "https://static.crates.io/crates/" + name + "/" + key + ".crate";
    expected.set("cargo/vendor/" + key, { sha, url });
  }
  if (!expected.size) problems.push("Expected registry packages in Cargo.lock");
  const archives = new Set(expected.keys());
  const checksums = new Set(expected.keys());
  for (const entry of sources) {
    const { dest, type } = entry;
    const pkg = expected.get(dest);
    if (type === "archive") {
      if (
        !archives.delete(dest) ||
        pkg.sha !== entry.sha256 ||
        pkg.url !== entry.url ||
        entry["archive-type"] !== "tar-gzip"
      )
        problems.push("Unexpected or inconsistent Cargo archive at " + dest);
    } else if (
      type === "inline" &&
      entry["dest-filename"] === ".cargo-checksum.json"
    ) {
      try {
        const receipt = JSON.parse(entry.contents);
        if (
          !checksums.delete(dest) ||
          receipt.package !== pkg.sha ||
          !receipt.files ||
          Object.keys(receipt.files).length
        )
          problems.push("Unexpected or inconsistent Cargo checksum at " + dest);
      } catch {
        problems.push("Invalid Cargo checksum at " + dest);
      }
    } else if (
      type !== "inline" ||
      dest !== "cargo" ||
      entry["dest-filename"] !== "config"
    ) {
      problems.push("Unexpected Cargo source at " + dest);
    }
  }
  for (const dest of archives) problems.push("Missing archive for " + dest);
  for (const dest of checksums) problems.push("Missing checksum for " + dest);
  return problems;
}

function findEsbuildProblems(lock, sources) {
  const targets = [
    ["arm", "arm"],
    ["arm64", "aarch64"],
    ["ia32", "i386"],
    ["x64", "x86_64"],
  ];
  const root = "flatpak-node/cache/esbuild";
  const archives = sources.filter((entry) => entry.type === "archive");
  const steps = sources.filter(
    (entry) => entry.type === "shell" && entry.dest === root,
  );
  const problems = [];
  let required = 0;
  for (const [cpu, arch] of targets) {
    const name = "@esbuild/linux-" + cpu;
    const pkg = lock.packages?.["node_modules/" + name];
    if (!pkg) continue;
    required++;
    const module = name + "@" + pkg.version;
    const source = {
      type: "archive",
      url: pkg.resolved,
      "strip-components": 1,
      sha512: sha512Hex(pkg.integrity),
      dest: root + "/.package/" + module,
      "only-arches": [arch],
    };
    const setup = {
      type: "shell",
      dest: root,
      "only-arches": [arch],
      commands: [
        'mkdir -p "bin/@esbuild"',
        `cp ".package/${module}/bin/esbuild" "bin/${module}"`,
        `ln -sf "${module}" "bin/esbuild-current"`,
      ],
    };
    if (
      !archives.some((item) => isDeepStrictEqual(item, source)) ||
      !steps.some((item) => isDeepStrictEqual(item, setup))
    ) {
      problems.push("Missing or inconsistent esbuild setup for " + arch);
    }
  }
  if (archives.length !== required || steps.length !== required)
    problems.push("Unexpected number of esbuild archives or setup steps");
  return problems;
}

export function findNpmInventoryProblems(lock, sources) {
  const problems = [
    ...findFlatpakSourceProblems(lock, sources),
    ...findIndexProblems(sources),
    ...findEsbuildProblems(lock, sources),
  ];
  const expected = new Map();
  for (const pkg of Object.values(lock.packages ?? {})) {
    if (!pkg.resolved || pkg.inBundle) continue;
    const hash = sha512Hex(pkg.integrity);
    if (!hash || !pkg.resolved.startsWith("https://"))
      problems.push("Unsupported npm source " + pkg.resolved);
    expected.set(pkg.resolved, hash);
  }
  if (!expected.size)
    problems.push("Expected npm packages in package-lock.json");
  const files = new Set(expected.keys());
  const indexes = new Set(expected.keys());
  for (const source of sources) {
    if (source.type === "file") {
      if (!files.delete(source.url))
        problems.push("Unexpected npm file " + source.url);
    } else if (source.type === "archive") {
      if (
        !expected.has(source.url) ||
        expected.get(source.url) !== source.sha512
      )
        problems.push("Unexpected npm archive " + source.url);
    } else if (source.type === "inline") {
      try {
        const key = JSON.parse(source.contents.split("\t")[1]).key;
        if (
          !key.startsWith(INDEX_KEY_PREFIX) ||
          !indexes.delete(key.slice(INDEX_KEY_PREFIX.length))
        )
          problems.push("Unexpected npm cache index at " + source.dest);
      } catch {
        problems.push("Invalid npm cache index at " + source.dest);
      }
    }
  }
  for (const url of files) problems.push("Missing npm file " + url);
  for (const url of indexes) problems.push("Missing npm cache index " + url);
  return problems;
}
