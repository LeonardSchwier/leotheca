# Move the Tauri stack to 2.13 and lift the glib advisory

## Item

rm-1bead26990a066b3. Integrate the pending dependency updates from PRs #206 through #210 as one compatible version set. Retain the current desktop, mobile and packaging behavior.

## Acceptance

- Locked Tauri, its JavaScript API and the plugins used from JavaScript agree on major and minor versions. Linux uses the updated WebKitGTK bindings and a glib version outside RUSTSEC-2024-0429. Check the Rust and npm graphs for further advisories.
- The production and browser-test installs work from their lockfiles. Verify the app, backend, Android and extracted Linux AppImage through local or hosted checks.
- The rolling Flatpak builds this checkout with its own offline inputs. The separate submission continues to use the exact source pin and offline inputs derived from that pin. The release action remains pinned to a full commit.
- Keep the generated schemas in step with the resolved Rust plugins without changing capabilities. Document both build paths. Reject stale or incomplete npm and Cargo lists for either build. Run the independent submission check for changes to either pinned list.
- An AppImage launch passes one URL or path via `Exec=leotheca %u`. Recognize the Tauri 2.13 list placeholder and earlier bare command. Preserve the URL scheme and reject a different command, extra arguments, duplicate launch lines or a lookalike scheme. The local packaging script must publish the same handler. In CI and release builds repackage the patched AppDir with the executable staged by that build. A missing packager or missing output must stop the workflow.

## Context

The Rust-only update in PR #208 and JavaScript-only update in PR #209 each fail the AppImage check due to different Tauri minor versions. PRs #206, #207 and #210 lift development dependencies, Playwright and the release action. All five original bot commits lack a trailer required by this repository. Preserve attribution in the integration report.

## Plan

1. Reproduce the old dependency line and mismatched pairs from the lockfiles. Cover the Linux dependency line and the Tauri version relationship with focused checks.
2. Apply the five reviewed dependency changes together. Resolve outstanding compatible Rust advisories, inspect the lockfile diff and check licenses. Build and test the affected targets.
3. Keep the stable source pin. Verify generator inputs, package cache integrity and release manifest selection. Run the normal delivery checks and review both distribution paths.
4. Review the generated Linux and desktop schemas and the access-control manifest. Check that the effective grants stay equivalent. Compare both offline lists against the lockfiles read directly from the pinned commit, and cover stale versions, archive redirects, missing cache entries and duplicate sources.
5. Resolve permissions against the checked-in access-control manifest and freeze the original 98 command names in a regression test. Apply the regenerated Tauri schema to reproduce the five extra commands. Replace only the expanded default groups, rebuild the application metadata, and compare the resulting set to the earlier reviewed set. Verify that only the local main window receives these grants.
6. Reproduce the new launcher format from PR #212. Run the focused desktop entry tests against the previous patch, normalize the two supported inputs and verify the link and scheme in the extracted AppImage. Check that the local build uses the same launcher contract.
7. In job 164756437123 the desktop entry passed, then packaging exited with 127. Reproduce the missing top-level cached plugin in a fresh directory. Check both jobs against the same helper and verify the resulting image by extracting and launching it.

## Out of scope

No new feature, permission, signing key, submission to a store, change to a security gate or change to a device protocol.

## Rulings

- Lockstep upgrades -> check the JavaScript and Rust lockfiles together | the two partial upgrades failed in opposite directions | a one-sided update breaks the Linux smoke test.
- Which source to package -> keep the existing submission pin and select the checkout for the rolling build | offline dependencies belong to a specific revision | reusing one cache across two revisions can omit a required package.

- How to handle the expanded Tauri defaults -> list the previous path and tray operations | they form part of the window permission boundary | unreviewed defaults would have introduced five commands.
- AppImage link handling -> normalize the known launcher formats to one URL | a menu action must open one link or file at a time.
- Which copy of the packager to use -> the executable staged under the current bundle’s tools directory | an older global cache entry can hide a broken fresh build.

## Design system

The application interface and design tokens stay unchanged.

## Evidence

PR #208 failed with Rust 2.13.1 and JavaScript 2.11.1. PR #209 failed with Rust 2.11.6 and JavaScript 2.13.0. At the start of this work the Rust lockfile included glib 0.18.5.

| Check              | Evidence                                                                                                                            | Result                                                                                                                                                                                                   |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Version pairs      | Three plugin pairs and the desktop runtime against npm and Cargo locks                                                              | The original runtime failed the new minimum. The combined checkout uses Tauri 2.13.1 with the 2.13.0 API, WebKitGTK 3.1.0 and glib 0.22.11.                                                              |
| Source inventories | Load both lockfiles from the Git source in the standalone manifest and validate the submission and development inputs independently | The existing pin matched. Substituting either rolling list failed. Six missing, duplicated, misdirected or malformed esbuild samples failed after adding the archive and setup checks.                   |
| Desktop grants     | Expand the capability file through the generated ACL manifests                                                                      | The base resolved to 98 commands. The upgraded defaults would have allowed 103. The revised grants resolve to exactly the original 98 for the local main window. An extra webview in a test copy failed. |
| Native checks      | Cargo formatting, Clippy with warnings denied, locked build check and native tests                                                  | All passed, including 180 Rust tests. The generated schemas match the rebuilt plugins.                                                                                                                   |
| Frontend           | Type checking, ESLint, version comparison, production build and Vitest                                                              | All 3825 tests in 206 files passed before the additional packaging cases. The extended packaging and capability suite passed 55 checks.                                                                  |
| Browser            | Playwright 1.66.1                                                                                                                   | All 21 journeys passed with the browser test bridge.                                                                                                                                                     |
| Dependency review  | Production, full and browser npm audits plus RustSec against the locked graph                                                       | Zero reported vulnerabilities. RustSec still flags zbus_names, zvariant and zvariant_derive as unmaintained. No advisory was suppressed.                                                                 |
| Independent review | Two Codex reviews of the standards and acceptance criteria                                                                          | Added the second offline inventory check, verified esbuild extraction and commands, fixed the portal documentation and checked both windows and webviews. Desktop grants match the earlier version.      |
| Text rights        | Six documentation, test and source groups reviewed                                                                                  | Original prose and tests. The generated data retains package identities. No new third-party work or personal data.                                                                                       |

In PR #212 job 164739141462 built the AppImage, then rejected the desktop entry. The Tauri 2.13 template supplies a URL list where the earlier template used a bare command. Four of nine focused checks failed with the earlier patch. All nine now pass, including the test through the AppDir symlink. Both Flatpak architectures and the Android checks passed on #212. The new branch repeats the hosted checks including AppImage extraction and launch.

In PR #213 job 164756437123 patched the launcher but could not find the plugin in the old cache location. Five of fourteen focused cases failed on that revision. All nineteen now pass. CI and release use the plugin inside the current bundle. The tests check the invocation with a simulated packager, an empty cache, old and missing files, a symlink, an unexecutable tool and a failed process. Hosted CI must also extract and launch the actual image.

The hosted Android, extracted AppImage and two standalone Flatpak builds run on the pull request. The rolling builds run on the merged commit. The submission pin intentionally retains its own dependency versions until a separately reviewed release update. No store submission or device deployment is part of this item.

Reflection: The source capability file stayed unchanged while two default groups gained commands -> applied an explicit list for those groups and a test of the effective grants on every update.

## Glossary

Glossary: none
