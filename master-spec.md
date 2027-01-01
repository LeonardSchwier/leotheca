# Leotheca master specification

| Field | Value |
| --- | --- |
| Status | Living specification of the current application |
| Application version described | 2.0.0 (`VERSION`) |
| First written | 2026-11-06, from the code on `main` |
| Normative language | MUST, MUST NOT, SHOULD, SHOULD NOT, MAY as defined in RFC 2119 and RFC 8174 |
| Update rule | See `CONSTITUTION.md`, "Master specification rule", and `skills/master-spec-maintenance.md` |

This document describes what the application does today, so that a competent team or agent can rebuild it without the source. It is derived from reading the code. Where older documents disagree with the code, the code wins and the disagreement is listed in [section 17](#17-document-discrepancies).

**How to read verification labels.**

- A requirement's *Test* column names the file that covers it. A link was accepted only after searching that file for the behavior's identifier or keyword. Not every individual test case was read, so a link means "this file exercises this behavior", not "every clause of the requirement is asserted".
- `NONE` means no automated coverage was confirmed. It is not a claim that the behavior is broken.
- **Traced** means confirmed by reading code paths. **Observed** means run during the pass that wrote this document. **Unverified** means neither.
- Rust tests live in `#[cfg(test)]` modules inside the named `.rs` file.

## Table of contents

1. [Purpose and non-goals](#1-purpose-and-non-goals)
2. [Product principles and hard constraints](#2-product-principles-and-hard-constraints)
3. [Glossary](#3-glossary)
4. [Personas and platform matrix](#4-personas-and-platform-matrix)
5. [System architecture and module boundaries](#5-system-architecture-and-module-boundaries)
6. [Data model and on-disk formats](#6-data-model-and-on-disk-formats)
7. [Bridge contract](#7-bridge-contract)
8. [Functional requirements](#8-functional-requirements)
9. [UI specification](#9-ui-specification)
10. [Non-functional requirements](#10-non-functional-requirements)
11. [Build, packaging and release](#11-build-packaging-and-release)
12. [Test strategy](#12-test-strategy)
13. [Rebuild order](#13-rebuild-order)
14. [Traceability](#14-traceability)
15. [Coverage gaps](#15-coverage-gaps)
16. [Known gaps and defects](#16-known-gaps-and-defects)
17. [Document discrepancies](#17-document-discrepancies)
18. [Change log](#18-change-log)

## 1. Purpose and non-goals

Leotheca is a free, MIT-licensed, offline Markdown viewer and editor. Notes are plain files in a folder the user owns. One TypeScript frontend runs inside two native shells: Tauri (Rust) on desktop and Capacitor (Java) on Android.

**Goals.** Edit and read Markdown with wikilinks, frontmatter, tags, tasks, outline, graph, canvas, ink drawing and PDF annotation, all from local files. Keep every piece of user data readable without this application.

**Non-goals**, each enforced by product rules:

- No account, hosted sync, paid tier, proprietary storage or lock-in.
- No telemetry, analytics, crash reporting, update checks or feature-flag fetches.
- No AI or LLM features, local or remote.
- No encryption or key management, and no execution of third-party plugin code. Both are unauthorized deferred capabilities.
- Sync is out of scope. External tools may sync the folder, so the app must tolerate files changing beneath it.

## 2. Product principles and hard constraints

Principles, in priority order (`PHILOSOPHY.md`): free and open source without compromise; standing on existing conventions rather than inventing formats; a user's notes belong to the user.

| ID | Hard constraint |
| --- | --- |
| HC-01 | The running app MUST NOT initiate network requests. A deliberate external link may open the user's browser. |
| HC-02 | All fonts, scripts and assets MUST be bundled. Remote embedded images MUST NOT load. |
| HC-03 | The Android main manifest MUST NOT request `INTERNET`. |
| HC-04 | Notes MUST stay plain Markdown. App data lives in plain JSON under `.leotheca/` or in the app config directory. |
| HC-05 | Corrupt or future-version data MUST remain recoverable and MUST NOT be silently overwritten. |
| HC-06 | Markdown, persisted data, file paths and IPC input MUST be treated as untrusted. |
| HC-07 | Any feature queued through a competitor scan MUST have a setting to turn it off. |
| HC-08 | Dependencies MUST be license-compatible and free of undeclared proprietary blobs, and source builds reproducible. |
| HC-09 | Competitor names MUST NOT appear in code, comments, commits or docs; use "Market Solution #1/#2". |
| HC-10 | The app MUST NOT use the camera or the microphone: no photo, video or audio capture and no voice dictation, because that access can invade privacy. The Android manifest MUST NOT request `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS` or `CAMERA`. |

## 3. Glossary

| Term | Meaning |
| --- | --- |
| Workspace | One user-selected folder. Also called vault in some UI text. |
| Profile | A catalog entry in global config pointing at a workspace. |
| Workspace session | Monotonic counter (`workspaceSession`) distinguishing workspace openings. Needed because every Android workspace shares the same synthetic path. |
| Synthetic root | The constant path `/workspace` that stands for the granted SAF tree on Android. |
| Token | On Android, the persistable tree URI of a workspace. Unused on desktop. |
| SAF | Android Storage Access Framework. |
| Note | A Markdown file, normally `.md`. |
| Wikilink | `[[target#fragment\|label]]`. |
| Embed | `![[target]]`, expanded in preview. |
| Block id | Marker `^id` naming a block. |
| Tab kind | `text`, `image`, `canvas`, `ink` or `pdf`. |
| Editor group | `primary` or `secondary` split pane. |
| Link index | In-memory metadata built by reading notes: backlinks, names, aliases, tags, tasks. |
| Save coordinator | Debounced, revision-ordered note writer. |
| Workspace transition | The staged switch from one workspace to another. |
| Containment | The check that a path stays inside the allowed root after resolving symlinks. |

## 4. Personas and platform matrix

| Persona | Need |
| --- | --- |
| Local-first note taker | Owns a folder of Markdown, may sync it with an external tool. |
| Mobile capturer | Saves shared text and images on Android, uses home-screen widgets. |
| Automator | Drives the app from scripts through `leotheca://` URLs. |
| Reader and annotator | Reads Markdown and annotates PDFs in place. |

| Capability | Linux | macOS | Windows | Android (API 29+) |
| --- | --- | --- | --- | --- |
| Shell | Tauri 2 | Tauri 2 | Tauri 2 | Capacitor 7 |
| File access | Native filesystem | Native filesystem | Native filesystem | SAF through `FolderAccess` |
| Workspace path | Real absolute | Real absolute | Real absolute, `/` separators | `/workspace` plus URI token |
| Local image source | asset protocol | asset protocol | asset protocol | `data:` URL |
| Atomic overwrite | Yes, temp and rename | Yes | Yes | Not atomic (provider stream) |
| No-replace rename | `renameat2` | `renamex_np` | `MoveFileExW` flags 0 | Provider rename, checked |
| Print | Webview print | Webview print | Webview print | `PrintExport` plugin |
| PDF export | Webview print dialog, "Save as PDF" | Webview print dialog, "Save as PDF" | Webview print dialog, "Save as PDF" | Not yet (device-bound item) |
| HTML export | Save dialog command | Save dialog command | Save dialog command | `PrintExport` plugin |
| OS file open | argv, single instance | `RunEvent::Opened` | argv, single instance | No-op on this path |
| Share target, widgets | No-op | No-op | No-op | Yes |
| Channels | AppImage, Flatpak | Homebrew Cask (draft) | Repository release | F-Droid, Obtainium |

Only Linux CI builds and launches a desktop artifact as a smoke test. macOS and Windows artifacts are built in the release workflow. Physical-device behavior was not verified while writing this document.

## 5. System architecture and module boundaries

```
           Shared frontend: src/ (Preact, @preact/signals, CodeMirror 6)
                                 |
                  src/workspace/tauriBridge.ts  (dispatcher)
                 /                                         \
   tauriBridgeImpl.ts                             capacitorBridgeImpl.ts
   invoke() -> src-tauri/src/*.rs                 registerPlugin -> android/.../*.java
```

**Rules.**

- Components and stores MUST import storage through `workspace/tauriBridge.ts`. Only this module picks an implementation, using `Capacitor.isNativePlatform()`. A small number of desktop-only helpers are imported directly from `tauriBridgeImpl.ts`.
- There is one authoritative parser per concept. New features reuse `markdown/*`, `linking/wikiSyntax.ts` and `linking/store.ts`.
- All bridge calls are tracked so `drainWorkspaceOperations()` can await them during a workspace transition.

| Module | Responsibility |
| --- | --- |
| `src/main.tsx`, `src/app/` | Entry point, `App.tsx` shell and commands, palette, capture sheet, layout (`ActivityRail`, `DocumentHeader`, `Inspector`), automation parsing, shortcuts. |
| `src/workspace/` | Bridges, path math, file tree, search, save coordinator, document store, editor group layout, transition coordinator. |
| `src/settings/` | Decoders, workspace settings, global config, profiles, settings UI, custom CSS, default-handler contract. |
| `src/editor/` | CodeMirror editor, preview, live preview, attachments, frontmatter editing, slash commands, snippets, text direction. |
| `src/markdown/` | Scanners and renderers for headings, blocks, tasks, tables, highlights, Mermaid. |
| `src/linking/` | Wikilink syntax, resolver, frontmatter parsing, link index, backlinks. |
| `src/refactor/` | Rename planning, execution, metadata migration, folder plans, preview dialog. |
| `src/diagnostics/` | Link classification, health audit, panel. |
| `src/capture/` | Quick capture destinations, commit, pending queue, Android share. |
| `src/collections/` | Smart collection schema, decoding, evaluation, builder, views. |
| `src/tasks/`, `src/tags/`, `src/bookmarks/`, `src/outline/` | Feature panels over the link index or the active note. |
| `src/graph/`, `src/canvas/`, `src/ink/`, `src/pdf/` | Non-text surfaces. |
| `src/editorGroups/` | Split pane UI and per-document view state. |
| `src/export/` | Print and HTML export. |
| `src/spellcheck/` | Optional input aids. |
| `src/ui/` | The Android back button wiring, `overlayBackButton` (Capacitor back button wired into Leoforma's overlay stack); no UI component lives here any more. `Button`, `IconButton`, `Dialog`, `Sheet`, `StatusIndicator`, `EmptyState`, `Icon` and its 28 icons, `Menu`, `Tooltip`, `SegmentedControl`, `Spinner` and the overlay stack come from `@leonardschwier/leoforma`. |
| `src/styles/theme.css` | Maps the app's token names onto Leoforma's `--ds-*` tokens; keeps highlight, mark, accent-choice, reading-font and zoom variables. |
| `src-tauri/src/` | `commands.rs`, `workspace_mutations.rs`, `external_open.rs`, `external_links.rs`, `workspace_files.rs`, `lib.rs`. |
| `android/app/src/main/java/.../` | `MainActivity`, `FolderAccessPlugin`, `WorkspaceMutationPlugin`, `PrintExportPlugin`, `CaptureIntentHandler`, widget providers. |
| `extensions/web-clipper/` | Standalone WebExtension for Chrome and Firefox (Manifest V3, install notes in its README). It does not communicate with the app. |

**Startup sequence (Traced).**

1. `App` calls `initSettings()`, which loads global config, then restores the active profile.
2. `restoreWorkspaceAccess(path, token)` sets the native root. `null` is sent first so a failed restore leaves no root authorized.
3. Workspace settings load and apply; `viewMode` takes `defaultViewMode`; tabs restore from `editorLayout`.
4. `settingsLoaded` becomes true whether or not this succeeded. Automation commands await it through `waitForSettingsLoaded()`.
5. Pending external files, deep links and Android share data are consumed.

**Desktop process setup.** `main.rs` sets `WEBKIT_DISABLE_WEBGL`, `WEBKIT_DISABLE_COMPOSITING_MODE` and `WEBKIT_DISABLE_GPU` to `1` before launching. The window is titled Leotheca, 1200x800, minimum 720x480. Plugins are single-instance (desktop), dialog, deep-link and clipboard-manager. No file-system plugin is registered (the `tauri-plugin-fs` crate remains only as a library dependency of `tauri-plugin-dialog`), no capability grants an `fs:` permission, and all file work goes through the app's own scoped commands. Release builds use `panic = "abort"`, LTO, one codegen unit, `opt-level = "s"` and stripping.

## 6. Data model and on-disk formats

### 6.1 Workspace layout

```
<workspace>/
  *.md, folders, attachments, *.canvas, *.ink, *.pdf     user files
  Templates/                                             default templatesFolder
  .leotheca/
    settings.json                                        workspace settings
    bookmarks.json                                       bookmarks
    collections.json                                     smart collections
    link-index-cache.json                                rebuildable cache
    custom.css                                           optional, default customCssPath
    dictionary.aff, dictionary.dic                       optional, user supplied
  .trash/                                                project trash
```

Entries starting with `.` are hidden from the tree, search and statistics on both platforms, so `.leotheca` and `.trash` are never indexed. The workspace MUST remain usable if `.leotheca/` is deleted: settings fall back to defaults and the cache rebuilds. Bookmarks and collections are lost in that case.

App-level data lives outside the workspace:

| Item | Desktop | Android |
| --- | --- | --- |
| `config.json` | Tauri `appConfigDir()` | `/leotheca-appdata/config.json`, under `Directory.Data` |
| Pending captures | `localStorage` `leotheca-pending-captures` | Same |
| Widget data | None | SharedPreferences `LeothecaWidgetData` |
| Pending share | None | SharedPreferences, read by `getPendingShareData` |

### 6.2 Workspace settings: `.leotheca/settings.json`

UTF-8, pretty-printed with 2 spaces. `version` is 1 by default, or 2 once a legacy tab list has migrated. Unknown keys MUST be preserved. Defaults and validation:

| Key | Type | Default | Validation |
| --- | --- | --- | --- |
| `version` | 1 or 2 | 1 | Other value sets corrupt; the value is kept in memory |
| `sortOrder` | enum | `name-asc` | `name-asc`, `name-desc`, `modified-desc` |
| `searchSortMode` | enum | `relevance` | `relevance`, `name`, `modified` |
| `fontSize` | number | 15 | 12 to 24 |
| `defaultViewMode` | enum | `source` | `source`, `split`, `preview` |
| `deleteBehavior` | enum | `project-trash` | `project-trash`, `permanent` |
| `lastOpenPaths` | string[] | `[]` | Entries outside workspace dropped and corrupt set |
| `lastActivePath` | string or null | null | Outside workspace becomes null and corrupt |
| `editorLayout` | object | one empty primary group | See 6.3 |
| `uiZoom` | number | 100 | 50 to 200 |
| `frontmatterAliasesEnabled` | boolean | true | |
| `mathRenderingEnabled` | boolean | true | |
| `mermaidRenderingEnabled` | boolean | true | Decoded for corruption only; see KG-005 |
| `pasteImagesEnabled` | boolean | true | |
| `attachmentsFolder` | relative folder | `""` | No absolute path or `..` |
| `frontmatterPropertiesEnabled` | boolean | true | |
| `graphColorGroups` | array | `[]` | `{id, query, color}`, nonempty id, `#RRGGBB`; bad entries dropped |
| `tagsEnabled` | boolean | true | |
| `templatesEnabled` | boolean | true | |
| `templatesFolder` | relative folder | `Templates` | As `attachmentsFolder` |
| `canvasEnabled` | boolean | true | |
| `themesEnabled` | boolean | true | |
| `accentColor` | enum | `warm` | `warm` (shown as Fog), `ocean`, `forest`, `plum` |
| `readingFont` | enum | `sans` | `sans`, `serif`, `mono` |
| `snippetsEnabled` | boolean | true | |
| `snippets` | string | `todo<TAB>- [ ] ` | One `trigger<TAB>replacement` per line |
| `headingLinksEnabled` | boolean | true | |
| `markdownImportEnabled` | boolean | true | Offers the "Import Markdown vault..." command (desktop). |
| `collectionsEnabled` | boolean | false | |
| `rtlWorkspaceEnabled` | boolean | false | |
| `spellcheckEnabled` | boolean | false | |
| `captureInboxFolder` | relative folder | `""` | As `attachmentsFolder` |
| `captureInboxNote` | string | `Inbox.md` | |
| `captureDatePattern` | string or null | `""` | |
| `customCssEnabled` | boolean | false | |
| `customCssPath` | relative path | `.leotheca/custom.css` | As `attachmentsFolder` |

**Corrupt-data rules.**

- Missing file: defaults, not corrupt. Only a read error that says the file is missing is this case: the Rust `(os error 2)` and `(os error 3)`, `No such file or directory`, `cannot find the file or path`, `does not exist`, the code `ENOENT`, and the Android workspace bridge's `"<name>" was not found.` (the whole message, quoted name first; the classifier is the one of 6.4). A file that exists but cannot be read (permission, I/O or encoding error, an unresolved path, `The network path was not found` for an unreachable share, a bare `not found`, a rejection of an unknown shape) is defaults, corrupt.
- Invalid JSON or a non-object root: defaults, corrupt.
- A missing key is not corruption. A present key of the wrong shape uses the default for that key and sets corrupt.
- While corrupt, the file MUST NOT be replaced until the user chooses **Rewrite settings file**.

### 6.3 Editor layout

```ts
{ activeGroupId: "primary"|"secondary", splitEnabled: boolean,
  preferredRatio: number /* 0.30..0.70 */, compactVisibleGroupId: "primary"|"secondary",
  groups: { primary: Group, secondary?: Group } }
Group = { id, tabPaths: string[], pinnedPaths: string[], activePath: string|null,
          viewMode: "source"|"split"|"preview" }
```

A layout is valid only if: no path has NUL, `..` or a backslash, or is empty; an absolute path stays in the workspace; a path appears in only one group; pinned paths are a subset of that group's tabs; `activePath` is a member of `tabPaths`, or null when empty; and a `secondary` reference has a `secondary` group. A missing `viewMode` becomes `source` for primary and `preview` for secondary.

**Migration.** When `editorLayout` is absent and `lastOpenPaths` is an array or `lastActivePath` is present, the file is legacy. Paths dedupe in order; the active path is `lastActivePath` if it is present in the list, else the last path. The result is one primary group with `viewMode: source` and file `version` 2.

An invalid `editorLayout` on a non-legacy file falls back to the default layout and sets corrupt.

### 6.4 Global config: `config.json`

```ts
{ version: 2, theme: "system"|"light"|"dark", language: "system"|"en"|"de" /* default "system" */,
  activeWorkspaceId: string|null,
  workspaceProfiles: Profile[], lastWorkspacePath: string|null,
  workspaceToken?: string, externalFileOpenEnabled: boolean /* default true */ }
Profile = { id, name, icon, path, token?, lastOpenedAt }
```

`language` is the interface language. A missing value is `"system"`. A value of the wrong type decodes to `"system"` and sets corrupt. A string this build has no catalog for (written by a newer app) also decodes to `"system"` but does not set corrupt, so it never blocks later config writes. The string is kept as found and every config write that does not change the language writes it back, so a newer build's choice is not lost by this build; choosing a language here, `System` included, replaces it for good.

Icons shown are `folder`, `book`, `journal`, `briefcase`, `school`, `code`, `home`, `archive`. An unknown icon string is preserved and displayed as `folder`.

**Unknown keys.** Every top-level key this build does not model is read verbatim at startup and written back, next to this build's own fields, by every later write of the file: theme, language, external-file open, add, activate, rename, icon, forget and relink of a workspace, the recency update at startup, and **Rewrite app configuration**. The keys this build models (`version`, `theme`, `language`, `activeWorkspaceId`, `workspaceProfiles`, `lastWorkspacePath`, `workspaceToken`, `externalFileOpenEnabled`) always take their value from this build's own state, never from the file. A key named `__proto__` is kept as plain data. Each load replaces what the previous one kept, so a first launch or a file without such keys writes none. A file that is corrupt keeps its unknown keys through the explicit rewrite when it still parses as a JSON object; bytes that do not parse, or a value that is not an object, have none to keep. `version` is always written as `2`. A key this build must drop on purpose is named in this section, with a covering requirement row, and in `documentation/DECISIONS.md`.

**A file this build cannot read or understand.** The file is never replaced by an ordinary write in two more cases; each sets corrupt, so the existing warning shows and only **Rewrite app configuration** writes the file, with this build's own state. The first is a file that exists but cannot be read: only a read error that says the file is missing (the Rust `(os error 2)` and `(os error 3)`, `No such file or directory`, `cannot find the file or path`, `does not exist`, the code `ENOENT`, or the Android workspace bridge's message for a path that is not in its folder listing, whole and starting with the quoted name, `"<name>" was not found.`; a bare `not found` is not enough, Windows says `The network path was not found` for an unreachable share) is a first launch with defaults and no warning, every other failure and every rejection of an unknown shape is unreadable. The second is a file whose `version` is a number above 2, written by a newer build: this build shows defaults (no profiles, nothing migrated from `lastWorkspacePath`), leaves the bytes alone, and the explicit rewrite keeps the file's unknown keys like for any other corrupt file that parses. A `version` of 2 with a catalog, 1, or none is read as before.

**Migration from v1.** When there is no v2 catalog and `lastWorkspacePath` is set, one profile is created with a random UUID, the basename as name (`Workspace` for `/workspace`), `lastWorkspacePath`, and `workspaceToken` as token, and it becomes active. Invalid profiles are dropped and corrupt is set. Unknown keys are preserved. Corrupt config is only replaced by the **Rewrite app configuration** action.

### 6.5 Bookmarks: `.leotheca/bookmarks.json`

An unversioned JSON array:

```ts
{ id, kind: "file", label, path } | { id, kind: "search", label, query }
```

Paths are workspace-absolute in the platform's own form. Invalid entries are dropped in memory and set corrupt; invalid JSON or a non-array root yields an empty list and corrupt.

**A file that cannot be read.** A file that exists but cannot be read (a read error that does not say the file is missing, by the classifier of 6.4), and a file that is not a JSON array (invalid JSON, an empty file, `null` or an object as the root), is shown as an empty list and flags the workspace's bookmarks as unreadable. While that flag is set, adding or removing a bookmark changes the list in memory and writes nothing, so the file's bytes stay on disk; the bookmarks panel says the file could not be read and that nothing added now is saved, and offers **Rewrite bookmarks file**, which writes the list as shown and clears the flag only after the write succeeded. Every load of a workspace and every workspace reset clears the flag first. A missing file is a first use with no warning, and an array with some invalid entries is not unreadable: its valid entries show and the invalid ones are dropped. The bookmarks are loaded when the panel opens, so a change made before that (the toolbar button, the palette) reads the file first and is applied to it. A write runs only while the list holds the current workspace's file and the flag is clear: one whose turn comes after a workspace reset, during a reload or after the flag was set is skipped.

### 6.6 Collections: `.leotheca/collections.json`

```ts
{ version: 1, collections: SmartCollection[], order: string[] }
SmartCollection = { id, name, description?, query: Node, view: View, sort: Sort[], createdAt, updatedAt }
Node = { type: "group", operator: "and"|"or", children: Node[] }
     | { type: "clause", field: Field, operator: Op, value?: Value }
Field = { kind: "system", field: "name"|"path"|"folder"|"tag"|"modified"|"hasFrontmatter" }
      | { kind: "property", key: string }
Value = { type: "string"|"date"|"datetime"|"path", value: string } | { type: "number", value: number }
      | { type: "boolean", value: boolean } | { type: "string-list", value: string[] }
View  = { mode: "list"|"table"|"card"|"kanban", groupBy?, groupOrder?, filters?, columns?, fields? }
Sort  = { field: { kind: "system", field: "name"|"path"|"folder"|"modified" } | { kind: "property", key },
          direction: "asc"|"desc", missing: "first"|"last" }
```

`kanban` requires `groupBy`. Operators are `is`, `is-not`, `contains`, `does-not-contain`, `starts-with`, `ends-with`, `exists`, `does-not-exist`, `equals`, `does-not-equal`, `greater-than`, `greater-than-or-equal`, `less-than`, `less-than-or-equal`, `is-true`, `is-false`, `before`, `on-or-before`, `after`, `on-or-after`, `contains-item`, `contains-all-items`, `contains-any-item`, `contains-no-item`, `is-empty`, `is-not-empty`, `is-under-folder`, `is-not-under-folder`, `contains-segment`. Limits are 3 nested levels and 100 clauses. An empty AND group matches every note. An unrecognized version sets corrupt, and unknown fields are retained in `unknown`.

### 6.7 Link index cache: `.leotheca/link-index-cache.json`

`{ version: 8, entries: { [path]: { mtime, size?, wikilinks, ... } } }`. This file is a rebuildable cache: read failures and version mismatches MUST fall back to re-reading notes, and write failures are ignored. A cache hit requires equal `mtime` and `size`. A missing size is a miss. Notes themselves MUST NOT be cached in a way that goes stale.

### 6.8 Frontmatter

A note has frontmatter when it begins with `---` newline, a body, and a closing `---` line, matching `/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/`. Parsing is a line-based subset, not full YAML:

- Top-level keys match `[A-Za-z0-9_.-]+:`.
- Values are scalars, inline lists `[a, b]`, or block lists of `- item`.
- Double-quoted values unescape `\"` and `\\`; single quotes strip only.
- Unparsed lines are retained and MUST NOT be lost by a property edit.
- Recognized keys are `aliases` and `tags`. All others are displayed as properties.

### 6.9 Link and block syntax

```
[[Note]]  [[Note|Label]]  [[Note#Heading]]  [[Note#^block-id]]  [[#Heading]]  ![[Note]]
```

- Escapes: backslash before `\ # | [ ]`.
- The first unescaped `|` starts the label. The first unescaped `#` before it starts the fragment.
- A fragment beginning `^` is a block reference; anything else is a heading.
- `[[]]` is not a link. An unterminated `[[` is ignored.
- Block markers are ` ^id` at the end of a block's last line, or a standalone `^id` line. `id` matches `[A-Za-z0-9][A-Za-z0-9-]{0,63}`.
- Heading matching uses a normalized key: case-folded with whitespace collapsed. Duplicates are numbered by occurrence.
- Resolution statuses are `resolved` (optionally `legacyFallback`), `missing-note`, `missing-fragment`, `ambiguous-fragment`, `malformed`.
- A hyphen inside a tag is allowed. Tags match `#` then `[\p{L}\p{N}_][\p{L}\p{N}_-]*` with optional `/` segments.

Tasks match `^( *)([-*+])([ \t]+)\[([ xX])\](?:([ \t]+)(.*)|())$`.

### 6.10 Trash

Project trash is `<workspace>/.trash/` and mirrors the original relative path. Collisions use `<epoch-ms>-<name>`. There is no restore UI and no automatic purge. **Traced.**

### 6.11 Canvas: `*.canvas`

JSON `{ version?: 1, nodes: Node[], edges: Edge[] }`. `Node` has `id` (non-empty), `text`, numeric `x` and `y`, optional `filePath`. `Edge` is `{from, to}`. Records that do not validate but are objects are retained and re-emitted. `decodeCanvas` returns `null` only for unparseable JSON, a non-object root, or non-array `nodes`/`edges`. A new document writes `version: 1`; a file with an existing `version` keeps it.

### 6.12 Ink: `*.ink`

JSON `{ version: 1, strokes: Stroke[], viewport: {x, y, zoom} }`, viewport default `{0, 0, 1}`. Points have finite `x`, `y`, `pressure` in 0..1 and tilt in -90..90. Unknown strokes and extra fields are retained. A `version` in the file is preserved.

### 6.13 PDF annotations

Annotations are written into the PDF using `pdf-lib`: markup subtypes highlight, underline and strikeout using QuadPoints; plus ink, sticky notes and shapes. There is no sidecar file. Annotations are standard PDF objects, so other readers can show them (Unverified against specific third-party readers).

### 6.14 Pending captures

`localStorage` key `leotheca-pending-captures`, a JSON array of `{ id, receivedAt, source: "in-app"|"deep-link"|"android-share", text, title?, sourceUrl?, mode, targetNote?, targetFolder?, targetProfileId?, openAfterCommit?, status: "pending"|"retrying"|"failed", lastError?, attachments? }`.

## 7. Bridge contract

### 7.1 Path trust

Two gates exist on desktop:

- **Unscoped gate** `check_unscoped_path_allowed`: the target, after resolving its nearest existing ancestor and any symlink, MUST be inside the `ActiveWorkspaceRoot` set by `set_active_workspace_root`, or inside the app config directory. `set_active_workspace_root` accepts a root only when it resolves (canonical path) to an entry of the native workspace grant registry.
- **Scoped gate** `resolve_within_workspace(root, relative)`: rejects empty, absolute, root or prefix components and any `..`, then resolves against the canonical `root`, including a final symlink.

**Root binding.** The ten scoped commands (every `*_workspace_*` command and `trash_path`) also take `workspace_root` from the frontend, so each first calls `require_active_workspace_root`: the canonical `workspace_root` MUST equal the canonical `ActiveWorkspaceRoot`. Any other folder, a missing folder, a poisoned state or no open workspace is refused before the disk is touched (plain string error in `commands.rs`, `outside_workspace:` code in `workspace_mutations.rs`). Equivalent spellings of the active root (trailing separator, `..`, symlink) pass. The JavaScript arguments are unchanged; Tauri injects the state. Resolved KG-001.

`set_active_workspace_root` also swaps asset protocol scope: `forbid_directory` on the old root and `allow_directory` on the new root. Static scope is `[]`.

**Workspace grant registry** (`src-tauri/src/workspace_grants.rs`, file `<app_data_dir>/workspace-grants.json`, `{ "version": 1, "roots": [canonical paths] }`). A root enters it only through the native `pick_workspace_folder` command (folder dialog plus registration in one Rust call) or a one-time seed, performed only when the registry file does not exist, from the legacy `config.json` in the app config dir (every `workspaceProfiles[].path` and `lastWorkspacePath` that is an absolute, existing directory). A corrupt registry file loads empty and is not reseeded. On Windows and macOS the app data dir and the app config dir are the same folder, so the registry sits inside the unscoped allow-list there. It is protected by name instead: `is_grant_store_name` refuses any final path component that starts with `workspace-grants.json` (ASCII case-insensitive, so `.tmp`, a trailing dot and stream spellings too), in `check_unscoped_path_allowed` (on the spelled and the symlink-resolved path, before both allow-lists, so reads are refused as well) and in both `resolve_within_workspace` gates. The webview therefore has no command that reads or edits the registry on any OS. A user file with such a name cannot be used by the app. The capability file `capabilities/default.json` grants no `fs:` permission (the frontend imports no fs plugin API; file access goes through the commands in section 15), so the fs plugin, still registered, is inert. Resolved KG-013. Android is unaffected.

Android has no path gate natively. `capacitorBridgeImpl.ts` only derives URIs from a listing that begins at the granted tree, and refuses non-`/workspace` paths for listing. Native methods accept any URI string and rely on the OS grant. Treat this as an OS boundary, not an allow-list. See KG-003.

### 7.2 Tauri commands

All return `Result<T, String>` unless noted. `FsEntry` is `{ name, path, isDir, mtime? (ms), size? }`. JS argument names are camelCase.

| Command | Input | Output | Gate | Errors and notes |
| --- | --- | --- | --- | --- |
| `pick_workspace_folder` | none | `string\|null` | Native dialog | Async. Returns the canonical granted folder path, `null` when cancelled. Registers the folder in the grant registry. |
| `set_active_workspace_root` | `path: string\|null` | `()` | Sets the gate | Error when `path` is not a granted root (state and asset scope unchanged). `null` always clears. Poisoned mutex error. Asset scope errors ignored. |
| `list_dir` | `path, workspaceRoot` | `FsEntry[]` | `path` and `workspaceRoot` must both lie inside the active workspace or the app config dir (checked natively against `ActiveWorkspaceRoot`); canonical start with `workspaceRoot` | Dirs then files, case-folded name order, no dotfiles, no escaping symlinks. |
| `find_markdown_files` | `path` | `FsEntry[]` with size | Unscoped | Depth 40, `.md` case-insensitive. |
| `find_all_files` | `path` | `FsEntry[]` with size | Unscoped | Files only. |
| `find_all_entries` | `path` | `FsEntry[]` | Unscoped | Directories included. |
| `workspace_stats` | `path` | `WorkspaceStats` | Unscoped | `folderCount, noteCount, imageCount, averageLinesPerNote, oldestNoteDate?, newestNoteDate?` (seconds). |
| `read_text_file` | `path` | `string` | Unscoped | Rejects non-UTF-8. |
| `read_binary_file` | `path` | `number[]` | Unscoped | |
| `read_text_files_batch` | `paths[]` | `(string\|null)[]` | Unscoped per path | Not a Result; failures are null. |
| `write_text_file` | `path, contents` | `()` | Unscoped | Creates parents, atomic. |
| `write_binary_file` | `path, data: number[]` | `()` | Unscoped | Creates parents, atomic. |
| `create_dir` | `path` | `()` | Unscoped | `create_dir_all`. |
| `rename_path` | `from, to` | `()` | Unscoped, both | Replaces per OS `rename`. |
| `delete_path_permanent` | `path` | `()` | Unscoped | Recursive for directories. |
| `trash_path` | `workspaceRoot, path` | `()` | Scoped, root = active root | See 6.10. |
| `write_workspace_text_file` | `workspaceRoot, relativePath, contents` | `()` | Scoped, root = active root | Overwrite, atomic. |
| `write_workspace_binary_file` | `workspaceRoot, relativePath, data` | `()` | Scoped, root = active root | Overwrite, atomic. |
| `create_workspace_dir` | `workspaceRoot, relativePath` | `()` | Scoped, root = active root | |
| `rename_workspace_path` | `workspaceRoot, from, to` | `()` | Scoped, both, root = active root | Creates target parents. May replace. |
| `delete_workspace_path_permanent` | `workspaceRoot, relativePath` | `()` | Scoped, root = active root | |
| `create_workspace_text_file_new` | `workspaceRoot, relativePath, contents` | `()` | Scoped, coded, root = active root | `create_new`; removes partial on failure. |
| `create_workspace_binary_file_new` | `workspaceRoot, relativePath, data` | `()` | Scoped, coded, root = active root | As above. |
| `create_workspace_dir_new` | `workspaceRoot, relativePath` | `()` | Scoped, coded, root = active root | Target must not exist. |
| `rename_workspace_path_no_replace` | `workspaceRoot, from, to` | `()` | Scoped, coded, root = active root | OS-level no-replace. |
| `export_text_file_via_dialog` | `defaultFileName, contents` | `boolean` | User picks | `false` on cancel. HTML filter. |
| `import_markdown_vault` | `targetFolder` | `ImportReport\|null` | User picks source; target scoped | Native folder dialog supplies the source (never the webview). `null` on cancel. Emits `markdown-import-progress`. Desktop only; other platforms return an error. |
| `cancel_markdown_import` | none | `()` | none | Sets the cancel flag of the running import. |
| `take_pending_open_file` | none | `{path, content}\|null` | Consume once | Not a Result. |
| `take_pending_quick_capture` | none | `boolean` | Consume once | True once after a fresh launch with `--capture`. |
| `pick_and_read_external_markdown_file` | none | `{path, content}\|null` | User picks | `.md` filter. |
| `detect_platform` | `userAgent` | `Platform` | None | Pure. |

Events: `open-external-file` carrying `{path, content}`; `quick-capture-launch` (no payload), emitted when a running instance is relaunched with `--capture`.

**Coded mutation errors.** Native strings have the form `code: message`, where `code` is one of `invalid_name`, `outside_workspace`, `already_exists`, `permission_denied`, `io_failure`. `tauriBridge.ts` normalizes them to `WorkspaceMutationError`. Uncoded failures become `io_failure`.

### 7.3 Capacitor plugins

Registered in `MainActivity`: `WorkspaceMutationPlugin` (subclass of `FolderAccessPlugin`, exposed under the plugin name `FolderAccess`) and `PrintExportPlugin`. Rejections are `call.reject(message)`, with a coded prefix for no-replace mutations.

**`FolderAccess`**

| Method | Input | Output | Notes |
| --- | --- | --- | --- |
| `pickFolder` | none | `{uri\|null, name?}` | Takes a persistable read and write grant. Null on cancel. |
| `listDir` | `{uri}` | `{entries:[{name,uri,isDir,mtime?}]}` | Rejects non-directories. |
| `findMarkdownFiles` | `{uri}` | `{markdownFiles:[{relativePath,uri,mtime?,size}],folderCount,imageCount}` | One call for the whole walk, depth 40, dotfiles skipped. |
| `findAllFiles` | `{uri}` | `{files:[...]}` | |
| `findAllEntries` | `{uri}` | `{entries:[...]}` | |
| `readTextFile` | `{uri}` | `{content}` | Capped at 8 MiB. UTF-8. |
| `readTextFilesBatch` | `{uris}` | `{contents:(string\|null)[]}` | |
| `writeTextFile` | `{uri}` or `{parentUri,name}`, `contents` | `{uri}` | Creates if absent. |
| `writeBinaryFile` | as above, `base64Data` | `{uri}` | |
| `createDir` | `{parentUri,name}` | `{uri}` | |
| `renamePath` | `{uri,newName}` | `{uri}` | |
| `movePath` | `{uri,fromParentUri,toParentUri}` | `{uri}` | |
| `deletePath` | `{uri}` | none | |
| `readFileAsDataUrl` | `{uri}` | `{dataUrl}` | Capped at 8 MiB. Used as `fileSrc`. |
| `getPendingShareData` | none | `{data\|null,timestamp,remaining}` | Hands out one queued share. The event `shareReceived` reports a new one. |
| `hasPendingShareData` | none | `{hasData}` | |
| `updateFavoritesWidget` | `{entries:[{label,path}]}` | none | |
| `updateRecentNotesWidget` | `{entries:[{label,path,mtime?,size?}]}` | none | Native cap 10. |
| `consumeTrustedLaunch` | `{url}` | `{trusted}` | True once for a link that came through the non-exported entry. |
| `createTextFileNew` | `{parentUri,name,contents}` | `{uri}` | Coded. Rejects names with `/`, `.` or `..`. A provider-altered name is deleted and reported `already_exists`. |
| `createBinaryFileNew` | `{parentUri,name,base64Data}` | `{uri}` | Coded. |
| `createDirNew` | `{parentUri,name}` | `{uri}` | Coded. |
| `renamePathNoReplace` | `{uri,parentUri,newName}` | `{uri}` | Coded. |

**`PrintExport`**: `printHtml({html,title?})` rejects when printing is unavailable or the page fails; `exportHtml({html,defaultFileName?})` returns `{saved}`.

**Android manifest.** The manifest declares no `uses-permission` at all: no audio, camera or network access (FR-PRIV-001). `MainActivity` is `singleTask`, with intent filters for launcher, `VIEW` on scheme `leotheca`, `SEND` for `text/plain`, `text/uri-list`, `image/*`, and `SEND_MULTIPLE` for `image/*`. There are five non-exported widget receivers and two `RemoteViews` services; there is no `FileProvider`. A shared `EXTRA_STREAM` is staged only when it is another app's `content://` URI: `file://` URIs and URIs of the app's own authority (with or without a user id prefix) are dropped (`NativeBoundaryPolicy.isAcceptableShareUri`). The non-exported alias `TrustedLaunchActivity` is the entry of the new-note widget. `android:allowBackup` is `false`, cloud backup and device transfer exclude all app data, and `largeHeap` is `true`.

**Share limits (native).** 10 attachments, 25 MiB each, 100 MiB per share, 250 MiB queue, matching the JS constants.

### 7.4 Bridge dispatcher functions

`pickWorkspaceFolder`, `restoreWorkspaceAccess`, `listDir`, `findMarkdownFiles`, `findAllFiles`, `findAllEntries`, `readTextFile`, `readBinaryFile`, `readTextFilesBatch`, `writeTextFile`, `writeBinaryFile`, `createDir`, `renamePath`, `trashPath`, `deletePathPermanent`, the scoped and no-replace mutators, `writeActiveWorkspaceTextFile`, `writeActiveWorkspaceBinaryFile`, `getAppConfigFilePath`, `getAppVersion`, `fileSrc`, `getWorkspaceStats`, `setStatusBarAppearance`, `getPendingShareData`, `hasPendingShareData`, `updateFavoritesWidget`, `takePendingExternalFile`, `onExternalFileOpen`, `drainWorkspaceOperations`, `isNativePlatform`.

Every platform-only function MUST resolve cleanly on the other platform. Android's `onExternalFileOpen` returns a no-op disposer. Desktop's share and widget calls resolve to empty values.

Android walks are cached in memory for 30 seconds per root, and the path-to-URI cache is evicted by subtree on mutation.

### 7.5 Automation URLs

| URL | Parameters |
| --- | --- |
| `leotheca://read-current-note` | none |
| `leotheca://open-favorites` | none |
| `leotheca://open-note` | `path` (required, up to 4096) |
| `leotheca://new-note` | `content` |
| `leotheca://capture` | `text` or `content`, `title`, `url`, `mode`, `profile`, `open=true`; combined UTF-8 up to 32 KiB |
| `leotheca://insert-heading` | `path`, `heading`, `content` (required, up to 32 KiB), `position`, `exactLevel` |

A link from outside the app needs a confirmation for `read-current-note`, `new-note` and `insert-heading`; only the app's own new-note widget is exempt. The URL parser is not the security boundary. The native gate on the eventual read or write is. On Android, every file method accepts only URIs inside a folder that the user granted.

## 8. Functional requirements

### Workspaces and profiles (FR-WS)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-WS-001 | The app MUST treat a workspace as one user-selected folder and MUST NOT copy notes into any app-owned store. | Given a folder is picked, When it opens, Then every note read and write targets a path inside that folder. | `src/settings/store.test.ts` |
| FR-WS-002 | Without a usable workspace the app MUST show the welcome dialog with a folder-choice action. | Given no active profile, When the app starts, Then the dialog titled "Welcome to Leotheca" offers folder selection. | `src/settings/WelcomeDialog.test.tsx` |
| FR-WS-003 | If the active profile's folder cannot be opened, the app MUST offer retry and relink for that profile and MUST NOT delete the profile. | Given an active profile whose folder is unavailable, When the app starts, Then "Couldn't open" with Retry and Relink actions is shown. | `src/settings/WelcomeDialog.test.tsx` |
| FR-WS-004 | Global config MUST keep a catalog of opened workspaces, each with id, name, icon, path, optional token and lastOpenedAt, sorted by lastOpenedAt descending, then case-folded name, then id. | Given profiles with equal lastOpenedAt, When sorted, Then order falls back to name and then id. | `src/settings/workspaceProfiles.test.ts` |
| FR-WS-005 | Profile names MUST be trimmed, non-empty, single-line and at most 80 Unicode scalars; otherwise they are rejected. | Given a name with a newline or 81 scalars, When normalized, Then the result is null. | `src/settings/workspaceProfiles.test.ts` |
| FR-WS-006 | Two profiles MUST be treated as the same location when both have the same token, or, without tokens, the same path. | Given the Android synthetic root with two different tree-URI tokens, When compared, Then they are different profiles. | `src/settings/workspaceProfiles.test.ts` |
| FR-WS-007 | A workspace switch MUST run the stages save, access, settings, publish, global-config in order; a newer switch supersedes an older one. | Given a transition in flight, When a second starts, Then only the newest result is published. | `src/workspace/workspaceTransition.test.ts` |
| FR-WS-008 | If outgoing saves fail, the switch MUST stop before access changes and MUST keep the current workspace open. | Given a failing save during prepareOutgoing, When switching, Then the transition fails in phase save and the old workspace remains. | `src/settings/workspaceTransition.test.ts` |
| FR-WS-009 | A failed in-session transition MUST expose typed recovery actions by error kind: save_failed, permission_missing, workspace_missing, global_config_save_failed, unknown. | Given failure phase access, When classified, Then permission_missing or workspace_missing is returned by platform and only applicable actions are offered. | `src/workspace/workspaceTransitionRecovery.test.ts` |
| FR-WS-010 | Forgetting the active profile with unsaved work MUST require explicit confirmation. | Given unsaved work and the active profile, When forget is requested, Then WorkspaceForgetUnsavedWorkError or a confirmation path stops silent loss. | `src/settings/store.test.ts` |
| FR-WS-011 | The command palette MUST include Switch workspace, Add workspace and Manage workspace profiles, and the switcher MUST filter profiles by fuzzy name match; a token-backed profile's opaque path MUST NOT be searched. | Given a profile with a token and a query matching only its path, When searched, Then it does not match. | `src/settings/workspaceProfiles.test.ts` |
| FR-WS-013 | Desktop `set_active_workspace_root` MUST accept only a root that is in the native workspace grant registry (granted by `pick_workspace_folder` or seeded once from legacy profiles), and a refused root MUST leave the previous root and asset scope unchanged. | Given an ungranted, parent, missing or traversal path, When set_active_workspace_root is called, Then it errors and the granted root stays active. | `src-tauri/src/commands.rs`, `src-tauri/src/workspace_grants.rs`, `src/workspace/tauriBridgeImpl.test.ts` |
| FR-WS-012 | Desktop workspace access MUST clear the active root before validating a new one, so a failed restore never leaves the old root authorized for the new session. | Given restoreWorkspaceAccess is called, When it starts, Then set_active_workspace_root(null) precedes the new root. | `src/workspace/tauriBridge.test.ts` |

### File tree and file operations (FR-FS)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-FS-001 | The tree MUST list directories before files, skip dot-entries, and skip symlinks that escape the workspace. | Given a folder with a dotfile and a directory, When listed, Then the directory is first and the dotfile absent. | `src-tauri/src/commands.rs` |
| FR-FS-002 | Sort order MUST be one of name-asc, name-desc, modified-desc and MUST persist per workspace. | Given sort modified-desc, When entries are sorted, Then newest mtime is first. | `src/workspace/fileTreeStore.test.ts` |
| FR-FS-003 | Ctrl+N and the New note command MUST create a collision-free auto-named note in the selected directory, or the root if none, through the no-replace bridge and open it. | Given Untitled.md exists, When creating a quick note, Then Untitled 2.md is created. | `src/workspace/fileTreeStore.test.ts` |
| FR-FS-004 | Named creation MUST append .md when missing and MUST fail with an already-exists message rather than overwrite. | Given notes/a.md exists, When creating a, Then an error is raised and the file is unchanged. | `src/workspace/fileTreeStore.test.ts` |
| FR-FS-005 | With deleteBehavior project-trash, delete MUST move the entry to .trash/<same relative path> in the workspace, prefixing the name with a millisecond timestamp and a dash on collision. | Given .trash/a.md exists, When a.md is trashed, Then the target is .trash/<ms>-a.md. | `src-tauri/src/commands.rs` |
| FR-FS-006 | With deleteBehavior permanent, delete MUST call the workspace-scoped permanent delete. | Given setting permanent, When deleteEntry runs, Then deleteWorkspacePathPermanent is called and trashPath is not. | `src/workspace/fileTreeStore.test.ts` |
| FR-FS-007 | Files MUST be classified by extension into text, image, canvas, ink or pdf tabs; extension-less files are text unless a known directory basename. | Given a file named notes, When classified, Then it is text; given .canvas, Then canvas. | `src/workspace/types.test.ts` |
| FR-FS-008 | An older pending file open MUST NOT override a newer one or reopen a tab after a workspace switch. | Given two opens awaiting reads, When the older settles last, Then the newer stays active. | `src/workspace/fileOpenAuthority.test.ts` |
| FR-FS-009 | The file context menu MUST expose actions for the targeted entry. | Given a context menu, When opened on a file, Then its actions render as menu items. | `src/workspace/FileContextMenu.test.tsx` |
| FR-FS-010 | Native atomic overwrite MUST write a dot-prefixed temp file in the target directory and rename it over the target, removing the temp on rename failure. | Given an overwrite, When write_workspace_text_file succeeds, Then no .leotheca-tmp file remains. | `src-tauri/src/commands.rs` |
| FR-FS-011 | Directory walks MUST stop descending at depth 40 on every platform. | Given a deeper tree, When walked, Then walking terminates without error. | `src-tauri/src/commands.rs` |
| FR-FS-012 | A template picker MUST create a new note from a .md file in templatesFolder when templates are enabled. | Given a template, When selected, Then a new note with its content opens. | `src/workspace/TemplatePicker.test.tsx` |
| FR-FS-013 | Native atomic overwrite's temp-file name MUST be unique per call within a process, not just per millisecond and PID, so two writes to the same target started close together never share a temp file. | Given many threads atomically-writing the same target at once, When all complete, Then every call succeeds and the final content is exactly one caller's complete payload. | `src-tauri/src/commands.rs` |
| FR-FS-014 | When a quick-create command (Ctrl+N, the palette's New note, New canvas and New drawing, the `new-note` automation command) cannot create its file, it MUST tell the user with `Couldn't create the new <kind>: <reason>`; when the file was created but cannot be opened it MUST say `Created "<name>" but couldn't open it: <reason>`; neither MAY leave an unhandled promise rejection; a tree refresh that fails after the file was written MUST NOT be reported as a failed create. | Given the create call rejects with `disk full`, When Ctrl+N is pressed, Then an alert shows `Couldn't create the new note: disk full` and no rejection is unhandled; Given the file was written but listing the folder afterwards fails, Then `createNoteQuick` still resolves with the new file. | `src/app/quickCreate.test.ts`, `src/app/App.test.tsx`, `src/workspace/fileTreeStore.test.ts` |

### Editor and saving (FR-EDIT)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-EDIT-001 | Edits MUST autosave after a 400 ms debounce keyed by session and path, and each write MUST carry the latest revision. | Given rapid edits, When 400 ms pass, Then one write with the newest content occurs. | `src/workspace/saveCoordinator.test.ts` |
| FR-EDIT-002 | Ctrl+S MUST flush pending autosave for the active tab immediately. | Given a pending edit, When flush is called, Then the write happens before the debounce elapses. | `src/workspace/saveCoordinator.test.ts` |
| FR-EDIT-003 | A failed save MUST keep the tab dirty, record saveError and allow retry; it MUST NOT report saved. | Given a rejected write, When it settles, Then lastError is set and the revision is not marked saved. | `src/workspace/saveCoordinator.test.ts` |
| FR-EDIT-004 | Once a session is being left, new edits for it MUST be rejected, timers cancelled, and in-flight native writes drained before access changes. | Given prepareForTransition, When an edit arrives, Then it is not written to the next session. | `src/workspace/saveCoordinator.test.ts` |
| FR-EDIT-005 | A note write MUST go through the active-workspace writer and MUST reject when no workspace is active or the path equals or escapes the root. | Given a path outside the root, When writeActiveWorkspaceTextFile runs, Then it rejects without a native call. | `src/workspace/tauriBridge.test.ts` |
| FR-EDIT-006 | Live preview MUST hide Markdown markers on lines outside the selection and reveal raw text on selected lines. | Given a heading line without selection, When decorated, Then # is hidden; with selection on the line, Then it shows. | `src/editor/livePreview.test.ts` |
| FR-EDIT-007 | Typing / at column start MUST offer slash commands: table, task, heading, h1, h2, h3, quote, code, link, image, hr, wiki, callout, bold, italic. | Given /ta, When completing, Then table and task are offered. | `src/editor/slashCommands.test.ts` |
| FR-EDIT-008 | With snippets enabled, ;trigger then Tab MUST expand a snippet; lines without a tab separator, invalid triggers and duplicates MUST be ignored. | Given "todo\t- [ ] ", When parsed, Then trigger todo maps to "- [ ] ". | `src/editor/snippets.test.ts` |
| FR-EDIT-009 | Pasting or dropping an image with pasteImagesEnabled MUST save a file to attachmentsFolder, or next to the note if empty, and insert a relative Markdown image link. | Given a pasted PNG and empty folder setting, When handled, Then the file is beside the note. | `src/editor/attachments.test.ts` |
| FR-EDIT-010 | Attachment names MUST replace the characters \ / : * ? " < > \| with - and MUST carry a random suffix. The suffix, not the writer, prevents collisions: the write itself uses the overwrite command. | Given a name with a colon, When named, Then the character becomes - and a suffix is present. | `src/editor/attachments.test.ts` |
| FR-EDIT-011 | ==text== MUST render as a highlight; an initial 🔴 🟠 🟢 🔵 🟣 MUST select red, orange, green, blue or purple and be removed from rendered text. | Given ==🔵note==, When rendered, Then the mark has the blue class and text note. | `src/markdown/highlight.test.ts` |
| FR-EDIT-012 | The frontmatter panel MUST edit scalar properties in place, preserving unrelated lines and comments, when frontmatterPropertiesEnabled is true. | Given a key with an inline comment, When updated, Then the comment stays. | `src/editor/frontmatterEdits.test.ts` |
| FR-EDIT-013 | Table commands MUST add or delete a row or column for the table under the cursor, including a cursor at a cell's trailing edge. | Given the cursor at sourceTo of a cell, When add-row-below runs, Then a row is added. | `src/markdown/tableCommands.test.ts` |
| FR-EDIT-014 | External content changes MUST be synced into CodeMirror as the minimal single replacement. | Given old and new text, When diffed, Then only the changed span is replaced. | `src/editor/textDiff.test.ts` |
| FR-EDIT-015 | Lines with RTL first-strong characters MUST be displayed right-to-left in editor and preview. | Given an Arabic line, When detected, Then direction is rtl. | `src/editor/textDirection.test.ts` |
| FR-EDIT-016 | View mode MUST be source, split or preview, per editor group; defaultViewMode applies when a workspace opens. | Given an invalid defaultViewMode, When decoded, Then the default source is used. Application on workspace open has no confirmed test. | `src/settings/workspaceSettings.test.ts` |
| FR-EDIT-017 | Font size MUST step by 1 between 12 and 24 and UI zoom by 10 between 50 and 200. | Given size 24, When increased, Then it stays 24. | `src/app/fontSizeControls.test.ts` |

### Markdown preview (FR-VIEW)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-VIEW-001 | Preview HTML MUST pass DOMPurify with only data-mermaid-source added to the allowed attributes. | Given a <script> in a note, When rendered, Then no script element exists. | `src/editor/MarkdownPreview.test.tsx` |
| FR-VIEW-002 | Relative image targets MUST resolve against the note's folder and MUST only be loaded when inside the workspace. | Given ![](../../etc/x.png) escaping the root, When rendered, Then no native read is issued. | `src/editor/MarkdownPreview.test.tsx` |
| FR-VIEW-003 | Remote images MUST NOT load; CSP is the enforcement. | Given an https image, When CSP is evaluated, Then img-src has no remote origin. | `src/offline.test.ts` |
| FR-VIEW-004 | With mathRenderingEnabled, $inline$ and $$block$$ MUST render through KaTeX. | Given $x^2$, When rendered, Then KaTeX markup appears. | `src/editor/MarkdownPreview.test.tsx` |
| FR-VIEW-005 | With mermaid enabled, mermaid fences MUST render as sanitized SVG, falling back to an error notice with the reason and the diagram source as a code block if rendering fails. | Given hostile SVG output, When sanitized, Then script and event attributes are removed; given a syntax error, When rendered, Then the notice and the escaped source appear and nothing throws. | `src/markdown/mermaidSanitize.test.ts`, `src/markdown/mermaid.test.ts` |
| FR-VIEW-010 | Mermaid diagrams MUST be drawn in the app's current theme (data-theme, else the OS preference) and redrawn when it changes, scale to the note width, and offer zoom in/out/reset, Ctrl/Cmd+wheel zoom, drag to pan and a full-screen view without leaving the device. | Given a dark app, When a diagram renders, Then Mermaid's dark theme is used; when Zoom in is pressed, Then the canvas scales by 1.25. | `src/markdown/mermaid.test.ts`, `src/markdown/mermaidFigure.test.ts`, `src/styles/mermaid.test.ts` |
| FR-VIEW-006 | Embeds ![[Note]] MUST expand at most 3 levels deep, 25 instances and 1 MiB per render. | Given an embed cycle, When rendered, Then expansion stops at the cap without hanging. | `src/editor/MarkdownPreview.test.tsx` |
| FR-VIEW-007 | Footnotes MUST render with reference and back-reference anchors. | Given [^a] with a definition, When rendered, Then fnref and fn anchors exist. | `src/editor/MarkdownPreview.test.tsx` |
| FR-VIEW-008 | Stale async render results MUST NOT overwrite a newer note's preview. | Given two renders, When the older finishes last, Then the newer output stays. | `src/editor/MarkdownPreview.concurrency.test.tsx` |
| FR-VIEW-009 | Search-query highlight MUST wrap only text, never tags or character references. | Given a query amp, When highlighted, Then &amp; stays intact. | `src/editor/MarkdownPreview.test.tsx` |

### Wikilinks, headings and blocks (FR-LINK)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-LINK-001 | Wikilink parsing MUST support [[Note]], [[Note\|Label]], [[Note#Heading]], [[Note#^block]], [[#Heading]], ![[embed]] and backslash escapes of \ # \| [ ]. | Given [[A\\|B#H\|L]], When parsed, Then noteTarget is A\|B, heading H, label L. | `src/linking/wikiSyntax.test.ts` |
| FR-LINK-002 | An empty block or heading fragment MUST produce parseStatus malformed and resolution status malformed. | Given [[A#^]], When parsed, Then status is malformed. | `src/linking/wikiSyntax.test.ts` |
| FR-LINK-003 | Serialization MUST round-trip through parsing. | Given a target with reserved characters, When serialized and reparsed, Then values match. | `src/linking/wikiSyntax.test.ts` |
| FR-LINK-004 | If the fragment-aware target is missing, the resolver MUST try the whole legacy text as a note name for backwards compatibility. | Given a note literally named A#B, When [[A#B]] resolves, Then legacyFallback is true. | `src/linking/wikiResolver.test.ts` |
| FR-LINK-005 | Heading resolution MUST report resolved, missing-fragment or ambiguous-fragment. | Given two equal headings, When matched, Then ambiguous-fragment with candidates is returned. | `src/linking/wikiResolver.test.ts` |
| FR-LINK-006 | Block ids MUST match [A-Za-z0-9][A-Za-z0-9-]{0,63}, be matched case-insensitively, and may be trailing or standalone. | Given text ^Abc, When [[N#^abc]] resolves, Then the block is found. | `src/markdown/blocks.test.ts` |
| FR-LINK-007 | Copy block link MUST reuse an existing unique id at the cursor or generate one not already present. | Given a block with ^x, When copying, Then the link uses x and no text is inserted. | `src/editor/blockLinkActions.test.ts` |
| FR-LINK-008 | The heading scanner MUST recognize ATX and setext headings at top level, skip fenced code and HTML comments, and not scan inside blockquotes or list items. | Given # in a fence, When scanned, Then there is no heading. | `src/markdown/headings.test.ts` |
| FR-LINK-009 | The link index MUST compute backlinks, note names, aliases, tags and tasks, and reuse a cached note only when both mtime and size match. | Given unchanged mtime with changed size, When rebuilt, Then the note is re-read. | `src/linking/store.test.ts` |
| FR-LINK-010 | The index MUST cap read concurrency at 24 on desktop and 8 on Android. | Given many notes on Android, When indexing, Then at most 8 reads are in flight. | `src/linking/store.test.ts` |
| FR-LINK-011 | With frontmatterAliasesEnabled, the aliases frontmatter list MUST resolve as note names. | Given aliases: [x], When [[x]] resolves, Then the note is found. | `src/linking/frontmatter.test.ts` |
| FR-LINK-012 | The backlinks panel MUST list notes linking to the current note. | Given a backlink, When rendered, Then its source is listed. | `src/linking/BacklinksPanel.test.tsx` |
| FR-LINK-013 | With headingLinksEnabled off, [[...]] MUST use the plain whole-text wikilink path rather than fragment resolution. | Given the setting off, When a note with [[A#B]] renders, Then fragment resolution is not applied. | `src/editor/MarkdownPreview.test.tsx` |

### Search (FR-SEARCH)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-SEARCH-001 | The query language MUST support bare terms, tag:, path:, leading - negation, quoted phrases, and whitespace-delimited uppercase OR between AND groups. | Given foo -"bar baz" OR tag:x, When parsed, Then two groups result. | `src/workspace/searchQuery.test.ts` |
| FR-SEARCH-002 | A blank query MUST clear search, not match all. | Given whitespace only, When runSearch is called, Then results are null. | `src/workspace/fileTreeStore.test.ts` |
| FR-SEARCH-003 | Negated text terms MUST be evaluated against real content. | Given -word and a note whose body has word, When searched, Then that note is excluded. | `src/workspace/fileTreeStore.test.ts` |
| FR-SEARCH-004 | Files over 50 MiB, images and non-text files MUST NOT be read for content; content batches MUST NOT exceed 8 MiB except a single smaller-than-cap file. | Given a 60 MiB file, When searched by content, Then it is never read. | `src/workspace/fileTreeStore.test.ts` |
| FR-SEARCH-005 | An older search MUST NOT publish after a newer search or workspace switch. | Given two searches, When the older resolves last, Then the newer results remain. | `src/workspace/searchOwnership.test.ts` |
| FR-SEARCH-006 | Search sort MUST be relevance, name or modified and persist per workspace. | Given mode name, When results publish, Then they are name-sorted. | `src/workspace/fileTreeStore.test.ts` |
| FR-SEARCH-007 | Search results MUST be ordered by the score from scoreSearchResult plus relevanceBonus in relevance mode. The bonus MUST rank an exact name above a name prefix above a word start above a mid-word hit, MUST add a capped bonus for a content hit at a word start and for repeated content hits, and MUST keep a content-only hit below a name hit. Equal scores MUST be ordered by newer first, then name, then path, independent of read completion order. | Given a name match and a body match, When scored, Then the name match ranks higher. Given `milk.md`, `milk shake.md`, `apple milk.md` and `buttermilk.md`, When searching `milk`, Then they appear in that order. | `src/workspace/searchQuery.test.ts` |
| FR-SEARCH-008 | A search of one plain term of at least 3 characters without spaces, operators or negation MUST list, after every substring hit, up to 20 notes whose name (without extension) contains the term as a dense subsequence (score at least twice the term length minus one), ordered by that score, then name, then path. Note content MUST NOT be matched this way. | Given the term `mlk` and a note `milk list.md`, When nothing else matches, Then that note is listed. Given `mlk` and a note `my little keepsake.md`, Then it is not listed. | `src/workspace/searchQuery.test.ts`, `src/workspace/fileTreeStore.test.ts` |
| FR-SEARCH-009 | A search of one plain term of at least 4 letters, digits or underscores, without quotes, operators or negation, MUST list, after every substring hit and every FR-SEARCH-008 hit, up to 20 notes that are not otherwise listed and contain a word one edit away from the term (one inserted, deleted or substituted character, or two adjacent characters swapped): first notes whose name (without extension) has such a word, then notes whose content has one, each group ordered by name, then path. | Given the term `milk` and a note `mlik notes.md`, When nothing else matches, Then that note is listed after substring hits. Given a note body `the mulk was cold`, Then it is listed after the name hits. Given `"milk"`, `milk OR tea` or `tag:milk`, Then no typo hit is listed. Given 20000 notes, Then the search finishes within 3 seconds. | `src/workspace/searchQuery.test.ts`, `src/workspace/fileTreeStore.test.ts` |

### Tags (FR-TAG)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-TAG-001 | Tags MUST come from the frontmatter tags list and from inline #tag, excluding fenced code, inline code and mid-word or URL-fragment #. | Given `#x` and foo#bar, When extracted, Then there are no tags. | `src/tags/tags.test.ts` |
| FR-TAG-002 | Tag paths with / MUST form a hierarchical tree. | Given a/b, When built, Then a has child b. | `src/tags/tags.test.ts` |
| FR-TAG-003 | With tagsEnabled off, the Tags panel and palette command MUST NOT be offered. | Given tagsEnabled false, When the panel gate is evaluated, Then no Tags destination shows. | `src/app/layout/ActivityRail.test.tsx` |

### Task hub (FR-TASK)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-TASK-001 | Tasks MUST be GFM list items with [ ], [x] or [X], skipping fences and HTML comments. | Given - [ ] a in a fence, When scanned, Then there is no task. | `src/markdown/tasks.test.ts` |
| FR-TASK-002 | The hub MUST default to status open, no filters, no grouping, sort by note. | Given defaults, When queried, Then only open tasks are returned. | `src/tasks/taskQuery.test.ts` |
| FR-TASK-003 | Toggling MUST re-match the task against current content, and report stale without writing if it no longer matches. | Given changed content, When toggled, Then status stale and no write occurs. | `src/tasks/taskMutation.test.ts` |
| FR-TASK-004 | Toggling an open note MUST go through the save coordinator; a closed note through a per-path serialized write. | Given an open tab, When toggled, Then save.change and flush are called. | `src/tasks/taskMutation.test.ts` |

### Outline and breadcrumbs (FR-OUTLINE)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-OUTLINE-001 | The outline MUST list the note's headings and clicking MUST reveal that source range, including repeat clicks on the same row. | Given a row clicked twice, When requested, Then requestId increments. | `src/outline/OutlinePanel.test.tsx` |
| FR-OUTLINE-002 | The filter input MUST appear only above 20 headings and announcements MUST debounce at 300 ms. | Given 21 headings, When rendered, Then a filter shows. | `src/outline/OutlinePanel.test.tsx` |
| FR-OUTLINE-003 | Above 500 headings the list MUST virtualize with 28 px rows and 8 overscan rows. | Given 501 headings, When windowed, Then only visible and overscan rows render. | `src/outline/outlineVirtualization.test.ts` |
| FR-OUTLINE-004 | In split view, breadcrumbs MUST follow the pane last acted in and reset on note change. | Given a note-changed event, When transitioned, Then authority resets. | `src/outline/splitAuthority.test.ts` |
| FR-OUTLINE-005 | Heading link actions MUST copy and insert links to a heading. | Given a heading, When the action runs, Then link text is produced. | `src/outline/HeadingLinkActions.test.tsx` |

### Bookmarks (FR-BOOK)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-BOOK-001 | Bookmarks MUST be file or search entries stored as a JSON array in .leotheca/bookmarks.json. | Given a file bookmark, When saved, Then the array holds kind, id, label and path. | `src/bookmarks/store.test.ts` |
| FR-BOOK-002 | Invalid entries MUST be dropped in memory and the file flagged corrupt. | Given one bad entry, When decoded, Then valid ones remain and corrupt is true. | `src/bookmarks/store.test.ts` |
| FR-BOOK-003 | A superseded load MUST NOT publish after a workspace switch. | Given two loads, When the older finishes last, Then newer data stays. | `src/bookmarks/store.test.ts` |
| FR-BOOK-004 | A bookmarks file that exists but cannot be read, or is not a JSON array, MUST be left on disk by every add and remove and flagged to the user, who can rewrite it explicitly; a missing file MUST be a first use, and a write MUST NOT run while the list is not the file's content (before the file was read, during a reload, after a workspace reset). | Given a read that fails with `Permission denied (os error 13)`, When a bookmark is added, Then nothing is written and the panel offers **Rewrite bookmarks file**; given a saved list that was never loaded, When a bookmark is added, Then the file keeps its bookmarks and gains the new one. | `src/bookmarks/store.test.ts`, `src/bookmarks/BookmarksPanel.test.tsx` |

### Smart collections (FR-COLL)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-COLL-001 | Collections MUST default to off and be stored in .leotheca/collections.json at version 1. | Given defaults, When settings are read, Then collectionsEnabled is false. | `src/settings/workspaceSettings.test.ts` |
| FR-COLL-002 | Queries MUST support and/or groups nested up to 3 levels and 100 total clauses. | Given depth 4, When decoded, Then the collection is rejected as corrupt. | `src/collections/collectionDecode.test.ts` |
| FR-COLL-003 | A clause missing a required value MUST be invalid unless its operator is exists, does-not-exist, is-true, is-false, is-empty or is-not-empty. | Given is without a value, When decoded, Then it is rejected. | `src/collections/collectionDecode.test.ts` |
| FR-COLL-004 | Unrecognized version MUST be flagged corrupt and unknown fields preserved. | Given version 2, When decoded, Then corrupt is true. | `src/collections/collectionDecode.test.ts` |
| FR-COLL-005 | Evaluation MUST use the metadata index and MUST NOT read note bodies while rendering a view. | Given a NoteRecord set, When evaluated, Then results depend only on records. | `src/collections/collectionQuery.test.ts` |
| FR-COLL-006 | Quoted scalars MUST stay strings; unquoted true/false, numbers, dates and datetimes MUST infer types. | Given "0012" quoted, When inferred, Then string. | `src/collections/collectionTypesInference.test.ts` |
| FR-COLL-007 | Views MUST include list, table, card and kanban; kanban is read-only for data and requires groupBy. | Given mode kanban, When decoded, Then groupBy is required. | `src/collections/collectionDecode.test.ts` |
| FR-COLL-008 | Group columns MAY be manually ordered with groupOrder; unlisted columns follow derived order. | Given groupOrder, When ordered, Then listed columns come first. | `src/collections/groupOrder.test.ts` |
| FR-COLL-009 | Filter rows MUST support all-views and this-view scopes. | Given a this-view row, When moved, Then it transfers to the root query. | `src/collections/filterRows.test.ts` |

### Quick capture (FR-CAP)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-CAP-001 | Ctrl/Cmd+Shift+C and the palette MUST open the capture sheet; Ctrl/Cmd+Enter MUST submit. | Given an open sheet, When Ctrl+Enter is pressed, Then submission runs. No test exercises either key binding. | NONE |
| FR-CAP-002 | Capture MUST support modes append, new and date. | Given an invalid mode, When validated, Then it is rejected. | `src/capture/captureDestinations.test.ts` |
| FR-CAP-003 | Append MUST preserve the existing line-ending style with one blank line separating content. | Given a CRLF inbox note, When appended, Then the separator is CRLF CRLF. | `src/capture/captureCommit.test.ts` |
| FR-CAP-004 | Captures MUST NOT target paths under .leotheca/. | Given .leotheca/x.md, When committed, Then it rejects. captureCommit.test.ts has no such case. | NONE |
| FR-CAP-005 | Date patterns MUST resolve {{date:YYYY-MM-DD}}, {{date:YYYY-MM}} and {{date:YYYY}}. | Given a date, When resolved, Then the tokens are replaced. | `src/capture/captureDestinations.test.ts` |
| FR-CAP-006 | Captures that cannot commit MUST queue with limits: 50 entries, 2.5 million characters of text in total, 512 Ki characters per capture, 10 attachments per capture, 25 MiB per attachment, 100 MiB per capture, 250 MiB in total. | Given a 51st capture, When added, Then it is refused. | `src/capture/pendingCaptures.test.ts` |
| FR-CAP-007 | The queue MUST persist in localStorage under leotheca-pending-captures and recover from corrupt data without throwing. | Given invalid JSON, When initialized, Then the queue is empty and the app continues. Traced by reading only; entries inside a valid array are not validated (KG-010). | NONE |
| FR-CAP-008 | Android share intents MUST be drained into the pending queue. | Given pending share data, When processed, Then a capture with source android-share is added. | `src/capture/androidShareBridge.test.ts` |
| FR-CAP-009 | The pending panel MUST let the user see, retry and remove queued captures. | Given a queued capture, When rendered, Then it is listed with actions. | `src/capture/PendingCapturesPanel.test.tsx` |
| FR-CAP-010 | When Templates is enabled and the templates folder has Markdown files, the capture sheet MUST offer a Template select defaulting to None; None MUST produce the plain capture format. A chosen template MUST be read from the templates folder at submit time and rendered by single-pass substitution of {{content}}, {{title}}, {{url}}, {{date}} and {{time}} (values never re-scanned); the body is appended when {{content}} is absent and an unused source URL becomes a Source line; no built-in header is added. | Given a template `## {{date}}\n\n{{content}}`, When captured to an inbox, Then the note ends with that rendered block and no timestamp header. | `src/capture/captureTemplate.test.ts` |
| FR-CAP-011 | A template that cannot be read, exceeds 64 KiB or lies outside the templates folder MUST abort the capture with a visible error, write nothing and keep the typed text. | Given a deleted template, When Capture is pressed, Then an alert names the failure, no write occurs and the sheet stays open. | `src/app/CaptureSheet.test.tsx` |
| FR-CAP-012 | A `leotheca://capture` link that arrives before settings finish loading MUST wait for them and then open the capture sheet; it MUST queue a pending capture only when no workspace exists after settings loaded. | Given a link during loading, When the workspace is restored, Then the sheet opens and the queue is empty. | `src/app/App.test.tsx` |
| FR-CAP-013 | `leotheca --capture` MUST open the capture sheet once the workspace is restored, on a fresh process (buffered, taken once) and on a running instance (single-instance event, window raised); only the exact flag counts; with no workspace it MUST do nothing; it MUST NOT write anything. | Given the flag and a workspace, When launched, Then the sheet is open and nothing is written. | `src/app/App.test.tsx`, `src-tauri/src/quick_capture_launch.rs` (cargo test) |
| FR-CAP-014 | Android MUST offer a static launcher shortcut that fires `leotheca://capture` inside this app, using the same URL constant as the widget, with no permission added. UNVERIFIED on a device: only the resources and the pure URL class are tested. | Given the shortcut resource, When unit-tested, Then it targets the app and the capture URL. | `android/app/src/test/java/com/getcapacitor/myapp/WidgetResourcesUnitTest.java`, `android/app/src/test/java/com/leonardschwier/leotheca/QuickCaptureLaunchTest.java` |

### Automation URLs (FR-AUTO)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-AUTO-001 | leotheca:// hosts read-current-note, open-favorites, open-note, new-note, capture and insert-heading MUST parse to typed commands; anything else MUST return null without throwing. | Given leotheca://unknown, When parsed, Then null. | `src/app/automationCommands.test.ts` |
| FR-AUTO-002 | open-note MUST require path and reject paths over 4096 characters. | Given a 4097 char path, When parsed, Then null. | `src/app/automationCommands.test.ts` |
| FR-AUTO-003 | capture MUST accept text or content, title, url, mode, profile, open and reject combined text+title+url over 32 KiB of UTF-8. | Given multi-byte text over 32 KiB bytes, When parsed, Then null. | `src/app/automationCommands.test.ts` |
| FR-AUTO-004 | insert-heading MUST require path, heading, content; position MUST be prepend or append (default append); exactLevel MUST be an integer 1 to 6; content MUST be at most 32 KiB. | Given exactLevel 7, When parsed, Then null. | `src/app/automationCommands.test.ts` |
| FR-AUTO-005 | Heading insert MUST match heading text case-insensitively, the first match winning. | Given content and a heading, When inserted with append, Then it lands before the next heading. | `src/headingInsert.test.ts` |
| FR-AUTO-006 | Heading insert writes MUST use the workspace-contained bridge. | Given a path outside the workspace, When committed, Then an error results. | `src/capture/headingInsertCommit.test.ts` |

### Rename and refactor (FR-REN)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-REN-001 | Renaming a note MUST plan structured wikilink and Markdown link rewrites without touching files, and show a preview. | Given a backlink, When planned, Then an edit is listed and no file changes. | `src/refactor/renamePlan.test.ts` |
| FR-REN-008 | Renaming an image or another file MUST rewrite the Markdown links to it with the same preview. Names match exactly; bare wikilinks to files are not changed. | Given a linked image, When renamed, Then the links name the new file. | `src/refactor/renameLinks.test.ts` |
| FR-REN-002 | Edits that cannot be safely rewritten MUST be reported as blocked. | Given an ambiguous reference, When planned, Then it is in the blocked list. | `src/refactor/renamePlan.test.ts` |
| FR-REN-003 | One mutation lock per workspace MUST prevent concurrent rename operations. | Given the lock held, When acquired again, Then false. | `src/refactor/renameExecutor.test.ts` |
| FR-REN-004 | On partial failure the executor MUST roll back using its in-memory journal. | Given a failing file rename, When executed, Then wikilink edits are restored. | `src/refactor/renameExecutor.test.ts` |
| FR-REN-005 | Metadata migration MUST update known path-bearing app metadata and preserve unknown fields. | Given a bookmark for the old path, When migrated, Then it points to the new path. | `src/refactor/renameLinks.test.ts` |
| FR-REN-006 | Folder rename planning MUST map every contained file and enforce limits of 100 file moves and 1000 edits by default. | No dedicated test file exists for folderOperations.ts. | NONE |
| FR-REN-007 | Create and rename-no-replace MUST surface already_exists as a typed error. | Given a colliding target, When renaming, Then the error code is already_exists. | `src-tauri/src/workspace_mutations.rs` |

### Diagnostics and health (FR-DIAG)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-DIAG-001 | Every structured wikilink MUST be classified resolved, broken, missing-heading or ambiguous-heading. | Given a missing note, When classified, Then broken. | `src/diagnostics/diagnostics.test.ts` |
| FR-DIAG-002 | The health audit MUST report orphaned and empty notes, stripped of frontmatter. | Given a frontmatter-only note, When audited, Then it is empty. | `src/diagnostics/healthAudit.test.ts` |
| FR-DIAG-003 | The panel MUST present findings with loading and empty states. | Given no findings, When rendered, Then an empty state shows. | `src/diagnostics/DiagnosticsPanel.test.tsx` |

### Graph (FR-GRAPH)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-GRAPH-001 | The graph layout MUST use exact all-pairs repulsion for small graphs and a deterministic budget for large ones: 500000 interactions, 24 sampled neighbors and 20000 attraction edges per iteration. | Given a huge graph, When budgeted, Then interactions stay within the limit. | `src/graph/layoutBudget.test.ts` |
| FR-GRAPH-002 | Only the newest layout generation MAY publish. | Given two requests, When the older finishes later, Then it is dropped. | `src/graph/layoutCoordinator.test.ts` |
| FR-GRAPH-003 | Graph color groups MUST be stored as id, query and 6-digit hex color; invalid entries are dropped and the file flagged corrupt. | Given color red, When decoded, Then the entry is dropped. | `src/settings/workspaceSettings.test.ts` |
| FR-GRAPH-004 | Pan and zoom MUST clamp scale to 0.15 to 4. | Given a large zoom, When computed, Then scale is clamped. | `src/graph/transform.test.ts` |
| FR-GRAPH-005 | A note timeline data model exists but MUST NOT be presented as a shipped view until rendered accessibly. | Given note dates, When built, Then ordering is deterministic. | `src/graph/noteTimeline.test.ts` |

### Canvas (FR-CANVAS)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-CANVAS-001 | .canvas files MUST be JSON with nodes and edges; invalid but object-shaped nodes and edges MUST be retained across saves. | Given an unknown node, When decoded and serialized, Then it survives. | `src/canvas/canvasDocument.test.ts` |
| FR-CANVAS-002 | Unparseable canvas files MUST return null and MUST NOT be overwritten automatically. | Given bad JSON, When decoded, Then null and the UI shows an error state. | `src/canvas/canvasDocument.test.ts` |
| FR-CANVAS-003 | With canvasEnabled off, canvas creation MUST NOT be offered. | Given canvasEnabled false, When commands build, Then New canvas is absent. Only the default value is tested. | NONE |

### Ink drawing (FR-INK)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-INK-001 | .ink files MUST persist version 1 JSON with strokes and viewport, retaining unknown strokes and extra fields. | Given an unknown stroke, When round-tripped, Then it remains. | `src/ink/inkDocument.test.ts` |
| FR-INK-002 | Pointer samples MUST normalize pressure 0..1 and tilt -90..90. | Given out-of-range values, When normalized, Then they are clamped. | `src/ink/strokeProcessing.test.ts` |
| FR-INK-003 | The eraser MUST split strokes into surviving runs; undo and redo MUST restore prior states. | Given an erase through the middle, When erased, Then two strokes remain. | `src/ink/inkEditing.test.ts` |
| FR-INK-004 | The toolbar MUST offer pen, highlighter, eraser, color, width, undo and redo with labels. | Given the view, When rendered, Then labelled controls exist. | `src/ink/InkView.test.tsx` |

### PDF viewer and annotation (FR-PDF)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-PDF-001 | PDFs MUST open with page navigation, zoom 0.25 to 4 and text search. | Given a PDF, When zoom is applied, Then scale is clamped. | `src/pdf/PdfViewer.test.tsx` |
| FR-PDF-002 | Highlight, underline and strikeout annotations MUST be stored as standard PDF QuadPoints markup inside the PDF. | Given a selection, When saved and re-read, Then the markup round-trips. | `src/pdf/pdfAnnotations.test.ts` |
| FR-PDF-003 | Ink, sticky note and shape annotations MUST round-trip through the PDF bytes. | Given a saved sticky note, When re-read, Then it is returned. | `src/pdf/pdfAnnotations.test.ts` |
| FR-PDF-004 | PDF saves MUST use the active-workspace binary overwrite. | Given an annotated PDF, When saved, Then writeActiveWorkspaceBinaryFile receives its bytes. Rejection of an out-of-root path is traced by reading only. | `src/pdf/PdfViewer.test.tsx` |

### Tabs and split groups (FR-TAB)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-TAB-001 | One open document record MUST exist per path, and a path MUST appear in at most one group. | Given a path in both groups in persisted layout, When validated, Then it is invalid. | `src/settings/workspaceSettings.test.ts` |
| FR-TAB-002 | Pinned tabs MUST be kept by Close all unpinned; Close-all and pin commands MUST act per group. | Given a pinned tab, When closing all unpinned, Then it stays. | `src/workspace/store.test.ts` |
| FR-TAB-003 | Split ratio MUST stay within 0.30 to 0.70. | Given ratio 0.9, When persisted layout is validated, Then it is rejected. | `src/settings/workspaceSettings.test.ts` |
| FR-TAB-004 | At compact width one group MUST be visible at a time with a switcher. | Given compact width, When split is on, Then one group shows. | `src/workspace/documentGroups.test.ts` |
| FR-TAB-005 | Legacy lastOpenPaths and lastActivePath MUST migrate into a one-group editorLayout at version 2. | Given a legacy file, When decoded, Then version is 2 and tabs match. | `src/settings/workspaceSettings.test.ts` |
| FR-TAB-006 | Renaming an open file MUST retarget its tab. | Given an open tab, When renamed, Then the tab has the new path. | `src/workspace/store.test.ts` |
| FR-TAB-007 | The secondary pane MUST render its own document. | Given a secondary document, When rendered, Then its content shows. | `src/editorGroups/SecondaryEditorPane.test.tsx` |

### Settings persistence (FR-SET)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-SET-001 | Workspace settings MUST be written to .leotheca/settings.json with 2-space JSON through the workspace-scoped writer. | Given an update, When saved, Then writeWorkspaceTextFile receives that path. | `src/settings/workspaceSettings.test.ts` |
| FR-SET-002 | A missing settings file MUST mean defaults without corruption; an unreadable or invalid file MUST set corrupt. | Given invalid JSON, When decoded, Then defaults with corrupt true. | `src/settings/workspaceSettings.test.ts` |
| FR-SET-003 | A corrupt settings file MUST NOT be rewritten implicitly; only the Rewrite action may replace it. | Given a corrupt file, When a toggle changes, Then the file on disk is unchanged until Rewrite settings file. | `src/settings/store.test.ts` |
| FR-SET-004 | Unknown fields MUST be preserved on read and write; a future version number MUST be flagged corrupt. | Given version 3, When decoded, Then corrupt true and extra keys kept. | `src/settings/workspaceSettings.test.ts` |
| FR-SET-005 | Folder settings MUST reject absolute paths and .. segments. | Given ../x, When decoded, Then default and corrupt true. | `src/settings/workspaceSettings.test.ts` |
| FR-SET-006 | Global config MUST migrate v1 lastWorkspacePath into one v2 profile, keeping the token. | Given a v1 file, When decoded, Then one profile is active. | `src/settings/globalConfig.test.ts` |
| FR-SET-007 | A corrupt global config MUST NOT be rewritten implicitly; Rewrite app configuration MUST be the explicit action. | Given a corrupt config, When decoded, Then corrupt true. | `src/settings/globalConfig.test.ts` |
| FR-SET-008 | The Settings panel MUST offer category navigation and search, plus General, Feature selection, Appearance, Keyboard shortcuts, Health and About sections. | Given a search term, When filtered, Then matching sections remain. No test exercises Search settings or category navigation. | NONE |
| FR-SET-009 | Vault stats MUST show folders, notes, images, average lines and date bounds. | Given stats, When rendered, Then the counts appear. | `src/settings/VaultStatsPanel.test.tsx` |
| FR-SET-010 | The default-handler section MUST give per-platform steps from a pure contract. | Given a platform, When queried, Then the steps match the Rust contract. | `src/settings/defaultHandler.test.ts` |
| FR-SET-011 | Every top-level key of the global config that this build does not model, and a `language` string it has no catalog for, MUST be written back unchanged by every later write of the file; a choice made in the app MUST replace that language, and a modeled field MUST always take this build's own value. | Given a file with a key `futureOnly` and `language` `fr`, When the theme changes, Then the written file still holds both and the new theme. | `src/settings/globalConfig.test.ts`, `src/settings/store.test.ts` |
| FR-SET-012 | A global config file that exists but cannot be read, and one whose `version` is above 2, MUST be left on disk by every ordinary write and set corrupt; only a read error that says the file is missing MUST be a first launch without a warning. | Given a read that fails with `Permission denied (os error 13)`, or a file with `version` 3 and a catalog, When the theme changes, Then `config.json` is not written and the recovery warning is set. | `src/settings/globalConfig.test.ts`, `src/settings/store.test.ts` |
| FR-SET-013 | A workspace `settings.json` that exists but cannot be read MUST be left on disk by every ordinary write and set corrupt; only a read error that says the file is missing, including the Android workspace bridge's `"<name>" was not found.`, MUST be a first use without a warning. | Given a read that fails with `Permission denied (os error 13)`, When a setting changes, Then `settings.json` is not written and the recovery warning is set; given `"settings.json" was not found.`, Then the change is written. | `src/settings/workspaceSettings.test.ts`, `src/settings/store.test.ts`, `src/settings/globalConfig.test.ts` |

### Themes and appearance (FR-THEME)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-THEME-001 | Theme preference MUST be system, light or dark in global config; system removes data-theme, others set it on the root. | Given dark, When applied, Then data-theme is dark. | `src/settings/store.test.ts` |
| FR-THEME-002 | Accent MUST be warm, ocean, forest or plum per workspace when themesEnabled is true; reading font sans, serif or mono. | Given an invalid accent, When decoded, Then default with corrupt true. | `src/settings/workspaceSettings.test.ts` |
| FR-THEME-003 | Custom CSS MUST be read only from inside the workspace and injected as one style element, default off. | Given an escaping path, When applied, Then it returns false. See KG-004: the shipped argument order defeats the feature. | `src/settings/customCss.test.ts` |
| FR-THEME-004 | The zoom key mapping MUST accept both = and + for zoom in, - for out, 0 for reset, and Ctrl+wheel MUST zoom. | Given key =, When mapped, Then zoom-in. | `src/app/zoomControls.test.ts` |

### Interface language (FR-I18N)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-I18N-001 | The interface language MUST be system, English or German in global config. `system` follows the first device language (`navigator.languages`) whose primary subtag has a catalog, else English; the root element's `lang` MUST follow the active language. | Given system and a German device, When applied, Then `lang` is `de`; given an unknown stored string, When decoded, Then `system` without corrupt. | `src/i18n/i18n.test.ts`, `src/settings/globalConfig.test.ts`, `src/settings/store.test.ts` |
| FR-I18N-002 | Text MUST come from typed catalogs through `t(key, params)`. A key missing from the active catalog MUST fall back to English (a name every object inherits, such as `constructor`, is not a key), and `{name}` placeholders MUST be replaced in one pass so a parameter value is never expanded again. Every catalog MUST have the keys and placeholders of the English one. | Given a workspace named `{name}`, When shown in a message, Then the braces stay literal. | `src/i18n/i18n.test.ts` |
| FR-I18N-003 | The first-run and workspace-recovery dialog MUST be fully translated, and Settings, Appearance MUST offer a Language row with options named in their own language ("Follow System" translated, "English" and "Deutsch" not), found by the settings search in either language. | Given German, When the dialog opens, Then no English interface text remains except an error the settings store publishes through `workspaceSelectionError`. | `src/settings/WelcomeDialog.test.tsx`, `src/settings/SettingsPanelCurrentTests.tsx`, `tests/e2e/tests/settings.e2e.ts` |
| FR-I18N-004 | The Settings panel (category navigation, section names, row labels, descriptions, buttons, empty state and the text of its Workspace profiles and workspace statistics parts), the sidebar (toolbar, search field, sort tooltips, create, rename and permanent-delete prompts) and the tab bar (close labels, pinned label, tab menu) MUST show their text through `t()`. English text MUST stay as it was. The settings search MUST match a query against a row's text in the active language and in English, and a Language row keeps matching every language. | Given German, When the panel, the sidebar and the tab bar render, Then no English text of a migrated key remains; given German and the query `Schriftgröße` or `font size`, When searching, Then the Font size row is found. | `src/settings/SettingsPanelGerman.test.tsx`, `src/settings/WorkspaceProfilesSettings.test.tsx`, `src/workspace/Sidebar.test.tsx`, `src/workspace/TabBar.test.tsx`, `src/settings/SettingsPanelCurrentTests.tsx`, `src/i18n/i18n.test.ts` |
| FR-I18N-005 | The shortcut names (Settings, Shortcuts and the Markdown help dialog), the Link Diagnostics list, the "Open with" steps, the workspace icon names in the profile select and the Cancel and Confirm defaults of the name prompt and the shared confirm dialog MUST show their text through `t()`; a label a caller passes to the confirm dialog wins. The English text MUST equal the text of the platform contract in `src/settings/defaultHandler.ts` character by character, and the icon ids stored in the global config MUST NOT change. The shortcut search MUST match the active language and English. | Given German, When Settings, Shortcuts, Health, the profile icon select or a name prompt render, Then their text is German and the English text of those keys is absent; given English, Then the text is the same as before. | `src/i18n/otherFilesGerman.test.tsx`, `src/settings/SettingsPanelGerman.test.tsx`, `src/diagnostics/DiagnosticsPanel.test.tsx`, `src/workspace/NamePrompt.test.tsx` |

Other surfaces (the editor, other dialogs and menus, the command palette, the file tree rows and the text the settings store publishes) still show English text and move over in later slices.

### Print and export (FR-EXP)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-EXP-001 | Print MUST wrap the rendered preview HTML in a standalone print document. | Given body HTML, When built, Then a full document with print CSS results. | `src/export/printNote.test.ts` |
| FR-EXP-002 | HTML export MUST inline local images as data so the file is portable. | Given a local image, When exported, Then its src is a data URI. | `src/export/exportNoteHtml.test.ts` |
| FR-EXP-003 | A cancelled save dialog MUST resolve as not saved, not as an error. | Given a cancelled dialog, When export runs, Then the result is false. | `src/workspace/tauriBridgeImpl.test.ts` |
| FR-EXP-004 | On desktop, "Export note to PDF…" MUST print the rendered note through a paginated document: A4 page rules, headings kept with the next block, code, table rows, images and diagrams not split, long code lines wrapped, images and SVG scaled to the page, KaTeX styles included. | Given body HTML, When the PDF document is built, Then those rules are present. | `src/export/pdfExport.test.ts` |
| FR-EXP-005 | The PDF export MUST inline local images and wait for images and fonts (at most 5 seconds) before opening the print dialog, and MUST still print when either step fails. | Given a pending image, When exporting, Then print runs after it loads, after an error, or after the timeout. | `src/export/pdfExport.test.ts`, `src/export/printNote.test.ts` |
| FR-EXP-006 | The proposed PDF file name MUST be the note name with path separators, reserved and control characters replaced, at most 120 characters, and `note` when nothing is left. | Given `a/b:c`, When named, Then `a b c`. | `src/export/pdfExport.test.ts` |

### External file open (FR-EXT)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-EXT-001 | A .md path from argv, relaunch or macOS Opened event MUST be read natively and delivered as {path, content} once. | Given argv with --flag and a.md, When extracted, Then a.md is chosen. | `src-tauri/src/external_open.rs` |
| FR-EXT-002 | External files outside the workspace MUST open in a dedicated view rather than as workspace tabs. | Given an external file, When shown, Then ExternalFileView displays its path and content. | `src/app/ExternalFileView.test.tsx` |
| FR-EXT-003 | externalFileOpenEnabled MUST default true and gate the feature. | Given false, When an event arrives, Then it is ignored. | `src/settings/globalConfig.test.ts` |

### Markdown vault import (FR-IMPORT)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-IMPORT-001 | On desktop with a workspace open and markdownImportEnabled true, the command palette MUST offer "Import Markdown vault..."; on Android or with the setting off it MUST NOT. | Given Android or the setting off, When the palette opens, Then the command is absent. | `src/markdownImport/markdownImport.test.ts` |
| FR-IMPORT-002 | The source folder MUST come from a native dialog inside the command, and the source MUST NOT be modified. | Given an import, When it finishes, Then a byte snapshot of the source is unchanged and the webview supplied only targetFolder. | `src-tauri/src/markdown_import.rs` (cargo test) |
| FR-IMPORT-003 | Notes MUST be copied to Imported/<source folder name> inside the workspace; an existing file MUST never be overwritten (a clash is saved as `name (imported)` and reported). | Given a clashing name, When imported, Then the old file is unchanged and the report lists the rename. | `src-tauri/src/markdown_import.rs` (cargo test) |
| FR-IMPORT-004 | Symlinks MUST NOT be followed, hidden top-level source folders MUST be skipped, a target folder or destination escaping the workspace or lying inside the source MUST be rejected. | Given a symlinked target, a `..` target or a destination inside the source, When imported, Then an error is returned and nothing is written outside the workspace. | `src-tauri/src/markdown_import.rs` (cargo test) |
| FR-IMPORT-005 | Only attachment embeds and links, nested heading links and %%comments%% MUST be rewritten; code, front matter and already supported syntax MUST stay byte-identical; non-UTF-8 notes MUST be copied unchanged and reported. | Given a note with each syntax, When imported, Then only the three kinds change and the report counts each finding. | `src-tauri/src/markdown_import.rs` (cargo test) |
| FR-IMPORT-006 | The dialog MUST show progress with Cancel, then a report with exact counts and capped lists; a native failure MUST show an error dialog and the tree MUST refresh after files were written. | Given a finished import, When the dialog shows, Then converted, unsupported, renamed, skipped and failed items are listed. | `src/markdownImport/importStore.test.tsx` |

### Privacy boundary: no camera, no microphone (FR-PRIV)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-SEC-FSPLUGIN-001 | The desktop app MUST NOT register Tauri's file-system plugin nor list it as a direct Rust or npm dependency, and no capability MUST grant an `fs:` permission. | Given the manifests, `lib.rs` and the capability files, When scanned, Then none names the plugin or an `fs:` permission. | `scripts/noFsPlugin.test.js` |
| FR-PRIV-001 | The app MUST NOT access the camera or the microphone on any platform: no audio or video capture API, no speech engine, no `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS` or `CAMERA` permission. | Given the sources and the Android manifest, When scanned, Then none of those appear. | `scripts/noMicrophone.test.js` |
| FR-PRIV-002 | A settings file written by an older version that still carries `speechToTextEnabled` MUST load without corruption and the key MUST be dropped. | Given a stored `speechToTextEnabled`, When loaded, Then corrupt is false and the key is absent. | `src/settings/workspaceSettings.test.ts` |
| FR-PRIV-003 | The settings panel MUST NOT offer a dictation switch. | Given the panel, When rendered, Then no speech-to-text row exists. | `src/settings/SettingsPanelCurrentTests.tsx` |

### Spell check (FR-SPELL)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-SPELL-001 | Spell check MUST default off and read only .leotheca/dictionary.aff and .dic; missing files silently disable it. | Given text and a checker, When checked, Then misspellings are reported. | `src/spellcheck/spellCheck.test.ts` |

### Android widgets (FR-WID)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-WID-001 | Providers for new note, favorites, favorites list, quick capture, recent notes and view note MUST exist with their resources. | Given the manifest and resources, When unit-tested, Then each provider's resources resolve. | `android/app/src/test/java/com/getcapacitor/myapp/WidgetResourcesUnitTest.java` |
| FR-WID-002 | Recent notes MUST be capped at 10 and favorites at 25. | Given 11 recent notes, When selected, Then 10 remain. | `src/workspace/fileTreeStore.test.ts` |
| FR-WID-003 | A cold new-note launch MUST predict the quick-note name and show bounded feedback. | Given a new-note URL, When tracked, Then it is recognized. | `android/app/src/test/java/com/leonardschwier/leotheca/NewNoteColdStartTrackerTest.java` |

### Web clipper extension (FR-CLIP)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-CLIP-001 | The clipper MUST save selection as Markdown through the browser save dialog with activeTab and downloads permissions only, and MUST NOT contact the app or a server. | Given selected HTML, When converted, Then Markdown is produced. | `extensions/web-clipper/clipperCore.test.js` |
| FR-CLIP-002 | Extension scripts MUST work in Chrome and Firefox: use `globalThis.browser ?? globalThis.chrome`, and answer messages through `sendResponse` (a bare return value is ignored by Chrome). | Given a `build-clip` message with a selection, When the listener runs, Then `sendResponse` receives the clip synchronously. | `extensions/web-clipper/messaging.test.js` |
| FR-CLIP-003 | The background script MUST report a refused download as `{ ok: false, error }` and the keyboard command MUST NOT reject on a page without the content script. | Given a rejected `downloads.download`, When `save-clip` arrives, Then the reply is `ok: false`. | `extensions/web-clipper/messaging.test.js` |

### Shell, UI primitives and accessibility (FR-UI)

| ID | Requirement | Acceptance | Test |
| --- | --- | --- | --- |
| FR-UI-001 | The palette MUST open with Ctrl/Cmd+K, filter fuzzily, navigate with arrows, and close with Escape. | Given the palette, When ArrowDown then Enter, Then the second command runs. | `src/app/CommandPalette.test.tsx` |
| FR-UI-002 | Fuzzy matching MUST be case-insensitive and rank word-start matches higher. It MUST fold diacritics and the letters that do not decompose (ß to ss, æ to ae, œ to oe, ø to o, ł to l, đ and ð to d, ħ to h, ı to i, þ to th) in both query and text. | Given a word-start and a mid match, When scored, Then word-start wins. Given the query `strasse`, When matched against `Straße`, Then it matches. | `src/fuzzyMatch.test.ts` |
| FR-UI-003 | Layout classes MUST be compact under 720, medium 720-1099, wide 1100-1279, expanded 1280+. The desktop window MUST allow a width of 360 px. | Given the main window at 360 px, When displaying the compact workspace, Then the tools fit on one row. | `src/app/layout/adaptiveLayout.test.ts`, `scripts/phoneWindow.test.js`, `tests/e2e/tests/compact-workspace.e2e.ts` |
| FR-UI-004 | The activity rail MUST appear at 720 px and above; medium MUST overlay the navigation panel. | Given medium, When queried, Then overlay is true. | `src/app/layout/adaptiveLayout.test.ts` |
| FR-UI-005 | Dialogs and sheets MUST trap focus and close via Escape or the hardware back through one overlay stack. | Given two overlays, When Escape is pressed, Then only the topmost closes. Stack and focus trap live in Leoforma and are tested there; the app tests the Android back wiring. | `src/ui/overlayBackButton.test.ts`, `src/ui/overlayBackButton.sheet.test.tsx` |
| FR-UI-006 | Menus MUST support arrow navigation and Escape. | Given an open menu, When ArrowDown is pressed, Then focus moves. Menu behavior is tested in Leoforma; the app tests its overflow menu items. | `src/app/layout/DocumentHeader.test.tsx` |
| FR-UI-007 | The sidebar width MUST stay within 180 to 480 px, default 260. | Given a drag past 480, When resized, Then the width is clamped. | `src/app/useResizableSidebar.test.ts` |
| FR-UI-008 | The file tree MUST be keyboard navigable. | Given focus in the tree, When ArrowDown is pressed, Then the next row is focused. | `src/workspace/FileTree.test.tsx` |
| FR-UI-009 | With no open note, the editor area MUST show an empty state with a local quote. | Given no tab, When rendered, Then a quote shows. | `src/app/EmptyEditorState.test.tsx` |
| FR-UI-010 | rtlWorkspaceEnabled MUST mirror the sidebar and toolbar layout. | No test was confirmed during this pass. | NONE |
| FR-UI-011 | Both themes MUST honor prefers-reduced-motion and forced-colors-compatible focus outlines. | Implemented in CSS; no automated assertion exists. | NONE |
| FR-UI-012 | Ctrl/Cmd W, Tab, Shift+Tab, Shift+P and Shift+U MUST close, cycle, pin and unpin the active tab. | Given two tabs, When Ctrl+Tab is pressed, Then focus moves to the next. | `src/app/App.test.tsx` |

## 9. UI specification

### 9.1 Shell

Regions are activity rail (720 px and above), navigation panel, tab bar and document header, editor area, optional secondary group, and inspector. The rail's destinations are Files, Bookmarks, Tags (when enabled), Graph view and Settings. Sidebar width is 180 to 480 px, default 260.

| Layout class | Width | Behavior |
| --- | --- | --- |
| Compact | below 720 | Top bar and sheets, one visible editor group |
| Medium | 720 to 1099 | Activity rail, overlay navigation panel |
| Wide | 1100 to 1279 | Rail, docked panel |
| Expanded | 1280 and above | Rail, docked panel |

Navigation panels are mutually exclusive. Loading, error and empty states are required by product rules; they were not audited panel by panel in this pass.

### 9.2 Commands

Palette commands (conditional ones in parentheses): Switch workspace, Add workspace, Manage workspace profiles, toggle sidebar, toggle bookmarks, (toggle tags), toggle task hub, (toggle collections), Markdown formatting help, Open Settings, Quick Capture, (Open file from outside the vault, desktop with the feature on), (New note from template), New note, (New canvas), New drawing, Increase font size, Decrease font size, Open graph view, Switch to Source, Split and Preview view; for an active note (Print note, Export note to HTML, Export note to PDF, bookmark toggle, Copy block link, Create block link, table add and delete row or column), Rename current note, Close current tab, (Pin, Unpin, Unpin and close), Close all unpinned tabs. This list was extracted from `App.tsx` and is not exhaustive for split-group commands.

### 9.3 Keyboard shortcuts

| Keys (Ctrl or Cmd) | Action | Source |
| --- | --- | --- |
| `N` | New note | `App.tsx` |
| `K` | Command palette | `App.tsx` |
| `W` | Close current tab | `App.tsx` |
| `Tab` / `Shift+Tab` | Next or previous tab | `App.tsx` |
| `S` | Flush save | `App.tsx` |
| `Shift+C` | Quick Capture | `App.tsx` |
| `+` or `=` / `-` | Zoom in or out | `zoomControls.ts` |
| `0` | Reset zoom | `zoomControls.ts` |
| `,` | Settings | `App.tsx` |
| `Shift+P` / `Shift+U` | Pin or unpin | `App.tsx`, not in the displayed list |
| `Enter` in capture | Submit capture | `CaptureSheet.tsx` |
| Wheel with modifier | Zoom | `App.tsx` |

Inside the editor, the CodeMirror default, history, search and completion keymaps apply, plus `Tab` for snippets. Inside the preview, Ctrl or Cmd-click opens a link in the other group. Escape closes the topmost overlay. Android's hardware back also dismisses overlays through the overlay stack.

The Settings panel displays the `KEYBOARD_SHORTCUTS` list from `src/app/shortcuts.ts`.

### 9.4 Settings UI

Sections are General, Feature selection, Appearance, Keyboard shortcuts, Health and About (with a license viewer). The panel has a search field and category navigation. Keys and defaults are in 6.2 and 6.4. Saving is reflected by a "Saving…" indicator from `workspaceSettingsSaving`. The in-memory value updates synchronously.

### 9.5 Themes and tokens

`src/styles/theme.css` defines tokens on `:root`, redefined under `@media (prefers-color-scheme: dark)` guarded by `:root:not([data-theme="light"])`, and for `data-theme="dark"`.

Tokens, bundled fonts and shared primitives come from the public package `@leonardschwier/leoforma` (release 0.2.0, installed from its release asset with a lockfile integrity hash), imported in `src/main.tsx` before `theme.css`. Leoforma owns the light and dark palettes, selected by `data-theme` on the root or the OS preference, and its theme by `data-palette`: `index.html` sets `nordic`, so the values below are the Folio fallback and the Nordic values are in Leoforma's `tokens.css` (light canvas `#f4f6f8`, panel `#f9fafb`, raised `#ffffff`, text `#232b33`, accent `#42637c`; dark canvas `#1b2028`, text `#e6eaee`, accent `#93b7d1`). `src/styles/nordic.css` holds the app's quiet-chrome overrides. Light base values: canvas `#f5efe3`, panel `#faf6ec`, raised `#fffdf7`, text `#1a2830`, secondary `#4a5559`, muted `#59625f`, border `#dcd3bf`, accent `#785618`, success `#2a6346`, warning `#75510c`, danger `#9c352c`, focus `#1c5a74`. Dark base values: canvas `#131e25`, panel `#18252c`, raised `#1f2d35`, text `#f2ebdd`, secondary `#c4bdae`, muted `#aca89b`, border `#2d3c44`.

Radii are 4, 6, 10, 14 and 999 px. Motion durations are 100, 160, 200 and 1500 ms. Fonts are bundled by Leoforma: Figtree (interface and sans reading), Literata (serif reading) and Source Code Pro (source editor and code), so no font depends on the system. `theme.css` keeps the app-only values: search highlight, the six `==mark==` colors, the Ocean, Forest and Plum accent choices, `--font-reading`, `--content-font-size` and `--ui-zoom`.

### 9.6 Accessibility

- Icon buttons have accessible names.
- `prefers-reduced-motion` blocks exist in `theme.css` and `App.css`.
- Focus uses `outline` so it survives forced-colors mode.
- Outline uses a `role="status"` live region for announcements. Capture has an announcement signal.
- Toolbars use `role="toolbar"`, `radiogroup` and labels in ink.

Screen-reader behavior on real assistive technology is **Unverified**. No WCAG conformance level is claimed.

### 9.7 Compact and Android behavior

- In an open workspace with no primary note, the home view offers root note creation and up to five notes from the link index, ordered by modification time when available. Without timestamps it lists workspace entries without claiming recency. A failed open announces the note name and lets the user retry or choose another note.
- Below 720 px, the toolbar keeps the file browser, workspace switcher, search, preview toggle for text and More actions in one row. The sheet includes view modes, note details (breadcrumbs and enabled properties), font controls and workspace tools. Escape and Android Back dismiss the sheet.
- You can shrink the desktop window to 360 px wide to use the compact layout on a portrait display. The minimum height remains 480 px.
- The PDF viewer loads from a bundled module on first use with a loading status and a retry action on failure.

- `windowSoftInputMode` is `adjustResize`. `viewport-fit=cover` is set.
- Status bar appearance follows theme through `setStatusBarAppearance`.
- Sheets replace popovers in compact layouts.
- Split shows one group with a switcher.
- Android image display uses `data:` URLs, capped at 8 MiB per read.

## 10. Non-functional requirements

Only numbers that exist in code, configuration or an observed run appear here. No performance budget is claimed, because no benchmark is enforced in CI.

| ID | Requirement | Verification | Test |
| --- | --- | --- | --- |
| NFR-OFF-001 | CSP in `tauri.conf.json` MUST block external origins. | Observed passing | `src/offline.test.ts` |
| NFR-OFF-002 | Rendering the App MUST NOT call fetch, XHR, WebSocket, EventSource or remote Image. | Observed passing | `src/offline.test.ts` |
| NFR-OFF-003 | `index.html` MUST carry its CSP meta tag, as the shared enforcement for both shells. | Traced | NONE |
| NFR-OFF-004 | The Android manifest MUST NOT include `INTERNET`. | Observed by search of `android/app/src` | NONE |
| NFR-SEC-001 | The `asset` scheme MUST serve no file before a workspace is active and only files of the active root after that. | Observed passing | `src/assetProtocolScope.test.ts` |
| NFR-SEC-002 | Unscoped commands MUST reject paths outside the active root and config directory. | Observed passing | `src-tauri/src/commands.rs` |
| NFR-SEC-003 | Scoped commands MUST reject `..`, absolute paths and escaping symlinks. | Observed passing | `src-tauri/src/commands.rs` |
| NFR-SEC-004 | Preview HTML MUST be sanitized with DOMPurify; Mermaid SVG MUST be sanitized. | Observed passing | `src/markdown/mermaidSanitize.test.ts` |
| NFR-SEC-005 | Stored `lastOpenPaths` and layout paths MUST NOT escape the workspace. | Observed passing | `src/settings/workspaceSettings.test.ts` |
| NFR-REL-001 | Bridge calls MUST be drained before a workspace transition changes access. | Observed passing | `src/workspace/saveCoordinator.test.ts` |
| NFR-REL-002 | Native overwrite MUST be atomic on desktop. Android writes are provider streams and not atomic; a journal in app-private storage MUST restore a document that was cut short. | Traced | `src-tauri/src/commands.rs` |
| NFR-REL-003 | Failed saves MUST leave prior disk content and keep the tab dirty. | Observed passing | `src/workspace/saveCoordinator.test.ts` |
| NFR-REL-004 | Non-UTF-8 text reads MUST reject, not crash. | Traced | NONE |
| NFR-LIM-001 | Android single-file reads MUST NOT buffer over 8 MiB. | Traced | NONE |
| NFR-LIM-002 | Search batch 8 MiB, per-file cap 50 MiB, unknown size assumed 4 MiB, concurrency 40. | Traced | `src/workspace/fileTreeStore.test.ts` |
| NFR-LIM-003 | Walks depth 40. Embeds 3 levels, 25 instances, 1 MiB. Capture 512 Ki characters, capture link 32 KiB. | Traced | `src/editor/MarkdownPreview.test.tsx` |
| NFR-LIM-004 | Graph layout work budget as FR-GRAPH-001. | Observed passing | `src/graph/layoutBudget.test.ts` |
| NFR-A11Y-001 | Both themes and keyboard navigation for shell surfaces. | Partial, by component tests (Leoforma's suite includes axe checks) | `src/app/layout/DocumentHeader.test.tsx` |
| NFR-CRASH-001 | Main MUST launch on the Linux AppImage smoke and install on an API 35 emulator. The Linux smoke and release jobs MUST package the patched AppDir with the tool staged by the current Tauri build. A missing tool, failed command, stale image or empty output MUST fail the job. | CI | `.github/workflows/ci.yml`, `scripts/patchAppdirDesktop.test.js` |
| NFR-CRASH-002 | Tests MUST fail on unhandled errors in jsdom, using the polyfills in `src/test/setup-jsdom.ts`. | Observed | `vitest.config.ts` |
| NFR-CRASH-003 | A Markdown parser failure on pathological input (for example deeply nested blockquotes) MUST NOT blank the app; the Preview MUST show the text escaped in a `<pre>` and recover on the next edit. | Observed passing | `src/editor/MarkdownPreview.test.tsx` |
| NFR-CRASH-004 | Clipboard writes, workspace search and first-level tree expansion MUST NOT produce unhandled promise rejections when the native or clipboard call fails. | Observed passing | `src/workspace/fileTreeStore.test.ts`, `src/workspace/FileContextMenu.test.tsx` |
| NFR-CRASH-005 | On Android, a plugin method MUST NOT let an exception escape to the Capacitor bridge: `pickFolder` and `exportHtml` reject when no document picker exists, and malformed share-intent extras drop the share. | Traced, JVM tests for the decision logic | `android/app/src/test/java/com/leonardschwier/leotheca/NativeBoundaryPolicyTest.java` |

**Measured figures on record.** `documentation` and code comments cite a ~580-note SAF vault taking 90+ seconds with per-directory bridge calls, which motivated the single-call walk. This is a historical comment, not a current budget, and was not reproduced here.

**Bundle figures on record.** A 2026-10-11 roadmap review recorded a 3,039 kB main chunk (949 kB gzip). Not re-measured here, and not a budget.

## 11. Build, packaging and release

**Toolchain.** Node 22, Rust stable with `tauri-cli` 2, Java 21 for Android, Android compile and target SDK 35, min SDK 29. Frontend libraries are in `package.json`.

| Command | Purpose |
| --- | --- |
| `npm ci` | Install |
| `npm run dev` | Vite on port 1420 per `devUrl` |
| `npm run build` | `tsc --noEmit` then `vite build` into `dist/` |
| `npm test` | Vitest |
| `npm run test:e2e` | Playwright smoke suite in `tests/e2e` against the production bundle; run by the pre-push gate when a browser is installed. Each run serves the bundle on its own port (`4200 + pid % 2000`); `E2E_PORT` pins it and is the only case that reuses a running server |
| `npm run lint` | ESLint |
| `npm run check-version` | `VERSION`, `package.json`, `Cargo.toml`, Android and other metadata agree |
| `npm run ci`, `ci:quick`, `ci:frontend`, `ci:backend` | `scripts/ci-local.sh` |
| `npx tauri build` | Desktop bundle |
| `npx cap sync android`, `./gradlew assembleDebug` | Android |

**Versioning.** `VERSION` is authoritative. Android `versionName` mirrors it, and `versionCode = major*10000 + minor*100 + patch`.

**Identity.** App id `com.leonardschwier.leotheca`, product name Leotheca, deep-link scheme `leotheca`, `.md` file association with mime `text/markdown` and role Editor.

| Workflow | Trigger | Does |
| --- | --- | --- |
| `ci.yml` | Push (ignoring `ROADMAP.md` and `.agents/handoffs/**`), PR, call | Jobs `frontend`, `factory` (agentic-pdlc checks: comments, escape hatches, fix proof), `e2e`, `backend`, `android`, `appimage-smoke`, `validation` (`validation` requires every other job) |
| `rules.yml` | Push, PR, weekly schedule | Commit convention, added-line rules, secret-shaped tokens, dependency intake, fast-forward-only main, prettier on changed files, licenses, action pinning, `npm audit` (fails on high or critical) |
| `failure-patterns.yml` | Weekly schedule (Monday 06:00 UTC), manual | Reads failed runs of the last 14 days; a failure that recurs in three or more pull requests or branches is seeded as an `### Available` item on the ledger branch by `scripts/seed_roadmap_item.py` |
| `agent-policy.yml` | Push on policy paths; every pull request and merge-queue run; weekly schedule (Monday 05:17 UTC) | Python helper tests, ledger and roadmap format, hosted CI evidence in finished items; the schedule runs only the `ledger-audit` job |
| `codeql.yml` | Pull requests touching `src`, workflows or manifests; pushes to main; weekly (Tuesday 05:23 UTC) | CodeQL for `javascript-typescript` and `actions`; not a required merge check |
| `semgrep.yml` | Pull requests and pushes touching `src` or `src-tauri/src`; weekly (Wednesday 05:37 UTC) | `semgrep scan` with `p/typescript` and `p/rust`, warnings and errors fail; not a required merge check |
| `android-lint.yml` | Pull requests and pushes touching `android`; weekly (Wednesday 05:47 UTC); manual | `./gradlew lint` in `android`, baseline `android/app/lint-baseline.xml`, reports uploaded as an artifact; not a required merge check until triaged |
| `audit.yml` | Pull requests and pushes to main that change `package.json` or `package-lock.json`; weekly schedule (Monday 05:41 UTC) | `npm audit --omit=dev --audit-level=high`; not a required merge check, so a new advisory turns the weekly run red without blocking unrelated pull requests |
| `release.yml` | Tag `v*`, implementation push to main, manual | Builds Linux, Android, Flatpak, macOS, Windows, then publishes |
| `flathub-submission-verify.yml`, `fdroid-submission-verify.yml` | Pull requests that change the manifest or recipe | Verify store recipes |
| `snap-build.yml` | Pull requests that change `snap/`, by hand | Build, install and start the snap |

**Release channels.** A `v*` tag publishes a draft versioned release. A push to main replaces the rolling `dev-build` release, which is published as a normal release and marked Latest, and is the only published release unless a `v*` tag is released. Publication requires `validation`, `version-guard`, Linux and Android success, where the Android job succeeds with or without signing secrets (it then produces the TEST build). Flatpak, macOS and Windows are optional, and their absence is recorded in the release body. Manual runs never publish. The `publish` job runs in a concurrency group (`release-publish-<tag>` for a tag, `release-publish-dev-build` otherwise) with `cancel-in-progress: false`, so overlapping runs queue instead of racing on the release assets.

**Android signing.** The `release` build type in `android/app/build.gradle` is signed only when `LEOTHECA_KEYSTORE_FILE`, `LEOTHECA_KEYSTORE_PASSWORD`, `LEOTHECA_KEY_ALIAS` and `LEOTHECA_KEY_PASSWORD` are all set, and is otherwise unsigned; it never uses the committed debug key, which only signs the `debug` type. The `android` job of `release.yml` maps the repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD` to those variables, builds `assembleRelease`, and uploads the artifact `android-release-apk` after `apksigner verify --print-certs` plus `scripts/verifyApkNotDebugSigned.mjs` pass. Without the secrets it generates a throw-away PKCS12 keystore with `keytool` (random `openssl rand` password in a `RUNNER_TEMP` file, masked, alias `leotheca-test`, new on every run) and signs a TEST build with it through the same variables; a partial secret set fails the job. The `publish` job re-verifies every APK in the downloaded artifacts and fails if a signer is the Android debug certificate (SHA-256 of `android/debug.keystore`, or the name `CN=Android Debug`). The release asset is `leotheca-<tag>-android.apk` for a build signed with the secrets, and `leotheca-<tag>-android-TEST-ephemeral-key.apk` for the throw-away key (every build is a different app to Android, so no in-place updates and no Obtainium or F-Droid tracking); the release body says which one it is.

**Packaging.** `flatpak/` (GNOME 50 runtime, offline `cargo-sources.json`, `node-sources.json`), `packaging/f-droid/`, `packaging/homebrew/` (draft Cask with TODO placeholders), `packaging/macos/` (app and Quick Look), `snap/` (draft). External store submission status is not confirmed by the code.

**Local hooks.** `core.hooksPath=hooks` is set in the local repository config by `npm ci` (`prepare` runs `scripts/install-hooks.mjs`) or `npm run hooks:install`; the script is idempotent, never touches global config and skips CI and Flatpak builds. `hooks/pre-commit` checks staged files (whitespace, conflict markers, size, em dashes, competitor names, secret-shaped tokens, prettier, eslint, `cargo fmt`, optional gitleaks with a reported skip). `hooks/commit-msg` enforces the commit convention. `hooks/pre-push` runs the rule checks over the pushed range, refuses force pushes and deleting main, then `scripts/verify-fast.sh` (`tsc`, `eslint`, vitest, version, ledger); the e2e smoke runs only when the suite exists. `PREPUSH_FULL=1` runs the slow `scripts/ci-local.sh`. `scripts/guard-command.mjs` is an opt-in destructive-command guard. See `hooks/README.md`.

## 12. Test strategy

| Layer | Location | Count on 2026-11-06 |
| --- | --- | --- |
| Frontend unit and component | `src/**/*.test.*`, `mermaid.smoke.test.ts`, `scripts/*.test.js`, `extensions/web-clipper/*.test.js` under Vitest | 3825 tests in 206 files, all passing (Observed) |
| Rust | `#[cfg(test)]` modules | 94 `#[test]` attributes (counted, not run in this pass) |
| Java | `android/app/src/test` | 3 files, run by `./gradlew testDebugUnitTest` in CI |
| Python policy | `scripts/test_*.py` | Run by `agent-policy.yml` |
| End to end | `tests/e2e` | Playwright smoke suite, 21 journeys (boot, navigation, compact tools at 320 and 360 px, rendering, view modes, search, note create/edit/rename/delete, settings/theme/language) against the built frontend with an in-page stateful bridge mock; a test fails on console errors, off-site requests or unmocked native commands; required CI job `e2e` uploads traces on failure |
| Smoke | `ci.yml` | Extract the rebuilt AppImage, check the single-URL launcher and run it for 15 s under Xvfb. Install the APK on an API 35 emulator. |

Vitest uses jsdom, except the files listed in `nodeEnvironmentTests` in `vitest.config.ts`, which run under Node. DOMPurify requires jsdom: happy-dom strips all tags. `src/test/setup-jsdom.ts` provides DOM polyfills. Bridge tests use faithful fakes at the boundary (`capacitorMutationContract.test.ts`, `tauriBridge.test.ts`). A bug fix MUST include a regression test shown to fail without the fix.

**Known weakness.** Mocks of `workspace/paths` can hide real path-argument bugs: `customCss.test.ts` mocks both functions and passed with KG-004 present.

## 13. Rebuild order

1. Path math, decoders and scanners (`paths`, `decode`, `headings`, `blocks`, `tasks`, `tables`, `wikiSyntax`).
2. Native gates and commands (7.2), with Rust tests. Then the Android plugins (7.3).
3. Bridge dispatcher with platform no-ops (7.4).
4. Settings, profiles, transitions (6.2 to 6.4, FR-WS, FR-SET).
5. File tree, tabs, save coordinator, editor, preview (FR-FS, FR-TAB, FR-EDIT, FR-VIEW).
6. Link index and everything built on it (FR-LINK, FR-SEARCH, FR-TAG, FR-TASK, FR-DIAG, FR-COLL, FR-GRAPH).
7. Rename, capture, automation (FR-REN, FR-CAP, FR-AUTO).
8. Canvas, ink, PDF, export, optional aids, widgets.
9. Build, packaging, and the CI of section 11.

The acceptance suite for a rebuild is the requirement tables here. A rebuild SHOULD also decide KG items deliberately rather than reproduce them.

## 14. Traceability

Generated from section 8 by `python3 scripts/check_master_spec.py --update-traceability`. Per-requirement links are in the section 8 tables.

<!-- traceability:start -->
| Prefix | Area | Requirements | With a linked test | NONE | Test files |
| --- | --- | --- | --- | --- | --- |
| FR-WS | Workspaces and profiles | 13 | 13 | 0 | `src-tauri/src/commands.rs`, `src-tauri/src/workspace_grants.rs`, `src/settings/WelcomeDialog.test.tsx`, `src/settings/store.test.ts`, `src/settings/workspaceProfiles.test.ts`, `src/settings/workspaceTransition.test.ts`, `src/workspace/tauriBridge.test.ts`, `src/workspace/tauriBridgeImpl.test.ts`, `src/workspace/workspaceTransition.test.ts`, `src/workspace/workspaceTransitionRecovery.test.ts` |
| FR-FS | File tree and file operations | 14 | 14 | 0 | `src-tauri/src/commands.rs`, `src/app/App.test.tsx`, `src/app/quickCreate.test.ts`, `src/workspace/FileContextMenu.test.tsx`, `src/workspace/TemplatePicker.test.tsx`, `src/workspace/fileOpenAuthority.test.ts`, `src/workspace/fileTreeStore.test.ts`, `src/workspace/types.test.ts` |
| FR-EDIT | Editor and saving | 17 | 17 | 0 | `src/app/fontSizeControls.test.ts`, `src/editor/attachments.test.ts`, `src/editor/frontmatterEdits.test.ts`, `src/editor/livePreview.test.ts`, `src/editor/slashCommands.test.ts`, `src/editor/snippets.test.ts`, `src/editor/textDiff.test.ts`, `src/editor/textDirection.test.ts`, `src/markdown/highlight.test.ts`, `src/markdown/tableCommands.test.ts`, `src/settings/workspaceSettings.test.ts`, `src/workspace/saveCoordinator.test.ts`, `src/workspace/tauriBridge.test.ts` |
| FR-VIEW | Markdown preview | 10 | 10 | 0 | `src/editor/MarkdownPreview.concurrency.test.tsx`, `src/editor/MarkdownPreview.test.tsx`, `src/markdown/mermaid.test.ts`, `src/markdown/mermaidFigure.test.ts`, `src/markdown/mermaidSanitize.test.ts`, `src/offline.test.ts`, `src/styles/mermaid.test.ts` |
| FR-LINK | Wikilinks, headings and blocks | 13 | 13 | 0 | `src/editor/MarkdownPreview.test.tsx`, `src/editor/blockLinkActions.test.ts`, `src/linking/BacklinksPanel.test.tsx`, `src/linking/frontmatter.test.ts`, `src/linking/store.test.ts`, `src/linking/wikiResolver.test.ts`, `src/linking/wikiSyntax.test.ts`, `src/markdown/blocks.test.ts`, `src/markdown/headings.test.ts` |
| FR-SEARCH | Search | 9 | 9 | 0 | `src/workspace/fileTreeStore.test.ts`, `src/workspace/searchOwnership.test.ts`, `src/workspace/searchQuery.test.ts` |
| FR-TAG | Tags | 3 | 3 | 0 | `src/app/layout/ActivityRail.test.tsx`, `src/tags/tags.test.ts` |
| FR-TASK | Task hub | 4 | 4 | 0 | `src/markdown/tasks.test.ts`, `src/tasks/taskMutation.test.ts`, `src/tasks/taskQuery.test.ts` |
| FR-OUTLINE | Outline and breadcrumbs | 5 | 5 | 0 | `src/outline/HeadingLinkActions.test.tsx`, `src/outline/OutlinePanel.test.tsx`, `src/outline/outlineVirtualization.test.ts`, `src/outline/splitAuthority.test.ts` |
| FR-BOOK | Bookmarks | 4 | 4 | 0 | `src/bookmarks/BookmarksPanel.test.tsx`, `src/bookmarks/store.test.ts` |
| FR-COLL | Smart collections | 9 | 9 | 0 | `src/collections/collectionDecode.test.ts`, `src/collections/collectionQuery.test.ts`, `src/collections/collectionTypesInference.test.ts`, `src/collections/filterRows.test.ts`, `src/collections/groupOrder.test.ts`, `src/settings/workspaceSettings.test.ts` |
| FR-CAP | Quick capture | 14 | 11 | 3 | `android/app/src/test/java/com/getcapacitor/myapp/WidgetResourcesUnitTest.java`, `android/app/src/test/java/com/leonardschwier/leotheca/QuickCaptureLaunchTest.java`, `src-tauri/src/quick_capture_launch.rs`, `src/app/App.test.tsx`, `src/app/CaptureSheet.test.tsx`, `src/capture/PendingCapturesPanel.test.tsx`, `src/capture/androidShareBridge.test.ts`, `src/capture/captureCommit.test.ts`, `src/capture/captureDestinations.test.ts`, `src/capture/captureTemplate.test.ts`, `src/capture/pendingCaptures.test.ts` |
| FR-AUTO | Automation URLs | 6 | 6 | 0 | `src/app/automationCommands.test.ts`, `src/capture/headingInsertCommit.test.ts`, `src/headingInsert.test.ts` |
| FR-REN | Rename and refactor | 8 | 7 | 1 | `src-tauri/src/workspace_mutations.rs`, `src/refactor/renameExecutor.test.ts`, `src/refactor/renameLinks.test.ts`, `src/refactor/renamePlan.test.ts` |
| FR-DIAG | Diagnostics and health | 3 | 3 | 0 | `src/diagnostics/DiagnosticsPanel.test.tsx`, `src/diagnostics/diagnostics.test.ts`, `src/diagnostics/healthAudit.test.ts` |
| FR-GRAPH | Graph | 5 | 5 | 0 | `src/graph/layoutBudget.test.ts`, `src/graph/layoutCoordinator.test.ts`, `src/graph/noteTimeline.test.ts`, `src/graph/transform.test.ts`, `src/settings/workspaceSettings.test.ts` |
| FR-CANVAS | Canvas | 3 | 2 | 1 | `src/canvas/canvasDocument.test.ts` |
| FR-INK | Ink drawing | 4 | 4 | 0 | `src/ink/InkView.test.tsx`, `src/ink/inkDocument.test.ts`, `src/ink/inkEditing.test.ts`, `src/ink/strokeProcessing.test.ts` |
| FR-PDF | PDF viewer and annotation | 4 | 4 | 0 | `src/pdf/PdfViewer.test.tsx`, `src/pdf/pdfAnnotations.test.ts` |
| FR-TAB | Tabs and split groups | 7 | 7 | 0 | `src/editorGroups/SecondaryEditorPane.test.tsx`, `src/settings/workspaceSettings.test.ts`, `src/workspace/documentGroups.test.ts`, `src/workspace/store.test.ts` |
| FR-SET | Settings persistence | 13 | 12 | 1 | `src/settings/VaultStatsPanel.test.tsx`, `src/settings/defaultHandler.test.ts`, `src/settings/globalConfig.test.ts`, `src/settings/store.test.ts`, `src/settings/workspaceSettings.test.ts` |
| FR-THEME | Themes and appearance | 4 | 4 | 0 | `src/app/zoomControls.test.ts`, `src/settings/customCss.test.ts`, `src/settings/store.test.ts`, `src/settings/workspaceSettings.test.ts` |
| FR-I18N | Interface language | 5 | 5 | 0 | `src/diagnostics/DiagnosticsPanel.test.tsx`, `src/i18n/i18n.test.ts`, `src/i18n/otherFilesGerman.test.tsx`, `src/settings/SettingsPanelCurrentTests.tsx`, `src/settings/SettingsPanelGerman.test.tsx`, `src/settings/WelcomeDialog.test.tsx`, `src/settings/WorkspaceProfilesSettings.test.tsx`, `src/settings/globalConfig.test.ts`, `src/settings/store.test.ts`, `src/workspace/NamePrompt.test.tsx`, `src/workspace/Sidebar.test.tsx`, `src/workspace/TabBar.test.tsx`, `tests/e2e/tests/settings.e2e.ts` |
| FR-EXP | Print and export | 6 | 6 | 0 | `src/export/exportNoteHtml.test.ts`, `src/export/pdfExport.test.ts`, `src/export/printNote.test.ts`, `src/workspace/tauriBridgeImpl.test.ts` |
| FR-EXT | External file open | 3 | 3 | 0 | `src-tauri/src/external_open.rs`, `src/app/ExternalFileView.test.tsx`, `src/settings/globalConfig.test.ts` |
| FR-IMPORT | Markdown vault import | 6 | 6 | 0 | `src-tauri/src/markdown_import.rs`, `src/markdownImport/importStore.test.tsx`, `src/markdownImport/markdownImport.test.ts` |
| FR-PRIV | Privacy boundary: no camera, no microphone | 3 | 3 | 0 | `scripts/noMicrophone.test.js`, `src/settings/SettingsPanelCurrentTests.tsx`, `src/settings/workspaceSettings.test.ts` |
| FR-SPELL | Spell check | 1 | 1 | 0 | `src/spellcheck/spellCheck.test.ts` |
| FR-WID | Android widgets | 3 | 3 | 0 | `android/app/src/test/java/com/getcapacitor/myapp/WidgetResourcesUnitTest.java`, `android/app/src/test/java/com/leonardschwier/leotheca/NewNoteColdStartTrackerTest.java`, `src/workspace/fileTreeStore.test.ts` |
| FR-CLIP | Web clipper extension | 3 | 3 | 0 | `extensions/web-clipper/clipperCore.test.js`, `extensions/web-clipper/messaging.test.js` |
| FR-UI | Shell, UI primitives and accessibility | 12 | 10 | 2 | `scripts/phoneWindow.test.js`, `src/app/App.test.tsx`, `src/app/CommandPalette.test.tsx`, `src/app/EmptyEditorState.test.tsx`, `src/app/layout/DocumentHeader.test.tsx`, `src/app/layout/adaptiveLayout.test.ts`, `src/app/useResizableSidebar.test.ts`, `src/fuzzyMatch.test.ts`, `src/ui/overlayBackButton.sheet.test.tsx`, `src/ui/overlayBackButton.test.ts`, `src/workspace/FileTree.test.tsx`, `tests/e2e/tests/compact-workspace.e2e.ts` |
| **Total** | | **214** | **206** | **8** | |
<!-- traceability:end -->

## 15. Coverage gaps

Requirements with `NONE` in the Test column, listed so they are not mistaken for tested behavior:

<!-- coverage-gaps:start -->
- FR-CAP-001
- FR-CAP-004
- FR-CAP-007
- FR-REN-006
- FR-CANVAS-003
- FR-SET-008
- FR-UI-010
- FR-UI-011
<!-- coverage-gaps:end -->

Weak coverage that passes today:

- FR-THEME-003 is covered only through mocks of the path functions, which hides KG-004.
- FR-EDIT-016 covers decoding of `defaultViewMode`, not its application on open.
- Rust and Java tests were not run in this pass. CI runs them.
- Physical Android devices, macOS and Windows runtime behavior: not verified here.

## 16. Known gaps and defects

These are current behavior, recorded honestly. None was fixed by the change that wrote this document.

| ID | Finding | Evidence | Severity |
| --- | --- | --- | --- |
| KG-003 | Android native plugin methods accept any URI string with no allow-list. Protection is the OS grant and the JS layer. | Traced | Medium |
| KG-004 | `applyCustomCss` calls `resolvePath(customCssPath, workspacePath)` and `isPathWithinWorkspace(absolutePath, workspacePath)`, reversing both signatures. It tries to read the workspace folder itself, so with a real filesystem custom CSS never applies. | Observed: a probe with real path functions read `/ws`. | High for that feature |
| KG-005 | `decodeWorkspaceSettings` omits `mermaidRenderingEnabled` from its normalized object. A missing key stays `undefined`, so Settings highlights neither option, and a bad value such as `"yes"` stays in memory, though corrupt is set. Preview treats `undefined` as on. | Observed by probe | Low |
| KG-006 | The rename journal is an in-memory array, so `recoverFromIncompleteOperations` cannot recover after a process crash. A crash mid-rename can leave partial edits. Only the same-process rollback path works. | Traced in `renameExecutor.ts` | Medium |
| KG-007 | Android file writes go through provider streams and are not atomic. A cut-short document is restored at app start or before the next read; a provider that only buffers can still lose a save after it reported success. | Traced in `SaveJournal.java` | Low |
| KG-008 | `tauri-plugin-global-shortcut` is a dependency but is not initialized. | Traced in `Cargo.toml`, `lib.rs` | Low |
| KG-007 | Android file writes go through provider streams and are not atomic. | Traced | Medium |
| KG-009 | There is no restore UI or purge for `.trash/`. | Traced | Low |
| KG-010 | Pending captures are cast from JSON without validating entries in a valid array. | Traced in `pendingCaptures.ts` | Low |
| KG-011 | `tauri.conf.json` CSP and the `index.html` meta CSP differ. The meta tag is stricter (`connect-src 'self'`, `media-src 'self'`, `frame-src 'none'`). Which one governs asset and blob media or frames on each platform is Unverified, because a page subject to both must satisfy both. | Traced | Low |
| KG-012 | `noteTimeline` is a tested model with no UI. | Traced | Informational |
| KG-013 | `App()` calls `effect()` in its body for the bookmarks and the collections loads, so every render creates another, never disposed effect that reads the file again. With the Bookmarks panel open and a note open (`App` reads `bookmarks.value` for the toolbar button) each load re-renders the app, which starts the next load, so the list is read again and again and is empty or being read most of the time. The bookmarks are also loaded only while the panel is open, so the toolbar button shows "not bookmarked" until then. A bookmark added meanwhile is dropped without a message; it is never written over the saved ones, because the store reads the file first (FR-BOOK-004). | Traced in `src/app/App.tsx`; reproduced by a review run of the real `App` in jsdom | Medium |
| KG-014 | A bookmark change that is queued behind a running write is not written when the workspace is switched (the transition waits for tracked bridge calls only, not for the store's write queue) or when the panel is opened again while it waits (the reload reverts it). The write is skipped, so the file keeps its last good content rather than getting an empty list. While the bookmarks file cannot be read, a bookmark added from the toolbar shows no message outside the panel. | Traced in `src/bookmarks/store.ts` | Low |

## 17. Document discrepancies

| ID | Document says | Code does |
| --- | --- | --- |
| DD-01 | `documentation/ARCHITECTURE.md` diagrams Tauri as Linux only. | `workspace_mutations.rs` and `release.yml` target macOS and Windows too. |
| DD-02 | `documentation/TESTING.md`: about 2,933 tests in 152 files. | Observed 3825 tests in 206 files. |
| DD-03 | `packaging/STATUS.md` says `VERSION` is 0.1.0, and it is in German. | `VERSION` is 2.0.0. |
| DD-04 | `src/refactor/renameExecutor.ts` header and F03 spec: durable journal. | In-memory only (KG-006). |
| DD-06 | Code comments cite CONSTITUTION.md's "Offline by design" and "Technology stack" sections. | No such headings in `CONSTITUTION.md`. The rules live in `documentation/PROJECT_RULES.md`. |
| DD-07 | `src/app/shortcuts.ts` omits pin and unpin. | `App.tsx` handles `Ctrl+Shift+P` and `U`. |
| DD-08 | `spec/*.md` documents are design documents with phases. | Parts are narrowed or unimplemented. This document, not `spec/`, describes what shipped. Individual differences were not enumerated. |
| DD-09 | `src/settings/SettingsPanelCurrentTests.tsx` is named as tests. | It is a non-test `.tsx` imported only by `SettingsPanel.test.tsx`. |

## 18. Change log

Newest first. Each entry is `YYYY-MM-DD: what changed in behavior, contracts, formats, build or release`. See `skills/master-spec-maintenance.md`.

<!-- change-log:start -->
- 2027-01-02: FR-VIEW-004 and FR-EXP-004 use KaTeX 0.19.5 for the preview and print stylesheet. The rolling Flatpak includes its matching npm cache. The standalone submission keeps its own pinned sources.
- 2027-01-01: The Linux smoke and release builds repackage the desktop entry with the plugin staged in `bundle/appimage/tools`. Each build requires a new, non-empty image.
- 2027-01-01: Desktop builds pair Tauri 2.13 with its JavaScript API and use glib 0.22. The rolling Flatpak takes offline sources from the checkout. The submission uses the source lists for its pinned commit. A regression test compares the 98 resolved main-window commands with the previous version. The AppImage launcher passes one link or file at a time.
- 2027-01-01: The desktop window minimum width changed from 720 px to 360 px.
- 2026-12-30: Home reports failed reads of suggested notes and clears the alert on the next attempt.
- 2026-12-30: The Android build tooling uses updated tar and minimatch overrides. The Flatpak npm cache follows the lockfile.
- 2026-12-30: Version 2.0.0 adds workspace home, a compact tools sheet and on-demand PDF viewing. The first launch and recovery screens share a new layout.
- 2026-12-27: HTML exports follow existing links selected through the native save dialog and preserve the link itself.
- 2026-12-27: Restore image tabs without decoding, retain literal backlinks and validate resolved workspace save destinations.
- 2026-12-12: CI: the Semgrep scan command moved to `scripts/semgrep-scan.sh`, which the Semgrep workflow and the pre-push gate (`scripts/verify-fast.sh`, when semgrep is installed) both run. Semgrep and CodeQL stay non-required checks. No application behavior changed.
- 2026-12-12: Dependencies: npm minor and patch updates that do not involve the Tauri stack (`@codemirror/lang-markdown` 6.5.3, `@codemirror/view` 6.44.3, `@types/node` 22.20.8 in the root and `tests/e2e`, `dompurify` 3.5.1, `eslint` 10.17.0, `prettier` 3.10.2, `typescript-eslint` 8.75.0) and Rust `serde` 1.0.230; `flatpak/node-sources.json` and `flatpak/cargo-sources.json` regenerated. No application behavior changed.
- 2026-12-08: CI: the workflows moved to the current action majors (checkout 7, setup-node 7, setup-python 7, setup-java 6, upload-artifact 7, download-artifact 8, cache 6, setup-android 4, action-gh-release 3), all on Node 24. No application behavior changed.
- 2026-12-08: Dependencies and security: Rust `serde_json` 1.0.154 to 1.0.157, which clears RUSTSEC-2026-0649 and RUSTSEC-2026-0650; `flatpak/cargo-sources.json` updated to match. No application behavior changed.
- 2026-12-02: Dependencies and security: npm minor and patch updates within their ranges (Capacitor 7.6.11, CodeMirror commands, search and view, dompurify 3.5.0, mermaid 12.4.0, eslint, typescript-eslint, prettier, vite and others) and two in `tests/e2e` (Playwright 1.65.1); the root `overrides` now pin `minimatch` to `^11.0.10` and `tar` to `^8.0.5` (dev-only, under the Capacitor CLI, which extracts its own templates with the unchanged `tar.extract({ file, cwd })`), and `glob` 14.0.7 and `cross-spawn` 7.1.2 come in through the lockfile, so `npm audit` reports 0. Rust: `url` 2.5.9 (RUSTSEC-2026-0592), `cookie` 0.18.3, `serde_json` 1.0.154 and `tauri` 2.11.6. Left out on purpose: the Tauri JavaScript packages and plugin crates (their new minors require tauri 2.13, which moves Linux to webkit2gtk-rs 3 and gtk-rs 0.19, a roadmap item of its own), `katex` 0.19 (mermaid still needs 0.18, so it would ship twice) and the major GitHub Actions updates. `flatpak/node-sources.json` and `flatpak/cargo-sources.json` regenerated. No application behavior changed.
- 2026-11-20: Interface language: the Settings panel (categories, section names, row labels, descriptions, buttons, empty state, the Workspace profiles and workspace statistics parts), the sidebar (toolbar, search field, sort tooltips, create, rename and permanent-delete prompts) and the tab bar (close and pinned labels, tab menu) show German text when German is active (FR-I18N-004). English text is unchanged. The settings search matches a row's text in the active language and in English; the Language row still matches every language. The option lists and the category list hold message keys and are translated when they render. Not translated yet: the editor, other dialogs and menus (including the Cancel button of the name prompts), the command palette, the file tree rows, the Diagnostics list, the shortcut names, the text the settings store publishes, the "Open with" step texts and the workspace icon names. No file format, setting or bridge command changed.
- 2026-11-18: Settings: the app-level `config.json` keeps what this build does not model across its own writes. Every top-level key outside the eight it models, and an interface language string it has no catalog for (still shown as `system`), is read verbatim at startup and written back by every later write of the file, next to this build's own fields, which always win; choosing a language replaces the kept string. Before, the next theme, language, profile or recency write dropped those keys and stored `system` in place of a newer build's language. A key named `__proto__` is plain data; each load replaces what the previous one kept. No file format, bridge command or UI changed.
- 2026-11-16: Interface language: a new global setting `language` (`system`, `en`, `de`; default `system`) in `config.json`, a Language row in Settings, Appearance, and a typed translation layer in `src/i18n/` (`t(key, params)`, English fallback, one-pass `{name}` interpolation). The first-run and workspace-recovery dialog is translated into German; all other surfaces stay English until later slices. The root element's `lang` follows the active language. A language string this build does not know decodes to `system` and does not mark the file corrupt. No bridge command or workspace file changed.
- 2026-11-08: Quick Capture can be launched from the OS. A `leotheca://capture` link that raced ahead of settings loading on a cold Android start now waits and opens the capture sheet instead of queueing a pending capture. New desktop flag `leotheca --capture` (cold start buffered in `PendingQuickCapture`, command `take_pending_quick_capture`; running instance via single-instance, event `quick-capture-launch`, window raised). New Android static launcher shortcut `res/xml/shortcuts.xml` and pure `QuickCaptureLaunch`. No new permission. Widget placement, shortcut appearance and real cold-start timing are UNVERIFIED (no device); a native pre-WebView inbox append is not built.
- 2026-11-08: Appearance: the default look is now the minimalistic Nordic theme. The root element carries `data-palette="nordic"` (`index.html`), which selects Leoforma's Nordic palette (frost white and soft greys with a fog-blue accent in light, polar night in dark); `src/styles/nordic.css`, imported after `App.css` and scoped to that attribute, quiets the chrome (no toolbar, rail or tab hairlines, flat header buttons, a borderless segmented control, lighter icon strokes, lighter headings). Removing the attribute restores the Folio look. The stored accent value `warm` is unchanged and now resolves to the palette accent; its label reads "Fog". Contrast of both modes is held at WCAG AA by `src/styles/nordic.test.ts`. No data, setting or command changed.
- 2026-11-08: Capture: `renderCaptureTemplate` collapses line breaks in the title and URL to one space before substituting them, so a shared subject or link cannot start a new frontmatter key in a template.
- 2026-11-08: Privacy: voice dictation and all microphone access are removed (owner decision: no camera, no microphone). Deleted `src/speech/`, the speech bridges, `SpeechRecognitionButton`, Quick Capture voice input, the desktop commands `init_speech_recognition`, `transcribe_audio`, `get_speech_status`, `get_whisper_models`, `check_whisper_models`, the `whisper-ffi` crate (and its `bindgen`, `cc` and `libc` build tree from `Cargo.lock` and `flatpak/cargo-sources.json`), the Android `SpeechRecognitionPlugin`, and the `RECORD_AUDIO` and `MODIFY_AUDIO_SETTINGS` permissions. The `speechToTextEnabled` setting and its settings row are gone; an old stored value is dropped on load. New HC-10 and FR-PRIV-001..003; KG-002 and DD-05 closed with the code they described.
- 2026-11-07: Preview: Mermaid diagrams follow the app theme (light or dark, redrawn when it flips), fill the note width, and have zoom, pan and full-screen controls (`src/markdown/mermaidFigure.ts`, `src/styles/mermaid.css`); a diagram that fails to render shows an error notice with the reason above its source instead of a bare code block.
- 2026-11-07: CI: new workflow `.github/workflows/gitleaks.yml` (pinned gitleaks 8.30.1 release binary, SHA-256 verified) scans the tree and the commits of each pull request or push, and the whole history weekly, with rules and narrow allowlists in `.gitleaks.toml`; `.github/workflows/audit.yml` gains a `cargo-audit` job (pinned 0.22.2 binary, checksum verified) for `src-tauri/Cargo.lock` that fails on RustSec vulnerabilities. Neither is a required check. No application behavior changed.
- 2026-11-07: UI: `EmptyState` and the `Icon` set now come from `@leonardschwier/leoforma`; `src/ui/` keeps only the Android back-button wiring and `primitives.css` is gone. The empty states in the Bookmarks and Tags panels pass their icon as an element, and the "Couldn't open ..." error messages use a colon instead of an em dash. A small app-level `.ds-icon` rule keeps the old icon alignment. Inspector, BookmarksPanel and TagsPanel were also formatted with prettier.
- 2026-11-07: UI: `Sheet` and `StatusIndicator` now come from `@leonardschwier/leoforma` (the app copies and their CSS are removed). The "Unsaved" indicator keeps its accessible name "Unsaved changes" through a `role="group"` wrapper, and `CaptureSheet` imports `overlayBackButton` itself so the Android back button still dismisses the topmost overlay. App.tsx and CaptureSheet.tsx were also formatted with prettier (no behavior change).
- 2026-11-07: Removed the never-published `website/` directory and the `gh-pages.yml` workflow; the README is the project's front page. Vitest and ESLint now skip `.claude/` (Claude Code worktrees), so a local run no longer executes copies of the tests. No application behavior changed.
- 2026-11-07: Build: `@leonardschwier/leoforma` is now installed from the 0.2.0 release asset (`leonardschwier-leoforma-0.2.0.tgz`) instead of a GitHub tag archive, so the lockfile integrity no longer depends on archive bytes. The two Flatpak offline-cache entries were replaced, and `scripts/flatpakSources.js` now also checks every cache index entry (path, sha1 prefix, and a matching file entry with the same integrity). No application behavior changed.
- 2026-11-07: Process: `scripts/check-rules.mjs trailers` (pre-push and the Rules workflow) requires `Legal-Check: N verified, M fixed, 0 open` when text, asset, doc or dependency files change, `Database-Review:` for schema or migration files, and `Review:` (reviewer model or `self-review` with a reason) for trust-boundary, workflow, hook or constitution files. No application behavior changed.
- 2026-11-07: Process: `scripts/check_ledger_evidence.py` requires every item newly marked done to carry a hosted workflow run id (or the words `hosted CI unavailable`) in its finish note. It runs in `agent-policy.yml` on every push and pull request, and a weekly `ledger-audit` job checks everything finished on or after 2026-11-08. No application behavior changed.
- 2026-11-07: Release workflow: the macOS DMG is now attached to the release. The `macos-dmg` artifact keeps its `dmg/` subfolder (it uploads the DMG and the `.app` together), so the publish pattern `artifacts/macos-dmg/*.dmg` matched nothing and the DMG was silently omitted; the pattern is now `artifacts/macos-dmg/dmg/*.dmg`. No application behavior changed.
- 2026-11-07: Release workflow: the rolling `dev-build` is now a normal release marked Latest (`make_latest`) instead of a prerelease, so the Releases page and Obtainium show the newest build; the outdated `v1.0.0` release and tag were removed. No application behavior changed.
- 2026-11-07: Security: `list_dir` now checks both `path` and `workspaceRoot` against the native `ActiveWorkspaceRoot` (or the app config dir) like its sibling read commands, so a compromised webview can no longer list an arbitrary directory by passing the same value twice. No change for normal workspace use.
- 2026-11-07: Build and process: the pre-commit and CI secret scan no longer flags the ledger helper's own 32-hex claim token in `ROADMAP.md` `agent-state` lines (`lineSecretProblems` in `scripts/check-rules.mjs`); real secrets on those lines or elsewhere are still flagged. No application behavior changed.
- 2026-11-07: Fixed after the Leoforma move: the Ocean, Forest and Plum accent choices now set Leoforma's `--ds-color-accent*` tokens, so Leoforma's Button and other shared components follow the workspace accent as the app's own controls do. Without it they stayed on the default gold. Added `src/styles/theme.test.ts` (FR-THEME-002 is the setting).
- 2026-11-07: Build: removed the in-repo design system copy `packages/design-system` and its vitest exclusion; Leoforma is the only source. No application behavior changed.
- 2026-11-07: Appearance: the app's tokens, fonts and shared controls now come from Leoforma. The palette is Leoforma's Folio theme (warm paper light, deep teal dark) instead of the earlier neutral one; the interface and reading fonts are bundled Figtree and Literata. Button, IconButton, Dialog, Menu, Tooltip, SegmentedControl, Spinner and the overlay stack are Leoforma components; the Android back button is wired to its overlay stack by `src/ui/overlayBackButton.ts`. No data, setting or command changed.
- 2026-11-07: Build: the app depends on `@leonardschwier/leoforma` (public design system, release tarball of tag v0.1.1 with built `dist/`, integrity pinned by `package-lock.json`, `allow-remote=root` in `.npmrc`; installs without a build step and offline from the npm cache, and `flatpak/node-sources.json` lists it). Not yet imported by any source file. No application behavior changed.
- 2026-11-07: Web clipper now works in Chrome (listeners reply through `sendResponse`, scripts fall back from `browser` to `chrome`, Firefox manifest keys added, FR-CLIP-002/003); install and test notes added. The website uses relative URLs so it works under the project Pages path, its feature list is now a short code-checked list, and unverified claims (store availability, dictation, counts) were narrowed.
- 2026-11-07: Build and process: Playwright end-to-end smoke suite (`tests/e2e`, 14 journeys) and a required `e2e` job in `ci.yml` that uploads traces on failure. No application behavior changed.
- 2026-11-07: Crash hardening (Android): `pickFolder` and `exportHtml` reject instead of throwing when the device has no document picker; share-intent extras are read defensively and styled text is kept; a restored activity no longer replays its share intent; `onNewIntent` is null-safe.
- 2026-11-07: Desktop "Import Markdown vault..." command (`import_markdown_vault`, `cancel_markdown_import`, setting `markdownImportEnabled`, FR-IMPORT) copies a vault folder into `Imported/<name>`, converts three syntaxes and reports every outcome.
- 2026-11-07: Build and process: versioned git hooks (pre-commit, commit-msg, fast pre-push) enabled through `npm run hooks:install`, `scripts/check-rules.mjs` mechanical rule checks, `scripts/guard-command.mjs`, and the `rules.yml` CI workflow. No application behavior changed.
- 2026-11-07: Crash hardening (frontend): Preview falls back to escaped plain text when the Markdown parser throws on pathological nesting; clipboard writes, workspace search and first-level tree expansion no longer reject unhandled. Records the behavior of commit 0e80cd1.
- 2026-11-07: Quick Capture gained an optional per-capture Template select (existing templates folder, placeholders {{content}} {{title}} {{url}} {{date}} {{time}}); None keeps the plain format.
- 2026-11-06: Fixed a temp-file name collision in `write_file_atomically` (native atomic overwrite): two writes to the same target in the same millisecond on one process could silently overwrite each other's in-flight temp file, so the loser's rename failed with a spurious error while the winner's reported success actually held the other call's content. Temp names now carry a per-process monotonic sequence number as well as the existing timestamp/PID, so no two calls can collide. No caller-visible behavior change. Added FR-FS-013.
- 2026-11-06: First version, written from the code on main at application version 1.0.0.
- 2026-11-07: Release workflow: the publish job now runs in a concurrency group per release (tag, or dev-build) with cancel-in-progress false, so overlapping runs no longer race on release assets. No application behavior changed.
- 2026-11-07: Process: `ci.yml`, `rules.yml` and `agent-policy.yml` also run on `merge_group`, and `agent-policy.yml` no longer filters pull requests by path, so a required check is never skipped for the merge queue (`documentation/BRANCH_MODEL.md`). No application behavior changed.
- 2026-11-07: Process: the ownership ledger (claims, renewals, handoffs, finishes) moves to the `agent-ledger` branch; `ROADMAP.md` on main is a lagging snapshot, and the scheduled `ledger-audit` job in `agent-policy.yml` checks out the ledger branch (`documentation/BRANCH_MODEL.md`). No application behavior changed.
- 2026-11-07: Security: desktop `set_active_workspace_root` now accepts only roots in a native workspace grant registry (`workspace-grants.json` in the app data dir), filled by the new native `pick_workspace_folder` command and seeded once from the legacy `config.json` profiles; any other path is refused (FR-WS-013).
- 2026-11-07: Docs: `CHANGELOG.md` no longer lists Android camera capture (no camera code exists) or macOS Quick Look (source only, not built or bundled by any workflow) as shipped; `packaging/STATUS.md` is rewritten in English for `VERSION` 1.0.0 (resolves DD-03); `packaging/f-droid/README.md` states 1.0.0 / 10000 and that the `v1.0.0` tag was deleted; the README Obtainium note says what is unverified.
- 2026-11-07: Security: `init_speech_recognition` takes a model name from the allow-list `tiny|base|small|medium` and loads `<app_data_dir>/whisper-models/ggml-<name>.bin`; `check_whisper_models` takes no argument and probes that directory. A renderer can no longer make the native side open an arbitrary file.
- 2026-11-07: Security: `npm audit fix --omit=dev` cleared all 8 known vulnerabilities in the production dependencies (2 critical: `dompurify` 3.4.17, `@capacitor/android` 7.6.10; `mermaid` 12.3.0 with `chevrotain` 13.2.0 and `lodash-es` 4.18.1; `katex`). `flatpak/node-sources.json` was regenerated. New workflow `audit.yml` fails on high or critical advisories. Mermaid rendering is unchanged by design; the 3282 tests and the build pass.
- 2026-11-07: Packaging: `snap/snapcraft.yaml` and the draft Homebrew cask now declare version 1.0.0 like `VERSION`; the Flatpak README no longer refers to a `v0.1.0` tag that was never cut. No application behavior changed.
- 2026-11-07: Dependencies: 20 minor and patch updates within their declared ranges (CodeMirror, Capacitor core, cli and filesystem, pdfjs-dist, katex, vite, vitest, eslint, prettier and others) and two in `tests/e2e`; the Tauri JavaScript packages stay pinned to their Rust crate versions and all major versions are left alone. No application behavior changed; 3283 tests and the build pass.
- 2026-11-07: Security (Android): shared streams are staged only from another app's `content://` URI, so a sender can no longer make the exported `MainActivity` read `file://` paths or the app's own provider; the unused `FileProvider` and its `file_paths.xml` (which mapped the whole external storage) are removed. Unit-tested in `NativeBoundaryPolicyTest`; not exercised on a device.
- 2026-11-07: Desktop: new palette command "Export note to PDF…" opens the print dialog on a paginated A4 document (page-break rules, wrapped code, scaled images and diagrams, KaTeX styles, images inlined, waits for images and fonts) named after the note; the shared print stylesheet also gained the page-break rules. Android is unchanged.
- 2026-11-07: Formatting: prettier was applied to the whole tree in one mechanical commit (311 files). Behavior is unchanged except the wording of the "Couldn't open ..." error notices in the file tree, sidebar, backlinks, graph, canvas, collections, diagnostics and task hub, where a dash became a colon, and one default-app hint in settings.
- 2026-11-07: Process: `rules.yml` and the pre-push hook run `check-rules.mjs reflection`, which fails a push that archives a spec under `spec/completed/` without a `Reflection:` line. No application behavior changed.
- 2026-11-07: Dependencies: `tokio` 1.53.1 to 1.54.1 (RUSTSEC-2026-0386, unsound) in `src-tauri/Cargo.lock`; `flatpak/cargo-sources.json` regenerated. No application behavior changed; 134 Rust tests pass.
- 2026-11-07: Process: the root `package.json` gains `test:e2e` (`npm --prefix tests/e2e test`), so the pre-push gate runs the Playwright smoke suite when a browser is installed. No application behavior changed.
- 2026-11-08: Process: the Playwright e2e config takes its preview-server port from `E2E_PORT`, or derives one per run from the process id, and reuses a running server only when `E2E_PORT` is set, so concurrent pre-push gates no longer collide. No application behavior changed.
- 2026-11-08: Process: the typing freeze in the e2e editor test is characterised (a Chromium style and layout storm that no script causes; it also occurs in Chromium 158 and in a headed browser) and documented in its spec; the autosave test keeps inserting text in one input event. No application behavior changed.
- 2026-11-08: Build and process: the legacy Python Playwright script `tests/ui` (about 27 tests, a Tauri mock, `record_demo.py`) is removed after each of its tests was mapped to a `tests/e2e` journey or dropped; one journey is added for nested headings, inline code and block quotes. ESLint no longer walks `tests/e2e/playwright-report` and `tests/e2e/test-results`. No application behavior changed.
- 2026-11-07: Security tooling: `eslint-plugin-security` joins `npm run lint` (new dev dependency, shipped code only) and the `codeql` and `semgrep` workflows are added. One real defect was fixed: stripping trailing newlines from capture content used a backtracking regex that needed about 8 seconds for 60,000 newlines followed by text; `src/lib/trimTrailingNewlines.ts` does it in linear time. No other behavior changed.
- 2026-11-07: Process: `.github/pull_request_template.md` (Summary, Evidence, Merge danger, evidence trailers) replaces the checklist template, `skills/pull-request-delivery.md` has the agent fill it into its `--body-file`, and `rules.yml` gains a `pr-body` job (`check-rules.mjs prbody`, body read from `PR_BODY`) that fails a pull request without the three headings. No application behavior changed.
- 2026-11-08: Documentation: the README screenshots move from `assets/screenshots` to `documentation/screenshots` (new: command palette) and the Flatpak metainfo screenshot URLs follow. No application behavior changed.
- 2026-11-08: Process: the Rules workflow and the pre-push hook run `check-rules.mjs glossary`, which fails a spec newly archived under `spec/completed/` without a `Glossary:` line; `GLOSSARY.md` holds the shared terms.
- 2026-11-08: Android lint: new `android-lint.yml` workflow runs `./gradlew lint` and uploads the reports. The first hosted run (AGP 8.7.2) found 0 errors and 36 warnings, none about the manifest, exported components or permissions. Fixed: three `DefaultLocale` warnings (`toLowerCase()` on file names now uses `Locale.ROOT`, so a Turkish default locale cannot break the `.md` extension checks). Baselined in `android/app/lint-baseline.xml`, 33 warnings, each group reviewed: `GradleDependency` (4; androidx bumps are the Dependabot and Capacitor upgrade path, not a lint concern), `UnusedResources` (5; Capacitor template files `activity_main`, `config.xml`, two strings and one style, kept so `cap sync` stays clean), `IconLauncherShape`, `IconDuplicates`, `IconDuplicatesConfig`, `IconDipSize`, `IconLocation` (13; stock Capacitor launcher and splash bitmaps, owned by the icon item), `MonochromeLauncherIcon` (2) and `ObsoleteSdkInt` (1) (cosmetic, themed-icon work is a separate item), `HardcodedText` (7; widget preview text in layouts, to move into string resources with the widget localisation), `Overdraw` (1; widget background is intentional). Any new finding fails the job. No application behavior changed.
- 2026-11-08: Process: `rules.yml` and the pre-push hook run `check-rules.mjs shape`, which fails when a skill lacks frontmatter with name and description or exceeds 200 lines, or when AGENTS.md exceeds 40 or CONSTITUTION.md exceeds 200 lines. No application behavior changed.
- 2026-11-08: Security: published Android builds are no longer signed with the public debug keystore. The release job signs `assembleRelease` from four repository secrets, or publishes no Android asset and says why; the publish job fails on any APK with the debug certificate (`scripts/verifyApkNotDebugSigned.mjs`). The `DEBUG-UNSIGNED` asset is gone. Owner action: add the four secrets (see `packaging/STATUS.md`); until then the Latest release has no APK.
- 2026-11-08: Desktop: the ten scoped file commands (`*_workspace_*`, `trash_path`) refuse a `workspace_root` that is not the native `ActiveWorkspaceRoot`, or any root while no workspace is open (audit finding F1, KG-001 resolved). The invoke arguments are unchanged.
- 2026-11-08: Security: the desktop capability file no longer grants any `fs:` permission, and the workspace grant registry file name (`workspace-grants.json` and spellings sharing its prefix) is refused by the unscoped and both scoped path gates, so the webview cannot read or rewrite the registry even where the app data dir equals the app config dir (Windows, macOS). Audit finding F2, KG-013 resolved.
- 2026-11-08: Release: the publish gate and the signed android job read the debug certificate SHA-256 with a whitespace-tolerant pattern. `keytool` indents the line with a tab, so the old pattern found nothing and the publish job failed on every main commit after the signing change, leaving the rolling dev-build stale. A clear error is printed when the certificate cannot be read. No application behavior changed.
- 2026-11-08: Security: the inert `tauri-plugin-fs` is no longer registered and `tauri-plugin-fs` and `@tauri-apps/plugin-fs` are removed from `Cargo.toml` and `package.json` (the lockfiles and the Flatpak npm source list follow). The crate remains in `Cargo.lock` only as a library of `tauri-plugin-dialog`, which exposes no file command. Guarded by `scripts/noFsPlugin.test.js`.
- 2026-11-08: Security (macOS Quick Look source, unbuilt and unshipped): `LeothecaMarkdownQLPreviewGenerator.m` and its Python reference in `scripts/test_ql_converter.py` escape `"` as `&quot;` so a link target cannot end the `href` attribute. No CI job builds the generator, so the Objective-C change is untested. No application behavior changed.
- 2026-11-08: Packaging (snap draft, unbuilt): `snap/snapcraft.yaml` drops the `network` plug and installs Node.js from a pinned, SHA-256-verified release archive (amd64, arm64) instead of piping the nvm install script into bash; `scripts/test_snapcraft.py` guards both. No CI job builds the snap, so the build is unverified. No application behavior changed.
- 2026-11-08: Packaging: the draft `snap/snapcraft.yaml` now declares `build-snaps: [rustup]`, because its build script calls `rustup` but nothing provided it. The snap is still not built by CI and was not built here. No application behavior changed.
- 2026-11-08: Security (dev dependencies): `npm audit fix` updated transitive dev packages in `package-lock.json` (brace-expansion, source-map-js, zod, minimatch and glob), clearing the 3 high findings; `flatpak/node-sources.json` regenerated. The remaining moderate findings in the eslint and typescript-eslint stack are accepted dev-only risk in `skills/security-and-static-analysis.md`. No application behavior changed.
- 2026-11-08: CI: the AppImage smoke job and the Android job cache the Tauri bundling tools (`~/.cache/tauri`) and the Gradle wrapper distribution (`~/.gradle/wrapper/dists`) with `actions/cache`, run a `./gradlew --version` warm-up, and run `tauri build` through `scripts/retry.sh` (three attempts, 20 s and 60 s apart, last exit code returned); the gitleaks and cargo-audit workflows retry their pinned binary downloads the same way, with the SHA-256 check after the download. Only the tool downloads are made resilient; compile and test failures still fail. No application behavior changed.
- 2026-11-08: Packaging (Android): when the four signing secrets are absent, the `android` job of `release.yml` now signs the release APK with a throw-away keystore made by `keytool` inside the job (random password, masked, never stored, new key every run) and the `publish` job attaches it as `leotheca-<tag>-android-TEST-ephemeral-key.apk`, with a test-build note in the release body. A build signed with the secrets keeps `leotheca-<tag>-android.apk`; a partial secret set fails the job. The debug-certificate gate is unchanged. Not run on a hosted runner yet.
- 2026-11-08: Security (dev dependencies): a root `overrides` entry pins `minimatch` to `^11.0.5`, the first line outside GHSA-g3hv-75wg-m249 (affects `>= 7.0.0, < 11.0.1`). The newest `eslint`, `@eslint/config-array` and `@typescript-eslint/typescript-estree` still depend on `minimatch ^10`, so no eslint or typescript-eslint major clears the advisory; `npm audit` now reports 0 vulnerabilities, with lint, 3328 unit tests, `tsc`, the build and the end-to-end suite unchanged. `flatpak/node-sources.json` regenerated. No application behavior changed.
- 2026-11-08: Packaging (Android): `scripts/verifyApkNotDebugSigned.mjs` now also reads the `V2 Signer: certificate DN/SHA-256 digest` lines that newer Android build-tools print, after the first Release run on main failed with "no signer certificate found" on a correctly signed test APK. The gate stays fail-closed and still rejects the debug certificate in either format.
- 2026-11-08: Security tooling: the `cargo-audit` finding RUSTSEC-2024-0429 (`glib` 0.18.5) is documented as not fixable yet, because every Tauri Linux crate (tauri 2.12.5, wry 0.57.1, tao 0.37.2, muda 0.21.2) still requires gtk-rs 0.18; no code or dependency changed. The revisit check is a roadmap item.
- 2026-11-08: Documentation: the PDLC Security tooling row records the open `glib` advisory (RUSTSEC-2024-0429) and why it waits on gtk-rs 0.20 in Tauri; no code changed.
- 2026-11-08: CI: the release workflow's `linux`, `windows` and `android` jobs cache the Tauri bundling tools and the Gradle wrapper distribution and run `tauri build` and a `./gradlew --version` warm-up through `scripts/retry.sh`; `documentation/TESTING.md` documents the caches and the retry rule. No application behavior changed.
- 2026-11-08: Docs: the npm audit notes in `skills/security-and-static-analysis.md` and `documentation/AGENTIC_PDLC.md` now say that `npm audit` reports 0 after the `minimatch` override, replacing the accepted dev-only risk text. No application behavior changed.
- 2026-11-10: Quick-create commands (Ctrl+N, palette New note, New canvas, New drawing, the `new-note` automation command) report a failed create or open to the user instead of ending as an unhandled promise rejection (FR-FS-014, `src/app/quickCreate.ts`); a tree refresh that fails after the new file was written no longer counts as a failed create (`src/workspace/fileTreeStore.ts`); no format or bridge contract changed.
- 2026-11-12: Tooling: `android/gradlew.bat` is stored with LF line endings; its CRLF copy made git list it as modified whenever it re-read the file (in a fresh clone and after any touch), which stopped the ledger helper. `.gitattributes` still gives Windows batch files CRLF in the working tree, and `scripts/lineEndings.test.js` (with `scripts/lineEndings.js`) fails when a tracked text file has CRLF in the index. No application behavior changed.
- 2026-11-18: Settings (app configuration): a `config.json` that exists but cannot be read (permission, I/O or encoding error, an unresolved path) and one written by a newer build (`version` above 2) are no longer replaced by defaults or by one migrated profile on the next settings write. Both are flagged corrupt, so the existing warning shows and only **Rewrite app configuration** writes the file; only a read error that says the file is missing is a first launch (FR-SET-012, `src/settings/globalConfig.ts`).
- 2026-11-19: Settings and bookmarks: a workspace `settings.json` or `bookmarks.json` that exists but cannot be read (permission, I/O or encoding error), and a `bookmarks.json` that is not a JSON array, are no longer replaced by defaults or an empty list on the next write. Settings use the existing corrupt flag and **Rewrite settings file**; bookmarks get an unreadable flag, a notice in the bookmarks panel and **Rewrite bookmarks file**. Only a read error that says the file is missing, including the Android workspace bridge's `"<name>" was not found.`, is a first use; a bookmark added before the list was loaded keeps the saved ones, and a write that would run on an empty or reloading list is skipped (FR-SET-013, FR-BOOK-004, `src/settings/workspaceSettings.ts`, `src/bookmarks/store.ts`).
- 2026-12-05: Build and process: adopted the agentic-pdlc factory v1.1.0. Code carries no comments (tool exceptions live in `vitest.config.ts`, `eslint.config.js` and `eslint-suppressions.json`); the shared ESLint config bans timers, effects and `any` outside designated modules with existing uses recorded as shrink-only suppressions; ignored CI failures, a skipped test and fixed sleeps were removed; `npm audit` in `rules.yml` now fails on high or critical; `ci.yml` gains the required `factory` job and `failure-patterns.yml` seeds recurring CI failures as roadmap items. `pdfFileName` replaces control and reserved characters without a regular expression, with the same result, and the preview runs DOMPurify at the render sink, after search highlighting, instead of before it (the removed `nosemgrep` comment had hidden that sink from semgrep). The mermaid SVG sanitizers strip event-handler attributes until none is left, not in one pass. No application behavior changed.
- 2026-12-12: Search and link suggestions: the fuzzy matcher also folds ligatures and special letters (ß, æ, œ, ø, ł, đ, ð, ħ, ı, þ) so `strasse` finds `Straße` and `lodz` finds `Łódź` (FR-UI-002, `src/fuzzyMatch.ts`).
- 2026-12-12: Security hardening: eight regular expressions that the unsafe-regex lint rule flagged are replaced by simpler patterns plus small string scans (number and datetime inference, generic pasted-image names, the front matter block finder, preview image targets with a title, the export tool's img tag finder, Markdown link targets in the rename plan, inline tag extraction). Results are unchanged except that the export tool stops rewriting image tags after an img tag whose quotes never close (`src/collections/collectionTypesInference.ts`, `src/editor/attachments.ts`, `src/editor/frontmatterEdits.ts`, `src/editor/MarkdownPreview.tsx`, `src/export/exportNoteHtml.ts`, `src/refactor/renamePlan.ts`, `src/tags/tags.ts`).
- 2026-12-12: Interface language: with German chosen, the shortcut names, the Link Diagnostics list in Health, the "Open with" steps, the workspace icon names in the profile select and the Cancel and Confirm buttons of the name prompts and the shared confirm dialog are German; English output is unchanged and the shortcut search matches both languages (FR-I18N-005).
- 2026-12-12: Search ranking: relevance mode adds a name-exact, name-prefix, word-start and repeated-content bonus on top of the score and orders equal scores by recency, name and path (FR-SEARCH-007, `src/workspace/searchQuery.ts`).
- 2026-12-12: Security hardening: the search-query highlight in the preview and the raw HTML block scan in the table scanner no longer build a regular expression from text at run time; they compare case-insensitively with plain string scans. Matching, the literal treatment of regular-expression characters in a query and the closing-tag rules are unchanged (FR-VIEW-009, `src/editor/MarkdownPreview.tsx`, `src/markdown/tables.ts`).
- 2026-12-12: Search: a single plain term finds notes by a dense subsequence of their name when it is not a substring, after all substring hits and capped at 20 (FR-SEARCH-008, `src/workspace/searchQuery.ts`). Link suggestions already use the subsequence matcher.
- 2026-12-13: Search: a single plain term of at least 4 characters also finds notes with a word one edit away (swap, substitution, insertion, deletion) in the name or the content, after all other hits and capped at 20 (FR-SEARCH-009, `src/workspace/searchQuery.ts`).
- 2026-12-25: Packaging from the owner-requested review. The three builds that call `cargo build --release` without the Tauri CLI (`flatpak/com.leonardschwier.leotheca.yml`, `snap/snapcraft.yaml`, `scripts/build-appimage.sh`) pass `--features tauri/custom-protocol`. Without that feature the Tauri build script compiles the development configuration, and the binary loads the interface from the development server address instead of the embedded files. `scripts/packagingReleaseBuild.test.js` fails when a packaging file calls `cargo build` without the feature. The AppImage, deb, rpm, Windows and macOS builds use the Tauri CLI, which sets the feature itself, and are unchanged.
- 2026-12-25: Build: the `overrides` block of `package.json` pins `node-html-parser` to 9.0.23 or later, and the lockfile moves `es-toolkit` (bundled through `mermaid`), `parse5` and `semver` to patched versions, so `npm audit --audit-level=high` reports nothing again. `flatpak/node-sources.json` is regenerated from the new lockfile. The override touches only the prerender helper of the Vite Preact preset, which this build does not switch on. No application behavior changed.
- 2026-12-25: CI from the owner-requested review. Actions outside the `actions` and `github` owners are pinned to a full commit SHA in every workflow, and `scripts/check-rules.mjs workflows` refuses a tag or branch for them. The `CI` workflow runs for pull requests and for pushes to `main` (no longer for every branch push), and a new push to a pull request cancels the run it supersedes. The AppImage smoke step fails unless the app is still running at the 15 second timeout (before, an immediate exit with status 0 passed). The AppImage build in `ci.yml` and `release.yml` removes only the old bundle directory instead of running `cargo clean`, so the restored Rust cache is used. The `factory` job pins the shared checks to release v1.4.0 and also runs `baselines`.
- 2026-12-25: Backend hardening (`src-tauri/src/commands.rs`, `workspace_mutations.rs`, `external_open.rs`): the unscoped path gate refuses any path with a `..` segment before it touches the file system (a `..` behind a missing folder used to pass the check and write outside the workspace); rename, trash and permanent delete act on a symlink itself and not on its target, and refuse the workspace root; trash refuses a `.trash` folder, or a folder inside it, that resolves outside the workspace; saves write a temporary file, flush it to disk, keep the Unix permissions of the replaced file, write through a symlinked note, remove the temporary file on failure and work for file names near the 255-byte limit; the four workspace walks share one walker that does not descend into symlinked folders and skips an unreadable subfolder instead of failing; `export_text_file_via_dialog` and `pick_and_read_external_markdown_file` are async so their blocking dialogs do not run on the main thread.
- 2026-12-25: Data safety and correctness from the owner-requested review. Capture: `appendToInboxNote` treats only a missing file as an empty inbox and rethrows every other read error before anything is written (`src/capture/captureCommit.ts`); `headingInsertCommit` does the same. Custom CSS resolves its path with `resolvePathWithinWorkspace`, so the configured file loads (`src/settings/customCss.ts`). Pasted and dropped attachments are inserted with a percent-encoded link destination and the preview decodes local image destinations before the containment check (`src/editor/attachments.ts`, `src/editor/MarkdownPreview.tsx`). Backlinks and graph edges use the parsed note target, so links with a label, heading or block count; the link index cache version is 9 (`src/linking/store.ts`). The signal subscriptions of `App` and `SettingsPanel` use `useSignalEffect`, one per mounted component. Android bridge (`src/workspace/capacitorBridgeImpl.ts`): the walk cache keeps separate lists for all files, Markdown files and entries, every mutation invalidates it and a walk that started before a mutation is not stored; trash renames at the source before it moves when the name is taken in `.trash`; workspace statistics read through `readTextFilesBatch` and skip unreadable notes. Android native: text reads decode UTF-8 strictly (a single read rejects, a batch read returns null), and `writeTextFile` and `createTextFileNew` reject a call without `contents`. At startup an unreadable last active note no longer drops the workspace (`src/settings/store.ts`).
- 2026-12-25: Rename, preview links and link index from the owner-requested review. Rename (`src/refactor/renameExecutor.ts`, `renamePlan.ts`, `useRenamePreview.ts`): all link edits of a note are applied in one pass from the end of the note, each edit is checked against the text the preview showed, and a note that changed since the preview stops the rename before anything is written; a rollback restores only notes that still hold the rewritten text. Markdown links are matched by their resolved path, not by file name; links with a URL scheme are never rewritten; fragment, query and title are kept and the new destination is percent-encoded. The name collision check runs before any link is rewritten and again on Apply (`src/workspace/entryNames.ts`); a failed Apply keeps the dialog open with the error. Rewrites of open notes go through the save coordinator, and `holdPath` stops saves to the old path during the native rename and moves unsaved text to the new path (`src/workspace/saveCoordinator.ts`, `src/workspace/renameWithOpenTabs.ts`). The link index is built when a workspace opens and is refreshed before a note rename (`ensureFreshLinkIndex`); `resetLinkIndexCache` cancels a running build and clears the index (`src/linking/store.ts`). Preview (`src/editor/previewLinks.ts`, `previewSanitizer.ts`, `MarkdownPreview.tsx`): a click on a relative link to a file in the workspace opens it in the app, with heading or block; links with other schemes and links that leave the workspace do nothing; on desktop web and mail links do nothing until an external opener exists; the sanitizer removes `style`, `form`, `button`, `textarea`, `select`, `iframe`, `object`, `embed`, `link`, `meta`, `base` and every `input` that is not a checkbox. A failed workspace switch restores access to the previous workspace before it is shown again (`src/settings/store.ts`, `src/workspace/workspaceTransition.ts`).
- 2026-12-25: Preview sanitizer, structure only: `MarkdownPreview.tsx` creates the DOMPurify instance for its render site in the same file and gives it the shared hooks and options of `src/editor/previewSanitizer.ts` (`addPreviewHooks`, `PREVIEW_SANITIZE_OPTIONS`), because the Semgrep rule for `dangerouslySetInnerHTML` only accepts a sanitizer that it can trace inside the file. The sanitized output is the same.
- 2026-12-25: Android from the owner-requested review, second part. Shared images are stored in the attachments folder and linked from the captured note; a failed attachment stays queued with its staged file. Each share has its own queue entry and reaches a running app. Pending captures survive a restart. Saves are journaled in app-private storage and a cut-short document is restored. `new-note`, `read-current-note` and `insert-heading` links ask first unless they come through the non-exported `TrustedLaunchActivity`; `insert-heading` works now. File methods accept only URIs inside a persisted folder grant. Cloud backup and device transfer are off. Folder lists use one query per folder. The "View note" widget and `setViewNote` are removed, because nothing in the app could choose its note.
- 2026-12-25: Desktop from the owner-requested review, second part. Workspace files reach the webview through the application's own handler for the `asset` scheme (`src-tauri/src/workspace_files.rs`): every request is checked against the active workspace root with canonical paths, files outside it and hidden files are refused, and single byte ranges are served. The built-in asset protocol of Tauri is off; its scope could never allow a folder again after a workspace switch. A folder gets a grant only from the native folder dialog or as the folder of a file that the native side opened (`grant_external_file_folder`). Before the window closes, pending saves are written; after a failed save or 5 seconds the user decides (`src/app/windowClose.ts`), and a tab with a save error asks before it closes. `open_external_link` hands only http, https and mailto links to the system, after a click in the preview. Start arguments accept `file://` addresses and paths relative to the directory of the caller, also in a running app. `rename_path` and `delete_path_permanent` refuse the workspace root, the config folder and their parents. File commands run off the main thread. `default_handler.rs` and the unused global-shortcut plugin are removed (KG-008).
- 2026-12-25: Rename, paste and preview from the owner-requested review, second part. A rename of a note or a folder plans every changed link (wikilinks with a path and Markdown links into, out of and inside the renamed item) as one previewed change; the link index stores the local Markdown targets of each note (cache version 10), so notes that hold only Markdown links are found. The links are written before the native rename and put back when it fails, in every note that still holds the rewritten text. After a successful rename the stored paths in bookmarks and collection filters follow; a file that cannot be read stays untouched and is reported (`src/workspace/renameWithOpenTabs.ts`). An embed stays an embed. A pasted or dropped image goes into the note that was active at the paste, also after a tab change. The preview keeps an allowlist of inline CSS properties and drops the app classes that are styled `position: fixed`; a test compares that list with the style sheets (`src/editor/previewSanitizer.ts`). Mermaid renders its labels as SVG text, because HTML labels were removed by sanitizing. The unused rename journal, folder operations and metadata migrator are removed.
- 2026-12-25: Packaging and CI from the owner-requested review, second part. AppImage: `scripts/patch-appdir-desktop.sh` sets `Exec=leotheca %u` in the AppDir before it is packed and fails when the entry has another shape; it replaces a script that changed an extracted copy and never the AppImage. PDF: `public/pdfjs` is an exact copy of the installed `pdfjs-dist`, made by `npm run sync-pdfjs` and enforced by `scripts/pdfjsAssets.test.js`; before, the JPEG 2000 and JBIG2 decoders were older than the library and two licence files were missing. Snap: `snap/snapcraft.yaml` uses the `gnome` extension on `core24`, builds the frontend, and is built by `snap-build.yml` for pull requests that change `snap/`. macOS: with all six signing secrets set, the Tauri bundler signs, notarizes and staples the app before it packs the DMG, and the job then notarizes the DMG and checks both; without the secrets the build stays unsigned as before. The two store submission workflows start for pull requests that change the Flatpak manifest or the F-Droid recipe; the branches that started them no longer exist. The weekly ledger audit runs the checks of `main` on the ledger branch and accepts hosted run ids that were added later to the handoff file of an item; the check at finish time is unchanged. The shared lint rules are installed from the release asset of agentic-pdlc v1.4.0 instead of from Git.
- 2026-12-25: The Flathub submission manifest pins `3753600b`, whose lockfiles match the generated source lists.
- 2026-12-25: Remaining review findings. Shared text up to 512 Ki characters is queued; before, text over 32 KiB was lost. A full list leaves further shares in the Android queue. On macOS, Quit in the application menu closes the window through the same save check as the close button (`src-tauri/src/quit_menu.rs`); quitting from the Dock or by logging out still ends the app at once. The HTML and PDF export read images through the file bridge, because the page policy blocks requests to the `asset` scheme, and accept the Windows form of its addresses. Only visible image files inside the active workspace are embedded. Renaming an image updates the Markdown links to it. `snap-build.yml` installs and starts the snap.
- 2026-12-25: `snap-build.yml` starts the installed snap in the systemd user session of the runner, because `snap run` needs one, and waits for a visible window.
<!-- change-log:end -->

### Workspace restore and link compatibility

Image tabs restore without a text read. Backlinks prefer the structured note target, then try the literal link when no note or alias matches. Desktop text and binary saves validate the resolved destination and refuse a new symbolic link at the final write. If the original link changes after validation, the save still uses the previously validated destination. This check does not lock parent directories.
