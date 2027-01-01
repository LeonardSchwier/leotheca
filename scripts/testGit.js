import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";

export function cleanGitEnv(extra = {}) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith("GIT_")) env[key] = value;
  }
  return {
    ...env,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    ...extra,
  };
}

export function makeTempRepo(prefix = "git-test-") {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: dir,
      env: cleanGitEnv(),
      encoding: "utf8",
    }).trim();
  git("init", "-q");
  const top = realpathSync(git("rev-parse", "--show-toplevel"));
  if (top !== dir) {
    throw new Error(`refusing to run: git resolves ${top} instead of ${dir}`);
  }
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.com");
  git("config", "commit.gpgsign", "false");
  return { dir, git };
}

export function runNode(args, cwd) {
  return spawnSync("node", args, {
    cwd,
    env: cleanGitEnv(),
    encoding: "utf8",
  });
}
