# Translate the Settings and sidebar texts that other files own

## Item

Roadmap item `rm-7af92ee3169469c9`, "Translate the Settings and sidebar texts that other files own". Outcome: with German active, the shortcut names, the Link Diagnostics list, the "Open with" steps, the workspace icon names and the Cancel buttons of the name prompts and the shared confirm dialog show German text; English output is byte-identical.

## Acceptance

1. `KEYBOARD_SHORTCUTS` descriptions are message keys translated where they render (Settings, Shortcuts and the Markdown help dialog); the key labels that are words ("Plus", "Minus", "Tab") stay as one catalog entry per shortcut `keys` string. The Settings shortcut search matches the active language and English.
2. `DiagnosticsPanel` renders its heading, count aria-labels, empty hint, status labels, candidates note, row `aria-label` and the open-error alert from `t()`.
3. Each `OpenWithStep` carries `targetKey` and `summaryKey`; `SettingsPanel` renders `t(step.targetKey)` and `t(step.summaryKey)`. The English catalog value equals the English `target` and `summary` of the contract character by character (a test over all six platforms). The contract's English strings stay (the Rust side mirrors them).
4. The workspace icon names in the profile select are translated (`profiles.icon.<id>`); option values stay the internal ids. An unknown icon id is shown as it is.
5. `NamePrompt` Cancel and the default `cancelLabel` and `confirmLabel` of `confirmAction` use `t()`; a label passed by the caller wins.
6. English output unchanged: existing English assertions are not edited. German sweeps assert German text for each surface and the absence of the English text.
7. `tsc`, `eslint`, `prettier --check`, unit tests, build, e2e journey pass.

## Context

- Files read: `src/app/shortcuts.ts`, `MarkdownHelpDialog.tsx`, `confirmDialog.ts`, `ConfirmDialogHost.tsx`, `src/diagnostics/DiagnosticsPanel.tsx`, `src/settings/defaultHandler.ts`, `WorkspaceProfilesSettings.tsx`, `SettingsPanel.tsx` (shortcut filter and Open-with list), `src/workspace/NamePrompt.tsx`, `src/i18n/*`.
- Module-level data holds keys, never `t()` results (a `t()` at import time freezes the language). `confirmAction` calls `t()` when invoked, not at import.
- Crash-freedom: `t()` returns the key for an unknown key and never throws; an unknown icon id falls back to its own text. No bridge, dependency or Rust change.
- Text rights: German strings are short original interface text in the informal "du" form.

## Plan

1. This spec.
2. Tests first (German sweeps for each surface, Open-with parity, confirm defaults), see them fail.
3. Catalog keys in `en.ts` and `de.ts`.
4. Move the six files onto `t()`.
5. `master-spec.md`, `CHANGELOG.md`, handoff.

## Out of scope

- The editor, other dialogs and menus, the command palette and the store's published error text (the item "Translate the editor, dialogs, menus, command palette and published error texts").
- The Forget confirmation of `WorkspaceSwitcher` and other callers' own English `confirmAction` labels.
- Rust strings, plural and date formatting.

## Rulings

| Question                                               | Ruling                                                                    | Why                                                                                                             | Cost if wrong                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Translate inside `defaultHandler.ts` or at render?     | Keys in the contract, `t()` at render.                                    | The file mirrors the Rust side and is a pure function that tests compare; it must not read the language signal. | A new platform step needs a key; the parity test fails until it has one. |
| Keep English strings in the contract next to the keys? | Yes.                                                                      | The Rust mirror and existing tests read them; the parity test keeps both in step.                               | Duplicated text, guarded by the test.                                    |
| Shortcut key labels such as "Ctrl+Plus / Ctrl+Minus"?  | Translate only the description. Key names stay (they name physical keys). | Matches the "key names such as Ctrl" rule of the first slice.                                                   | A localized keyboard label stays English.                                |
| Icon option values?                                    | Unchanged ids; only the visible text is translated.                       | The ids are persisted in the global config.                                                                     | None.                                                                    |

## Design system

- No UI surface change: only text inside existing elements. Nothing added to Leoforma.

## Evidence

Run by session `claude-code-i18n` on the final tree of the work branch. Hosted checks run on the pull request; their run ids are in the pull request and the ledger note.

| Claim                       | Evidence (command or trace)                                                                                                                                                                                                                                           | Result                    |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| 1 shortcut names            | `src/i18n/otherFilesGerman.test.tsx` help dialog German sweep and English list; `SettingsPanelGerman.test.tsx` Shortcuts category and the shortcut search test (German and English query)                                                                             | pass                      |
| 2 Link Diagnostics          | `otherFilesGerman.test.tsx` heading, status, candidates, row label, empty hint, open error; existing English `DiagnosticsPanel.test.tsx` unchanged                                                                                                                    | pass                      |
| 3 Open with steps           | `otherFilesGerman.test.tsx` "English catalog text equals the contract text" over six platforms (target, summary)                                                                                                                                                      | pass                      |
| 4 icon names                | `otherFilesGerman.test.tsx` option values equal the ids, German text, English text unchanged; an unknown id still renders                                                                                                                                             | pass                      |
| 5 Cancel and Confirm        | `otherFilesGerman.test.tsx` NamePrompt, `confirmAction` defaults and a caller label that wins                                                                                                                                                                         | pass                      |
| 6 English unchanged         | no English assertion edited; one German assertion changed in `SettingsPanelGerman.test.tsx` (it had pinned "Command palette" as a known residual)                                                                                                                     | pass                      |
| 7 gates                     | `npx tsc -p tsconfig.json --noEmit` exit 0; `npm run lint` 0 errors; `npx prettier --check .` clean; `npm run check-version` ok; `npm test` 189 files, 3590 tests passed; `npm run build` ok; `python3 scripts/check_master_spec.py` OK; `npm run test:e2e` 18 passed | pass                      |
| review: standards and spec  | self-review of the full diff against the criteria: every removed English literal is covered by a catalog entry that a test compares (Open with: character by character; shortcuts: listed; diagnostics: existing English tests)                                       | closed                    |
| native build, Rust, Android | not run: no file under `src-tauri` or `android` changed                                                                                                                                                                                                               | n/a                       |
| Legal/text check            | `skills/text-rights-and-legal-check.md` on the two catalogs, `CHANGELOG.md`, `master-spec.md` and this spec: 5 verified, 0 fixed, 0 open; German strings are short original interface text                                                                            | `Legal-Check: 5 verified` |

Decisions: no judge vote was needed. Left for the item "Translate the editor, dialogs, menus, command palette and published error texts": the headings of the Markdown help dialog and every other English text outside this item.

Glossary: none

Reflection: the previous slice recorded these residuals precisely enough (file, reason, owner) that this item needed no discovery pass, and one German test that pinned "Command palette" as expected English showed that a residual asserted as English text must be flipped together with its migration -> none: the follow-up item for the remaining surfaces already names every e2e journey that reads visible text.
