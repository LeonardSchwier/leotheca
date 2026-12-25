# Branch model: protected main, pull requests, ledger branch

Decision of 2026-11-07. It replaces "every agent pushes straight to main".

## Why

Direct pushes to one shared branch made parallel work fragile. One agent's stale candidate, a polluted clone or a mistaken push could damage main for everyone, and the only guard was a local hook. A rule that a server enforces does not depend on every clone being healthy.

## The model

| Piece                        | Rule                                                                                                                                                                                            |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main`                       | Protected by a ruleset. Changes only through a pull request. No direct push, no force push, no deletion.                                                                                        |
| Work branch                  | One per claimed item: `agent/<item-id>/<token prefix>`. The agent pushes it freely.                                                                                                             |
| Pull request                 | Opened by the agent when the item is verified locally. Auto-merge is switched on in the same step.                                                                                              |
| Required checks              | `validation` (CI), `commits-and-lines`, `format`, `supply-chain` (Rules), `ledger`, `master-spec` (Agent policy), `factory` (CI). `pr-body`, `gitleaks`, `semgrep` and CodeQL are not required. |
| Auto-merge                   | Squash-merges the PR when its own required checks are green. There is no merge queue and the branch need not be up to date, so the checks do not run again on the merge result.                 |
| Integrator                   | A scheduled agent. It looks at PRs that are red or conflicting, repairs them on the PR branch and merges a PR whose owner is gone once its required checks are green. It never bypasses.        |
| Ledger branch `agent-ledger` | Holds the ownership ledger (`ROADMAP.md` and `.agents/handoffs/`). Claims, heartbeats and finishes are plain fast-forward pushes there. Not protected.                                          |

An item is finished when its PR is merged, not when the branch is pushed.

## Who is responsible for merging

1. The agent that owns the item opens the PR and enables auto-merge. It keeps its claim until the PR is merged or closed.
2. GitHub's auto-merge performs the merge. Where auto-merge is unavailable, the agent runs `scripts/deliver-pr.sh`. Before the final push the agent merges fresh main into the branch and retests, and after the merge it inspects the runs that start on main.
3. If a PR cannot merge (conflict, red check), the owner repairs it. If the owner is gone, the lease expires and the integrator repairs the PR under a fresh claim of the same item.

## Phases

| Phase | Content                                                                                                                                                                                                              | Who   | Status |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ------ |
| 1     | Workflows also run on `merge_group`. Required checks are never skipped by path filters. This document and the owner checklist.                                                                                       | agent | done   |
| 2     | Ledger branch `agent-ledger`: claims, renewals, handoffs and finishes go there (`ledger_branch` in the constitution); `ROADMAP.md` on main is a lagging snapshot; the weekly audit reads the ledger branch.          | agent | done   |
| 3     | Owner enables the ruleset below (without a merge queue). Only after phase 2: claims and heartbeats must not need a push to main.                                                                                     | owner | done   |
| 4     | Constitution, `AGENTS.md`, roadmap and pre-push skills describe pull requests as the only way into main.                                                                                                             | agent | done   |
| 5     | Scheduled integrator agent: `skills/integrator.md` and the read-only `scripts/integrator_report.py`. The hourly session that runs it is started by whoever operates the agents; nothing in the repository starts it. | agent | done   |

Phases 3 and 4 are in force: the hook refuses a direct push to main, and so does the server.

## Repository settings (owner only; agents never change these)

Settings, General, Pull Requests: allow auto-merge; allow squash merging; automatically delete head branches.

Settings, Rules, Rulesets, the branch ruleset "main protection" for `main`:

- Restrict deletions and block force pushes.
- Require a pull request before merging (0 approvals; the checks are the gate).
- Require status checks to pass: `validation`, `commits-and-lines`, `format`, `supply-chain`, `ledger`, `master-spec`, `factory`. Requiring branches to be up to date is off.
- No merge queue.
- Bypass list: empty.

Do not protect the `agent-ledger` branch. (The name `ledger` is taken by an old `ledger/block-...` branch, which Git cannot hold alongside it.)
