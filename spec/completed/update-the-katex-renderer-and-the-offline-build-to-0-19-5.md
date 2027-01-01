# Update the KaTeX renderer and the offline build to 0.19.5

## Item

rm-f48b65fb64fd1180. Bring the dependency proposal in PR #214 into the rolling application and its offline Linux build.

## Acceptance

- The npm manifests match PR #214 exactly. The editor uses KaTeX 0.19.5. The separate transitive renderer remains at the version selected by its parent.
- The rolling Flatpak has a matching file and cache index for every npm package. Pinning, packaging and dependency inventories for the standalone submission remain unchanged.
- Verify inline and block math, sanitised markup, print styling and the ordinary editor journeys. No new install hook or runtime permission is introduced.

## Context

The earlier dependency group landed in PR #213. PR #214 then raised the direct KaTeX dependency. Its frontend job 164779400813 failed two existing Flatpak checks because the rolling inventory still supplied 0.19.4. Job 164779399761 rejected the missing commit trailer and job 164779400060 required a build record in the master specification.

## Plan

1. Compare both proposed npm manifests with their parent and verify the downloaded package digest, license, source and lifecycle scripts.
2. Run the existing inventory tests with the proposed manifests. Generate the rolling npm sources with the verified Flatpak generator. Compare the old and new inventories by URL and digest and keep the submission files untouched.
3. Check rendering, sanitising and PDF styling. Run both audits, the production build, browser journeys and repository checks. Compare the integrated source tree and proposal after the merge.

## Out of scope

No new rendering option, Markdown dialect, file format or submission revision.

## Rulings

- Which files need a new digest -> regenerate the rolling npm inventory | the bot changed only the two manifests | missing package files make the offline build fail.
- Should the standalone submission change -> retain its current revision and sources | it builds another revision | a mismatched cache can break a reviewed submission.
- Which renderer should change -> take the direct package update and retain the editor's existing sanitiser | the new optional auto-render callback is outside this change | a change to the preview pipeline could change stored notes or rendered markup.

## Design system

The existing math styling and editor controls stay in place.

## Evidence

| Check                | Evidence                                                                                                                                                              |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Proposed version     | Both npm manifests match #214. The installed direct renderer is 0.19.5. Mermaid still uses 0.18.10.                                                                   |
| Offline build        | Two failed tests on the original proposal passed after regenerating the archive and cache entries. The standalone source lists passed their separate check.           |
| Rendering and safety | All 263 focused tests passed, including the offline inventory, math editing, preview sanitisation and PDF export. All three npm audits returned zero vulnerabilities. |
| Local suite          | Type, lint, version and production build checks passed, as did 3835 tests in 206 files and 21 browser journeys.                                                       |
| Review               | Separate acceptance and standards reviews found no remaining issues.                                                                                                  |

Packaged builds run in CI. The automated print checks cover export markup and styling. Physical print output was outside this update.

Reflection: The dependency proposal left the offline cache stale -> none: the existing completeness and file checks both caught it before merge.

## Glossary

Glossary: none
