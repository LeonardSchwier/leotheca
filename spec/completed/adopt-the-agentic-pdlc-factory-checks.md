# Adopt the agentic-pdlc factory checks

## Item

`rm-ae32041f3f316cb5`, "Adopt the agentic-pdlc factory checks". Outcome: the repository passes the shared factory checks (v1.1.0) in a required `factory` CI job, and recurring CI failures become roadmap items.

## Acceptance

1. `check_comments.py --root .` reports 0 comments; only `public/pdfjs/` (vendored) and `android/gradlew` (generated) are in `.factory/ignore`.
2. Every removed tool directive lives in config: Vitest environments in `vitest.config.ts`, ESLint globals and rule exceptions in `eslint.config.js` and `eslint-suppressions.json`, or the code no longer needs it.
3. `check_escape_hatches.py --root .` passes with no baseline.
4. `eslint.config.js` spreads `factory()`; `npm run lint` exits 0 with existing violations recorded as suppressions.
5. `ci.yml` has a `factory` job that `validation` requires; `failure-patterns.yml` runs weekly and seeds items through `scripts/seed_roadmap_item.py`.
6. tsc, lint, vitest, build and the Python policy tests pass as on the untouched main.

## Context

Read `AGENTS.md`, `CONSTITUTION.md`, `skills/roadmap-workflow.md`, `skills/pull-request-delivery.md`, `skills/verification-suite.md`, `scripts/check-rules.mjs`, `scripts/agent_ledger.py`, the factory README. No runtime path changes except `pdfFileName`, whose output stays identical (existing `pdfExport.test.ts` cases).

## Plan

1. Run the comment fix; migrate directives (`vitest.config.ts` projects, ESLint globals, suppressions, code fixes in `pdfExport.ts`, `PendingCapturesPanel.tsx`, `offline.test.ts`, signal reads in `App.tsx` and `SettingsPanel.tsx`).
2. Fix every escape hatch in hooks, scripts and workflows; replace sleeps in `tests/e2e/screenshots.mjs` with condition waits; make the keytool tests fail instead of skip.
3. Add the devDependency, the ESLint factory config and suppressions, the CI job, the failure-pattern workflow and the seeder with `scripts/test_seed_roadmap_item.py`.
4. Docs: `AGENTS.md` factory rules, project rules, skills, architecture, master spec, changelog.

## Out of scope

Refactoring the suppressed timers, effects, regexes and the `require` in `defaultHandler.ts`: each suppression group gets its own roadmap item. Rust and Android checks run in hosted CI only (no GTK, dbus, wayland or Android SDK here).

## Rulings

- Empty `catch` blocks that only held a comment -> `no-empty` with `allowEmptyCatch` | the old config allowed an empty block once it had a comment, and comments are banned | Cost if wrong: a swallowed error looks deliberate; review sees every new empty catch.
- `react-hooks/exhaustive-deps` -> error with suppressions | a warning cannot be recorded or ratcheted, and the inline disables are gone | Cost if wrong: a new missing dependency now fails lint, which is the point.
- Reviewed security regexes -> suppressions, not file overrides | an override would also hide new regexes in those files | Cost if wrong: none beyond the cleanup item.
- The removed `nosemgrep` on the preview's `dangerouslySetInnerHTML` -> sanitize with DOMPurify at the sink and drop the earlier sanitize | the rule accepts only a sanitize call at the sink, and sanitizing after search highlighting is the safer order | Cost if wrong: one extra sanitize per preview render.
- Seeded failure items -> end of `### Available` on the ledger branch | the ledger helper has no seed command and the constitution allows coordination-only seeds with a fresh-base push | Cost if wrong: an item lands in the wrong subsection and is moved by hand.

## Glossary

Added "Suppression" to `GLOSSARY.md`.

## Design system

No UI surface.

## Evidence

| Claim                    | Evidence (command or trace)                                                                                                                                                                      | Result                                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| 1. no comments           | `check_comments.py --root .` on 9715311 and e1acebb; factory job on PR 164 and 166                                                                                                               | exit 0; before: 8133 comments in 405 files                                                                                    |
| 2. directives in config  | `vitest.config.ts` projects (87 pragmas), ESLint globals and `eslint-suppressions.json`, code fixes; semgrep `nosemgrep` replaced by sanitizing at the sink (PR 166)                             | met                                                                                                                           |
| 3. escape hatches        | `check_escape_hatches.py --root .`                                                                                                                                                               | passed, 25 findings fixed, no baseline                                                                                        |
| 4. ESLint factory config | `npm run lint`                                                                                                                                                                                   | exit 0; suppressions: timers 39, Preact effects 28, exhaustive-deps 9, unsafe-regex 8, non-literal-regexp 3, require 1, any 1 |
| 5. CI jobs               | `factory` passed on PR 164, 166 and main; required in the main ruleset                                                                                                                           | met                                                                                                                           |
| 6. no regressions        | tsc, lint, build exit 0; vitest 3580/3580; Python 138 OK; e2e 18 passed; main CI 47472316660, Rules 47472316623, Release 47472316703, Semgrep 47472316732, CodeQL 47472316747 success on e1acebb | met                                                                                                                           |
| fix proof (PR 166)       | `fix_proof.py` with `npx vitest run {files}`                                                                                                                                                     | fails on base, passes on head                                                                                                 |
| review: standards        | self-review, one model, 1 round                                                                                                                                                                  | closed                                                                                                                        |
| review: spec             | self-review per criterion above                                                                                                                                                                  | met                                                                                                                           |
| e2e smoke / security     | `npm run test:e2e` 18 passed; semgrep 0 findings; CodeQL pass on PR 166                                                                                                                          | pass                                                                                                                          |
| legal/text check         | Legal/text check: 3 verified, 0 fixed, 0 open                                                                                                                                                    | recorded in PR 164                                                                                                            |

Glossary: Suppression

Reflection: the comment fix deleted a `nosemgrep` suppression it did not recognize as a directive, and only the non-required semgrep job noticed after the merge -> seeded: an item asks to make semgrep and CodeQL required or to run semgrep locally before push, and the factory gap is reported upstream.
