# Fit the desktop window to a portrait phone and make capture dates testable

## Item

rm-d354ff8eaf97cefb, PR 211. Let the Linux window shrink to a 360 px portrait display and verify the inbox heading at midnight UTC.

## Acceptance

- The main desktop window can reach 360 px. Its initial 1200 by 800 size and 480 px minimum height stay unchanged.
- At both 320 and 360 px in a browser, tools, search, preview, details and outline remain usable without horizontal toolbar scrolling.
- Creating an inbox file just before and just after midnight UTC writes the correct heading to the second, a blank line and the capture. The real clock resumes after each case.

## Context

`src-tauri/tauri.conf.json` sets the minimum. `src/app/App.tsx` uses `isNarrowViewport` from `src/app/responsiveLayout.ts`. The current 720 px minimum obstructs smaller displays.
`appendToInboxNote` in `src/capture/captureCommit.ts` formats an untitled capture from ISO UTC and sends it to the existing file bridge. At the year boundary the original expectation rejected a valid write. Read and write failures keep their existing tests.

## Plan

1. Check the real main window in `scripts/phoneWindow.test.js`, first against the old configuration. Exercise both widths in `tests/e2e/tests/compact-workspace.e2e.ts`.
2. Fix the two instants in `src/capture/captureCommit.test.ts`, isolate the fake date and compare the entire saved file. Run the tests in different time zones.
3. Check `CHANGELOG.md` and `master-spec.md` against the configuration, then verify the built app and the PR gates.

## Out of scope

No new breakpoints, mobile permissions, new file format or change to the capture clock in production. Physical devices and compositor-specific decorations are outside the browser check.

## Rulings

- Missing windows -> require the main window | an empty loop used to pass | an invalid configuration could escape detection.
- Which clock -> UTC at 23:59:59 and 00:00:00 | matches the ISO formatter | local time would misdate captures.
- Change the layout -> reuse the compact workspace | it already supports a narrower viewport | extra styles would split the two platforms.

## Design system

Reuse the existing compact tools, Leoforma icons and overlay handling in `src/app/layout/CompactTools.tsx`. No new components or tokens.

## Evidence

On the unchanged base, `vitest run src/capture/captureCommit.test.ts` failed one of 18 checks. The heading contained 2027-01-01. The expectation required 2026.

| Check        | Evidence                                                                   | Result                                                                                                                                                                        |
| ------------ | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Window       | `vitest run scripts/phoneWindow.test.js`                                   | Failed at 720 px on the original configuration. Passed at 360 px.                                                                                                             |
| UTC          | `vitest run scripts/phoneWindow.test.js src/capture/captureCommit.test.ts` | 20 passed per run in Europe/Berlin and America/Los_Angeles.                                                                                                                   |
| Frontend     | TypeScript, lint, version check, `npm test`, `npm run build`               | Passed, including 3,798 tests in 204 files.                                                                                                                                   |
| Browser      | `npm run test:e2e`                                                         | All 21 passed, including tools and reading at both widths. The browser uses a simulated native bridge.                                                                        |
| Review       | Two independent Codex passes on standards and acceptance                   | Narrowed the changelog to the measured width. The configuration changes no capabilities, storage or IPC. Used the defensive review checklist. No external security audit ran. |
| Dependencies | `npm audit --omit=dev`, full and browser audits                            | Zero production or browser findings. Two moderate development findings in glob and rimraf remain for PR 206.                                                                  |
| Text rights  | Changelog, product specification and this evidence                         | Legal/text check: 3 verified, 0 fixed, 0 open. Original wording, no third-party materials or personal data.                                                                   |

Reflection: A literal calendar year expired while the UTC formatter kept working -> applied fixed instants on both sides of midnight and restored the clock after each case.

## Glossary

Glossary: none
