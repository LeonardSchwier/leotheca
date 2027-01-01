# Changelog

## Unreleased

- Updated KaTeX to 0.19.5 for math preview and the offline Linux build.
- Updated the desktop runtime and fixed the offline package lists for Flatpak builds.
- You can now shrink the desktop window to 360 px wide.
- See which suggested note could not be opened and try another from the workspace home.

## 2.0.0

- Start a note or reopen a recently edited file from the workspace home screen.
- On phones, search and switch between writing and reading from one row. Open More actions for note details and other tools.
- Choose or reconnect a folder from a simpler welcome screen.
- Load the offline PDF viewer only when opening a PDF.

### Fixed

- Active image tabs reopen without text decoding. Backlinks support literal note names with a hash or pipe. Desktop saves use the validated destination of an internal link.

### Added

- **Interface language: shortcuts, Health and shared buttons**: With German chosen, the shortcut names (Settings and the Markdown help), the Link Diagnostics list in Health, the "Open with" steps, the workspace icon names in the profile select and the Cancel button of the name prompts and of the confirm dialog now speak German. English stays exactly as it was, and the settings search finds a shortcut by its name in either language. Still English: the editor, the other dialogs and menus, the command palette and the error text that the settings store reports.
- **Interface language: Settings, sidebar and tabs**: With German chosen, the Settings panel (category list, section names, every setting and its explanation, the Workspace profiles and workspace statistics parts), the sidebar (toolbar buttons, search field, sort hints, the new note, new folder, rename and permanent-delete prompts) and the tab bar (close buttons, the pinned label and the tab menu) now speak German. English stays exactly as it was. The settings search finds a setting by its name in either language, so a German reader can still type an English term from the documentation. Still English, and following in later steps: the editor, the other dialogs and menus (including the Cancel button of the name prompts), the command palette, the list of Health findings, the shortcut names, the steps under "Open with", the workspace icon names and the error text that the settings store reports.
- **Interface language (first slice)**: Settings, Appearance has a new Language row with "Follow System", "English" and "Deutsch". The choice is saved in the app configuration, applies at once and also sets the document language. The first-run and workspace-recovery dialog is available in German; the rest of the interface stays in English until it moves over in later steps. Behind it is a small typed translation layer (`src/i18n/`) that falls back to English for any missing text and never expands a workspace name that happens to contain braces.

### Changed

- **Long shared texts are kept**: Text over 32 KiB that you share to the Android app is no longer lost.
- **Cmd+Q saves first**: On macOS, Quit in the app menu now saves your changes before the app ends, as the close button does.
- **Images in exported HTML and PDF**: On the desktop, the export now contains the local images of a note.
- **Renamed images keep their links**: When you rename an image, Leotheca shows and updates the links to it.
- **Images shared to the Android app are saved**: The image goes into the attachments folder and the note links to it. If one image cannot be saved, it stays in the list of pending captures.
- **Sharing works while the app is open**: Leotheca now receives a share when it already runs, and several shares in a row are all kept.
- **Pending captures survive a restart**: The list of pending captures was emptied each time the app started.
- **Interrupted saves on Android are repaired**: If the app stops in the middle of a save, the note is completed at the next start.
- **Links ask first**: A link from outside the app can create a note, copy the open note or add text only after you allow it. The new-note widget still works directly.
- **Text under a heading by link**: `leotheca://insert-heading` now adds the text. Before, the link did nothing.
- **App data stays on the device**: Android no longer copies the app settings and pending captures to a cloud backup or a new device. Your notes are in your own folder and are not affected.
- **Only your folders**: The Android app refuses access to files outside the folders that you selected.
- **Faster folder lists on Android**: The app reads a folder with one request instead of several for each file.
- **"View note" widget removed**: No note could be chosen for this Android widget, so it never showed one.
- **No lost text when the window closes**: Leotheca saves pending changes before the window closes. If a save fails or hangs, it asks you first. It also asks before it closes a tab that could not be saved.
- **Images after a workspace switch**: Images show again when you return to a workspace that you opened before.
- **Web and mail links open on the desktop**: A click on such a link in the preview opens your browser or mail program.
- **Open the folder of a single note**: "Open containing folder as a workspace" works for a note that you opened from outside. Relative paths and `file://` addresses are accepted when you open a note from a terminal or file manager.
- **Smoother file operations**: Large file operations on the desktop no longer block the window, and the app refuses to rename or delete the workspace folder itself.
- **Renaming a folder keeps the links**: Links to, from and between the notes of a renamed folder are updated, with the same preview as for a note.
- **Renames find all links**: Notes that have only Markdown links to the renamed note are updated too, and an embedded note stays embedded. If the rename fails, the links are put back.
- **Bookmarks and collections follow a rename**: Bookmarks and the folder and path filters of collections point to the new name.
- **Pasted images land in the right note**: An image goes into the note where you pasted it, also if you change the tab while it is saved.
- **Notes cannot cover the app window**: Styles in a note can change colours, spacing and size, but can no longer place content over the whole window.
- **Diagram labels are back**: Flowcharts, class diagrams and state diagrams show their text again.
- **Linux AppImage opens links and files**: The desktop entry in the AppImage now passes the clicked `leotheca://` link or note to the app. Before, the app started without it.
- **PDF images use the matching decoders**: The bundled decoders for JPEG 2000 and JBIG2 images in PDF files now have the same version as the PDF viewer, and their licence texts are complete.
- **Safer file handling on desktop**: A crafted path with `..` behind a folder that does not exist can no longer write outside the workspace. Renaming, trashing or deleting a symlinked note now affects the link and not the note it points to, and the workspace folder itself can no longer be deleted or renamed this way. Moving to the trash is refused when `.trash` points outside the workspace. Saving flushes to disk before it replaces a note, keeps the file's permissions, writes through a symlinked note, leaves no temporary file behind after a failure and works for very long file names. Search, statistics and file lists no longer follow symlinked folders (the link is still listed) and no longer fail because of one unreadable subfolder. The export and open-file dialogs no longer block the app.
- **A capture can no longer wipe the inbox**: When the inbox note exists but cannot be read, the capture now fails with an error instead of replacing the whole note with the new capture.
- **Custom CSS loads again**: The custom CSS file set in the workspace settings is now read from the workspace. Before, the path was resolved the wrong way round and the file never loaded.
- **Pasted images with spaces in their names show in the preview**: Images pasted or dropped into a note are linked in a form that Markdown accepts, also for names with spaces or brackets, and image links written with `%20` resolve to the real file. Image links saved earlier with raw spaces stay as they are.
- **Backlinks and the graph count every kind of link**: Links with a label (`[[Note|label]]`), a heading (`[[Note#Heading]]`) or a block now count. The first index after the update reads every note once.
- **Less background work**: Bookmarks, collections and the link index in Settings reload when they are opened or their workspace changes, not on every redraw.
- **Android: file lists stay complete and current**: Search and file lists no longer lose images and other files after the link index ran, and changes made in the app show at once instead of up to 30 seconds later. A note can be moved to the trash when the trash already holds one with the same name. Workspace statistics no longer fail because of one unreadable note.
- **Android: notes in other encodings are protected**: A note that is not valid UTF-8 no longer opens, so a save can no longer destroy its special characters. If the last open note cannot be read at startup, the workspace still opens.
- **Renaming a note no longer damages other notes**: When a note has several links to the renamed note, every link is now rewritten correctly. Web links and links to a different note with the same file name stay as they are, and the part after `#` or `?` and the link title are kept. If a note changed after the preview was shown, the rename stops and nothing is rewritten.
- **A rename that cannot work changes nothing**: The check for an existing name runs before any link is rewritten. If the rename fails, the dialog stays open with the reason and you can try again. Text typed during a rename is saved to the renamed note and no longer brings the old file back.
- **Links between notes work in the preview**: A click on a normal Markdown link to another note or file in the workspace opens it in the app, also at a heading or block. Links that point outside the workspace do nothing. On desktop, web and mail links in the preview do nothing for now.
- **Safer preview**: Notes can no longer bring their own style sheets, forms, buttons or embedded frames into the preview.
- **Backlinks are ready when a workspace opens**: The link index is built when a workspace opens and is refreshed before a rename, so a rename also finds links in notes changed outside the app. If a workspace switch fails, the previous workspace opens again with working file access.
- **Dependency audit is clean again**: Packages with known advisories are updated: `es-toolkit`, which the diagram renderer bundles into the app, and the build and test tools `domutils` (replaced through an override of `node-html-parser`), `parse5` and `semver`. The required supply-chain check passes again. No application behavior changed.
- **Search results rank closer matches higher**: With the search sort on Relevance, a note named exactly like your query comes first, then notes whose name starts with it, then notes where it starts a word in the name, then notes where it appears inside a word. Among notes that only match in their text, those where the term starts a word or appears several times come first. Notes that rank equally are listed newest first, then by name, so the order no longer changes between searches.
- **Flatpak and snap builds contain the interface**: The Flatpak and snap builds and the manual AppImage script compiled the app in development mode, in which it looks for the interface on a local development server instead of inside the app. They now build the production configuration, like the other packages.
- **Search tolerates a typo in the name or the text**: Typing one word of at least four letters, such as `mlik` for `milk`, now also lists notes whose name or text contains a word with one letter swapped, changed, added or missing. These notes come after every normal match and after the shortened-name matches, notes with the word in the name first, and at most 20 are shown. Searches with quotes, several words, `OR`, `-` or `tag:` and `path:` work as before.
- **Search finds notes by a mistyped or shortened name**: Typing one word of at least three letters, such as `mlk`, now also lists notes whose name contains those letters in order and close together (`milk list`). These notes come after every normal match and at most 20 are shown. Only names are matched this way, never the text of a note, and searches with several words, `OR`, `-` or `tag:` and `path:` work as before.
- **Search and link suggestions fold ligatures and special letters**: Typing `strasse` now finds `Straße`, and `lodz`, `aesop`, `coeur`, `kobenhavn`, `dong`, `thor` and `istanbul` find `Łódź`, `Æsop`, `cœur`, `København`, `Đong`, `Þor` and `ıstanbul`, in the quick switcher and the link suggester.

- **Workspace settings and bookmarks that Leotheca cannot read are no longer replaced**: When a workspace's settings file or its bookmarks file exists but cannot be read (a permission or disk error), the next change used to replace it with defaults or an empty list, and your settings or bookmarks were gone. Now the file stays as it is. For settings, the warning in Settings appears and the file is only rewritten when you choose "Rewrite settings file". For bookmarks, the Bookmarks panel says the file could not be read, that bookmarks you add meanwhile are not saved, and offers "Rewrite bookmarks file". A folder without these files (a new workspace, also on Android) works as before. Adding a bookmark from the toolbar or the command palette before you opened the Bookmarks panel no longer replaces your saved bookmarks with the one new entry, and a bookmark change made while the list is being read or just before you switch workspace can no longer write an empty list over the old workspace's file.
- **An app configuration that Leotheca cannot read is no longer replaced**: When the app configuration file exists but cannot be read (a permission or disk error), or was written by a newer version of Leotheca, the next settings change used to replace it with defaults or with one remembered folder, and your list of workspaces was gone. Now the file stays as it is, the warning in Settings appears, and the file is only rewritten when you choose "Rewrite app configuration". A first start without a file works as before.
- **Settings from a newer version are no longer lost**: Leotheca now keeps the settings in its app configuration file that it does not know yet, together with an interface language it has no translation for, and writes them back unchanged whenever it saves a setting, switches or edits a workspace profile, or you rewrite the file after a recovery warning. Before, opening the app with an older version and changing the theme, say, silently removed everything a newer version had stored there. Choosing a language in the older version still replaces the stored one.
- **Minimalistic Nordic look**: Leotheca now uses a calm Scandinavian theme by default. The light mode is frost white with soft greys and one muted fog-blue accent, the dark mode is a polar night companion. The chrome is quieter: no hairlines under the header, tabs and activity rail, flat header buttons, a borderless view switch, lighter icon strokes and lighter headings. Text contrast stays at WCAG AA, checked by a test. The default accent is now named Fog instead of Warm; your saved choice is kept. The README screenshots show the new look.

### Maintenance

- **CI runs once and trusts less**: Third-party GitHub Actions are pinned to exact commits. CI no longer runs twice for each push to a pull request, a newer push cancels the older run, and the AppImage build reuses the Rust cache. The AppImage start test now fails when the app exits at once.
- **Simpler text patterns in eight places**: The checks for numbers and dates in collection properties, the name of a pasted image, the front matter block at the top of a note, image links with a title in the preview, image tags in HTML export, Markdown links when a note is renamed, and inline `#tags` no longer rely on patterns that a security rule flags as potentially slow. Results are the same as before, with one exception: if an exported note contains an image tag whose quotes never close, images after that tag are not embedded in the export file. New tests feed each of them very long input.
- **No regular expressions built from text at run time**: The search highlight in the note preview and the table scanner (which skips raw HTML blocks such as `<script>` and `<style>`) used to build a pattern from the search term or a tag name. They now compare text directly, so the rule that flags such patterns no longer needs an exception there. Search highlighting and table detection behave as before; tests cover regular-expression characters in a search term and very long adversarial input.
- **Semgrep runs before a push**: The pre-push gate now runs the same Semgrep scan as the hosted job when semgrep is installed, and says so when it is not, so a finding no longer first appears after a merge. Semgrep and CodeQL stay non-required checks, because their registry rules change without a commit here. No application behavior changes.
- **More dependency updates that do not need the Tauri stack**: The CodeMirror markdown and view packages, DOMPurify 3.5.1, ESLint 10.17, Prettier 3.10.2, typescript-eslint 8.75, the Node type definitions and the Rust `serde` library move to their latest patch or minor versions. The Tauri packages, Playwright (pinned on purpose) and every major version stay where they are. No application behavior changed.
- **serde_json security update**: The Rust library that reads and writes JSON moves to 1.0.157, which clears two published advisories (RUSTSEC-2026-0649 and RUSTSEC-2026-0650). No application behavior changed.
- **Shared factory checks**: The repository now uses the agentic-pdlc factory checks (v1.1.0). Comments are gone from the code, and the few tool settings they carried live in the Vitest and ESLint configuration. A required `factory` job checks for comments, skipped tests, fixed sleeps and ignored CI failures, and proves that a fix pull request ships a test that fails without the fix. ESLint bans new timers, effects and `any` outside designated modules, with existing uses recorded so the list can only shrink. The keytool signing tests now fail when keytool is missing instead of skipping, `npm audit` now fails the Rules workflow on high or critical findings, and a weekly job turns CI failures that recur across pull requests into roadmap items. No application behavior changed.
- **December dependency updates and advisories**: The npm, end-to-end and Rust minor and patch updates that Dependabot proposed are applied, except the ones that do not fit yet: the Tauri JavaScript packages and plugins (their new versions need Tauri 2.13 and a new Linux WebKit binding, which gets its own step), `katex` 0.19 (Mermaid still bundles 0.18) and the major GitHub Actions versions. The `minimatch` override moves to 11.0.10, a new override moves the Capacitor CLI's `tar` to 8.0.5, and `url` 2.5.9 fixes a crash on nested `blob:` URLs (RUSTSEC-2026-0592), so `npm audit` and `cargo audit` report no vulnerabilities. No application behavior changed.
- **The keytool signing tests fail on a keytool error instead of passing**: Two cases in `scripts/verifyApkNotDebugSigned.test.js` (the freshly generated key and the committed debug keystore) ended with an early `return` on any error from `keytool`, so a broken JDK, bad arguments or a killed process counted as a pass and the signing check went untested without a sign. Only a `keytool` that cannot be found (no such file, including a dangling link) ends a case early now, and it is reported as skipped instead of passed; every error from a `keytool` that starts fails the case. New tests run the helper against stand-in `keytool` programs that exit with an error, get killed or cannot be executed. Only a test file changes; no application or workflow code.
- **A fresh checkout is clean again**: `android/gradlew.bat` was stored with CRLF line endings while `.gitattributes` asks for LF in the repository and CRLF in the working tree, so git listed it as modified (in a fresh clone, where it re-reads the file when its timestamp matches the index, and after any touch of the file) and the agent ledger helper refused to claim work there until the file was hidden by hand. The stored copy now has LF (the content is unchanged, only the carriage returns went), and a checkout still writes the batch file with CRLF. A new test, `scripts/lineEndings.test.js`, fails when any tracked text file is stored with CRLF.
- **Release workflow caches and retries its tooling downloads**: The `linux`, `windows` and `android` jobs of the release workflow cache the Tauri bundling tools and the Gradle wrapper distribution and run the Tauri bundling and a Gradle wrapper warm-up through `scripts/retry.sh`, like the CI workflow. `documentation/TESTING.md` explains what is cached and that only download failures are retried.
- **Dev-dependency advisories cleared**: A root `overrides` entry moves `minimatch` to 11.0.5, so `npm audit` reports 0 vulnerabilities (it listed 10 moderate findings in the lint stack). ESLint, typescript-eslint and the Capacitor CLI run unchanged on it; no application code changed. The security notes in the skills and the PDLC document are updated to match.
- **CI bundling steps survive tooling download outages**: The Tauri bundling tools and the Gradle wrapper distribution come from release CDNs that answer 502, 503 or 504 now and then, which failed hosted runs and blocked merges for hours. The secret scan and cargo-audit downloads of pinned release binaries are retried the same way (the SHA-256 check stays after the download and a mismatch is not retried). The workflows now cache `~/.cache/tauri` and `~/.gradle/wrapper/dists`, warm up the Gradle wrapper and run the Tauri bundling through `scripts/retry.sh` (three attempts, 20 s and 60 s apart). A real compile or test failure still fails the step, a little later; no check is weakened.
- **Dev-dependency advisories cleared**: A root `overrides` entry moves `minimatch` to 11.0.5, so `npm audit` reports 0 vulnerabilities (it listed 10 moderate findings in the lint stack). ESLint, typescript-eslint and the Capacitor CLI run unchanged on it; no application code changed.
- **glib advisory in the delivery notes**: The PDLC security tooling row names the open `glib` advisory, why it waits on Tauri moving to gtk-rs 0.20, and the roadmap item that repeats the check.
- **glib advisory documented, not fixable yet**: `cargo audit` still warns about RUSTSEC-2024-0429 (`glib` 0.18.5). Every Linux part of Tauri (tauri 2.12.5, wry 0.57.1, tao 0.37.2, muda 0.21.2) still requires gtk-rs 0.18, so no upgrade lifts it; the unsound iterator is not used by our code. The reason and the check to repeat are in the security notes and the roadmap.
- **Android signature check reads the newer apksigner output**: The release check that refuses debug-signed APKs failed on a correctly signed test build because newer Android build-tools print the signer as `V2 Signer: certificate ...`. It now understands both formats and still fails closed.
- **Android test APK without signing secrets**: Until the maintainer adds the release key, the `dev-build` release now carries `leotheca-dev-build-android-TEST-ephemeral-key.apk`, signed with a random throw-away key generated during that build. Android treats every build as a different app: uninstall the previous one before installing the next, there are no in-place updates, and Obtainium and F-Droid cannot track it. It is for trying the app; the release key (four repository secrets) still produces `leotheca-<tag>-android.apk`, and an APK signed with the public debug key is still never published. The hosted build step is untested until its first run.
- **Snap draft: no network plug, pinned Node.js**: `snap/snapcraft.yaml` no longer asks for the `network` plug (the app is offline by design) and installs Node.js 22.23.2 from a SHA-256-verified archive instead of piping the nvm install script into bash. The snap is a draft that no CI job builds, and this change was not built.
- **Quick Look preview escapes quotes in links**: The source of the macOS Quick Look generator (not built or shipped by any workflow yet) now writes a double quote in a link target or label as `&quot;`, so a crafted link can no longer end the `href` attribute.
- **Android builds are no longer signed with the public debug key**: The release workflow used to publish an APK signed with the debug keystore that is committed to this repository, so anyone could build a look-alike that Android accepts as an update. The workflow now signs with a maintainer-held key from repository secrets, or publishes no Android file at all and says why in the log and the release notes. A last check in the publish job fails if any APK carries the debug certificate. Until the maintainer adds the key, the latest release has no Android APK; anyone who installed an earlier dev-build APK should uninstall it once before installing a signed build.
- **Capture templates keep shared titles and links on one line**: A title or link with line breaks, as another app can send through Share, can no longer start a new line (a new property) in a template's frontmatter.
- **Legacy UI test script retired**: The old Python Playwright script in `tests/ui` is gone. Every test in it is covered by a journey in the TypeScript end-to-end suite (`tests/e2e`), which runs in CI, or was dropped because it asserted nothing. A new journey checks nested headings, inline code and block quotes. A failed local end-to-end run no longer makes ESLint report thousands of errors from the HTML report.
- **Editor typing freeze in the end-to-end suite characterised**: The freeze that hangs headless Chromium after an edit is a browser style and layout loop that no application script causes; it also occurs in the newest Chromium and a headed browser. The finding and the measurements are recorded in the archived spec.
- **End-to-end runs no longer share a server port**: The Playwright suite serves the build on a port of its own per run (or the one in `E2E_PORT`), so several checkouts can run the pre-push gate at the same time without testing each other's build.
- **Shared glossary**: `GLOSSARY.md` lists the domain and process terms of Leotheca. Agents read it at startup, the spec grill stage extends it, and the Rules check `glossary` fails an archived spec without a `Glossary:` line.
- **Voice dictation and microphone access removed**: Leotheca now uses neither the camera nor the microphone, because that access can invade privacy. The optional speech-to-text dictation (editor button, Quick Capture voice note, desktop whisper commands, Android recognizer) and the Android `RECORD_AUDIO` and `MODIFY_AUDIO_SETTINGS` permissions are gone, along with the unused native whisper build code. An old "Speech-to-text dictation" setting in a settings file is ignored and dropped. The README and the product rules now state the stance: no camera, no microphone, no network.
- **Capture no longer stalls on long runs of blank lines**: Trailing blank lines are removed in linear time. A note ending in tens of thousands of newlines followed by text used to freeze the capture sheet for seconds. Static security analysis (ESLint security rules, Semgrep, CodeQL) now runs on the sources.
- **Android share hardening**: Sharing into Leotheca now accepts only another app's content URI; file URIs and the app's own provider are rejected, and the unused FileProvider was removed.
- **Dependency security update**: Updated production dependencies to clear all 8 known vulnerabilities reported by `npm audit` (including two critical: DOMPurify and Capacitor Android). A weekly audit workflow now reports new advisories.
- **Documentation corrections**: Removed "Android camera capture" from the new-features list (the repository contains no camera code; the feature is still open on the roadmap). Moved the macOS Quick Look generator out of the shipped features: its source and build scripts are in the repository (`packaging/macos/quicklook/`, `scripts/build-quicklook.sh`), but no release workflow builds or bundles it, so it is not part of the downloadable app. Rewrote `packaging/STATUS.md` in English with the current state, and corrected the version stated in `packaging/f-droid/README.md`.
- **Repository tidy-up** — Removed a tracked 100 MB AppImage, a stray control worktree, session logs, a scan session log and dated session reports from the tree (history is not rewritten). Added ignore rules, moved the speech-to-text research and plan to `documentation/`, moved the mermaid smoke test under `src/markdown/`, removed machine-specific paths from build scripts, and added `src/tidyRepoHygiene.test.ts`, which fails on tracked files over 5 MB or on private IP addresses and machine paths outside `.agents/handoffs`.
- **Desktop file commands bound to the open workspace**: The commands that create, write, rename, move to trash or delete inside a workspace now check, in the native app, that the folder they are given is the workspace that is open, and refuse any other folder. Before, the check relied on the web layer alone. Nothing changes for normal use.
- **Unused file-system plugin removed**: The desktop app no longer includes Tauri's file-system plugin at all (it was already switched off), so the web layer has no plugin file commands to reach. Nothing changes for normal use.
- **Desktop file access narrowed**: The app window no longer holds any permission of Tauri's file-system plugin (the app never used it; its own commands do all file work), and the list of folders you have granted as workspaces can no longer be read or changed from the web layer on any system. Nothing changes for normal use.

### New Features

- **Quick Capture from the OS**: `leotheca --capture` opens the capture sheet in a fresh or running desktop instance, Android gains a Quick Capture launcher shortcut next to the widget, and a widget tap on a cold start now opens the sheet instead of silently queueing. The sheet still asks you to review before anything is written. Not yet verified on a real Android device; appending before the app has loaded is a separate open item.
- **Mermaid diagrams follow the theme and can be zoomed**: Diagrams in Preview are drawn in the app's light or dark theme (and redrawn when you switch), fill the note width, and have zoom in/out/reset, Ctrl/Cmd+wheel zoom, drag to pan and a full-screen view. A diagram with a syntax error now shows what went wrong above its source. Everything stays offline.
- **PDF export (desktop)**: the command "Export note to PDF…" prints the rendered note on A4 pages with sensible page breaks, wrapped code, scaled images and diagrams and rendered math; choose "Save as PDF" in the print dialog. Android is a separate item.
- **Markdown vault import**: Desktop command "Import Markdown vault..." copies a folder of Markdown notes into `Imported/<folder name>` in the open workspace without changing the source or overwriting any file, rewrites only attachment embeds, nested heading links and `%%comments%%`, and shows a report of what was converted, kept, unsupported, renamed, skipped or failed. Can be switched off in Settings.
- **Quick Capture target picker** — Choose the capture destination (specific note, daily note, or bookmark) with an optional template.
- **Settings export** — Export the current settings bundle to a file.
- **Folder exclusion in search** — A negated term (e.g. `-archive`) now hides a folder named `archive` and every file inside it at any depth. Exact-segment match: `-archive` hides `archive/x.md` but not `archivex/y.md`. Root-level files are unaffected. Applies to File Explorer, Bookmarks, and Outline search results. No file I/O for excluded entries.
- **Fuzzy matching in quick switcher, command palette, and link suggestions** — All three search surfaces now use subsequence-based fuzzy matching with word-start and consecutive-run bonuses instead of strict substring matching. Typing "mn" matches "Meeting Notes" and "ml" matches "Macronomics". Case-insensitive, zero new dependencies (`src/fuzzyMatch.ts`).

### Bug Fixes

- **Quick new note, canvas and drawing report failures** - Ctrl+N and the New note, New canvas and New drawing commands (and a `leotheca://new-note` link) did nothing visible when the folder was read-only, the disk was full or the new file could not be opened, and logged an unhandled promise rejection; a `new-note` link dropped the text it carried without a word. They now show a message, and say when the file was created but could not be opened.
- **Atomic file writes under concurrent saves** - two writes to the same note landing in the same millisecond on one process (an autosave racing an explicit save, or two capture commits in a row) could silently swap which write's content actually landed while reporting a spurious failure for the other; fixed by giving every atomic write's temp file a unique, monotonically increasing name.
- **Android folder picker** — New workspaces are now named after the real folder instead of the literal "Workspace".
- **Recent-notes widget** — Fixed label collisions for same-named notes in different folders.
- **Recent-notes widget** — Eliminated full-workspace re-walk on every note mutation.
- **Recent-notes widget** — Each row shows a relative-time line ("5 min ago") from the note's modified time; the line is hidden, not blank, for notes without one.

### Security

- **Workspace folder grants**: The desktop app now activates a workspace only if it was chosen in the native folder dialog or already in your workspace list, so script injected into the webview cannot widen file access to an arbitrary folder.
- **Hardened Mermaid SVG sanitization** — DOMPurify pass added after the regex layer to close the async SVG insertion gap.
- **Content Security Policy** — Restrictive CSP enforces the "no network calls" promise at the browser level.

### CI/Infra

- **Flatpak CI fix** — Resolved persistent flatpak CI failure by pinning the correct commit with matching lockfiles.
- **Offline isolation test** — New test suite validates the CSP config and fails CI if any code path makes a network call.

## 1.0.0

### New Features

- **Split panes on desktop** — "Split right" toolbar button opens a second editor group with independent tabs and view modes.
- **PDF viewing and annotation** — Open `.pdf` files with zoom, navigation, text search, and text/freehand annotation.
- **Freehand ink drawing** — New drawing note type with pen strokes, shapes, and sticky notes.
- **Canvas/whiteboard** — Movable cards, file-reference cards, and freeform drawing.
- **Smart Collections** — List, table, card, and board views with frontmatter-based grouping.
- **Task Hub** — Workspace-wide task list with toggle-complete, filter, search, and grouping.
- **Wikilinks and heading links** — `[[Note#Heading]]` links to specific headings, with autocomplete and inline rendering.
- **Block references** — `^id` anchors on paragraphs, headings, and code blocks with Copy/Insert link actions.
- **Backlinks and Link Diagnostics** — See all incoming links and find broken or ambiguous links.
- **Outline and breadcrumbs** — Live hierarchical heading list and breadcrumb trail with copy/insert-link actions.
- **Workspace profiles** — Rename, assign icons, relink folders, and manage multiple workspaces from a searchable switcher.
- **Android home-screen widgets** — New note, Favorites, Recent notes, and Quick Capture widgets.
- **Quick Capture** — Capture from deep links and Android share intents with review before commit.
- **RTL text direction** — Automatic per-note direction detection for Hebrew, Arabic, and other RTL scripts.
- **Offline spellchecking** — Local dictionary-based spellcheck, no network calls.
- **Mermaid diagrams** — Render fenced `mermaid` code blocks as flowcharts and sequence diagrams.
- **Footnotes** — `[^1]` references render as clickable superscripts with a Footnotes section.
- **Colored highlights** — `==highlight==` with color emoji prefix (🔴🟠🟢🔵🟣).
- **Open files from outside the vault** — Desktop "Open with" registration for `.md` files, with read-only scratch view for external files.
- **Keyboard navigation** — Full arrow-key navigation for file tree, command palette, and menus.
- **Keyboard shortcuts** — Comprehensive command palette and keyboard-first interaction.
- **Themes and custom CSS** — Light/dark themes with accent colors, plus user-supplied CSS snippets.
- **Markdown table editing** — Insert/delete rows and columns, auto-align columns.
- **Fullscreen image viewer** — Zoom, pan, and touch gestures for images.
- **Settings search** — Quickly find settings by keyword.
- **Accessibility** — WCAG-compliant focus indicators, screen-reader announcements, and reduced-motion support.

### Bug Fixes

- **Data-loss prevention** — Crash-safe saves, serialized writes for bookmarks/collections, and proper autosave before workspace transitions.
- **Silent error surfacing** — Clicking a note that can no longer be read now shows an inline error instead of failing silently.
- **Rename Preview dialog** — Now appears for Markdown-style link edits, not just wikilinks.
- **Table editing** — Fixed cursor-boundary detection for add/delete row/column commands.
- **Split-pane divider** — Fixed drag getting stuck if interrupted by context switch or multi-touch conflict.
- **Compact layout switcher** — Now follows a note into the secondary pane on narrow windows and Android.
- **PDF annotation data-loss** — Fixed loss of annotations drawn while a previous save was in flight.
- **Speech-to-text opt-in** — Now gated behind a setting, off by default.
- **Quick Capture payload size** — Now measured in UTF-8 bytes, not JavaScript string length.
- **Android widget cold start** — Fixed "New note" widget silently dropping requests during app startup.
- **Ink undo/redo** — Now persists the reverted document instead of only updating the view.
- **Canvas card dragging** — Fixed "stuck" drag if interrupted by context switch.
- **Smart Collections race condition** — Fixed silent loss of changes when mutations overlap.
- **Bookmarks race condition** — Fixed silent loss of bookmarks when mutations overlap.
- **Quick Capture inbox overwrite** — Fixed data loss when append fails but later retry succeeds.
- **Android dictation** — Fixed silent no-op when tapping the microphone button.
- **Graph/Canvas/Backlinks/Diagnostics/Bookmarks** — Fixed silent failures when clicking notes that were renamed, deleted, or moved.
- **Workspace switch race** — Fixed stale workspace overwriting a newer one.
- **Corrupted index cache** — Fixed rare crash when a corrupted wikilink index cache file could abort indexing.
- **Frontmatter preservation** — Edits now preserve comments, ordering, line endings, and unsupported structures.
- **Case-collision build failure** — Fixed Windows/macOS release build failure from `PendingCaptures.tsx`/`pendingCaptures.ts`.
- **Android CI failures** — Fixed missing `FileInputStream` import and `NoSuchFileException` in widget tests.
- **Vitest happy-dom issue** — Fixed DOMPurify sanitization and component test breakage.
- **F05 Android share bridge** — Fixed dropped staged attachments and sensitive URI logging.
- **Mistral-Vibe F05 quality** — Fixed recurring push-without-local-verification pattern breaking main CI.
- **Desktop Tauri concurrency** — Fixed concurrency issues in desktop app.
- **CodeMirror teardown** — Fixed full teardown on file switch.
- **MarkdownPreview image loading** — Fixed sequential image loading.
- **CanvasView edges** — Fixed rendering edges to retained unknown nodes.
- **Android long-press conflict** — Fixed file-tree context menu competing with native text selection.
- **Search match highlighting** — Fixed dropped repeat matches and corrupted HTML entities.
- **RTL direction override** — Fixed `dir="auto"` injection silently overriding explicit `dir` attributes.
- **Search query parser** — Fixed quoted phrases containing " OR " being split on the operator.
- **Legacy editorLayout decode** — Fixed `viewMode: undefined` violating `EditorLayoutState`.
- **Binary attachment corruption** — Fixed Quick Capture/share-intent attachments corrupted by text-decode round trip.
- **Path separator in names** — Fixed note/folder names with "/" diverging by platform instead of erroring.
- **Capture filename sanitization** — Fixed unsanitized attachment filenames used in filesystem paths.
- **Link index rebuild race** — Fixed stale rebuild overwriting a newer workspace's index.
- **`as any` lint errors** — Fixed `renameExecutor.test.ts` and `FileTree.test.tsx` lint errors breaking CI.
- **Playwright E2E harness** — Fixed hardcoded `/usr/bin/chromium` path absent on cloud sandboxes.
- **`tauriMock.js` parse error** — Fixed unescaped backticks in template literal breaking CI.
- **`open-note` automation command** — Fixed silent drop when racing ahead of settings restoration.
- **F-Droid workflow pins** — Fixed stale pre-F015 version/commit pins in submission-verify workflow.
- **`saveCoordinator.flush()` phantom state** — Fixed revision bump before write creating unsaved-work state.
- **`resetForSession` zombie entry** — Fixed permanent zombie entry when in-flight write is in progress.
- **Asset protocol scope** — Fixed `asset://` allowing any local file read via `**` glob.
- **Export HTML img inlining** — Fixed `<img>` un-inlined when attribute value contains `>`.
- **Export HTML src replacement** — Fixed wrong attribute targeted when alt/src share the same value.
- **Deep-link path validation** — Fixed `open-note` deep link not validating path against workspace.
- **Android `WRITE_EXTERNAL_STORAGE`** — Removed broader-than-needed permission.
- **`slashCommandCompletions` crash** — Fixed `RangeError` when `context.pos > doc.length`.
- **Capture attachment filename** — Fixed literal colon and 15-char timestamp in filenames.
- **Platform detection caching** — Fixed `isIOS`/`isMobile` not cached.
- **Android file reads** — Fixed unbounded file buffering risking `OutOfMemoryError`.
- **Recent-notes widget metadata** — Fixed dropped `size`/`mtime` fields.
- **Highlight color picker re-render** — Fixed menu sub-tree rebuild on toggle.
- **Duplicate `MAX_WALK_DEPTH` constant** — Documented for future refactor.
- **Recent-notes widget desktop** — Fixed unnecessary full walk on desktop.
- **Highlight color picker** — Added missing "Plain" option to remove color emoji.
