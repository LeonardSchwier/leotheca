#!/usr/bin/env python3
from contextlib import redirect_stdout
import importlib.util
import io
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock


sys.dont_write_bytecode = True
HERE = Path(__file__).parent
SPEC = importlib.util.spec_from_file_location("seed_roadmap_item", HERE / "seed_roadmap_item.py")
seeder = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(seeder)

CONFIG = "# Constitution\n<!-- agent-config:start -->\n```json\n{}\n```\n<!-- agent-config:end -->\n"
ROADMAP = """# Roadmap

## Open

### Available

- ⬜ **Existing item**: Already there.

### Blocked

- ⏸ **Waiting item**: Needs a device.

## Implemented

- ✅ **Old shipped feature**: Done.
"""
TITLE = 'Turn the recurring failure in "CI / frontend / Test frontend" into a check'
BODY = (
    "`CI / frontend / Test frontend` failed in 3 different pull requests or branches in the last 14 days.\n\n"
    "A check that keeps failing means agents keep making the same mistake.\n\n"
    "Failed runs:\n- https://github.com/example/repo/actions/runs/1/job/2\n\nfactory-key: 0123456789"
)
GIT_ENV = {key: value for key, value in os.environ.items() if not key.startswith("GIT_")}


def git(root, *args):
    return subprocess.run(["git", "-C", str(root), *args], text=True, capture_output=True, check=True, env=GIT_ENV).stdout


def visible_text(entry):
    head, _, rest = entry.partition("<details>")
    return head + rest.partition("</details>")[2]


class EntryTests(unittest.TestCase):
    def test_appends_the_item_at_the_end_of_available(self):
        text, added = seeder.add_item(ROADMAP, TITLE, BODY)
        self.assertTrue(added)
        available = text.split("### Available\n\n", 1)[1].split("### Blocked", 1)[0]
        self.assertTrue(available.startswith("- ⬜ **Existing item**: Already there.\n\n"))
        self.assertIn(f"\n\n- ⬜ **{TITLE}**: `CI / frontend / Test frontend` failed in 3", available)
        self.assertIn("  <details>\n  <summary>Details</summary>\n", available)
        self.assertTrue(available.endswith("  factory-key: 0123456789\n\n  </details>\n\n"))
        self.assertTrue(text.endswith(ROADMAP.split("### Blocked", 1)[1]))

    def test_seeds_into_an_empty_available_section(self):
        roadmap = ROADMAP.replace("- ⬜ **Existing item**: Already there.\n\n", "")
        text, _ = seeder.add_item(roadmap, TITLE, BODY)
        self.assertIn(f"### Available\n\n- ⬜ **{TITLE}**", text)
        self.assertIn("  </details>\n\n### Blocked", text)

    def test_keeps_the_visible_summary_within_the_format_budget(self):
        entry = seeder.entry_text(TITLE, "word " * 200 + "\n\nmore")
        self.assertLess(len(visible_text(entry)), 500)
        self.assertIn("word word", entry.split("<details>", 1)[1])

    def test_skips_a_title_that_is_already_listed(self):
        text, _ = seeder.add_item(ROADMAP, TITLE, BODY)
        self.assertEqual(seeder.add_item(text, TITLE, BODY), (text, False))

    def test_skips_a_factory_key_that_is_already_tracked(self):
        text, _ = seeder.add_item(ROADMAP, TITLE, BODY)
        self.assertEqual(seeder.add_item(text, "A renamed title", BODY), (text, False))

    def test_refuses_a_roadmap_without_an_available_section(self):
        with self.assertRaises(ValueError):
            seeder.add_item("# Roadmap\n\n## Open\n", TITLE, BODY)


class PublishTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="seed-roadmap-test-")
        self.addCleanup(temp.cleanup)
        base = Path(temp.name)
        self.remote = base / "remote.git"
        git(base, "init", "-q", "--bare", "-b", "main", str(self.remote))
        source = base / "source"
        source.mkdir()
        git(source, "init", "-q", "-b", "agent-ledger")
        (source / "scripts").mkdir()
        shutil.copy(HERE / "agent_ledger.py", source / "scripts" / "agent_ledger.py")
        (source / "CONSTITUTION.md").write_text(CONFIG, encoding="utf-8")
        (source / "ROADMAP.md").write_text(ROADMAP, encoding="utf-8")
        git(source, "add", "--all")
        git(source, "-c", "user.name=Seed Test", "-c", "user.email=seed-test@example.invalid", "commit", "-q", "-m", "init")
        git(source, "push", "-q", str(self.remote), "agent-ledger")
        self.clone = base / "clone"
        git(base, "clone", "-q", "-b", "agent-ledger", str(self.remote), str(self.clone))
        patcher = mock.patch.dict(os.environ, GIT_ENV, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)

    def seed(self):
        output = io.StringIO()
        with redirect_stdout(output):
            code = seeder.main(["--repo", str(self.clone), "--title", TITLE, "--body", BODY])
        return code, output.getvalue()

    def test_pushes_one_commit_with_the_item_and_a_valid_trailer(self):
        self.assertEqual(self.seed(), (0, f"seeded: {TITLE}\n"))
        roadmap = git(self.remote, "show", "agent-ledger:ROADMAP.md")
        self.assertIn(f"- ⬜ **{TITLE}**", roadmap)
        message = git(self.remote, "log", "-1", "--format=%B", "agent-ledger")
        self.assertTrue(message.startswith("roadmap: seed a recurring CI failure as an item\n"))
        self.assertIn("Co-Authored-By: agentic-pdlc failure-patterns <", message)
        self.assertEqual(git(self.clone, "worktree", "list").count("\n"), 1)

    def test_a_second_run_adds_nothing(self):
        self.seed()
        head = git(self.remote, "rev-parse", "agent-ledger")
        self.assertEqual(self.seed(), (0, f"already tracked: {TITLE}\n"))
        self.assertEqual(git(self.remote, "rev-parse", "agent-ledger"), head)


if __name__ == "__main__":
    unittest.main()
