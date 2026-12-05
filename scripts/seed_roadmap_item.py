#!/usr/bin/env python3
import argparse
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

AVAILABLE_SECTION = "### Available\n\n"
SUMMARY_BUDGET = 450
FACTORY_KEY = re.compile(r"factory-key: (\S+)")
NEXT_HEADING = re.compile(r"^#{2,3} ", re.MULTILINE)
BOT_NAME = "github-actions[bot]"
BOT_EMAIL = "41898282+github-actions[bot]@users.noreply.github.com"
COMMIT_MESSAGE = (
    "roadmap: seed a recurring CI failure as an item\n\n"
    f"Co-Authored-By: agentic-pdlc failure-patterns <{BOT_EMAIL}>\n"
)


def entry_text(title, body):
    paragraphs = [p.strip() for p in body.strip().split("\n\n") if p.strip()]
    summary = " ".join(paragraphs[0].split()) if paragraphs else ""
    details = paragraphs[1:]
    if len(title) + len(summary) > SUMMARY_BUDGET:
        summary = "A CI failure keeps recurring across pull requests; the details name the runs."
        details = paragraphs
    lines = [f"- ⬜ **{title}**: {summary}"]
    if details:
        indented = "\n".join(f"  {line}" if line else "" for line in "\n\n".join(details).split("\n"))
        lines += ["", "  <details>", "  <summary>Details</summary>", "", indented, "", "  </details>"]
    return "\n".join(lines) + "\n\n"


def add_item(roadmap, title, body):
    if f"**{title}**" in roadmap:
        return roadmap, False
    if set(FACTORY_KEY.findall(body)) & set(FACTORY_KEY.findall(roadmap)):
        return roadmap, False
    start = roadmap.find(AVAILABLE_SECTION)
    if start < 0:
        raise ValueError("the roadmap has no '### Available' section to seed into")
    body_start = start + len(AVAILABLE_SECTION)
    next_heading = NEXT_HEADING.search(roadmap, body_start)
    end = next_heading.start() if next_heading else len(roadmap)
    items = roadmap[body_start:end].rstrip("\n")
    separator = "\n\n" if items else ""
    return roadmap[:body_start] + items + separator + entry_text(title, body) + roadmap[end:], True


def git(cwd, *args):
    return subprocess.run(["git", "-C", str(cwd), *args], check=True, capture_output=True, text=True).stdout


def seed_once(repo, remote, branch, title, body):
    git(repo, "fetch", "-q", remote, f"+refs/heads/{branch}:refs/remotes/{remote}/{branch}")
    with tempfile.TemporaryDirectory(prefix="seed-roadmap-") as temp:
        worktree = Path(temp) / "ledger"
        git(repo, "worktree", "add", "-q", "--detach", str(worktree), f"{remote}/{branch}")
        try:
            path = worktree / "ROADMAP.md"
            text, added = add_item(path.read_text(encoding="utf-8"), title, body)
            if not added:
                return "already tracked"
            path.write_text(text, encoding="utf-8")
            subprocess.run(
                [sys.executable, str(worktree / "scripts" / "agent_ledger.py"), "--root", str(worktree), "list"],
                check=True,
                stdout=subprocess.DEVNULL,
            )
            git(worktree, "add", "ROADMAP.md")
            git(worktree, "-c", f"user.name={BOT_NAME}", "-c", f"user.email={BOT_EMAIL}", "commit", "-q", "-m", COMMIT_MESSAGE)
            push = subprocess.run(
                ["git", "-C", str(worktree), "push", "-q", remote, f"HEAD:refs/heads/{branch}"],
                capture_output=True,
                text=True,
            )
            return "seeded" if push.returncode == 0 else None
        finally:
            git(repo, "worktree", "remove", "--force", str(worktree))


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Seed one unclaimed item into ROADMAP.md on the ledger branch with a fresh-base, fast-forward push."
    )
    parser.add_argument("--repo", default=".")
    parser.add_argument("--remote", default="origin")
    parser.add_argument("--branch", default="agent-ledger")
    parser.add_argument("--title", default=os.environ.get("FACTORY_ITEM_TITLE", ""))
    parser.add_argument("--body", default=os.environ.get("FACTORY_ITEM_BODY", ""))
    parser.add_argument("--attempts", type=int, default=5)
    args = parser.parse_args(argv)
    if not args.title.strip():
        parser.error("a title is required (--title or FACTORY_ITEM_TITLE)")
    for _ in range(args.attempts):
        outcome = seed_once(args.repo, args.remote, args.branch, args.title, args.body)
        if outcome:
            print(f"{outcome}: {args.title}")
            return 0
    print(f"could not push to {args.branch} after {args.attempts} attempts: another writer kept winning", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
