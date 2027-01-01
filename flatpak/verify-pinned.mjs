import console from "node:console";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  findCargoSourceProblems,
  findNpmInventoryProblems,
  submissionCommit,
} from "../scripts/flatpakSources.js";

const revision = submissionCommit(
  readFileSync("flatpak/com.leonardschwier.leotheca.yml", "utf8"),
);

function fromPin(file) {
  return execFileSync("git", ["show", revision + ":" + file], {
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
}

const problems = [
  ...findNpmInventoryProblems(
    JSON.parse(fromPin("package-lock.json")),
    JSON.parse(readFileSync("flatpak/pinned/node-sources.json", "utf8")),
  ),
  ...findCargoSourceProblems(
    fromPin("src-tauri/Cargo.lock"),
    JSON.parse(readFileSync("flatpak/pinned/cargo-sources.json", "utf8")),
  ),
];
if (problems.length) {
  throw Error(
    "Source lists differ from " +
      revision +
      "\n" +
      problems.slice(0, 10).join("\n"),
  );
}
console.log("Verified npm and Cargo source lists for " + revision);
