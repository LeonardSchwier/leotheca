# Remove the non-literal RegExp constructions

## Item

rm-23e3d8bcd1198379, "Remove the non-literal RegExp constructions". The three `new RegExp` calls in `src/editor/MarkdownPreview.tsx` and `src/markdown/tables.ts` are replaced by plain string scans and their `security/detect-non-literal-regexp` suppressions are deleted.

## Acceptance

- No `new RegExp` remains in the two files and `eslint-suppressions.json` has no `security/detect-non-literal-regexp` entry for them; `npx eslint` passes (ESLint fails on an unused suppression).
- Search highlighting behaves as before: case-insensitive, every occurrence, literal treatment of regular-expression characters in the query, tags and character references untouched, matched text escaped.
- A long adversarial input and a nested-quantifier query finish within the test budget.
- The raw HTML block scan ends a `pre`, `script`, `style` or `textarea` block on `</tag` followed by optional whitespace and `>`, case-insensitively, and not on a longer tag name.

## Context

`highlightSearchMatches` escaped the query and built a global case-insensitive pattern; `lineIsExcluded` built `</tag\s*>` from a tag name that `RAW_HTML_TAG_RE` had already matched (letters, digits, hyphen) and lowercased. Both are user-typed or note-controlled text, so the rule is right to flag them even though the inputs were escaped. The preview output still goes through DOMPurify at the render sink. No platform boundary, persistence or IPC is involved.

## Plan

1. `wrapCaseInsensitiveMatches` in `MarkdownPreview.tsx`: slide a window of the query length over the text and compare lower-cased slices; test `MarkdownPreview.test.tsx`.
2. `hasClosingTag` in `tables.ts`: scan `</` occurrences, compare the lowered tag name, skip whitespace, require `>`; test `tables.test.ts`.
3. Prune the two suppressions; master spec change log and CHANGELOG line.

## Out of scope

The eight `security/detect-unsafe-regex` suppressions (own roadmap item, other files) and `textDirection.ts`, whose pattern is built once from a constant list.

## Rulings

- Slice-and-lowercase window versus lowering the whole text and using `indexOf` -> window | lowering can change the string length for letters such as the dotted capital I, which would shift offsets; the window keeps offsets in the original text | Cost if wrong: a query whose lower-casing changes length (for example a dotted capital I) no longer matches itself; the old pattern matched it by case folding.
- Quadratic worst case of the window (text length times query length) -> accepted | only plain text parts between tags are scanned, queries are short and the test shows 50 000 characters finish fast | Cost if wrong: a very long query over a very long note is slower, never wrong.
- Export `hasClosingTag` -> yes | direct unit test of the boundary cases | Cost: one more exported name.

## Design system

No UI surface.

## Evidence

| Claim                                         | Evidence                                                                                                                       | Result                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| No new RegExp; suppressions removed           | `npx eslint` clean; tsc clean                                                                                                  | pass                         |
| Highlight and closing-tag behaviour unchanged | `src/editor/MarkdownPreview.test.tsx`, `src/markdown/tables.test.ts` (characterisation tests pass on old and new code)         | pass                         |
| Adversarial input                             | 50 000-character note with `(a+)+$` query; 100 000 `</` run                                                                    | finish under the time budget |
| Review: standards and spec                    | self-review from the two briefs (no second agent available); no Critical or Important findings                                 | closed                       |
| e2e smoke / security                          | pre-push gate e2e 18 passed; semgrep, CodeQL, Rules green on the merge commit                                                  | pass                         |
| Hosted CI                                     | PR 177 merged as fd841891d8f4; CI 49000522692, Rules 49000522803, Semgrep 49000522702, CodeQL 49000522751, Release 49000522782 | all success                  |

Reflection: the lint rule flagged inputs that were already escaped, and plain string scans were no harder to write than the escaping code they replace -> none: no rule, skill or check was in the way.

Glossary: none
