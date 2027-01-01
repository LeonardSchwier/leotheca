import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = "scripts/patch-appdir-desktop.sh";
const ENTRY = (exec, mime) =>
  `[Desktop Entry]\nExec=${exec}\nName=Leotheca\nMimeType=${mime}\n`;

let appdir;
let entry;

beforeEach(() => {
  appdir = mkdtempSync(join(tmpdir(), "appdir-"));
  mkdirSync(join(appdir, "usr/share/applications"), { recursive: true });
  entry = join(appdir, "usr/share/applications/Leotheca.desktop");
  symlinkSync(
    "usr/share/applications/Leotheca.desktop",
    join(appdir, "Leotheca.desktop"),
  );
});

afterEach(() => rmSync(appdir, { recursive: true, force: true }));

const run = () => spawnSync("bash", [SCRIPT, appdir], { encoding: "utf8" });

describe("patch-appdir-desktop.sh", () => {
  it("passes the opened link or file to the app, also when run twice", () => {
    writeFileSync(
      entry,
      ENTRY("leotheca", "text/markdown;x-scheme-handler/leotheca"),
    );
    execFileSync("bash", [SCRIPT, appdir]);
    execFileSync("bash", [SCRIPT, appdir]);
    expect(readFileSync(entry, "utf8")).toContain("\nExec=leotheca %u\n");
  });

  it("fails when the desktop entry is missing or has another shape", () => {
    expect(run().status).toBe(1);
    writeFileSync(entry, ENTRY("other", "x-scheme-handler/leotheca"));
    expect(run().status).toBe(1);
    writeFileSync(entry, ENTRY("leotheca", "text/markdown"));
    expect(run().status).toBe(1);
  });
});
