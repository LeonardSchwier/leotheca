---
name: verification-suite
description: Run the full verification suite.
version: 1.0.0
author: Leonard Schwier
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [verification, ci, testing, quality, leotheca]
    related_skills:
      [
        pre-push-verification,
        ci-failure-triage,
        change-quality-gates,
        persistence-implementation,
        security-and-static-analysis,
      ]
---

<!--
PROJECT COMMAND VARIABLES (commands run at repository root unless a cwd is given)
CONFIG = CONSTITUTION.md
FRONTEND_SETUP = npm ci
FRONTEND_CHECKS = npx tsc -p tsconfig.json --noEmit; npm run lint; npm run check-version; npm test; npm run build
RUST_CWD = src-tauri
RUST_CHECKS = cargo fmt --all -- --check; cargo clippy --all-targets -- -D warnings; cargo test; cargo check
ANDROID_PREPARE = npx vite build; npx cap sync android
ANDROID_CWD = android
ANDROID_CHECKS = ./gradlew testDebugUnitTest; ./gradlew assembleDebug
POLICY_TEST = python3 -m unittest discover -s scripts -p 'test_agent_ledger.py' -v
CI_WORKFLOW = .github/workflows/ci.yml
POLICY_WORKFLOW = .github/workflows/agent-policy.yml
CI_EXPECTED_JOBS = frontend, factory, e2e, backend, android, appimage-smoke, validation
RUNTIMES = use versions in CI_WORKFLOW (currently Node 22, stable Rust, JDK 21)
-->

# Verification with limited local or hosted CI

Use the command variables above, checking the workflow and package scripts if they have changed. Classify the changed surface first. Record each command's exit code; do not join checks in a way that hides an earlier failure. Do not assume every provider has a full desktop/Android environment.

## Applicable checks

| Changed surface                                                                                                                                                     | Required evidence                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claim, heartbeat, finish, handoff only                                                                                                                              | Helper validates state; inspect changed item and diff; no application rebuild for unchanged code.                                                                                                                                                                                 |
| Markdown instructions/docs only                                                                                                                                     | Check referenced paths/commands and consistency; inspect full diff and git diff --check. Policy changes also run POLICY_TEST.                                                                                                                                                     |
| Lease helper or policy workflow                                                                                                                                     | POLICY_TEST, syntax/CLI smoke checks, actual local competing-push test, and policy workflow when accessible.                                                                                                                                                                      |
| Frontend, frontend tests, dependencies, shared configuration                                                                                                        | FRONTEND_SETUP and every FRONTEND_CHECK; targeted behavior/regression tests.                                                                                                                                                                                                      |
| Rust source, bridge contract, native dependencies                                                                                                                   | Applicable frontend checks plus RUST_CHECKS from RUST_CWD.                                                                                                                                                                                                                        |
| Android/native bridge or Android build configuration                                                                                                                | Applicable frontend checks, ANDROID_PREPARE, ANDROID_CHECKS from ANDROID_CWD.                                                                                                                                                                                                     |
| Security/static analysis: `src-tauri/**`, Tauri capabilities, Capacitor plugins/AndroidManifest, IPC/invoke wrappers, any new dependency, any secret-bearing config | `skills/security-and-static-analysis.md`: Tier 1 guidance-mode review (or the recorded checklist fallback when it cannot run), plus each available static-analysis tool it lists for the surface. Confirmed high/critical blocks landing; never record an audit that did not run. |
| Packaging/release/workflow changes                                                                                                                                  | Exact affected workflow/jobs or equivalent local build. Use packaging skill for source-pin checks.                                                                                                                                                                                |

A shared API/data-format change affects both platforms even if only one file changed. Include its callers and platform contract tests. Inspect the candidate diff for generated changes after build/sync. Stage only intended files.

A physical device is not a universal gate. Automated tests/emulator evidence can verify their stated behavior. If an acceptance criterion specifically requires real-device proof and no equivalent exists, leave that criterion pending, split independently complete scope where honest, and continue other work. Never claim device evidence you do not have.

## Baseline, behavior tests, and review

Run relevant baseline checks where useful before editing. For a bug fix, keep the regression test while temporarily removing only your fix in an isolated checkout, observe the intended failure, then restore the fix and pass. Never revert unrelated current-main changes. A justified correction to a broken test needs a documented contract and independent evidence; it is not permission to rewrite assertions to match a defect.

Test the actual decision/caller, including error and boundary paths. For persistence, filesystem, IPC, cancellation, or performance shortcuts, use the corresponding domain skill. A high passing test count does not replace these tests. Investigate unexplained count drops, but do not preserve obsolete tests solely to maintain a number.

Review the final diff separately from implementation, in two passes that never share a context. Each pass is a fresh subagent or a fresh context, with its own brief, and returns findings as Critical, Important, Minor. The Spec pass never sees the Standards findings and the reverse, so neither colours the other.

1. **Standards pass.** Brief: the diff, `CONSTITUTION.md`, the product rules and the skills for the touched surface. Question: does the diff break a repo rule or add a smell? Check scope, complete wiring, data-loss and privacy risks, async lifecycle, platform parity, test quality, shallow or duplicated code.
2. **Spec pass.** Brief: the acceptance criteria and the diff only. Question, one criterion at a time: where in the diff is it implemented, which test proves it, what is missing or extra? Write one table row per criterion: criterion, diff location, test, verdict (met, partly, missing).

Fix Critical and Important findings of both passes, then re-run only the pass that found them. Record both in the `Review:` trailer as `Review: standards <reviewer>: <result>; spec <reviewer>: <result>`, and in the spec evidence table as two rows. A one-model run does both passes in turn from the two briefs above (`Review: self-review: <why no second model>; standards ok, spec ok`).

## Local setup, with a bound

Use the versions and native libraries in CI_WORKFLOW. Prefer existing tools and lockfile installs. Missing Rust/Java/SDK libraries may be installed in permitted workspace/user storage; do not repeatedly try an installation forbidden by the environment. Spend at most setup_minutes without concrete progress, then try hosted verification or choose work supported here.

Do not change a lockfile just to accommodate the sandbox, install guessed dependencies, run remote installer text without verifying its source, or bypass permissions. Prefer sibling worktrees outside the source tree so frontend discovery does not duplicate tests.

## Decide whether to land and finish

| Evidence available                                                                                                               | Landing and completion rule                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All applicable local checks and review pass; no known code failure                                                               | Push the work branch and open the pull request with auto-merge (`pull-request-delivery.md`). The required checks are the hosted evidence.                                                                                                                                                                                                             |
| Some applicable local checks unavailable; hosted branch checks accessible                                                        | Push checkpoint/candidate to its unique work branch and open a draft pull request (CI runs for pull requests and for `main`, not for a branch push alone); obtain missing evidence for that exact candidate before landing. Keep renewing.                                                                                                            |
| Hosted CI unavailable/absent; all applicable checks pass locally                                                                 | The pull request cannot merge until its required checks report. Commit a handoff with the local evidence and reason, release as blocked and continue. Never label it hosted green.                                                                                                                                                                    |
| Hosted CI queued or running beyond ci_wait_minutes                                                                               | On the pull request: it merges only when its required checks pass; preserve SHA/run IDs. On main after the merge: finish with `hosted CI pending` (landed SHA, missing checks and, once they exist, run ids in the handoff file) and continue other work. A later worker checks that run; a red pending run is a main regression.                     |
| An unaffected platform/packaging check is unavailable, but all changed behavior passes executable tests                          | A small, reversible change may land with a **verification-deferred** handoff. Keep the task blocked, not done, until missing evidence is resolved.                                                                                                                                                                                                    |
| Core changed behavior cannot be tested locally or remotely                                                                       | Keep code on its checkpoint branch. Block/release and choose a task that can be tested here. Documentation/inspection alone is not proof of new application behavior.                                                                                                                                                                                 |
| A known code/test failure, security/data-loss risk without adequate tests, incompatible migration, or unreviewed conflict exists | Do not land it. Fix it, or checkpoint/block and continue another runnable scope.                                                                                                                                                                                                                                                                      |
| Proven hosted infrastructure failure; all applicable checks pass locally                                                         | A red or missing required check still blocks the merge; rerun it, or block with the local evidence. A failure in a check that is not required, or on main after the merge, may finish with an explicit infrastructure limitation. Record a separate deduplicated CI repair item. An application failure is never relabeled infrastructure to qualify. |

The finish note must name the hosted run ids it relies on (for example `CI 42340859598`), say `hosted CI pending` (the run ids are then appended to the item's handoff file; pending is never green), or say `hosted CI unavailable` with the reason. `scripts/check_ledger_evidence.py` checks this on every push and weekly, and the weekly audit fails a pending item older than 24 hours whose handoff names no run id; it proves the author pointed at a run, not that the run was green, so read the run when it matters.

Deferred landing is limited to independently useful, reversible changes with executable evidence for the changed behavior and no known defect. It never covers missing tests for persistence migrations, filesystem mutation, security boundaries, or a new native contract. State exactly which check is missing and why it cannot plausibly conceal an untested change at that boundary.

If no local runner and no observable CI exist, an agent can still complete appropriately verified documentation, policy, and read-only review work. It cannot truthfully ship untested application logic. This keeps the pipeline useful without inventing a green result.

## Hosted verification for the actual commit

Read workflow triggers first. Main CI and release builds exclude pushes changing only ROADMAP.md and the configured handoff directory; those commits contain no new application code. The policy workflow validates roadmap transitions. Tag/reusable workflow validation and pushes containing code still run. A legitimately path-filtered metadata commit needs no application CI result. If porting to renamed ledger/handoff paths, update these workflow filters too.

Use the host's workflow-run API or an authenticated connector/CLI that includes **push** runs. A PR-only checks tool returning zero runs does not prove CI is absent.

With a CLI, an example query is:

```sh
gh api --paginate "repos/$REPOSITORY/actions/runs?head_sha=$CANDIDATE_SHA&per_page=100"
```

Set REPOSITORY from the constitution. Also inspect commit check-runs/status contexts where available. Filter by exact SHA and relevant workflow/event, follow pagination, and inspect the latest attempt for that run. Read jobs and failing step logs. CI_EXPECTED_JOBS must actually succeed for the main CI workflow to be called green; an aggregate pending result, zero jobs, cancelled run, skipped required job, or an ancestor's green run is not success. Policy-only validation is not full application validation.

Poll no more frequently than ci_poll_seconds and stop synchronous waiting after ci_wait_minutes. Review or prepare while waiting. Use the triage skill for failures. If CI is inaccessible, record the actual error and local evidence; don't issue unlimited retries.

After landing, check the implementation SHA and any meaningful integrated successor. A newer unrelated main tip does not invalidate a successful run for your own commit. New integration/code changes do require their own evidence. Bookkeeping-only successor commits do not create an infinite revalidation loop.

## Final integrity checks

Run `git diff --check` and inspect staged paths/diff. Read each changed text file for conflict markers and accidental binary/NUL content; use a byte-aware script over explicit text paths if needed. Do not use the old whitespace-splitting grep loop: it misses staged/untracked files and mishandles filenames. Intentional binary assets must not be rejected just because they contain NUL bytes.

Record command/job, checked SHA/tree, outcome, relevant counts, skipped/unavailable checks, and review conclusions in the task handoff. The `finish` command is bookkeeping after this decision, not a test runner.
