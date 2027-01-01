# Rewrite the reviewed unsafe-regex suppressions

## Item

rm-721808e95009bba8, "Rewrite the reviewed unsafe-regex suppressions". Eight regular expressions in seven files that were suppressed for `security/detect-unsafe-regex` are rewritten so the rule accepts them, and the suppressions are removed from `eslint-suppressions.json`.

## Acceptance

- `npx eslint` passes with no `security/detect-unsafe-regex` suppression left (ESLint fails on an unused suppression).
- Results are unchanged for number and datetime inference, generic image names, front matter block detection, preview image targets, Markdown link targets in the rename plan and inline tag extraction.
- Each rewritten function has a test with a very long adversarial input that finishes within a fixed budget.

## Context

Each pattern had nested quantifiers (an optional group holding a repeated class) or a lazy span. Rewrites split the pattern into linear steps: a head pattern plus string checks. The differential check ran old and new code on 20 000 to 100 000 random strings per function from a small alphabet (scratch test, not committed) with identical results; the export tool differs only on malformed HTML (see Rulings). No IPC, persistence or platform boundary changes.

## Plan

1. `collectionTypesInference.ts`: number pattern without nesting; datetime split into head, seconds, fraction and zone checks.
2. `attachments.ts`: `isGenericImageName`. `MarkdownPreview.tsx`: split the target at the first whitespace, check the title suffix with a flat pattern.
3. `frontmatterEdits.ts`: `findBlock` by string search. `renamePlan.ts`: `findMarkdownLinks` (head pattern, then title check). `tags.ts`: broad candidate pattern plus `validTagPrefix`. `exportNoteHtml.ts`: `replaceImgTags` quote-aware scanner.
4. Tests per file, prune suppressions, master spec and CHANGELOG lines.

## Out of scope

The non-literal RegExp item (PR 177) and other lint suppressions.

## Rulings

- Unterminated quote in an img tag -> the scanner stops and leaves the rest of the HTML unchanged | the old pattern retried at the next start position, which is quadratic on `<img <img ...` input and only matters for HTML that a browser also reads as one broken tag | Cost if wrong: images after a malformed tag are not embedded in an export; the source note is untouched.
- Rename plan keeps the existing behaviour of dropping a link title when it rewrites the target | not part of this item | Cost: none new; noted in the test names.
- Tags use a broad candidate pattern and a prefix check in code -> yes | keeps the original longest-valid-prefix result and resumes scanning right after it | Cost if wrong: a tag with an unusual Unicode class differs; the differential run found none.

## Design system

No UI surface.

## Evidence

| Claim                                            | Evidence                                                                                                                       | Result                          |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| No security/detect-unsafe-regex suppression left | `npx eslint --prune-suppressions`, then `npx eslint` clean; tsc clean                                                          | pass                            |
| Results unchanged                                | scratch differential run old versus new on 20 000 to 100 000 random strings per function; identical except malformed img HTML  | pass, one documented difference |
| Adversarial input per function                   | tests in the seven test files with time budgets                                                                                | pass                            |
| Review: standards and spec                       | self-review from the two briefs (no second agent available); no Critical or Important findings                                 | closed                          |
| e2e smoke / security                             | pre-push gate e2e 18 passed; semgrep and CodeQL green on the merge commit                                                      | pass                            |
| Hosted CI                                        | PR 181 merged as 543a378419e1; CI 49110417727, Rules 49110417723, Semgrep 49110417672, CodeQL 49110417696, Release 49110417765 | all success                     |

Reflection: the change-log and master-spec lines conflicted four times as other PRs merged, each time on adjacent lines and fixed by keeping both -> none: the cost was minutes and a per-PR fragment file would be a larger process change than this item justifies.

Glossary: none
