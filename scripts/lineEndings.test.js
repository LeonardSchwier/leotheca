import { afterAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { URL, fileURLToPath } from "node:url";
import { eolRecords, phantomLineEndingFiles } from "./lineEndings.js";
import { makeTempRepo } from "./testGit.js";

const entry = (index, attr, path, worktree = "crlf") =>
  `i/${index.padEnd(5)} w/${worktree.padEnd(5)} attr/${attr.padEnd(17)}\t${path}`;

describe("phantomLineEndingFiles", () => {
  it("names a CRLF index copy that the attributes ask to store as LF", () => {
    const out = [
      entry("crlf", "text eol=crlf", "android/gradlew.bat"),
      entry("mixed", "text=auto eol=lf", "docs/notes.md"),
    ].join("\n");
    expect(phantomLineEndingFiles(out)).toEqual([
      "android/gradlew.bat",
      "docs/notes.md",
    ]);
  });

  it("accepts the repaired state: LF in the index, CRLF in the working tree", () => {
    const out = entry("lf", "text eol=crlf", "android/gradlew.bat");
    expect(phantomLineEndingFiles(out)).toEqual([]);
  });

  it("leaves binary files and files without a text attribute alone", () => {
    const out = [
      entry("-text", "-text", "icons/AppIcon.png"),
      entry("crlf", "-text", "vendor/legacy.txt"),
      entry("crlf", "", "vendor/untouched.txt"),
      entry("none", "text=auto eol=lf", "empty.md"),
      entry("lf", "text=auto eol=lf", "src/main.ts"),
    ].join("\n");
    expect(phantomLineEndingFiles(out)).toEqual([]);
  });

  it("treats an eol attribute alone as a text file", () => {
    expect(
      phantomLineEndingFiles(entry("crlf", "eol=lf", "tools/run.sh")),
    ).toEqual(["tools/run.sh"]);
  });

  it("returns a path with spaces whole", () => {
    expect(
      phantomLineEndingFiles(
        entry("crlf", "text eol=crlf", "win dir/my file.bat"),
      ),
    ).toEqual(["win dir/my file.bat"]);
  });

  it("reads NUL separated output and ignores blank input", () => {
    const out = `${entry("crlf", "text eol=crlf", "a.bat")}\0${entry("lf", "text=auto eol=lf", "b.ts")}\0`;
    expect(phantomLineEndingFiles(out)).toEqual(["a.bat"]);
    expect(phantomLineEndingFiles("")).toEqual([]);
    expect(phantomLineEndingFiles("\n")).toEqual([]);
  });

  it("still names a CRLF index copy when the working file is missing", () => {
    const out = [
      entry("crlf", "text eol=crlf", "android/gradlew.bat", ""),
      entry("lf", "text eol=crlf", "present.bat", ""),
    ].join("\n");
    expect(phantomLineEndingFiles(out)).toEqual(["android/gradlew.bat"]);
  });

  it("fails loudly on a listing it cannot read instead of reporting nothing", () => {
    expect(() => phantomLineEndingFiles("100644 abc 0\tfile.txt\n")).toThrow(
      /unrecognised/i,
    );
    expect(() => phantomLineEndingFiles("not a listing")).toThrow(
      /unrecognised/i,
    );
  });

  it("skips a submodule line (empty index column) without failing", () => {
    const out = `i/      w/      attr/                 \tvendor/sub\n${entry("crlf", "text eol=crlf", "a.bat")}`;
    expect(phantomLineEndingFiles(out)).toEqual(["a.bat"]);
  });
});

describe("eolRecords", () => {
  it("returns every parsed record with its columns", () => {
    expect(
      eolRecords(entry("lf", "text=auto eol=lf", "src/main.ts", "lf")),
    ).toEqual([
      {
        index: "lf",
        worktree: "lf",
        attr: "text=auto eol=lf",
        path: "src/main.ts",
      },
    ]);
  });
});

const root = fileURLToPath(new URL("..", import.meta.url));

describe("this repository", () => {
  it.skipIf(!existsSync(join(root, ".git")))(
    "stores no text file with CRLF line endings",
    () => {
      const listing = execFileSync("git", ["ls-files", "--eol", "-z"], {
        cwd: root,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      });
      expect(phantomLineEndingFiles(listing)).toEqual([]);
    },
  );

  it.skipIf(!existsSync(join(root, ".git")))(
    "reads its own line from the real `git ls-files --eol` output",
    () => {
      const listing = execFileSync("git", ["ls-files", "--eol", "-z"], {
        cwd: root,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      });
      const own = eolRecords(listing).find(
        (record) => record.path === "scripts/lineEndings.js",
      );
      expect(own).toBeDefined();
      expect(own.index).toBe("lf");
    },
  );
});

describe("the symptom the check stands for", () => {
  const cleanup = [];
  afterAll(() => {
    for (const dir of cleanup) rmSync(dir, { recursive: true, force: true });
  });

  it("a CRLF index copy makes git report the file as modified, and renormalizing cleans it", () => {
    const { dir, git } = makeTempRepo("line-endings-");
    cleanup.push(dir);
    const batch = "@echo off\r\necho hi\r\n";
    writeFileSync(join(dir, ".gitattributes"), "*.bat text eol=crlf\n");
    writeFileSync(join(dir, "run.bat"), batch);
    git("add", ".gitattributes");
    const blob = git("hash-object", "-w", "--no-filters", "run.bat");
    git("update-index", "--add", "--cacheinfo", `100644,${blob},run.bat`);
    git("commit", "-q", "-m", "store a CRLF batch file");

    const listing = (repo) => git("-C", repo, "ls-files", "--eol", "-z");
    const touch = (repo) => {
      const later = new Date(Date.now() + 10_000);
      utimesSync(join(repo, "run.bat"), later, later);
    };
    const dirtyClone = `${dir}-dirty`;
    cleanup.push(dirtyClone);
    git("clone", "-q", dir, dirtyClone);
    touch(dirtyClone);
    expect(git("-C", dirtyClone, "status", "--porcelain")).toBe("M run.bat");
    expect(phantomLineEndingFiles(listing(dirtyClone))).toEqual(["run.bat"]);

    git("add", "--renormalize", "run.bat");
    git("commit", "-q", "-m", "renormalize the batch file");

    const cleanClone = `${dir}-clean`;
    cleanup.push(cleanClone);
    git("clone", "-q", dir, cleanClone);
    touch(cleanClone);
    expect(git("-C", cleanClone, "status", "--porcelain")).toBe("");
    expect(phantomLineEndingFiles(listing(cleanClone))).toEqual([]);
    expect(readFileSync(join(cleanClone, "run.bat"), "utf8")).toBe(batch);
  });
});
