import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

function git(args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

const verbose = process.argv.includes("--verbose");
const say = (m) => {
  if (verbose) console.log(m);
};

try {
  if (
    process.env.CI ||
    process.env.FLATPAK_ID ||
    process.env.LEOTHECA_SKIP_HOOKS
  )
    process.exit(0);
  if (git(["rev-parse", "--is-inside-work-tree"]) !== "true") process.exit(0);
  if (resolve(git(["rev-parse", "--show-toplevel"])) !== resolve(process.cwd()))
    process.exit(0);
  if (!existsSync("hooks/pre-commit")) process.exit(0);

  let current = "";
  try {
    current = git(["config", "--local", "--get", "core.hooksPath"]);
  } catch {}
  if (current && current !== "hooks") {
    say(`core.hooksPath is already '${current}'; left unchanged.`);
    process.exit(0);
  }
  if (current === "hooks")
    say("git hooks already enabled (core.hooksPath=hooks).");
  if (!current) {
    git(["config", "--local", "core.hooksPath", "hooks"]);
    console.log(
      "leotheca: git hooks enabled (core.hooksPath=hooks). Details: hooks/README.md",
    );
  }
} catch {
  say("could not configure git hooks (not a git checkout?)");
}
process.exit(0);
