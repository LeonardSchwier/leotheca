import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = "scripts/patch-appdir-desktop.sh";
const ENTRY = (exec, mime) =>
  `[Desktop Entry]\nExec=${exec}\nName=Leotheca\nMimeType=${mime}\n`;

let root;
let appdir;
let entry;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "Linux bundle "));
  appdir = join(root, "Leotheca.AppDir");
  mkdirSync(join(appdir, "usr/share/applications"), { recursive: true });
  entry = join(appdir, "usr/share/applications/Leotheca.desktop");
  symlinkSync(
    "usr/share/applications/Leotheca.desktop",
    join(appdir, "Leotheca.desktop"),
  );
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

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

  it("normalizes the Tauri 2.13 URL list to a single link for the launcher", () => {
    const mime = "text/markdown;x-scheme-handler/leotheca;";
    writeFileSync(entry, ENTRY("leotheca %U", mime));
    execFileSync("bash", [SCRIPT, appdir]);
    execFileSync("bash", [SCRIPT, appdir]);
    const desktop = readFileSync(join(appdir, "Leotheca.desktop"), "utf8");
    expect(desktop).toBe(ENTRY("leotheca %u", mime));
  });

  it.each([
    "leotheca %U --other",
    "leotheca %u\nExec=other",
    "leotheca %F",
    "other %U",
  ])("rejects unexpected launcher %s", (command) => {
    writeFileSync(entry, ENTRY(command, "x-scheme-handler/leotheca"));
    expect(run().status).toBe(1);
  });

  it("requires the exact URL scheme", () => {
    writeFileSync(entry, ENTRY("leotheca", "x-scheme-handler/leotheca-extra;"));
    expect(run().status).toBe(1);
  });

  it("registers the same launch command in the direct Linux build", () => {
    const script = readFileSync("scripts/build-appimage.sh", "utf8");
    expect(script).toContain("\nExec=leotheca %u\n");
    expect(script).toContain(
      "\nMimeType=text/markdown;x-scheme-handler/leotheca;\n",
    );
  });

  it.each(["ci", "release"])("packages the patched directory in %s", (job) => {
    const workflow = readFileSync(".github/workflows/" + job + ".yml", "utf8");
    expect(workflow).toContain(
      'scripts/patch-appdir-desktop.sh "$appdir" --package',
    );
    expect(workflow).not.toContain("linuxdeploy-plugin-appimage.AppImage");
  });

  function repackage() {
    writeFileSync(entry, ENTRY("leotheca %U", "x-scheme-handler/leotheca;"));
    return spawnSync("bash", [resolve(SCRIPT), appdir, "--package"], {
      cwd: root,
      env: { PATH: process.env.PATH, HOME: root },
      encoding: "utf8",
    });
  }

  function plugin(dir, source) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "linuxdeploy-plugin-appimage.AppImage"),
      "#!/bin/sh\nset -eu\n" + source + "\n",
      { mode: 0o755 },
    );
  }

  it("uses the current bundle's tool with an empty home cache", () => {
    plugin(
      join(root, "tools"),
      [
        'grep -qx "Exec=leotheca %u" "${2#--appdir=}/Leotheca.desktop"',
        'printf "%s\\n" "$ARCH" "$@" > Leotheca-x86_64.AppImage',
      ].join("\n"),
    );
    const result = repackage();
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(join(root, "Leotheca-x86_64.AppImage"), "utf8")).toBe(
      ["x86_64", "--appimage-extract-and-run", "--appdir=" + appdir, ""].join(
        "\n",
      ),
    );
  });

  it("fails if only a stale cache entry is available", () => {
    plugin(join(root, ".cache/tauri"), "echo stale > Leotheca-x86_64.AppImage");
    expect(repackage().status).toBe(1);
    expect(existsSync(join(root, "Leotheca-x86_64.AppImage"))).toBe(false);
  });

  it.each([
    ["no output", "exit 0", 1],
    ["an empty file", ": > Leotheca-x86_64.AppImage", 1],
    ["a packaging error", "exit 19", 19],
  ])("rejects %s", (_, source, exitCode) => {
    plugin(join(root, "tools"), source);
    expect(repackage().status).toBe(exitCode);
  });

  it("preserves an existing image", () => {
    const file = join(root, "Leotheca-x86_64.AppImage");
    writeFileSync(file, "previous");
    plugin(join(root, "tools"), "echo new > Leotheca-x86_64.AppImage");
    expect(repackage().status).toBe(1);
    expect(readFileSync(file, "utf8")).toBe("previous");
  });

  it("requires an executable staged by this build", () => {
    const tools = join(root, "tools");
    mkdirSync(tools);
    writeFileSync(
      join(tools, "linuxdeploy-plugin-appimage.AppImage"),
      "exit 2",
      { mode: 0o600 },
    );
    expect(repackage().status).toBe(1);
  });

  it("rejects a packager symlink to a different build", () => {
    const dir = join(root, "earlier");
    const filename = "linuxdeploy-plugin-appimage.AppImage";
    plugin(dir, "echo old > Leotheca-x86_64.AppImage");
    mkdirSync(join(root, "tools"));
    symlinkSync(join(dir, filename), join(root, "tools", filename));
    expect(repackage().status).toBe(1);
    expect(existsSync(join(root, "Leotheca-x86_64.AppImage"))).toBe(false);
  });

  it("fails when the desktop entry is missing or has another shape", () => {
    expect(run().status).toBe(1);
    writeFileSync(entry, ENTRY("other", "x-scheme-handler/leotheca"));
    expect(run().status).toBe(1);
    writeFileSync(entry, ENTRY("leotheca", "text/markdown"));
    expect(run().status).toBe(1);
  });
});
