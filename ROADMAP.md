# Roadmap

The ledger for all work on Leotheca: one entry per piece of work, one owner at a time. Entries are read and written by `scripts/agent_ledger.py`; never hand-edit an `agent-state` comment. How to claim, work and finish an item: [`skills/roadmap-workflow.md`](skills/roadmap-workflow.md). How to write an entry: [`skills/roadmap-entry-format.md`](skills/roadmap-entry-format.md). Rules: [`CONSTITUTION.md`](CONSTITUTION.md). Who works on the project and how: [`documentation/AGENTIC_PDLC.md`](documentation/AGENTIC_PDLC.md).

| Icon | Meaning |
| --- | --- |
| ⬜ | Available: claim it if its dependencies and scope fit. |
| 🚧 | Owned: a lease is running, or it expired and the item is recoverable. |
| ⏸ | Blocked on something outside the repository (credentials, a device, an external review). |
| ✅ | Shipped, with the evidence recorded in its entry. |

## Reviews and audits

Findings of past reviews. They are kept outside this ledger so the entries stay readable.

- [Weekly code review, 2026-10-11](.agents/reviews/2026-10-11-weekly-code-review.md)
- [Security audit, 2026-10-16](.agents/reviews/2026-10-16-security-audit.md)
- [Security and privacy review, 2026-10-18](.agents/reviews/2026-10-18-security-privacy-review.md)
- [Security and privacy review, 2026-11-01](.agents/reviews/2026-11-01-security-privacy-review.md)

## Open

### In progress

Items with an owner. An expired lease means the item can be recovered.


### Available





- ⏸ **Clear the serde_json advisories that fail cargo-audit**: The `cargo-audit` job fails on main and on every pull request that runs it, because `serde_json` 1.0.154 is reported under RUSTSEC-2026-0649 and RUSTSEC-2026-0650. Update the lockfile and `flatpak/cargo-sources.json`, and confirm that the audit reports no vulnerabilities.
  <!-- agent-state: {"schema":1,"id":"rm-037d112584598d01","state":"blocked","touch":["CHANGELOG.md","flatpak/cargo-sources.json","master-spec.md","spec","src-tauri/Cargo.lock"],"resources":["dependency-versions"],"note":"PR 170 open with all checks green, waiting for the owner to merge. After the merge: check the runs on main, then archive the spec.","blocked_at":"2026-12-08T06:31:11Z","retry_at":"2026-12-08T07:31:11Z"} -->
  Agent: unclaimed | item: rm-037d112584598d01 | retry after: 2026-12-08T07:31:11Z


- ⏸ **Move the GitHub Actions to their current majors**: Dependabot PR 155 bumps actions/checkout 4 to 7, setup-node and setup-python to 7, setup-java to 6, upload-artifact to 7, download-artifact to 8, cache to 6 and android-actions/setup-android to 4 across eleven workflows; the runners already warn that Node 20 actions are deprecated. Port it per workflow and read the release, flatpak and android jobs.
  <!-- agent-state: {"schema":1,"id":"rm-8a3c3b2af97368e0","state":"blocked","touch":[".github/workflows","CHANGELOG.md","master-spec.md","spec"],"resources":["ci-workflows"],"note":"PR 169 open, waiting for the owner to merge. All checks pass except cargo-audit, which fails from serde_json 1.0.154 on main (RUSTSEC-2026-0649, RUSTSEC-2026-0650). After the merge: check the release run on main, then archive the spec.","blocked_at":"2026-12-07T23:35:51Z","retry_at":"2026-12-08T00:35:51Z"} -->
  Agent: unclaimed | item: rm-8a3c3b2af97368e0 | retry after: 2026-12-08T00:35:51Z



- ⬜ **Restore pending captures before the first storage write**: A cold-start test with one saved capture left zero. Importing `src/capture/pendingCaptures.ts` subscribes the empty store immediately, so it writes `[]` before `App` calls `initPendingCaptures`.

  <details>
  <summary>Cold-start regression and recovery</summary>

  Seed `leotheca-pending-captures` before importing the module in a fresh JS context. Assert no write precedes the read, the panel shows the saved text and attachments exactly once, and a second initialization changes nothing. Validate individual records (KG-010). Preserve unreadable bytes for recovery and distinguish a storage failure from an empty queue. Exercise reload after a successful retry too.

  </details>

- ⬜ **Keep the inbox intact when Quick Capture cannot read it**: In `src/capture/captureCommit.ts`, rejecting the read with an I/O error still produced a successful write containing only the new text. A temporary read failure can erase the entire note.

  <details>
  <summary>Required write behavior</summary>

  Only create after confirmed absence, using the bridge's create-new operation. If another writer creates the note in between, retry against fresh content or keep the capture pending. Inject permission, decoding and size errors. Assert zero replacement writes, the original bytes intact and a retryable draft. Cover a genuinely missing note, an empty file and CRLF through the same caller.

  </details>

- ⬜ **Stop a failed save from turning into a rename or deletion**: A simulated full disk left `saveCoordinator.flush` resolved with an error stored separately. Both `src/app/App.tsx` and `src/workspace/Sidebar.tsx` await the flush and then proceed with the file operation.

  <details>
  <summary>Tests for the tab and file tree</summary>

  Require a successful save of the latest revision before the first file or backlink mutation. Include dirty descendants when moving or removing a folder. With a rejected write, keep the editor and draft available, show Retry and assert zero moves, deletes or link edits. After retry, verify a single operation and no delayed writes to the former path. Preserve the existing task and collection error handling.

  </details>

- ⬜ **Apply all link edits against one revision per note**: Renaming `Old.md` to `Longer.md` in `[[Old]] and [a](Old.md) END` returned success with `[[Longer]] a[a](Longer.md)md) END`. The first pass shifts the offsets used in the second.

  <details>
  <summary>Exact regression for the rename executor</summary>

  In `src/refactor/renameExecutor.ts`, combine both link types by path, validate the original spans and apply non-overlapping edits from right to left in one write. Assert the exact result `[[Longer]] and [a](Longer.md) END` in the open editor and on disk. Cover shorter names, reversed order, repeated links and an edit after preview. A stale plan must request a fresh preview without overwriting the edit.

  </details>

- ⬜ **Keep two captures and an unsaved edit to the same note**: Two simultaneous calls to `appendToInboxNote` read the same base. Both resolved, but only the second addition survived. An open editor also has a separate autosave path.

  <details>
  <summary>Deterministic concurrency test</summary>

  Coordinate by workspace session and note path in `src/capture/captureCommit.ts` and `src/workspace/saveCoordinator.ts`. Hold the first write, submit another capture, then release it with an editor save pending. Assert the original text, latest edit and each distinct capture appear once in the editor and after reopening. Double-clicking Retry on one queue ID must commit once. Cancel stale work on workspace change.

  </details>

- ⬜ **Roll back link changes when the actual rename fails**: `src/refactor/useRenamePreview.ts` writes referring notes before the tab or sidebar calls `renameEntry`. A name collision can therefore leave links pointing to a file that never moved.

  <details>
  <summary>Test the complete command, including the final move</summary>

  Use a single workspace operation from confirmation through the no-replace move, editor updates and metadata migration. Test both launch points with a destination appearing after preview and with failure on the second referring note. Restore only writes owned by this operation. Preserve unrelated edits and the destination, report incomplete rollback, and verify bookmarks, tabs and links after reopening. Test repeated confirmation under the same lock.

  </details>

- ⬜ **Keep pending captures intact when an addition is rejected**: With 50 saved items, submitting 32,769 ASCII characters threw and left 49. `addPendingCapture` removes the oldest entry before validating the new one.

  <details>
  <summary>Queue limits and persistence</summary>

  Validate the complete candidate and UTF-8 byte budgets before changing state. Follow FR-CAP-006 for a full queue. Return an actionable refusal that keeps the current draft. In `src/capture/pendingCaptures.test.ts`, compare IDs, order, staged attachment references and stored bytes before and after each rejection. Cover a valid 51st item, multibyte text, oversized attachments and a failed storage write.

  </details>

- ⬜ **Keep Android shares until the pending queue confirms receipt**: `CaptureIntentHandler.java` replaces one preference and `FolderAccessPlugin.java` clears it on read. A second share or an interrupted handoff can lose the first one.

  <details>
  <summary>Native and frontend acknowledgement</summary>

  Give each share a stable ID. Acknowledge it only after `src/capture/androidShareBridge.ts` has durably queued it. Test two shares before startup, queue refusal and process termination on either side of acknowledgement. A restart must recover each share once with staged data intact. Keep the queue bounded and surface a full queue to the user.

  </details>

- ⬜ **Never overwrite an existing attachment during capture**: In a bridge test, two 17-byte files with identical first 16 bytes and different final bytes caused the copy helper to select the existing file as its write target. Fix this before enabling attachment retries.

  <details>
  <summary>Safe copy and cleanup</summary>

  In `src/capture/captureCommit.ts`, create a unique file exclusively. Reuse an existing file only after confirming complete equality, without writing to it. Never delete a pre-existing file on verification failure. Test identical headers, identical files, a name collision during creation, a failed read and an interrupted copy. Assert original bytes and cleanup ownership on desktop and Android.

  </details>

- ⬜ **Honor the requested workspace and attachments when retrying a capture**: `PendingCapturesPanel.tsx` uses current defaults and omits attachments on Retry. Review and Change destination also drop the original capture ID, so saving the edited copy cannot retire the correct item.

  <details>
  <summary>End-to-end capture acceptance</summary>

  After safe attachment copying lands, share one destination resolver with `src/app/CaptureSheet.tsx`. Queue a capture for profile A, open B, and try Retry, Review and Change destination. Require an explicit choice before redirecting it. Cancel and missing attachments must preserve the queue entry. Test an attachment-only Android share and a text share with two files. Remove the entry only when the intended note and every linked file can be reopened.

  </details>

- ⬜ **Resolve Markdown links relative to the referring note during rename**: `src/refactor/renamePlan.ts` skips notes without wikilinks and matches Markdown targets by basename. The planner missed a lone `[a](Old.md)` and proposed changing `[else](other/Old.md)` when the root note was renamed.

  <details>
  <summary>Planner acceptance</summary>

  Include Markdown-only referrers and resolve paths against each source folder. Exercise duplicate basenames, fragments, encoded spaces, titles, code blocks and external URLs. Only links to the moved note may change. Show unresolved or unreadable candidates in preview. Check that opening every rewritten link resolves to the same document after the move.

  </details>

- ⬜ **Discard late link index results when changing workspaces**: In a store test simulating two Android profiles at the same synthetic root, a delayed cache read from A completed after reset. The next rebuild exposed A's link target in B.

  <details>
  <summary>Reproduce the session boundary</summary>

  In `src/linking/store.test.ts`, delay A's cache load, call `resetLinkIndexCache`, build B, resolve A, then rebuild B. Give both notes the same path, size and modification time, with `[[Home]]` in A and `[[Work]]` in B. Invalidate outstanding requests on reset and clear published state. Assert only B's metadata reaches the UI and B's persisted cache. Repeat with a delayed note read and a failed switch.

  </details>

- ⬜ **Keep PDFs and images searchable after Android indexes Markdown**: In a bridge test, calling `findMarkdownFiles` then `findAllFiles` returned just `A.md` from a folder also containing `B.pdf`. The bridge never requested the full listing.

  <details>
  <summary>Cache coverage tests</summary>

  In `src/workspace/capacitorBridgeImpl.ts`, distinguish partial and complete listings throughout the 30-second cache lifetime. Run both call orders with Markdown, uppercase `.MD`, PDF and image files. Test immediate search after create, rename, trash and profile switch. Check both file names and the file actually opened, including across two grants with the same synthetic root.

  </details>

- ⬜ **Bound the total size of simultaneous search reads**: With a delayed bridge and forty 5 MiB file entries, `runSearch` dispatched 200 MiB of reads before any returned. The 8 MiB limit in `src/workspace/fileTreeStore.ts` bounds one batch only.

  <details>
  <summary>Performance and cancellation criteria</summary>

  Apply a shared in-flight byte budget across batches and superseded queries. Reserve space conservatively for unknown sizes and handle an eligible oversized file alone. Instrument a delayed fake bridge to assert peak requested bytes, cancellation and release after rejection. Compare results and elapsed time on the same large folder before and after. Report requested bytes separately from measured memory.

  </details>

- ⬜ **Translate the editor, dialogs, menus, command palette and published error texts**: After the settings and sidebar slice, move the remaining surfaces onto `t()` one surface group per session, including the text the settings store publishes through `workspaceSelectionError`, which the Welcome dialog still shows in English. Plural rules and date or number formatting stay out until a catalog needs them.



- ⬜ **Expose the selected option of the Settings button groups to assistive technology**: The Theme and Language rows mark the chosen option only with an `active` class, so a screen reader cannot tell which one is selected. Add `aria-pressed` (or a radio group) to both rows, with a test per row that reads the accessible state.





- ⬜ **Tell the user at startup when the app configuration or a workspace settings file was left untouched**: The recovery warning for `config.json` (`globalConfigCorrupted`) and for `settings.json` shows only inside the Settings panel. Until the user opens it, theme, language and profile changes stay in memory and are lost at exit. Show one non-blocking notice at startup that points to Settings, reusing an existing toast or status mechanism, with a test.

- ⬜ **Load the bookmarks when a workspace opens and stop App's render-body effects from re-reading files**: `App()` calls `effect()` in its body for the bookmarks and collections loads, so every render adds another effect that reads the file again. With the Bookmarks panel and a note open the bookmarks are read in a loop (master-spec KG-013), and they load only when the panel opens, so the toolbar button shows the wrong state and an add can duplicate a bookmark.

  <details>
  <summary>Why and scope</summary>

  Found in the final review of rm-d50b47543a854f1a, which made the store safe (an add reads the file first and a write runs only while the list holds the workspace's file) but did not touch `App.tsx`. Use one effect keyed on the workspace (`useSignalEffect` or `useEffect`), load the bookmarks when a workspace opens, and let the Android widget list fill before the panel is opened. Also drain `bookmarksWriteTail` in the workspace transition so a write queued behind a running one is not skipped at a switch, and show a message outside the panel when an add meets an unreadable file (KG-014; the startup-notice item above is the natural home for the message). The collections load has the same render-body `effect()`.

  </details>

- 🚧 **Treat a collections file that exists but cannot be read as unreadable, not missing**: `loadCollections` reads every `readTextFile` error as "no file yet" and `saveCollections` clears the corruption flag, so an unreadable `.leotheca/collections.json` is replaced by the next create, edit or delete. Use `isMissingFileError`, keep the bytes, flag it and add a test per case.
  <!-- agent-state: {"schema":1,"id":"rm-5d246ae4cc9f10d3","state":"claimed","touch":["CHANGELOG.md","master-spec.md","spec","src/collections","test/collections"],"resources":[],"owner":"claude-code-daily-20261121T015740Z-24cd5bde","token":"2d3e690d44ccd46fbb3706615721dac5","branch":"agent/rm-5d246ae4cc9f10d3/2d3e690d44cc","claimed_at":"2026-11-21T01:57:45Z","heartbeat_at":"2026-11-21T02:01:53Z","lease_until":"2026-11-21T03:31:53Z"} -->
  Agent: claude-code-daily-20261121T015740Z-24cd5bde | item: rm-5d246ae4cc9f10d3 | lease until: 2026-11-21T03:31:53Z

  <details>
  <summary>Why and scope</summary>

  The same rule as rm-d50b47543a854f1a applied to settings.json and bookmarks.json (spec/completed/treat-a-settings-or-bookmarks-file-that-exists-but-cannot-be-read-as-unreadable-not-missing.md): only a read error that says the file is missing, by the classifier of `src/settings/globalConfig.ts` (the Android text included), is a first use. Add a writer guard like `bookmarksCorrupted` and a notice with an explicit rewrite in the Collections panel. `collectionsFileCorrupt` today only warns and is cleared by any save.

  </details>

- ⬜ **Let the ledger helper correct the evidence note of a finished item**: `agent_ledger.py` records the note at `finish` and cannot change it later, so a note without a hosted run id or `hosted CI pending` fails the Agent policy check and the weekly audit for good. Add a helper command that replaces the note of a done item, with tests.

  <details>
  <summary>Why</summary>

  The note of rm-3504696a1a127057 is one (its run ids are in its handoff file). A hand edit of `agent-state` is forbidden, so the helper must validate the new note and keep every other field. Correct that note with the new command.

  </details>

- ⏸ **Revisit glib when tauri ships gtk-rs 0.20**: As of 2026-11-08 every Linux path in the Tauri stack (tauri 2.12.5, tauri-runtime-wry 2.12.3, wry 0.57.1, tao 0.37.2, muda 0.21.2) still requires gtk ^0.18 and webkit2gtk 2.0.x, which pin glib 0.18.5 (RUSTSEC-2024-0429). Repeat the check and upgrade when one of them moves to a patched glib.
  <!-- agent-state: {"schema":1,"id":"rm-794c96d2125dfc85","state":"blocked","touch":["CHANGELOG.md","documentation/AGENTIC_PDLC.md","master-spec.md"],"resources":[],"note":"PDLC Security tooling row landed (PR 132, merged 9f3c3079be04759c4bf6730b9fc2955ecf983654). Waiting for upstream: retry about 2026-12-08 by repeating the check in the item (crates.io dependency lists of tauri, tauri-runtime-wry, wry, tao, muda for gtk/glib above 0.18).","blocked_at":"2026-11-08T12:45:11Z","retry_at":"2026-11-08T13:45:11Z"} -->
  Agent: unclaimed | item: rm-794c96d2125dfc85 | retry after: 2026-11-08T13:45:11Z

- ⬜ **Replace the suppressed timers with waits on the real event**: The factory ESLint ban on `setTimeout` and the other timers has 39 recorded suppressions in 27 files of `eslint-suppressions.json`. Replace each timer with the event, promise or state change it waits for, or move real scheduling into one designated module passed as `timerModules`, then lower the suppression counts.

  <details>
  <summary>Details</summary>

  Files (count): `src/app/App.test.tsx` (5), `src/app/CaptureSheet.test.tsx` (1), `src/app/CaptureSheet.tsx` (1), `src/app/layout/DocumentHeader.tsx` (1), `src/app/quickCreate.test.ts` (1), `src/app/rename_autosave.test.tsx` (1), `src/capture/PendingCapturesPanel.tsx` (1), `src/capture/captureCommit.ts` (1), `src/editor/MarkdownEditor.test.tsx` (1), `src/editor/MarkdownPreview.test.tsx` (1), `src/editor/MarkdownPreview.tsx` (2), `src/export/pdfExport.ts` (1), `src/export/printNote.ts` (1), `src/graph/GraphView.tsx` (1), `src/linking/store.test.ts` (3), `src/markdown/mermaid.test.ts` (2), `src/outline/HeadingLinkActions.tsx` (1), `src/outline/OutlinePanel.tsx` (1), `src/outline/useNoteHeadings.ts` (1), `src/settings/WorkspaceSwitcher.test.tsx` (1), `src/tags/TagsPanel.test.tsx` (3), `src/workspace/FileContextMenu.test.tsx` (1), `src/workspace/Sidebar.test.tsx` (3), `src/workspace/Sidebar.tsx` (1), `src/workspace/capacitorBridgeImpl.test.ts` (1), `src/workspace/fileTreeStore.ts` (1), `src/workspace/saveCoordinator.ts` (1). Tests: use fake timers or wait on the asserted state instead of a real delay. Production: debounce and retry logic belongs in one scheduler module that cancels on teardown. ESLint fails when a suppression is no longer needed, so remove each entry as it is fixed.

  </details>

- ⬜ **Replace the suppressed Preact effects**: agentic-pdlc 1.1.0 bans `useEffect`, `useLayoutEffect` and `useInsertionEffect` from `preact/hooks`; 28 imports in 28 files are recorded as suppressions. Derive values during render, move work into event handlers or signals, or introduce one designated effect hook passed as `effectModules`.

  <details>
  <summary>Details</summary>

  Files (count): `src/app/App.tsx` (1), `src/app/CaptureSheet.tsx` (1), `src/app/CommandPalette.tsx` (1), `src/app/ExternalFileView.tsx` (1), `src/app/HighlightColorPicker.tsx` (1), `src/app/layout/DocumentHeader.tsx` (1), `src/bookmarks/BookmarksPanel.tsx` (1), `src/capture/PendingCapturesPanel.tsx` (1), `src/editor/ImageViewer.tsx` (1), `src/editor/ImageViewerOverlay.tsx` (1), `src/editor/MarkdownEditor.tsx` (1), `src/editor/MarkdownPreview.tsx` (1), `src/editorGroups/SplitSeparator.tsx` (1), `src/graph/GraphView.tsx` (1), `src/ink/InkView.tsx` (1), `src/outline/HeadingLinkActions.tsx` (1), `src/outline/OutlinePanel.tsx` (1), `src/outline/VirtualizedOutlineList.tsx` (1), `src/outline/useNoteHeadings.ts` (1), `src/pdf/PdfViewer.tsx` (1), `src/settings/SettingsPanel.tsx` (1), `src/settings/VaultStatsPanel.tsx` (1), `src/settings/WorkspaceSwitcher.tsx` (1), `src/workspace/FileContextMenu.tsx` (1), `src/workspace/FileTree.tsx` (1), `src/workspace/NamePrompt.tsx` (1), `src/workspace/Sidebar.tsx` (1), `src/workspace/TabBar.tsx` (1). Root-cause fix: most effects subscribe to DOM events or sync signals; a single tested `useSubscription`-style hook (listener added and removed with the component) can replace them, after which each file drops its suppression.

  </details>

- ⬜ **Fix the effects with incomplete dependency lists**: `react-hooks/exhaustive-deps` is now an error; 9 existing violations in 4 files are suppressions, after their inline disable comments were removed. Each effect either lists every value it reads or is rewritten without an effect.

  <details>
  <summary>Details</summary>

  Files (count): `src/app/App.tsx` (1), `src/app/CaptureSheet.tsx` (3), `src/editor/MarkdownEditor.tsx` (2), `src/graph/GraphView.tsx` (3). `CaptureSheet.tsx` reads signals inside effects keyed on `.value` reads (hoist the read into a const, as `App.tsx` and `SettingsPanel.tsx` now do); `MarkdownEditor.tsx` and `GraphView.tsx` run mount-only or partial-dependency effects that read refs, which a ref-based callback or a designated effect hook can express. Overlaps with the Preact effects item.

  </details>



- ⬜ **Load Capacitor in defaultHandler.ts without require**: `currentDefaultHandlerContract` in `src/settings/defaultHandler.ts` calls `require("@capacitor/core")`, suppressed for `@typescript-eslint/no-require-imports`. In the Vite ESM bundle `require` does not exist, so the call always throws and the platform comes from the user agent; decide which source is meant and import it.

  <details>
  <summary>Details</summary>

  One suppression in `src/settings/defaultHandler.ts` (1). Fix: a static import of `Capacitor` (or an injected platform reader) with a test per platform that the expected default-handler contract comes back; then remove the suppression.

  </details>

- ⬜ **Type the e2e bridge mock arguments without any**: `tests/e2e/support/bridgeMock.ts` types command arguments as `Record<string, any>`, suppressed for `@typescript-eslint/no-explicit-any`. Give each mocked command a typed argument shape so a wrong field name fails type checking.

  <details>
  <summary>Details</summary>

  One suppression in `tests/e2e/support/bridgeMock.ts` (1). Root-cause fix: derive the argument types from the bridge contract types in `src/workspace` so the mock and the app share one definition.

  </details>

- ⬜ **Catch semgrep and CodeQL findings before a pull request merges**: Semgrep and CodeQL are not required checks, so PR 164 merged while semgrep failed on main (a removed `nosemgrep` exposed the preview's `dangerouslySetInnerHTML`); PR 166 fixed it. Decide whether to require both, or run semgrep in the pre-push gate.

  <details>
  <summary>Details</summary>

  The semgrep workflow says registry rule packs change without a commit, which is why it is not required. Options: pin the rule packs (vendor them) and make the job required; or add `semgrep scan` to `scripts/verify-fast.sh` when semgrep is installed. CodeQL flagged pre-existing alerts in a touched file (`src/markdown/mermaid.ts`) only after merge as well.

  </details>

- ⬜ **Turn the recurring failure in "Rules / pr-body / Pull request body has Summary, Evidence and Merge danger" into a check**: `Rules / pr-body / Pull request body has Summary, Evidence and Merge danger` failed in 5 different pull requests or branches in the last 14 days.

  <details>
  <summary>Details</summary>

  A check that keeps failing means agents keep making the same mistake. Read the failed runs below, name the mistake, and remove it at the root, in this order of preference: change the design so the mistake cannot be written, add a lint rule or check with a message that names the fix, add a test. Then clean up every existing instance of the pattern, not only new ones.

  Failed runs:
  - https://github.com/LeonardSchwier/leotheca/actions/runs/47505987974/job/145630253844
  - https://github.com/LeonardSchwier/leotheca/actions/runs/47505738783/job/145629482909
  - https://github.com/LeonardSchwier/leotheca/actions/runs/47074159584/job/144140920139
  - https://github.com/LeonardSchwier/leotheca/actions/runs/47073495720/job/144138613298
  - https://github.com/LeonardSchwier/leotheca/actions/runs/46848542980/job/143346961114

  factory-key: 24cebfee44

  </details>

- ⬜ **Turn the recurring failure in "CI / validation / Require every validation job to succeed" into a check**: `CI / validation / Require every validation job to succeed` failed in 6 different pull requests or branches in the last 14 days.

  <details>
  <summary>Details</summary>

  A check that keeps failing means agents keep making the same mistake. Read the failed runs below, name the mistake, and remove it at the root, in this order of preference: change the design so the mistake cannot be written, add a lint rule or check with a message that names the fix, add a test. Then clean up every existing instance of the pattern, not only new ones.

  Failed runs:
  - https://github.com/LeonardSchwier/leotheca/actions/runs/49332744357/job/151817850066
  - https://github.com/LeonardSchwier/leotheca/actions/runs/49098290665/job/151032455999
  - https://github.com/LeonardSchwier/leotheca/actions/runs/48972038532/job/150630978824
  - https://github.com/LeonardSchwier/leotheca/actions/runs/48970990362/job/150625973033
  - https://github.com/LeonardSchwier/leotheca/actions/runs/48970977416/job/150625783044

  factory-key: 03d1fe8b9a

  </details>

- ⬜ **Turn the recurring failure in "Agent policy / master-spec / Application changes must update master-spec.md" into a check**: `Agent policy / master-spec / Application changes must update master-spec.md` failed in 5 different pull requests or branches in the last 14 days.

  <details>
  <summary>Details</summary>

  A check that keeps failing means agents keep making the same mistake. Read the failed runs below, name the mistake, and remove it at the root, in this order of preference: change the design so the mistake cannot be written, add a lint rule or check with a message that names the fix, add a test. Then clean up every existing instance of the pattern, not only new ones.

  Failed runs:
  - https://github.com/LeonardSchwier/leotheca/actions/runs/49119627606/job/151097726161
  - https://github.com/LeonardSchwier/leotheca/actions/runs/49119611760/job/151097675604
  - https://github.com/LeonardSchwier/leotheca/actions/runs/49098133344/job/151029777107
  - https://github.com/LeonardSchwier/leotheca/actions/runs/49098129200/job/151029763867
  - https://github.com/LeonardSchwier/leotheca/actions/runs/48999138234/job/150711384335

  factory-key: 6b9dfe1956

  </details>

- ⬜ **Turn the recurring failure in "Rules / commits-and-lines / Dependency intake line for added or changed dependencies" into a check**: `Rules / commits-and-lines / Dependency intake line for added or changed dependencies` failed in 3 different pull requests or branches in the last 14 days.

  <details>
  <summary>Details</summary>

  A check that keeps failing means agents keep making the same mistake. Read the failed runs below, name the mistake, and remove it at the root, in this order of preference: change the design so the mistake cannot be written, add a lint rule or check with a message that names the fix, add a test. Then clean up every existing instance of the pattern, not only new ones.

  Failed runs:
  - https://github.com/LeonardSchwier/leotheca/actions/runs/48970890384/job/150621209986
  - https://github.com/LeonardSchwier/leotheca/actions/runs/47073495720/job/144138612869
  - https://github.com/LeonardSchwier/leotheca/actions/runs/46848542980/job/143346961770

  factory-key: ff105ebb67

  </details>

- ⬜ **Resolve external edits without losing either version**: A folder sync tool or another editor can change a note while Leotheca has it open. `src/workspace/saveCoordinator.ts` orders local revisions but sends no expected disk revision to the writer.

  <details>
  <summary>Offline conflict handling</summary>

  Test a second writer changing the file after open and before autosave, including same-size edits, deletion and resume. Refresh a clean tab without losing position. For dirty tabs, pause replacement, show both versions and offer reload, save a separate copy or explicitly replace after rechecking. A clean flush must issue no write. Test the desktop and Android bridge contracts, including providers with limited metadata. Keep all comparisons local.

  </details>

- ⬜ **Restore deleted notes and folders from Trash**: Leotheca moves files to `.trash/` but offers no in-app way back (KG-009). Add a keyboard and touch accessible list showing the original location and a Restore action.

  <details>
  <summary>Recovery acceptance</summary>

  Exercise desktop and Android with a nested folder, duplicate deletions and an occupied original path. Preserve the actual trash destination returned by each platform and offer a safe alternative when the original path is uncertain or occupied. On failure keep the trashed copy usable. Verify restored bytes, tree, search and backlinks after reopening. Keep Trash out of ordinary search and leave permanent deletion unchanged.

  </details>

- ⬜ **Show why a search result matched and jump to the passage**: `src/workspace/Sidebar.tsx` lists names and paths, so similar notes are hard to distinguish. Show one short excerpt for a content match and identify name, tag and approximate matches.

  <details>
  <summary>Search to editor acceptance</summary>

  Reuse the search read and its matching rules, retaining only bounded excerpts for the current results. Preserve original spelling and render note text as text. Test accented words, a one-letter typo, a content filter and two notes with identical names. Keyboard and touch should open the correct passage, rechecking after an external edit. Clear excerpts on workspace switch and perform no extra full-folder read.

  </details>


- ⬜ **Application localization (UI strings in multiple languages)**: Market Solution #3 3.203.0 (Nov 2, 2026) introduced multi-language UI support. Leotheca's UI strings are hardcoded in English. Adding offline i18n for settings, menus, and dialogs using standard translation files is a plain-file, offline extension with no new convention. (Competitor scan, Market Solution #3 changelog 3.203.0, 2026-11-02)

  <details>
  <summary>Details</summary>

  Desktop + Mobile. Leotheca's UI strings are currently hardcoded in English across desktop and Android. Adding offline i18n for the user-facing chrome (settings, menus, dialogs) using standard translation files in the user's workspace or bundled, with language selection and an off-by-default fallback, is a plain-file, offline extension of existing UI with no new convention.

  </details>

- ⬜ **In-app Web viewer for external links**: Market Solution #2 1.15.1 (Nov 3, 2026) added a Web viewer that opens external links in an in-app browser panel. Leotheca currently hands off to the system browser. A togglable in-app panel that renders fetched HTML locally is an offline, opt-in extension with no proprietary convention. (Competitor scan, Market Solution #2 changelog 1.15.1 Desktop + Mobile, 2026-11-03)

  <details>
  <summary>Details</summary>

  Desktop + Mobile. Leotheca currently opens external links in the default browser (or blocks them in the webview CSP). A togglable in-app panel that renders fetched HTML locally (with the same CSP/script restrictions already applied) is a plain-file, offline, opt-in extension with no proprietary convention.

  </details>

- ⬜ **Full-text search: subsequence/fuzzy matching and relevance ranking**: Market Solution #2 1.15.1 Desktop (Nov 3, 2026) added a "Relevance" sort. Leotheca's note-content search is a plain substring match; the quick-switcher already does word-start subsequence matching. Extending note-content search with the same fuzzy/relevance ranking is an offline improvement with no new convention. (Competitor scan, Market Solution #2 changelog 1.15.1 Desktop, 2026-11-03)

  <details>
  <summary>Details</summary>

  Leotheca's note-content search (searchQuery.ts) is a plain substring match, a typo or mistyped query returns nothing, while the quick-switcher/link-suggester (fuzzyMatch.ts) already does word-start subsequence matching with diacritic folding. Extending the note-content search path with the same fuzzy/relevance ranking is an offline improvement to an existing feature with no new convention and no proprietary store. Done so far: relevance ranking (#178) and the name-only subsequence fallback. Open: typo tolerance for note content.

  </details>

- ⬜ **Home-screen widgets: pick a vault and note from a list**: Market Solution #2 1.15.1 Mobile (Nov 12, 2026) lets widgets choose a vault and note from a list instead of typing. Leotheca's widget family already reads plain markdown files locally. Replacing the "type the note name" step with a small picker is an offline, plain-file extension of existing widget UX. (Competitor scan, Market Solution #2 changelog 1.15.1 Mobile, 2026-11-12)

  <details>
  <summary>Details</summary>

  Leotheca's existing widget family (New note, Favorites, Recent notes, Quick Capture) already reads plain markdown files locally. Replacing the "type the note name" step with a small picker that lists the vault's notes is an offline, plain-file extension of the existing widget UX with no new convention and no proprietary store.

  </details>

- ⬜ **New-note home-screen widget: create a uniquely-named note per tap**: Market Solution #2 1.15.1 Mobile (Nov 12, 2026) lets its New note widget create a uniquely-named note on each tap. Leotheca's New note widget creates a timestamped note; making each tap produce a fresh note with a distinct filename is a plain-file, offline extension. (Competitor scan, Market Solution #2 changelog 1.15.1 Mobile, 2026-11-12)

  <details>
  <summary>Details</summary>

  Previously the widget could open an existing note or append. Leotheca's New note widget creates a note with a timestamped name; making each tap produce a fresh note with a distinct auto-generated filename (e.g. appending a counter or timestamp) is a plain-file, offline extension of the existing widget with no new convention.

  </details>

- ⬜ **Voice capture: insert a new line when the speaker pauses (2 s)**: Market Solution #2 1.15.1 Mobile (Nov 12, 2026) starts a new line when the speaker pauses for 2 s. Leotheca's local STT voice capture transcribes into the active note; adding a pause-detector is an offline, plain-file extension of the existing capture pipeline. (Competitor scan, Market Solution #2 changelog 1.15.1 Mobile, 2026-11-12)

  <details>
  <summary>Details</summary>

  Leotheca's existing local STT voice capture (Settings, off by default) transcribes speech into the active note. Adding a pause-detector that inserts a newline after ~2 s of silence is an offline, plain-file extension of the existing capture pipeline with no new convention and no proprietary store.

  </details>

- ⬜ **Search and link-suggestion diacritic folding: extend to ligatures and special characters (ß→ss, ø→o, ł→l, æ→ae, œ→oe, đ→d, ð→d, ħ→h, ı→i, þ→th)**: Market Solution #2 1.15.

  <details>
  <summary>Details</summary>
  1 Desktop (Nov 3, 2026) extended its search and suggestion diacritic folding to include ligatures and special characters used in German, French, Danish, Norwegian, Polish, Croatian, Serbian, Vietnamese, Icelandic, Faroese, Maltese, Turkish and Azerbaijani, so `strasse` finds `Straße` and `lodz` finds `Łódź`. Leotheca's fuzzy matcher already folds basic accents (shipped 2026-10-19); extending that one standard matcher with these additional character mappings is an offline improvement to existing search and link-suggestion with no new convention. (Competitor scan, Market Solution #2 changelog 1.15.1 Desktop, 2026-11-03)

  Leotheca's fuzzyMatch.ts already performs diacritic folding for basic accents (é→e, ü→u, etc.). Extending the same mapping table with the additional characters, ß→ss, æ→ae, œ→oe, ø→o, ł→l, đ→d, ð→d, ħ→h, ı→i, þ→th, is a small offline extension of the existing matcher. No new convention, no proprietary store.

  </details>

- ⬜ **Voice capture: optional "keep audio file" toggle**: Market Solution #2 1.15.1 Mobile (Nov 12, 2026) ships a Save Audio File toggle in voice-capture settings (default off) that also persists the raw audio next to the note. Leotheca's local STT voice capture (Settings, off by default) transcribes speech into the active note but discards the audio;

  <details>
  <summary>Details</summary>
  adding an opt-in toggle to write the WAV/OPUS to the user's workspace next to the note, plain file, offline, default off, is a plain-file extension of the existing capture pipeline with no new convention and no proprietary store. (Competitor scan, Market Solution #2 changelog 1.15.1 Mobile, 2026-11-12)

  Leotheca's existing local STT voice capture (Settings, off by default) transcribes speech into the active note. The upstream feature adds a Save Audio File toggle in the same settings surface that also writes the captured audio to the vault. Leotheca's local STT pipeline already has the audio buffer in memory during transcription; an opt-in toggle to persist it next to the note (same directory or a sibling .audio/ folder, plain file, offline, default off) completes the existing capture flow without a new convention. No proprietary store.

  </details>

- ⬜ **Reveal note in folder**: One click reveals a note's plain markdown file in the platform file manager (Finder / Explorer / xdg-open). Leotheca already stores notes as plain files in the user's vault, so a reveal-in-folder action exposes that existing reality instead of a competing convention. (Competitor scan, Market Solution #3 changelog 3.8.4, 2026-11-26)

- ⬜ **Markdown editor: toggle blockquote**: A toolbar button in the Markdown editor wraps the selection in a `>` blockquote and unwraps it again, the standard CommonMark blockquote syntax. A pure editor shortcut on the existing editor; no new format, no network, no proprietary store. (Competitor scan, Market Solution #3 changelog 3.8.4, 2026-11-26)

- ⬜ **Optional per-note lock**: An opt-in flag on a note that hides its body from in-app views, the API, and any plugin/editor until the user unlocks it. The plaintext file on disk stays the user's, unchanged; the flag is a local metadata bit on the note, with no network, no account, no proprietary layer. (Competitor scan, Market Solution #3 changelog 3.8.4, 2026-11-26)

- ⬜ **Note title in file name**: A global toggle that appends the note's title to its markdown file name (e.g. `2026-12-02-meeting-notes.md`), keeping the plain-file, portable format. Off by default; a local preference with no server, no account, no proprietary lock-in. (Competitor scan, Market Solution #3 changelog 3.8.4, 2026-11-27)

- ⬜ **Default template for new notes**: A setting that picks a template file (a plain markdown file in the user's own vault) applied automatically whenever a blank note is created: from "New note", the file explorer, or a link to a note that does not exist yet. Pure plain-file functionality, off by default, no network, no account; it reuses the template convention already in Quick Capture. (Competitor scan, Market Solution #2 changelog 1.16.0, 2026-12-02)

- ⬜ **Date/time property picker and format settings**: A calendar plus time picker for date and time properties that follows the theme, with local settings for date format, first day of week, 24-hour time, and digit script. The values stay in the note's frontmatter as plain text the user owns; the picker and formatting are local-only convenience with no proprietary store. (Competitor scan, Market Solution #2 changelog 1.16.0, 2026-12-02)

- ⬜ **Tag rename, move-to, and drag-to-nest**: In the Tags view, rename a tag in every note that uses it (including nested variants), move it under a parent, and nest tags by drag-and-drop. A bulk edit of the plain markdown `tags:` frontmatter across the user's own files: no new convention, no network, no account, standing on the existing tag convention. (Competitor scan, Market Solution #2 changelog 1.16.0, 2026-12-02)

- ⬜ **Merge N notes**: When two or more notes are selected, merge their contents into the first note in selection order, with a confirmation step and an "into new note" option that keeps all originals. Pure plain-file editing of the user's own markdown: no proprietary store, no network, no account; a standard consolidation action for the user's notes. (Competitor scan, Market Solution #2 changelog 1.16.0, 2026-12-02)

- ⬜ **Drawing and scanning attachments (pen, marker, eraser; pages as PDF or image; multi-photo attach)**: A local drawing canvas from the attachment menu over a page scan or multi-photo attach; pages export as PDF or image. Plain files in the user's own vault, no proprietary canvas format, no network.

  <details>
  <summary>Why it fits</summary>

  Leotheca already has local STT voice capture as a precedent for a local-only capture pipeline; a camera/drawing attachment path is an offline extension of it, with nothing uploaded, no account, and no proprietary format. (Competitor scan, Market Solution #2 changelog 1.16.0 Mobile, 2026-12-02)

  </details>

- ⬜ **Formatting keyboard and Markdown block gamepad (mobile editor)**: An in-keyboard formatting row (headings, inline formatting, links, footnotes, lists) plus a directional block controller that moves the cursor, selects text, indents lines, and inserts callouts, code blocks, math blocks, embeds and tables, with row/column controls inside tables. Pure in-app editing over the existing CommonMark syntax; no new format, no network.

  <details>
  <summary>Why it fits</summary>

  It removes the need to leave the keyboard to shape blocks, and everything stays plain markdown on disk. (Competitor scan, Market Solution #2 changelog 1.16.0 Mobile, 2026-12-02)

  </details>

- ⬜ **Copy as Markdown (full note incl. properties)**: One menu action copies the whole note, including its properties block, to the clipboard as plain Markdown. Plain text leaves the app by the user's choice, which keeps the notes portable and owned; no export format invented. (Competitor scan, Market Solution #2 changelog 1.16.0, 2026-12-02)

- ⬜ **File explorer: show search filter**: A filter box in the file explorer narrows the note list by filename while browsing a folder. Works on the plain file tree on disk, so the filter reflects real folders and files. (Competitor scan, Market Solution #2 changelog 1.16.0, 2026-12-02)

- ⬜ **Image embedding: invert flag for dark mode**: An optional `#invert` flag on an image embed flips its colors for dark mode, so drawings and scans stay legible without editing the file. Plain file reference; the flag is a view hint, not a new format. (Competitor scan, Market Solution #2 changelog 1.16.0, 2026-12-02)

- ⬜ **Table: delete table command**: An editor command removes a table in one step, closing the gap beside the existing row and column add/delete commands. Tables stay plain Markdown pipe tables on disk. (Competitor scan, Market Solution #2 changelog 1.16.0, 2026-12-02)

- ⬜ **Vault creation: copy settings, plugins, themes, snippets and hotkeys**: When creating a new vault, offer to copy settings, plugins, themes, snippets and hotkeys from an existing one. The settings are plain JSON/TOML files the user already owns, so copying them keeps data local and reusable. (Competitor scan, Market Solution #2 changelog 1.16.0, 2026-12-02)

- ⬜ **Mobile: tab switching by swiping**: Swipe horizontally to switch between open tabs, a standard mobile gesture pattern. Pure UI improvement, no new format or convention. (Competitor scan, Market Solution #2 changelog 1.16.1 Mobile, 2026-12-09)

- ⬜ **Mobile: navigation bar customization**: Settings → Interface → Navigation lets users choose and reorder bottom navigation buttons. User control over their own interface, improves accessibility. (Competitor scan, Market Solution #2 changelog 1.16.1 Mobile, 2026-12-09)

- ⬜ **Mobile: editor toolbar customization**: Settings → Interface → Editor toolbar allows users to configure which buttons appear in the editing toolbar. User control, no new format. (Competitor scan, Market Solution #2 changelog 1.16.1 Mobile, 2026-12-09)

- ⬜ **Mobile: contextual editing toolbar buttons**: Context-aware buttons appear in the editing toolbar based on cursor location (inside table, code block, callout, etc.). Reduces friction for common editing tasks. (Competitor scan, Market Solution #2 changelog 1.16.1 Mobile, 2026-12-09)

- ⬜ **Mobile: quick actions (Rename, Move, Delete)**: Quick action menu for common file operations. UX improvement, operates on plain files. (Competitor scan, Market Solution #2 changelog 1.16.1 Mobile, 2026-12-09)

- ⬜ **Copy link (note-level)**: A command that copies a note's link in the vault's link format (wikilink or markdown link, per settings) to the clipboard. Leotheca already has heading-level and block-level copy-link; adding note-level copy completes the link-copy family. Plain text, offline, no new convention. (Competitor scan, Market Solution #2 changelog 1.16.1 Desktop, 2026-12-09)

- ⬜ **Make a copy (duplicate note)**: A "Make a copy" action in the file explorer and Quick switcher duplicates a note as a new plain markdown file, preserving the original. Pure file operation on the user's vault, no new format or convention. (Competitor scan, Market Solution #2 changelog 1.16.2 Desktop, 2026-12-21)

### Blocked

Items that wait for access or a decision outside the repository.

- ⏸ **Verify Quick Capture OS entry points on a device and build the native pre-load append**: The landed slice (PR 114) opens the capture sheet from `leotheca --capture`, the Android widget and a launcher shortcut, but nothing is verified on a device and nothing is appended before the WebView has loaded. Blocked on a physical Android device and a desktop session.
  <details>
  <summary>Verification steps and remaining build</summary>

  Android device: install the debug APK, add the Quick Capture widget, tap it from a force-stopped app and confirm the capture sheet opens after the workspace restores; long-press the app icon and confirm a Quick Capture shortcut appears and does the same; confirm no new permission prompt. Desktop (Linux, Windows, macOS): with the app closed run `leotheca --capture` and confirm the sheet opens; with the app running run it again and confirm the window is raised and the sheet opens. Remaining build after that: an opt-in native append (SAF write of a plain-file inbox line from Java before the WebView starts), with no camera, microphone, network or AI.
  </details>
- ⏸ **macOS signing & notarization**: Ship signed, notarized DMGs so Gatekeeper does not warn. Blocked on Apple Developer Program credentials from the maintainer.
- ⏸ **Fedora Wayland AppImage**: WebKit/EGL crash leaves a blank window on Fedora. Blocked: needs a clean Fedora desktop to diagnose and verify the fix.
- ⏸ **Flathub submission**: Manifest and CI build are green; the actual submission to Flathub has not been made. Blocked on external submission access.
- ⏸ **F-Droid submission**: Build pipeline is ready; the actual F-Droid build and submission attempt has not been made. Blocked on external submission access.
- ⏸ **Flatpak folder-dialog verification**: Desktop-portal file dialogs need an end-to-end smoke test on a real Wayland and X11 session. Blocked: no interactive desktop available in the sandbox.
- ⏸ **Android print & HTML export**: Code landed but never registered with the Capacitor bridge; on-device verification still outstanding. Blocked on a physical Android device.
- ⏸ **Android folder-picker display name**: Picker always labels a new workspace "Workspace" instead of the real folder name. Blocked: needs on-device verification.
- ⏸ **Android home-screen widgets**: Recent-notes widget has a full-workspace re-walk performance issue and colliding labels; "favorites" hamburger bug under investigation. Blocked: investigation in progress.
- ⏸ **Compatibility layer**: Load community extension manifests; gated on maintainer approval of the third-party-code security model.

## Implemented

- ✅ **Update the KaTeX renderer and the offline build to 0.19.5**: PR #214 updates the math renderer but leaves the rolling Flatpak with the old package. Take both manifest changes and refresh the matching offline package list. Keep the independent submission at its reviewed revision.
  <!-- agent-state: {"schema":1,"id":"rm-f48b65fb64fd1180","state":"done","touch":["CHANGELOG.md","flatpak/node-sources.json","master-spec.md","package-lock.json","package.json","spec/completed/update-the-katex-renderer-and-the-offline-build-to-0-19-5.md","spec/update-the-katex-renderer-and-the-offline-build-to-0-19-5.md"],"resources":["dependency-lockfiles","flatpak-sources","math-rendering"],"note":"PR 215 merged as 5a834bfb5c9ea8b49dc4584e3861bf524791bf98. The manifests match PR 214 and both offline source entries have been updated. The 263 focused checks, 3835 Vitest tests and 21 browser tests passed. CI 53217113661 and CI 53217741136 passed. Release 53217741122 passed.","completed_at":"2027-01-01T23:54:08Z","completed_by":"codex-20270101T180117Z-06fba0bd","branch":"agent/rm-f48b65fb64fd1180/2f1f5f467366"} -->
  Agent: completed by codex-20270101T180117Z-06fba0bd | item: rm-f48b65fb64fd1180


- ✅ **Move the Tauri stack to 2.13 and lift the glib advisory**: The plugin crates Dependabot proposed on 2026-12-01 (dialog 2.8.4, deep-link 2.6.3, clipboard-manager 2.5.0, global-shortcut 2.4.1, single-instance 2.5.5, tauri-build 2.8.0) all require tauri 2.13, which moves Linux to webkit2gtk-rs 3, gtk-rs 0.19 and glib 0.22. Upgrade crates and @tauri-apps JS packages together, which also clears RUSTSEC-2024-0429.
  <!-- agent-state: {"schema":1,"id":"rm-1bead26990a066b3","state":"done","touch":[".github/workflows/ci.yml",".github/workflows/flathub-submission-verify.yml",".github/workflows/release.yml","CHANGELOG.md","documentation/ARCHITECTURE.md","flatpak","master-spec.md","package-lock.json","package.json","scripts/build-appimage.sh","scripts/flatpakSources.js","scripts/flatpakSources.test.js","scripts/packagingReleaseBuild.test.js","scripts/patch-appdir-desktop.sh","scripts/patchAppdirDesktop.test.js","scripts/tauriPermissions.test.js","scripts/tauriVersions.test.js","spec/completed/move-the-tauri-stack-to-2-13-and-lift-the-glib-advisory.md","spec/move-the-tauri-stack-to-2-13-and-lift-the-glib-advisory.md","src-tauri/Cargo.lock","src-tauri/Cargo.toml","src-tauri/capabilities/default.json","src-tauri/gen/schemas","src-tauri/src","src-tauri/tauri.conf.json","tests/e2e/package-lock.json","tests/e2e/package.json"],"resources":["appimage-launcher","dependency-lockfiles","flatpak-sources","release-pipeline","tauri-capabilities","tauri-plugins"],"note":"PR 213 merged as 3d3a73d2ade9ac7c31875ebc1f4e902e4d9d27fa. The five proposals from PRs 206 through 210 now share a compatible Tauri 2.13 stack. Verified 98 command grants, 3835 Vitest tests, 21 browser tests and 180 Rust tests. CI 53209607395 and CI 53210631755 passed. Release 53210631820 passed.","completed_at":"2027-01-01T23:00:41Z","completed_by":"codex-20270101T180117Z-06fba0bd","branch":"agent/rm-1bead26990a066b3/bcb7ebb7d645"} -->
  Agent: completed by codex-20270101T180117Z-06fba0bd | item: rm-1bead26990a066b3

  <details>
  <summary>Details</summary>

  Dependabot PR 154 failed `appimage-smoke` with "Found version mismatched Tauri packages" because its lockfile reached tauri 2.13 while npm stayed on @tauri-apps/api 2.11. The crate and npm minors must match. Verify the AppImage, the Flatpak runtime (WebKitGTK version it ships) and the Debian/Ubuntu build dependencies; then close the blocked item "Revisit glib when tauri ships gtk-rs 0.20".

  </details>


- ✅ **Fit the desktop window to a portrait phone and make capture dates testable**: Deliver PR 211 with the existing compact layout at 360 px. Check the real window configuration and cover Quick Capture across midnight UTC. CI reported a fixed 2026 heading on 2027-01-01. Verify both years and retain the saved file format.
  <!-- agent-state: {"schema":1,"id":"rm-d354ff8eaf97cefb","state":"done","touch":["CHANGELOG.md","master-spec.md","scripts/phoneWindow.test.js","spec/completed/fit-the-desktop-window-to-a-portrait-phone-and-make-capture-dates-testable.md","spec/fit-the-desktop-window-to-a-portrait-phone-and-make-capture-dates-testable.md","src-tauri/tauri.conf.json","src/capture/captureCommit.test.ts","tests/e2e/tests/compact-workspace.e2e.ts"],"resources":["capture-tests","desktop-window"],"note":"PR 211 merged as 1624e5ec6a7de2055d9454e1ff3b7c00070d0ab3. The Linux window now fits 360 px. Date tests cover both sides of New Year. Vitest passed 3798 checks and Playwright passed 21. CI 53182586448 and CI 53183753768 passed. Release 53183753819 passed.","completed_at":"2027-01-01T19:11:04Z","completed_by":"codex-20270101T180117Z-06fba0bd","branch":"agent/rm-d354ff8eaf97cefb/57fd38669d5b"} -->
  Agent: completed by codex-20270101T180117Z-06fba0bd | item: rm-d354ff8eaf97cefb


- ✅ **Report unreadable notes on the workspace home**: A suggested note can disappear before it opens. Show the existing opening error and allow another attempt. Cover rejected reads and retry.
  <!-- agent-state: {"schema":1,"id":"rm-b3339879a940643a","state":"done","touch":["CHANGELOG.md","master-spec.md","spec/completed/home-open.md","spec/home-open.md","src/app/layout/WorkspaceHome.test.tsx","src/app/layout/WorkspaceHome.tsx","src/capture/androidShareAttachments.test.tsx","tests/e2e"],"resources":["android-capture-test","workspace-home"],"note":"PR #205 merged d8fae12d. Home read failures and attachment assertions verified with unit and browser tests.","completed_at":"2026-12-30T12:16:55Z","completed_by":"codex-home-check-1798631964","branch":"agent/rm-b3339879a940643a/31f72c390184"} -->
  Agent: completed by codex-home-check-1798631964 | item: rm-b3339879a940643a


- ✅ **Simplify the workspace for version 2**: Give phones a focused start screen, reachable navigation and more space to write. Verify small screens, desktop, keyboard access and startup cost. Update release metadata.
  <!-- agent-state: {"schema":1,"id":"rm-4d6df6e9b70a81d0","state":"done","touch":["CHANGELOG.md","README.md","VERSION","android/app/build.gradle","documentation/ARCHITECTURE.md","extensions","flatpak","index.html","master-spec.md","package-lock.json","package.json","packaging","snap","spec/completed/v2.md","spec/v2.md","src","src-tauri","tests"],"resources":["release-version","workspace-layout"],"note":"PR #204 merged e127312a. Compact navigation, home and deferred PDF bundle verified by the production browser suite, Android unit tests and emulator launch. Hosted CI pending on main.","completed_at":"2026-12-30T11:33:16Z","completed_by":"codex-v2-1798628477","branch":"agent/rm-4d6df6e9b70a81d0/54994165fa74"} -->
  Agent: completed by codex-v2-1798628477 | item: rm-4d6df6e9b70a81d0


- ✅ **Address Codex review feedback on workspace files and indexing**: Keep atomic writes inside the workspace, restore image tabs, preserve legacy backlinks and remove duplicate roadmap entries from the main snapshot. Verify the four review cases from PRs #187, #188 and #201.
  <!-- agent-state: {"schema":1,"id":"rm-86f09b9f1e0ee583","state":"done","touch":["CHANGELOG.md","ROADMAP.md","master-spec.md","spec","src-tauri/src/commands.rs","src/linking","src/settings"],"resources":["editor-state","workspace-lifecycle"],"note":"Merged PR #202 at ca03b89eb596cafbe6dc0f374d12d492c48c45b1. CI 52169798759 passed including Rust, Android, AppImage and e2e. Local npm test passed 3792 tests. Reflection: check native dialog exports alongside workspace saves.","completed_at":"2026-12-27T20:58:14Z","completed_by":"codex-20261227-review-1798403211","branch":"agent/rm-86f09b9f1e0ee583/5bd0ac21d00b"} -->
  Agent: completed by codex-20261227-review-1798403211 | item: rm-86f09b9f1e0ee583


- ✅ **Translate the Settings and sidebar texts that other files own**: With German active, the Settings panel and the sidebar still show English for the shortcut names and key labels, the Link Diagnostics list in Health, the "Open with" steps, the workspace icon names in the profile select, and the Cancel button of the name prompts and of the shared confirm dialog.
  <!-- agent-state: {"schema":1,"id":"rm-7af92ee3169469c9","state":"done","touch":["CHANGELOG.md","master-spec.md","src/app","src/diagnostics","src/i18n","src/settings","src/workspace/NamePrompt.test.tsx","src/workspace/NamePrompt.tsx"],"resources":[],"note":"Merged as PR 179 (621a64aeb796472800311b88e8369111af6c7105); local gate (tsc, eslint, full vitest, version, roadmap format, e2e 18) green before each push; PR checks green; main runs on the merge commit all success: CI 49108189962. Spec archived with evidence.","completed_at":"2026-12-13T13:28:46Z","completed_by":"claude-code-20261212T114424Z-fd92ee09","branch":"agent/rm-7af92ee3169469c9/4f2e70572e5d"} -->
  Agent: completed by claude-code-20261212T114424Z-fd92ee09 | item: rm-7af92ee3169469c9

  <details>
  <summary>Why and scope</summary>

  Left out of rm-2c7a98e6b5428986 because each text lives in a file outside its claim (see `spec/completed/translate-the-settings-panel-and-the-sidebar-into-the-interface-languages.md`, Out of scope): `src/app/shortcuts.ts`, `src/diagnostics/DiagnosticsPanel.tsx`, `src/settings/defaultHandler.ts` (mirrored by the Rust side), the icon ids of `src/settings/globalConfig.ts`, `src/workspace/NamePrompt.tsx` and `src/app/confirmDialog.ts`. Move each onto `t()` with a German entry, keep English byte-identical and extend the German sweeps. Put every e2e journey that reads visible text (`tests/e2e/tests/*.e2e.ts`) in the claim's touch list: a translated shared label broke one outside the first claim.

  </details>


- ✅ **Rewrite the reviewed unsafe-regex suppressions**: 8 regular expressions in 7 files trip `security/detect-unsafe-regex` and are suppressed; their inline review notes said each is anchored or linear. Rewrite them in a form the rule accepts, or replace them with string parsing, and keep a test with a long adversarial input for each.
  <!-- agent-state: {"schema":1,"id":"rm-721808e95009bba8","state":"done","touch":["CHANGELOG.md","eslint-suppressions.json","master-spec.md","src/collections/collectionTypesInference.ts","src/editor/MarkdownPreview.tsx","src/editor/attachments.ts","src/editor/frontmatterEdits.ts","src/export/exportNoteHtml.ts","src/refactor/renamePlan.ts","src/tags/tags.ts"],"resources":[],"note":"Merged as PR 181 (543a378419e1d8d1d5ca5bf8cdbcc41124551034); local gate (tsc, eslint, full vitest, version, roadmap format, e2e 18) green before each push; PR checks green; main runs on the merge commit all success: CI 49110417727. Spec archived with evidence.","completed_at":"2026-12-13T13:28:25Z","completed_by":"claude-code-20261212T114424Z-fd92ee09","branch":"agent/rm-721808e95009bba8/02c461d6a03e"} -->
  Agent: completed by claude-code-20261212T114424Z-fd92ee09 | item: rm-721808e95009bba8

  <details>
  <summary>Details</summary>

  Files (count): `src/collections/collectionTypesInference.ts` (2), `src/editor/MarkdownPreview.tsx` (1), `src/editor/attachments.ts` (1), `src/editor/frontmatterEdits.ts` (1), `src/export/exportNoteHtml.ts` (1), `src/refactor/renamePlan.ts` (1), `src/tags/tags.ts` (1). The removed review notes: anchored with no nested overlapping quantifiers (collection type inference), one optional quoted title (link destinations), single optional extension (attachments), lazy match to the next fence (frontmatter), alternatives with distinct first characters (export), groups delimited by excluded brackets or quotes (rename plan), separators that differ from the repeated class (tags).

  </details>


- ✅ **Remove the non-literal RegExp constructions**: 3 `new RegExp` calls in 2 files are suppressed for `security/detect-non-literal-regexp`. Their inputs were reviewed as escaped (search query) or a matched HTML tag name; replace them with literal patterns or string matching so the suppressions can go.
  <!-- agent-state: {"schema":1,"id":"rm-23e3d8bcd1198379","state":"done","touch":["CHANGELOG.md","master-spec.md","src/editor/MarkdownPreview.tsx","src/markdown/tables.ts"],"resources":[],"note":"Merged as PR 177 (fd841891d8f4fc205734c47b7845b29063cd98c7); local gate (tsc, eslint, full vitest, version, roadmap format, e2e 18) green before each push; PR checks green; main runs on the merge commit all success: CI 49000522692. Spec archived with evidence.","completed_at":"2026-12-13T13:26:53Z","completed_by":"claude-code-20261212T114424Z-fd92ee09","branch":"agent/rm-23e3d8bcd1198379/041b4007e4ba"} -->
  Agent: completed by claude-code-20261212T114424Z-fd92ee09 | item: rm-23e3d8bcd1198379

  <details>
  <summary>Details</summary>

  Files (count): `src/editor/MarkdownPreview.tsx` (1), `src/markdown/tables.ts` (2). `tables.ts` builds a closing-tag pattern from a tag name that an earlier literal regex matched; a lookup by `indexOf` of `</tag` works without a dynamic pattern. `MarkdownPreview.tsx` escapes the search query before building the pattern; a case-insensitive `indexOf` loop avoids it.

  </details>


- ✅ **Adopt the agentic-pdlc factory checks**: Owner decision of 2026-12-04: every repository consumes LeonardSchwier/agentic-pdlc v1. Remove all code comments and move tool directives into config, fix or baseline escape hatches, add the shared ESLint bans with recorded suppressions, a required `factory` CI job and the weekly failure-pattern job.
  <!-- agent-state: {"schema":1,"id":"rm-ae32041f3f316cb5","state":"done","touch":[".agents/handoffs","spec"],"resources":["factory-checks"],"note":"Merged as PR 164 (97153110), PR 166 (e1acebbc, semgrep and CodeQL follow-up) and PR 167 (5646a85e, spec archive). Hosted on 97153110: CI 47470576765, Rules 47470576809, Agent policy 47470576847, Release 47470576858 success, Semgrep 47470576909 failure fixed by PR 166. On e1acebbc: CI 47472316660, Rules 47472316623, Release 47472316703, Semgrep 47472316732, CodeQL 47472316747 success. Local: vitest 3580/3580, e2e 18, tsc, lint, build, Python 138 OK. factory is now a required check. Seven suppression cleanup items and a semgrep/CodeQL item seeded.","completed_at":"2026-12-05T07:42:10Z","completed_by":"claude-code-20261205T073150Z-caac7edd","branch":"agent/rm-ae32041f3f316cb5/78212b2bd95f"} -->
  Agent: completed by claude-code-20261205T073150Z-caac7edd | item: rm-ae32041f3f316cb5

  <details>
  <summary>Details</summary>

  The factory README defines the checks: comments, escape-hatches, fix-proof (the Rules workflow already checks the PR body, so `evidence` stays off), and the ESLint config banning timers, effects and `any` outside designated modules. Existing violations that need a real refactor go into the shrink-only baseline or ESLint bulk suppressions, each with its own cleanup item. Rust and Android checks run in hosted CI only.

  </details>


- ✅ **Port the December Dependabot updates and clear the open security advisories**: Dependabot PRs 153 to 159 fail the repository rules by design, and five advisories are open: url 2.5.8 (RUSTSEC-2026-0592, fails cargo-audit on main), cookie 0.18.2, minimatch 11.0.5 (our pinned override), glob 14.0.4 and tar 7.x. Port the grouped minor and patch updates per ecosystem, lift the minimatch pin, then close the bot PRs.
  <!-- agent-state: {"schema":1,"id":"rm-cae774661d946465","state":"done","touch":[".agents/handoffs",".github/workflows","CHANGELOG.md","flatpak/cargo-sources.json","flatpak/node-sources.json","master-spec.md","package-lock.json","package.json","src-tauri/Cargo.lock","src-tauri/Cargo.toml","tests/e2e/package-lock.json","tests/e2e/package.json"],"resources":["dependency-versions"],"note":"Merged as PR 160 (f4359ce): npm group, glob, minimatch 11.0.10 and new tar 8.0.5 overrides, cross-spawn 7.1.2, e2e group, url 2.5.9, cookie 0.18.3, serde_json, tauri 2.11.6; npm audit 0, cargo-audit 0 vulnerabilities; 27 PR checks green; main runs all success (CI 46833515034, Rules 46833516833, Dependency audit 46833515245, Release 46833515038). Tauri 2.13 and Actions majors seeded as own items; katex 0.19 left out (mermaid needs 0.18). Bot PRs 153 154 156-159 closed.","completed_at":"2026-12-02T07:45:17Z","completed_by":"claude-code-20261202T071256Z-ccdfe0e2","branch":"agent/rm-cae774661d946465/9f205b5e8b3c"} -->
  Agent: completed by claude-code-20261202T071256Z-ccdfe0e2 | item: rm-cae774661d946465

  <details>
  <summary>Details</summary>

  Bot PRs: 153 e2e group (2), 154 cargo group (9), 155 actions group (8), 156 npm group (21), 157 glob 14.0.7, 158 minimatch 11.0.10, 159 cookie 0.18.3. Dependabot alerts 8 to 13; glib (alert 8) stays with its own blocked item. tar is transitive and dev-only, fixed only in 8.0.0: override it if the parent accepts it, otherwise document why it stays. Each bump needs the Dependency-intake line, regenerated flatpak sources, a master-spec.md change log entry and the full local gate. Group 156 also fails `frontend` on the branch, so read that failure before porting.

  </details>


- ✅ **Translate the settings panel and the sidebar into the interface languages**: The first localization slice (rm-1b35b6a35c2046a8) translated only the Welcome dialog and the Language row. Move the Settings panel labels, section names and search terms, and the sidebar and tab bar text, onto `t()` with German entries; English output stays byte-identical, and the catalog parity tests cover the new keys.
  <!-- agent-state: {"schema":1,"id":"rm-2c7a98e6b5428986","state":"done","touch":[".agents/handoffs","CHANGELOG.md","documentation/ARCHITECTURE.md","master-spec.md","spec","src/i18n","src/settings","src/workspace/Sidebar.test.tsx","src/workspace/Sidebar.tsx","src/workspace/TabBar.test.tsx","src/workspace/TabBar.tsx","tests/e2e/tests/settings.e2e.ts"],"resources":["ui-i18n"],"note":"Landed 91bcb82a2f7b8ae1be8e9857958ed27016a7df95 via PR 149 (squash): with German active the Settings panel, the sidebar and the tab bar show German text (214 catalog keys), English unchanged, settings search matches the active language and English (FR-I18N-004). Local gate: tsc, lint 0 errors, check-version, npm test 188 files 3578 tests, build, check_master_spec, e2e 18 passed; 12 new sidebar and tab bar tests red before the migration; 5 mutants killed; English DOM identical in a differential render of 2020 snapshots. Reviews: standards (Opus) and spec (Sonnet) found 0 Critical, 3 Important each, all fixed; final-diff judge (Opus) said MERGE. Hosted CI: PR head f8fd67d all required checks success (CI 44660592985, Rules 44660593005, Agent policy 44660593004, Semgrep 44660592947, Secret scan 44660592900, CodeQL 44660592894). Runs on main for the merge commit all success: CI 44661890972, CodeQL 44661890964, Semgrep 44661890882, Agent policy 44661891027, Rules 44661890896, Release 44661891038, Secret scan 44661890926.","completed_at":"2026-11-20T02:45:37Z","completed_by":"claude-code-daily-20261120T012910Z-6f3c5110","branch":"agent/rm-2c7a98e6b5428986/1806d55bbd27"} -->
  Agent: completed by claude-code-daily-20261120T012910Z-6f3c5110 | item: rm-2c7a98e6b5428986


- ✅ **Treat a settings or bookmarks file that exists but cannot be read as unreadable, not missing**: `loadWorkspaceSettings` and the bookmarks loader read every `readTextFile` error as "no file yet", so an existing `settings.json` or `bookmarks.json` that cannot be read (permission, I/O, encoding) is replaced with defaults by the next write. Share the missing-file classifier of `globalConfig.ts`, flag corrupt, keep the bytes, add a test per loader.
  <!-- agent-state: {"schema":1,"id":"rm-d50b47543a854f1a","state":"done","touch":["CHANGELOG.md","master-spec.md","spec","src/bookmarks","src/settings/globalConfig.test.ts","src/settings/globalConfig.ts","src/settings/store.test.ts","src/settings/workspaceSettings.test.ts","src/settings/workspaceSettings.ts","src/workspace/workspaceTransition.test.ts"],"resources":["bookmarks-persistence","global-config","workspace-settings-persistence"],"note":"Landed f03494dcd8a13dd26b405c1145912e77f7efa4d1 via PR 147 (squash): a workspace settings.json or bookmarks.json that exists but cannot be read is kept as is and reported, instead of being treated as missing and overwritten; the Android 'was not found' text counts as missing. Local gate on the work branch: tsc, eslint, npm test (187 files, 3552 tests), build, ledger unittest, check-rules, master-spec, e2e 18 passed; 12 settings and 46 bookmarks tests red on the old source; 44 of 44 mutants killed. Reviews: standards (no Critical), spec (8 of 8 criteria), final diff (no Critical); findings fixed or recorded as KG-013, KG-014 and two seeded roadmap items. Hosted CI: PR head 903e17e all six required checks success. Runs on main for the merge commit all success: CI 44459923516, CodeQL 44459923485, Semgrep 44459923522, Agent policy 44459923588, Rules 44459923632, Release 44459923619, Secret scan 44459923527.","completed_at":"2026-11-19T05:00:37Z","completed_by":"claude-code-daily-20261119T033118Z-315f2ad5","branch":"agent/rm-d50b47543a854f1a/0511cbee1a99"} -->
  Agent: completed by claude-code-daily-20261119T033118Z-315f2ad5 | item: rm-d50b47543a854f1a


- ✅ **Do not replace an app-level config.json this build cannot read or understand**: `loadGlobalConfig` treats any read error as a missing file, so the next settings write replaces an existing `config.json` with defaults, and a file with `version` above 2 and no v2 catalog marker is read as a v1 file, so the next write swaps its catalog for one migrated profile. Treat both as unreadable: keep the bytes, show the existing recovery warning, and add a test for each.
  <!-- agent-state: {"schema":1,"id":"rm-3504696a1a127057","state":"done","touch":[".agents/handoffs","CHANGELOG.md","master-spec.md","spec/completed/do-not-replace-an-app-level-config-json-this-build-cannot-read-or-understand.md","spec/do-not-replace-an-app-level-config-json-this-build-cannot-read-or-understand.md","src/settings/globalConfig.test.ts","src/settings/globalConfig.ts","src/settings/store.test.ts","src/settings/store.ts"],"resources":["global-config"],"note":"Settings: a config.json that exists but cannot be read, and one with version above 2, are flagged corrupt and never replaced by an ordinary write (FR-SET-012). Landed: PR 146 squash-merged as 555c88315dbaf64bc9b97498b835e9751d3edd0d. Evidence: 31 tests red on the old source, 161 green, 14 mutants killed, full local suite and e2e, standards and spec reviews plus a final-diff judge, hosted required checks green on the PR head 8891983; main runs for the merge commit pending when written.","completed_at":"2026-11-18T05:11:57Z","completed_by":"claude-code-daily-20261118T042929Z-8b242322","branch":"agent/rm-3504696a1a127057/f10cd6f03d2e"} -->
  Agent: completed by claude-code-daily-20261118T042929Z-8b242322 | item: rm-3504696a1a127057


- ✅ **Keep unknown fields of the app-level config.json across writes**: `readCurrentGlobalConfig` rebuilds the whole object, so a field written by a newer build (an unsupported `language` value is the first case) is dropped on the next write. Carry unknown top-level fields through decode and write with a round-trip test, and name in `skills/persistence-implementation.md` where a deliberate exception is recorded.
  <!-- agent-state: {"schema":1,"id":"rm-f5426fa313a00e81","state":"done","touch":[".agents/handoffs","CHANGELOG.md","master-spec.md","skills/persistence-implementation.md","spec/completed/keep-unknown-fields-of-the-app-level-config-json-across-writes.md","spec/keep-unknown-fields-of-the-app-level-config-json-across-writes.md","src/settings/globalConfig.test.ts","src/settings/globalConfig.ts","src/settings/store.test.ts","src/settings/store.ts"],"resources":["global-config"],"note":"Merged as 3fbd3ad65e2bfb4f2c6157e19c33c3f743b8b798 (PR 145). Unknown top-level keys of the app-level config.json and an unsupported language string are kept across every write; local gate and hosted required checks green; evidence in spec/completed/keep-unknown-fields-of-the-app-level-config-json-across-writes.md.","completed_at":"2026-11-18T03:56:17Z","completed_by":"claude-code-daily-20261118T031037Z-1bfe353b","branch":"agent/rm-f5426fa313a00e81/c72f4bf731b3"} -->
  Agent: completed by claude-code-daily-20261118T031037Z-1bfe353b | item: rm-f5426fa313a00e81


- ✅ **Add UI localization with support for multiple languages**: Market Solution #3 (web and mobile packages, release v3.203.0/v3.59.0, 2026-11-02) introduced localization so its interface can be used in languages other than English. Leotheca's UI has no translation layer yet; adopting a mature, offline i18n library with bundled plain-text locale files adds this with no network dependency, account, or new proprietary convention. (Competitor scan, Market Solution #3 release v3.203.0, 2026-11-02)
  <!-- agent-state: {"schema":1,"id":"rm-1b35b6a35c2046a8","state":"done","touch":["CHANGELOG.md","GLOSSARY.md","documentation/ARCHITECTURE.md","documentation/DECISIONS.md","master-spec.md","spec","src/i18n","src/settings/SettingsPanel.tsx","src/settings/SettingsPanelCurrentTests.tsx","src/settings/WelcomeDialog.test.tsx","src/settings/WelcomeDialog.tsx","src/settings/globalConfig.test.ts","src/settings/globalConfig.ts","src/settings/store.test.ts","src/settings/store.ts","tests/e2e/tests/settings.e2e.ts"],"resources":["global-config","ui-i18n"],"note":"Landed 0653de3c20f4585e0cdfc5f87f2a7614274a4eed via PR 144 (squash). PR head 48a9ad8 green: CI 44010836524, Rules 44010836196, Agent policy 44010836185, Semgrep 44010836138, Secret scan 44010836161, CodeQL 44010836348. Main after merge green: CI 44012155444, Release 44012155463, Rules 44012155467, Agent policy 44012155472, Secret scan 44012155461, Semgrep 44012155487, CodeQL 44012155460. Local gate incl. e2e 18/18; two independent reviews plus a delta re-review.","completed_at":"2026-11-17T03:53:01Z","completed_by":"claude-code-daily-20261117T031059Z-95759c4d","branch":"agent/rm-1b35b6a35c2046a8/cbcae081f3e3"} -->
  Agent: completed by claude-code-daily-20261117T031059Z-95759c4d | item: rm-1b35b6a35c2046a8


- ✅ **Fail the keytool signing cases on a keytool error instead of passing**: Two cases in `scripts/verifyApkNotDebugSigned.test.js` (the freshly generated key and the committed debug keystore) wrap `keytool` in `try { ... } catch { return; }`, so every error, a broken JDK, bad arguments or a killed process, is reported as a pass. Only a missing executable (`ENOENT`) should skip a case; every other error should fail it.
  <!-- agent-state: {"schema":1,"id":"rm-5021528c532ab214","state":"done","touch":["CHANGELOG.md","scripts/verifyApkNotDebugSigned.mjs","scripts/verifyApkNotDebugSigned.test.js","spec/completed/fail-the-keytool-signing-cases-on-a-keytool-error-instead-of-passing.md","spec/fail-the-keytool-signing-cases-on-a-keytool-error-instead-of-passing.md"],"resources":[],"note":"Landed 2038f51337a21b913c454366953fdadd41636108 via PR 142 (squash merge in this session): the two keytool cases in scripts/verifyApkNotDebugSigned.test.js go through a helper that returns null only for ENOENT (reported as skipped via context.skip) and rethrows every other error, so a failing keytool fails the case instead of passing; assertions, finally cleanup and the 60000 ms timeout unchanged; 6 new helper tests with stand-in keytool programs. Reproduced first: a stand-in keytool that exits 3 left 13 of 13 passing on the unchanged file, 2 failed of 19 after. Local gate on PR head 9de31876: tsc, eslint 0 errors, vitest 186 files / 3375 tests, build, policy 24 OK, e2e 17. Judges 2026-11-15: standards opus, spec sonnet, merge opus on the final diff: MERGE OK, no Critical or High. CI run 43672483456 (pull_request) and 43672456612 (push) on head 9de31876, all required checks green; hosted CI for the runs that start on main for the merge commit is listed in the handoff.","completed_at":"2026-11-15T03:36:30Z","completed_by":"claude-code-daily-20261115T031148Z-6d57f9dd","branch":"agent/rm-5021528c532ab214/0b9828c317d6"} -->
  Agent: completed by claude-code-daily-20261115T031148Z-6d57f9dd | item: rm-5021528c532ab214

  <details>
  <summary>Evidence and scope</summary>

  Found by the standards review of rm-23995b77e2a11856 (2026-11-13): `execFileSync` throws on a non-zero exit and on a kill, and both land in the bare `catch` at lines 112 and 175, which then returns before any assertion runs. The hosted runners have a JDK, so there the cases must run; a silent skip there would hide a regression of the signing check. Change only the two `catch` blocks to rethrow unless `error.code === "ENOENT"`, keep every assertion, and add a test that a failing `keytool` stand-in fails the case (for example by exporting the helper that runs `keytool` and testing it with a stand-in on `PATH`). A hung `keytool` is out of scope: a synchronous call cannot be interrupted by the test timeout.

  </details>


- ✅ **Add a branch-hygiene rule to the constitution**: Finished work branches stay on the remote and in local clones because no rule says when a branch is no longer needed or who closes it. Add a short rule that defines a finished branch, makes the item owner delete it (remote and local) and prune its worktree, and lists the branches nobody deletes.
  <!-- agent-state: {"schema":1,"id":"rm-dc00fcf174bc25d4","state":"done","touch":[".agents/handoffs","CHANGELOG.md","CONSTITUTION.md","scripts/guard-command.mjs","scripts/guard-command.test.js","skills/pull-request-delivery.md","skills/roadmap-workflow.md","spec/add-a-branch-hygiene-rule-to-the-constitution.md","spec/completed/add-a-branch-hygiene-rule-to-the-constitution.md"],"resources":["branch-hygiene"],"note":"Merged as PR 140 (2b38b8f): CONSTITUTION.md Branch hygiene section and invariant 8 pointer, roadmap-workflow and pull-request-delivery point to it, guard-command.mjs keeps blocking branch deletion with messages naming the rule plus a test. Local: verify-fast (tsc, eslint, vitest 186 files / 3369 tests) ok, e2e 17 passed. PR checks green (CI push run 43511394762, Rules 43511431065, Agent policy 43511431103); hosted CI pending for the runs that start on main, ids go in the handoff.","completed_at":"2026-11-13T21:38:37Z","completed_by":"claude-code-20261113T212225Z-de495abf","branch":"agent/rm-dc00fcf174bc25d4/162c2d6a05ca"} -->
  Agent: completed by claude-code-20261113T212225Z-de495abf | item: rm-dc00fcf174bc25d4


- ✅ **Stop the ephemeral-key signing test timing out on loaded runners**: The case "passes a key freshly generated the way the workflow does it" in `scripts/verifyApkNotDebugSigned.test.js` runs `keytool -genkeypair` under vitest's default 10 s timeout and failed a hosted `frontend` job once. Give that case an explicit timeout sized for a cold JVM and keep its assertions unchanged.
  <!-- agent-state: {"schema":1,"id":"rm-23995b77e2a11856","state":"done","touch":["CHANGELOG.md","scripts/verifyApkNotDebugSigned.test.js","spec/completed/stop-the-ephemeral-key-signing-test-timing-out-on-loaded-runners.md","spec/stop-the-ephemeral-key-signing-test-timing-out-on-loaded-runners.md"],"resources":[],"note":"Landed 3d68735f61232c3a57cb9e2073ff9a407d922b9a via PR 139 (squash merge in this session): the case 'passes a key freshly generated the way the workflow does it' in scripts/verifyApkNotDebugSigned.test.js now declares 60000 ms as its own timeout (global testTimeout and case body unchanged). Reproduced the hosted failure first with a sleeping keytool stand-in (1 failed, 23191 ms, Test timed out in 10000ms), then passed with the change (23.17 s). Local gate on the reviewed head: tsc, eslint 0 errors, vitest 186 files / 3368 tests, e2e 17. Judges: standards opus, spec sonnet, merge judge opus on the final diff 2026-11-13: MERGE OK, no Critical or High (one Minor fixed in bd8d392). CI runs 43364180129 (pull_request) and 43364173512 (push) on head bd8d392, all required checks green; hosted CI pending for the runs that start on main for the merge commit, run ids go in the handoff. Follow-up seeded: fail the keytool signing cases on a keytool error instead of passing.","completed_at":"2026-11-13T04:23:14Z","completed_by":"claude-code-daily-20261113T031857Z-b0fd9c9a","branch":"agent/rm-23995b77e2a11856/d7e6303a8faa"} -->
  Agent: completed by claude-code-daily-20261113T031857Z-b0fd9c9a | item: rm-23995b77e2a11856

  <details>
  <summary>Evidence and scope</summary>

  On 2026-11-12 the `frontend` job failed on a documentation-only commit with `Test timed out in 10000ms` (run 43152937278, job 130966161993); the previous and the next head of the same pull request passed, so the cause is runner load, not the change. Only this test file changes; no assertion is weakened. Found while delivering rm-5f667522fc52b46b.

  </details>


- ✅ **Report failures of the quick new note, canvas and drawing commands**: Ctrl+N and the palette entries New note, New canvas and New drawing run `void createXQuick(dir).then(open)` with no rejection handler, and the `new-note` automation command awaits the same call uncaught. A read-only folder, a full disk or a vanished directory shows nothing on screen and ends as an unhandled rejection; a `new-note` URL also loses the text it carried.
  <!-- agent-state: {"schema":1,"id":"rm-ca75588cd818c9d0","state":"done","touch":["CHANGELOG.md","master-spec.md","spec/completed/report-failures-of-the-quick-new-note-canvas-and-drawing-commands.md","spec/report-failures-of-the-quick-new-note-canvas-and-drawing-commands.md","src/app/App.test.tsx","src/app/App.tsx","src/app/quickCreate.test.ts","src/app/quickCreate.ts","src/workspace/fileTreeStore.test.ts","src/workspace/fileTreeStore.ts"],"resources":["quick-create-commands"],"note":"Landed a3030b175854770541d924d1cafc24018a75ebf3 via PR 135 (squash merge in this session): createAndOpen reports a failed quick create or open with an alert and never rejects, create*Quick no longer reports a failed tree refresh as a failed create. Local gate on the PR head fcf096d: tsc, eslint 0 errors, vitest 185 files / 3355 tests, build, e2e 17. Judges opus and sonnet read the final diff on 2026-11-13: MERGE, no Critical, High or Important. CI 42952597894 (PR 135 head fcf096d, all required checks green); hosted CI pending for the runs that start on main for the merge commit, run ids go in the handoff.","completed_at":"2026-11-13T03:48:17Z","completed_by":"claude-code-daily-20261113T031857Z-b0fd9c9a","branch":"agent/rm-ca75588cd818c9d0/a31b7838050c"} -->
  Agent: completed by claude-code-daily-20261113T031857Z-b0fd9c9a | item: rm-ca75588cd818c9d0

  <details>
  <summary>Review scope, acceptance criteria and verification</summary>

  Found by a forward crash-hunt for floating promises in `src` (`grep -rnE "void [a-zA-Z.]+\(" src`), starting at `src/app/App.tsx` on main 48c0c51; callers at lines 767, 1000, 1267, 1276 and 1285. `createNoteQuick`, `createCanvasQuick` and `createInkQuick` (`src/workspace/fileTreeStore.ts`) reject when `requireWorkspacePath`, `listDir`, the write (any error other than already-exists) or `loadChildren` fails, and `handleOpenFile` rejects when the new file cannot be read back. Acceptance: one helper creates, then opens, and never rejects; a failed create reports `Couldn't create the new <kind>: <reason>`; a failed open after a successful create reports the file name and the reason; all five call sites use it; a regression test per path fails without the fix and an `unhandledrejection` listener sees nothing. Crash-freedom checklist items: unhandled rejection, recovery. Out of scope: other floating promises (recorded for the next pass).

  </details>


- ✅ **Renormalize android/gradlew.bat so a fresh checkout is clean**: A fresh clone lists `android/gradlew.bat` as modified, and `scripts/agent_ledger.py` refuses every claim, renewal and finish in a dirty control checkout, so each new worker has to hide the file by hand. Renormalize the blob so `git status` is clean after checkout, and add a check that catches a line-ending-only difference.
  <!-- agent-state: {"schema":1,"id":"rm-5f667522fc52b46b","state":"done","touch":["CHANGELOG.md","android/gradlew.bat","documentation/TESTING.md","master-spec.md","scripts/lineEndings.js","scripts/lineEndings.test.js","spec/completed/renormalize-android-gradlew-bat-so-a-fresh-checkout-is-clean.md","spec/renormalize-android-gradlew-bat-so-a-fresh-checkout-is-clean.md"],"resources":["line-endings"],"note":"Landed f0b83b10bac88a94212c75ceb832a9015659d0d8 via PR 138 (replaces PR 136, which conflicted with main after PR 135 merged): android/gradlew.bat stored with LF, scripts/lineEndings.js plus test fail the pre-push gate and the frontend job when a tracked text file has CRLF in the index, parser fails closed on an unreadable listing and sees a missing working file. Local gate on the branch head: tsc, eslint 0 errors, vitest 186 files / 3368 tests, version check, roadmap format, e2e 17. Judges opus and sonnet: no Critical, High or Important after the follow-up commit. CI 43360206004 (PR 138 head 67e5aba, all required checks green); hosted CI pending for the runs that start on main for the merge commit, run ids go in the handoff.","completed_at":"2026-11-13T03:47:26Z","completed_by":"claude-code-daily-20261113T031857Z-b0fd9c9a","branch":"agent/rm-5f667522fc52b46b/0aebfddea6ef"} -->
  Agent: completed by claude-code-daily-20261113T031857Z-b0fd9c9a | item: rm-5f667522fc52b46b

  <details>
  <summary>Root cause and scope</summary>

  The blob is stored with CRLF line endings (`git ls-files --eol` prints `i/crlf w/crlf attr/text eol=crlf`) while `.gitattributes` sets `*.bat text eol=crlf`, so git compares the LF-normalized working file with the CRLF blob and reports a whole-file change. The workaround used so far is `git update-index --assume-unchanged android/gradlew.bat` in the control worktree. Fix: `git add --renormalize android/gradlew.bat` and commit; the Windows batch file keeps CRLF in the working tree. Add a verification that no tracked file reports a line-ending-only difference in a fresh clone. Found while finishing rm-ca75588cd818c9d0 on 2026-11-11.

  </details>


- ✅ **Make the CI bundling steps survive tooling download outages**: Hosted runs failed with `failed to bundle project: http status: 504` (Tauri tool downloads in the appimage-smoke, linux and windows jobs) and a Gradle distribution download timeout (android jobs). Cache the Tauri tool directory and the Gradle wrapper distribution, and retry the downloading steps through `scripts/retry.sh`; real compile or test failures are not retried.
  <!-- agent-state: {"schema":1,"id":"rm-144bb82db634e10d","state":"done","touch":[".github/workflows/release.yml","CHANGELOG.md","documentation/TESTING.md","master-spec.md"],"resources":["ci-tooling-downloads"],"note":"PR 129 (merge cf382a7) and PR 134 (merge 48c0c51): tauri and gradle caches, scripts/retry.sh (6 vitest tests), gitleaks and cargo-audit downloads retried, docs in TESTING.md. Hosted CI on PR 129: caches saved on the first run and restored on the next push, all checks green. Reflection: serial claims on whole directories forced a two-PR split; waiting on another lease cost an hour -\u003e none: protocol worked as designed.","completed_at":"2026-11-08T13:23:23Z","completed_by":"claude-code-ciresil-20261108T115221Z-b1c976d7-c","branch":"agent/rm-144bb82db634e10d/19778e8cb76b"} -->
  Agent: completed by claude-code-ciresil-20261108T115221Z-b1c976d7-c | item: rm-144bb82db634e10d


- ✅ **Upgrade the lint stack to clear the remaining dev-dependency advisories**: `npm audit` reports 10 moderate dev-only findings (eslint, @eslint/js, @eslint/config-array, typescript-eslint, minimatch) for GHSA-g3hv-75wg-m249 (minimatch >= 7.0.0, < 11.0.1). The newest eslint, @eslint/config-array and typescript-estree still depend on minimatch ^10, so no major upgrade fixes it; a root `overrides` entry for minimatch ^11.0.5 does, if the whole lint still passes. Apply it, regenerate the Flatpak node sources, and update the advisory notes.
  <!-- agent-state: {"schema":1,"id":"rm-b11310003a5039ef","state":"done","touch":["CHANGELOG.md","documentation/AGENTIC_PDLC.md","master-spec.md","skills/security-and-static-analysis.md","spec/completed/upgrade-the-lint-stack-to-clear-the-remaining-dev-dependency-advisories.md"],"resources":[],"note":"Landed in PR 131 (merge 9ce8ccf: minimatch ^11.0.5 override, Flatpak sources regenerated) and PR 133 (merge 75e525a: advisory notes). npm audit: 10 moderate before, 0 after; lint, tsc, 3328 tests, build, 17 e2e green. No eslint/typescript-eslint major fixes it (all still need minimatch ^10).","completed_at":"2026-11-08T13:14:12Z","completed_by":"claude-code-lintstack-20261108T122523Z-57d0e972-b","branch":"agent/rm-b11310003a5039ef/031e12f33e22"} -->
  Agent: completed by claude-code-lintstack-20261108T122523Z-57d0e972-b | item: rm-b11310003a5039ef

  <details>
  <summary>The exact check to repeat</summary>

  For `tauri`, `tauri-runtime-wry`, `wry`, `tao`, `muda`, `tray-icon` read the latest release's dependencies on crates.io (`https://crates.io/api/v1/crates/<crate>/<version>/dependencies`) and look for `gtk`, `gdk*`, `webkit2gtk` or `glib` requirements above 0.18 (gtk 0.19 and glib 0.22 exist but nothing in the Tauri stack uses them). Also check `cargo tree -i glib` in `src-tauri` after `cargo update`, and the Tauri tracking issue for the gtk4 migration. When glib resolves to >= 0.20, bump the Rust crates and the paired JS packages, regenerate `Cargo.lock` and `flatpak/cargo-sources.json`, and run `cargo audit`.
  </details>


- ✅ **Resolve the glib advisory in the Rust dependency tree**: `cargo audit` reports RUSTSEC-2024-0429 (unsound `glib::VariantStrIter`, glib 0.18.5, fixed in glib >= 0.20) and Dependabot's security update for the cargo `glib` crate in `src-tauri` fails. Find which crates pull glib and whether a newer tauri, wry, tao or gtk-rs release lifts it; apply a compatible bump (with the paired JS packages) or document precisely what blocks it.
  <!-- agent-state: {"schema":1,"id":"rm-0df1e4c4be37751c","state":"done","touch":[".agents/handoffs","CHANGELOG.md","master-spec.md","skills/security-and-static-analysis.md"],"resources":[],"note":"Outcome: advisory RUSTSEC-2024-0429 (glib 0.18.5) is not fixable yet; every current tauri 2.12.5, tauri-runtime-wry 2.12.3, wry 0.57.1, tao 0.37.2, muda 0.21.2 requires gtk ^0.18; no Tauri major exists. cargo audit before and after: 0 vulnerabilities, same warnings. Documented in the security notes (PR 130, merged f5fc33e01a8db39812a382964107c68ce3eac6cb, all required checks green); PDLC Security tooling row and the revisit item follow.","completed_at":"2026-11-08T12:33:58Z","completed_by":"claude-code-glib-20261108T122245Z-651b41e0","branch":"agent/rm-0df1e4c4be37751c/4133db952109"} -->
  Agent: completed by claude-code-glib-20261108T122245Z-651b41e0 | item: rm-0df1e4c4be37751c

  <details>
  <summary>Scope and acceptance</summary>

  Record the `cargo audit` result before and after, the `cargo tree -i glib` chain and the upstream versions checked (tauri, tauri-runtime-wry, wry, tao, muda, gtk, webkit2gtk). If a compatible upgrade exists, apply it with regenerated Cargo.lock, flatpak sources and master-spec entry. If not, document the blocker in the PDLC Security tooling row and the audit notes and seed the revisit item.
  </details>


- ✅ **Always publish an installable Android test APK without real signing secrets**: When the four Android signing secrets are absent, the release job generates a throw-away keystore inside the job and publishes the APK as `leotheca-<tag>-android-TEST-ephemeral-key.apk`; a properly signed build keeps `leotheca-<tag>-android.apk`. The debug-key refusal stays.
  <!-- agent-state: {"schema":1,"id":"rm-e6d0cfb114e580b9","state":"done","touch":[".github/workflows/release.yml","CHANGELOG.md","README.md","SECURITY.md","documentation","master-spec.md","packaging/STATUS.md","scripts/verifyApkNotDebugSigned.test.js","skills/pdlc-playbook.md"],"resources":["android-release-signing"],"note":"Landed PR 127 (69e4c87) and fix PR 128 (5e023b7): throw-away-key test APK; Release run 42479977703 green; local Gradle build and apksigner check verified.","completed_at":"2026-11-08T12:33:00Z","completed_by":"claude-code-apkalways-20261108T113657Z-b04e1245","branch":"agent/rm-e6d0cfb114e580b9/d03d73aca6d4"} -->
  Agent: completed by claude-code-apkalways-20261108T113657Z-b04e1245 | item: rm-e6d0cfb114e580b9


- ✅ **Pin the rustup installer in the snap build**: After the Node.js archive was pinned by SHA-256 (PR 121), the same build script still installs Rust through an unverified `rustup` download piped into the shell. Verify the installer or a pinned toolchain archive by hash, or use the packaged Rust toolchain; the snap cannot be built here, so state that clearly.
  <!-- agent-state: {"schema":1,"id":"rm-569261b25b0a4b29","state":"done","touch":["snap/snapcraft.yaml"],"resources":[],"note":"Merged as PR 122 (077872c): the draft snap declares build-snaps rustup, with a test that fails without it; the roadmap premise (unverified rustup download piped to a shell) was not true; the snap is not built by CI and was not built here; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-08T11:17:27Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-569261b25b0a4b29/dee0575abd8f"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-569261b25b0a4b29


- ✅ **Restore the reference-implementation callout in the README**: The showcase pass replaced the explicit note that this repository is a reference implementation of the agentic PDLC with a softer sentence. The owner wants the explicit callout back, prominent at the top, linking `documentation/AGENTIC_PDLC.md`, and restated in the GitHub description.
  <!-- agent-state: {"schema":1,"id":"rm-c06ea7b83a7b49ec","state":"done","touch":["README.md","documentation/AGENTIC_PDLC.md"],"resources":[],"note":"Merged as PR 125 (497f820): explicit reference-implementation callout for the agentic PDLC restored at the top of the README and in the deep dive; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-08T11:17:22Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-c06ea7b83a7b49ec/f78f2a4c48cb"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-c06ea7b83a7b49ec


- ✅ **Fix the new dev-dependency advisories**: `npm audit --omit=dev` is clean, but `npm audit` now reports 15 dev-only findings: 3 high with non-breaking fixes (brace-expansion, source-map-js, zod) and 12 moderate that need major upgrades of the lint stack. Apply the non-breaking fixes, regenerate the Flatpak node sources, and document the remaining 12 as accepted dev-only risk.
  <!-- agent-state: {"schema":1,"id":"rm-3be6d9d5bfd522c0","state":"done","touch":["flatpak/node-sources.json","master-spec.md","package-lock.json","package.json","skills/security-and-static-analysis.md"],"resources":[],"note":"Landed in PR 126, merge sha e7e5f61ec824cb16ebb4a6a6560e86143f9f8cb3; runs 42472997223 and 42473001133 (CI, appimage-smoke passed after the GitHub outage cleared); npm audit 15 -\u003e 10 moderate, 0 high, prod clean; 10 moderate (eslint/typescript-eslint/minimatch) documented as accepted dev-only risk; tsc, lint, vitest 3326, build, e2e 17 passed.","completed_at":"2026-11-08T10:59:04Z","completed_by":"claude-code-devadv-20261108T104511Z-90d0ecf7","branch":"agent/rm-3be6d9d5bfd522c0/c2428cc1a2c2"} -->
  Agent: completed by claude-code-devadv-20261108T104511Z-90d0ecf7 | item: rm-3be6d9d5bfd522c0


- ✅ **Remove the snap network plug and pin the nvm installer**: Finding L3 of the second Tier 2 audit (low): `snap/snapcraft.yaml` grants network access although the app is offline by design, and its build pipes an unhashed nvm install script into bash. Drop the plug if nothing needs it and verify the installer by hash or use a packaged Node.
  <!-- agent-state: {"schema":1,"id":"rm-e70ed13419a2d0e4","state":"done","touch":["CHANGELOG.md","master-spec.md","scripts/test_snapcraft.py","snap","spec/completed/remove-the-snap-network-plug-and-pin-the-nvm-installer.md"],"resources":[],"note":"Merged as a13b41a93d7c0ea3720c63ccd82092e8dbacaf8b via PR 121. Network plug removed; Node.js 22.23.2 from SHA-256-verified archive (amd64, arm64); 3 tests failed first, pass; YAML parses, bash -n ok; hosted CI green. Snap NOT built (no snapcraft).","completed_at":"2026-11-08T08:35:50Z","completed_by":"claude-code-lowfind-20261108T075541Z-795dc6b7","branch":"agent/rm-e70ed13419a2d0e4/c34042a22ac8"} -->
  Agent: completed by claude-code-lowfind-20261108T075541Z-795dc6b7 | item: rm-e70ed13419a2d0e4


- ✅ **Escape quotes in the Quick Look generator links**: Finding L2 of the second Tier 2 audit (low, dormant): the macOS Quick Look generator converts Markdown links to HTML without escaping quotes in `href`. It is neither built by CI nor shipped, so fix it with a unit test before it is ever enabled.
  <!-- agent-state: {"schema":1,"id":"rm-e7c4baad3a8d6f10","state":"done","touch":["CHANGELOG.md","master-spec.md","packaging/macos/quicklook","scripts/test_ql_converter.py","spec/completed/escape-quotes-in-the-quick-look-generator-links.md"],"resources":[],"note":"Merged as f0e721ae47bbf777c2361e00e43d4fbbe810c385 via PR 120. Quote escaping in the Quick Look generator and its Python mirror; test failed first (2), 40 pass; hosted CI green. Objective-C change UNBUILT, not compiled.","completed_at":"2026-11-08T08:24:01Z","completed_by":"claude-code-lowfind-20261108T075541Z-795dc6b7","branch":"agent/rm-e7c4baad3a8d6f10/8202bd871c1a"} -->
  Agent: completed by claude-code-lowfind-20261108T075541Z-795dc6b7 | item: rm-e7c4baad3a8d6f10


- ✅ **Remove the inert tauri-plugin-fs**: PR 108 removed every `fs:` permission and shielded the grant store, so `tauri-plugin-fs` is still registered but grants the WebView nothing. Remove the Rust crate, the registration, the capability remnants and the JS package `@tauri-apps/plugin-fs` (if nothing imports it), regenerate lockfiles and the Flatpak source lists.
  <!-- agent-state: {"schema":1,"id":"rm-80aaaa54493fb118","state":"done","touch":["CHANGELOG.md","GLOSSARY.md","documentation/ARCHITECTURE.md","flatpak/cargo-sources.json","flatpak/node-sources.json","master-spec.md","package-lock.json","package.json","scripts","spec","src-tauri/Cargo.lock","src-tauri/Cargo.toml","src-tauri/capabilities","src-tauri/src/lib.rs","tests"],"resources":["tauri-plugins"],"note":"Merged as PR 118 (4ca1c91): tauri-plugin-fs removed from Cargo.toml, lib.rs, package.json and the lockfiles with a guard test; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-08T08:11:27Z","completed_by":"claude-code-nofsplugin-20261108T075530Z-bb360933","branch":"agent/rm-80aaaa54493fb118/5e72dcae7896"} -->
  Agent: completed by claude-code-nofsplugin-20261108T075530Z-bb360933 | item: rm-80aaaa54493fb118


- ✅ **Update the PDLC end-to-end row after tests/ui retirement**: The row still names `tests/ui` as an open leftover and the typing freeze as unexplained. `tests/ui` is deleted (PR 107), the freeze is characterised as a Chromium style and layout loop with no app cause (PR 104), and each e2e run now gets its own preview port (PR 95). Correct the row and the roadmap pointer.
  <!-- agent-state: {"schema":1,"id":"rm-d48ddf605a4a7b14","state":"done","touch":[],"resources":["pdlc-e2e-row"],"note":"Done in PR 117 (3585790): the end-to-end row now says 17 journeys, tests/ui deleted, freeze characterised as a browser issue, per-run preview port; hosted CI evidence in the handoff of the audit item rm-1154fe029f40163d","completed_at":"2026-11-08T07:54:43Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-d48ddf605a4a7b14/0ba66a1a1ded"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-d48ddf605a4a7b14


- ✅ **Run a deeper second Tier 2 audit on the uncovered areas**: The first Tier 2 audit (2026-11-08) was condensed and left out the PDF viewer, canvas, ink, frontmatter handling, the Android plugin Java and the packaging scripts, and ran no verifier wave or coverage critic. Run the security-audit skill again focused on those areas with the verifier wave, keep the report outside the repository, seed one item per confirmed finding of medium or higher, and update the PDLC Security tooling row.
  <!-- agent-state: {"schema":1,"id":"rm-1154fe029f40163d","state":"done","touch":["CHANGELOG.md","documentation/AGENTIC_PDLC.md","master-spec.md","spec","src/capture/captureTemplate.test.ts","src/capture/captureTemplate.ts"],"resources":[],"note":"Merged as PR 117 (3585790): second Tier 2 audit (source review, 3 low findings, L1 fixed); PDLC rows for security tooling and e2e updated; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-08T07:53:47Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-1154fe029f40163d/5a965927fb6d"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-1154fe029f40163d


- ✅ **Fix the Release publish gate that cannot read the debug certificate**: Since PR 105 the Release workflow fails in the publish job on every main commit: the step that extracts the debug keystore SHA-256 with `sed -n 's/^ *SHA256: *//p'` finds nothing because `keytool` indents that line with a tab, so `test -n "$debug_sha"` exits 1 silently and the rolling dev-build is no longer refreshed. Accept any whitespace in both places (publish gate and signed android job), print a clear error when the certificate cannot be read, and prove the extraction on the checked-in keystore.
  <!-- agent-state: {"schema":1,"id":"rm-99bf0a19eb99b499","state":"done","touch":[".github/workflows/release.yml","master-spec.md","scripts/verifyApkNotDebugSigned.mjs"],"resources":[],"note":"Merged as PR 116 (2724946): publish gate reads the debug certificate with a tab-tolerant pattern; the hosted publish job after merge is the final proof; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-08T05:55:24Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-99bf0a19eb99b499/3099a6757819"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-99bf0a19eb99b499


- ✅ **Correct the README Android install notes after the signing change**: README.md still tells readers to download `leotheca-dev-build-android-DEBUG-UNSIGNED.apk` and calls the Android build a debug-signed APK (status table rows, the Direct APK and Obtainium install notes). PR 105 removed that asset: the release now has an Android APK only when the owner has added the four signing secrets. State that truthfully, link packaging/STATUS.md, keep the unverified Obtainium sentence honest.
  <!-- agent-state: {"schema":1,"id":"rm-c8c7c73354642e8a","state":"done","touch":["README.md"],"resources":[],"note":"Merged as PR 115 (488f2fa): README Android notes match the release workflow; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-08T05:43:54Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-c8c7c73354642e8a/70ee7599f198"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-c8c7c73354642e8a

Items nobody owns. Take the first one that fits.


- ✅ **Quick Capture: launch from the OS without waiting for the app to load**: Market Solution #2 1.14 Mobile (Oct 5, 2026) lets iOS Quick Capture create a note from the Lock Screen, Control Center, Home Screen widget, or a Shortcut before the vault has even loaded. Leotheca's Quick Capture exists as an in-app sheet plus deep links/share intents, but every path requires the app to be running first; capturing straight from a widget/shortcuts entry that appends to the inbox note (opt-in, plain-file, offline, togglable) completes the existing capture feature without a new convention. (Competitor scan, Market Solution #2 changelog 1.14 Mobile, 2026-10-05)
  <!-- agent-state: {"schema":1,"id":"rm-9a637eae859ce76e","state":"done","touch":["CHANGELOG.md","README.md","android/app/src","documentation/ANDROID_WIDGETS.md","master-spec.md","spec/completed/quick-capture-launch-from-the-os-without-waiting-for-the-app-to-load.md","src-tauri/src/lib.rs","src-tauri/src/quick_capture_launch.rs","src/app/App.test.tsx","src/app/App.tsx","src/app/rename_autosave.test.tsx","src/workspace","tests/e2e/support/bridgeMock.ts"],"resources":["quick-capture-os-launch"],"note":"Merged as a3cea8d6476094611dc83a577d257eef681580eb via PR 114. Cold capture deep link waits for settings, desktop --capture flag, Android launcher shortcut; local tsc, eslint, vitest 3320, cargo 154, clippy, e2e 17, JUnit 32 pass; hosted CI green on the PR. Device behavior UNVERIFIED, split into a blocked item.","completed_at":"2026-11-08T05:29:54Z","completed_by":"claude-code-qcos-20261108T051356Z-3514988e","branch":"agent/rm-9a637eae859ce76e/9a631e7e37b5"} -->
  Agent: completed by claude-code-qcos-20261108T051356Z-3514988e | item: rm-9a637eae859ce76e


- ✅ **Run a scheduled architecture survey that seeds roadmap items**: Idea from `mattpocock/skills` (`improve-codebase-architecture`, `codebase-design`), made automatic. Add a maintenance skill that surveys the code for shallow modules and duplicated seams, writes its candidates as cited roadmap seeds (never a human questionnaire), and runs from the integrator or maintenance pass about weekly. Record the vocabulary (deep module, seam) in the glossary.
  <!-- agent-state: {"schema":1,"id":"rm-39ee4e781c845c36","state":"done","touch":["GLOSSARY.md","skills/architecture-survey.md","skills/integrator.md","skills/maintenance-review.md"],"resources":[],"note":"Landed in PR 113, merge 9289080dfbeaf24566b16c8340700dd4809835a6: skills/architecture-survey.md, weekly wiring in maintenance-review.md and integrator.md, GLOSSARY.md Architecture terms. Docs-only; PR checks green; hosted CI pending on main, run ids in handoff","completed_at":"2026-11-08T05:27:32Z","completed_by":"claude-code-reviewaxes-20261107T225137Z","branch":"agent/rm-39ee4e781c845c36/353042fa24d9"} -->
  Agent: completed by claude-code-reviewaxes-20261107T225137Z | item: rm-39ee4e781c845c36


- ✅ **Stop the flaky unhandled cancelAnimationFrame error in WorkspaceSwitcher.test.tsx**: CI run 42423085656 failed once with `ReferenceError: cancelAnimationFrame is not defined` raised by a preact hooks timer (Timeout.r) after the jsdom environment was torn down, although all 3334 tests passed. Fix by letting the pending after-paint timer run before teardown (await it in an afterAll) or mock the frame functions; acceptance: the file runs 20 times in a row with no unhandled error.
  <!-- agent-state: {"schema":1,"id":"rm-166ef9a028950ee5","state":"done","touch":["src/settings/WorkspaceSwitcher.test.tsx"],"resources":[],"note":"Landed in PR 91, merge 306efe31d77569873fcb42151a238cf883c58f4e: afterAll waits for preact after-paint timer in WorkspaceSwitcher.test.tsx. Test-only; passes 6 of 6 local runs, error never reproduced locally. hosted CI pending on main, run ids in handoff","completed_at":"2026-11-08T05:13:31Z","completed_by":"claude-code-reviewaxes-20261107T225137Z","branch":"agent/rm-166ef9a028950ee5/ae3439770fdc"} -->
  Agent: completed by claude-code-reviewaxes-20261107T225137Z | item: rm-166ef9a028950ee5


- ✅ **Minimalistic Nordic UI theme**: Redesign Leotheca's visual system around a minimal Nordic idiom -- a restrained cool light palette (frost white, soft greys, fog blue, a single muted accent), low-contrast light mode plus a dark "polar night" companion, generous whitespace, calm restrained typography, and reduced chrome (fewer borders, subtle elevation, quiet borders) across the desktop and Android UIs.
  <!-- agent-state: {"schema":1,"id":"rm-248e06c0b3c3c3ee","state":"done","touch":["spec/completed/minimalistic-nordic-ui-theme.md"],"resources":[],"note":"Merged PR 110 as 0514a92 (squash). Contrast: lowest text 4.66:1 light, 4.73:1 dark, strong border \u003e=3.12:1; tsc, eslint, 3304 unit, 17 e2e green; PR checks green; Android device rendering unverified; hosted CI on main pending","completed_at":"2026-11-08T05:12:39Z","completed_by":"claude-code-nordic-20261108T014440Z-2af96cae-r2","branch":"agent/rm-248e06c0b3c3c3ee/1283c0460c10"} -->
  Agent: completed by claude-code-nordic-20261108T014440Z-2af96cae-r2 | item: rm-248e06c0b3c3c3ee
  <details>
  <summary>Scope and constraints</summary>
  Owner request (2026-10-31): the current look is busy and busy-looking; the goal is a calm, minimal, Scandinavian feel. Constrain to theming (CSS variables, icon weights, border/elevation tokens); no behavioral changes. Keep all existing accessibility contrasts within WCAG AA, honor the existing dark-mode mechanism, and keep the Markdown editor/preview readable. Verification must include visual regression checks for both light and dark modes on desktop and Android.
  </details>


- ✅ **Stop signing published Android builds with the public debug keystore**: Tier 2 audit 2026-11-08 finding F3 (confirmed, medium). android/app/build.gradle:24-34 signs with the committed debug keystore (well-known passwords) and .github/workflows/release.yml:343-367 publishes that APK to the dev-build release. Anyone can build a higher-versionCode APK signed with the same key that Android accepts as an in-place update, inheriting the app's private data and workspace grant.
  <!-- agent-state: {"schema":1,"id":"rm-85105ec27e17422a","state":"done","touch":[".github/workflows/release.yml","CHANGELOG.md","SECURITY.md","android/app/build.gradle","master-spec.md","packaging/STATUS.md","scripts/verifyApkNotDebugSigned.mjs","scripts/verifyApkNotDebugSigned.test.js","spec/completed/stop-signing-published-android-builds-with-the-public-debug-keystore.md","spec/stop-signing-published-android-builds-with-the-public-debug-keystore.md"],"resources":["android-signing"],"note":"Merged as PR 105 (d50e652eb39a48eed4ebc3e8f05cf12fc6c37388): release build type signs only from repository secrets or publishes no APK, publish job fails on the debug certificate, DEBUG-UNSIGNED asset removed, owner checklist in packaging/STATUS.md; verifier script 10 tests, scripts 182 passed, tsc/lint/e2e green; Gradle and hosted steps unverified (no SDK, no secrets); hosted CI pending, run ids in the handoff","completed_at":"2026-11-08T02:02:06Z","completed_by":"claude-code-apksign-20261108T004435Z-088a3aa2","branch":"agent/rm-85105ec27e17422a/31a2f47fe0dc"} -->
  Agent: completed by claude-code-apksign-20261108T004435Z-088a3aa2 | item: rm-85105ec27e17422a
  <details>
  <summary>Validation plan</summary>

  Impact is limited to users who installed a published dev-build APK; confirm how the build is distributed and by whom it is installed. Fix: sign release builds with a maintainer-held key stored as a repository secret (see the existing macOS signing item for the credentials pattern), keep the debug key for local builds only, and label unsigned CI builds as non-updatable. Check with `apksigner verify --print-certs` on the produced artifact. Blocked on maintainer key generation for the final step.
  </details>


- ✅ **Scope the Tauri fs plugin permissions and separate the grant store from webview-writable directories**: Tier 2 audit 2026-11-08 finding F2 (needs_validation, medium-class). src-tauri/capabilities/default.json grants fs permissions with no visible scope, and `workspace-grants.json` may share a directory with what `write_text_file` accepts on Windows and macOS.
  <!-- agent-state: {"schema":1,"id":"rm-202efda43e98b14b","state":"done","touch":["CHANGELOG.md","GLOSSARY.md","master-spec.md","spec/completed/scope-the-tauri-fs-plugin-permissions-and-separate-the-grant-store-from-webview-writable-directories.md","spec/scope-the-tauri-fs-plugin-permissions-and-separate-the-grant-store-from-webview-writable-directories.md","src-tauri/capabilities","src-tauri/gen/schemas/capabilities.json","src-tauri/src/commands.rs","src-tauri/src/workspace_grants.rs","src-tauri/src/workspace_mutations.rs"],"resources":["workspace-lifecycle","workspace-root-grant"],"note":"Landed 56ef59c via PR 108; 7 new cargo tests (all failed first), cargo 150, pre-push gate green; hosted CI pending on main (runs in handoff)","completed_at":"2026-11-08T01:50:16Z","completed_by":"claude-code-fsbind-20261108T004435Z-abd339b3","branch":"agent/rm-202efda43e98b14b/00f459972f3e"} -->
  Agent: completed by claude-code-fsbind-20261108T004435Z-abd339b3 | item: rm-202efda43e98b14b
  <details>
  <summary>Validation plan</summary>

  Cause: webview script might rewrite the native-only grant store (src-tauri/src/workspace_grants.rs). Impact: widening the active workspace to a whole home directory after a restart. Plan: read the generated fs permission schema in src-tauri/gen/schemas for the pinned plugin version, record the real default scope, and resolve `app_config_dir` and `app_data_dir` per OS in a unit test. Then drop the fs plugin permissions the app does not call from JavaScript (all file access goes through custom commands), and keep the grant file outside any directory `write_text_file` accepts. Failing-first: a test that `check_unscoped_path_allowed` rejects the grant-store path.
  </details>


- ✅ **Retire the legacy tests/ui script**: `tests/ui` holds about 28 Python Playwright tests against a Tauri mock, outside CI; `tests/e2e` has 16 journeys. Map each legacy test to an e2e journey (add the missing ones) or drop it with a stated reason, then delete `tests/ui`, its eslint entry and the `documentation/TESTING.md` section.
  <!-- agent-state: {"schema":1,"id":"rm-e2d9d55abee75dd7","state":"done","touch":[".gitignore","CHANGELOG.md","documentation/TESTING.md","eslint.config.js","master-spec.md","spec/completed/retire-the-legacy-tests-ui-script.md","spec/retire-the-legacy-tests-ui-script.md","tests/e2e/support","tests/e2e/tests","tests/ui"],"resources":[],"note":"Landed e7b4269 via PR 107. tests/ui retired, 27 tests mapped, 1 journey added. Local: tsc 0, eslint 0 errors, vitest 3291 passed, build ok, e2e 17 passed; PR checks green.","completed_at":"2026-11-08T01:48:23Z","completed_by":"claude-code-e2eclean-20261107T223758Z-6b5b6046","branch":"agent/rm-e2d9d55abee75dd7/c3dc778db3d1"} -->
  Agent: completed by claude-code-e2eclean-20261107T223758Z-6b5b6046 | item: rm-e2d9d55abee75dd7


- ✅ **Master specification for spec-driven rebuilds**: Write master-spec.md, a full specification of the application's current behavior sufficient to rebuild it, and add a constitution rule plus a CI check so every implementation push to main updates it.
  <!-- agent-state: {"schema":1,"id":"rm-e0a353c57cfd59e2","state":"done","touch":[],"resources":["master-spec-closure"],"note":"Already delivered earlier: master-spec.md (1145 lines, requirement ids, traceability block, change log), the constitution Master specification rule, and scripts/check_master_spec.py enforced in the agent-policy workflow on every pull request and push; verified 2026-11-08 against the repository, no new code","completed_at":"2026-11-08T01:43:25Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-e0a353c57cfd59e2/d35b493ce1a8"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-e0a353c57cfd59e2


- ✅ **Bring the PDLC gap table up to date with what landed on 2026-11-08**: Rows for Security tooling (Android lint wired, Tier 2 audit done with partial coverage), the end-to-end suite (`tests/ui` and typing freeze state), review axes, glossary, shape lint and the pull request template drifted from the code. Re-read each row against the repo and CI and correct it; add a second, deeper Tier 2 audit item for the areas the first one did not cover (PDF viewer, canvas, ink, frontmatter, Android plugin Java, packaging scripts).
  <!-- agent-state: {"schema":1,"id":"rm-e72d3ed5d834fe4c","state":"done","touch":["documentation/AGENTIC_PDLC.md"],"resources":[],"note":"Merged as PR 106 (90bf2f0): four gap rows corrected against the repository; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-08T01:40:38Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-e72d3ed5d834fe4c/eb45f2a7b5e2"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-e72d3ed5d834fe4c


- ✅ **Bind the workspace-scoped file commands to the active workspace root**: Tier 2 audit 2026-11-08 finding F1 (needs_validation, medium-class). Six `*_workspace_*` commands and `trash_path` (src-tauri/src/commands.rs:1144-1230, 1381) trust the webview-supplied `workspace_root` and never compare it to `ActiveWorkspaceRoot`; their unscoped siblings do.
  <!-- agent-state: {"schema":1,"id":"rm-a614ed941ef6abd9","state":"done","touch":["CHANGELOG.md","GLOSSARY.md","master-spec.md","spec/bind-the-workspace-scoped-file-commands-to-the-active-workspace-root.md","spec/completed/bind-the-workspace-scoped-file-commands-to-the-active-workspace-root.md","src-tauri/src/commands.rs","src-tauri/src/workspace_mutations.rs"],"resources":["workspace-lifecycle","workspace-root-grant"],"note":"Landed 1ceee9c via PR 102; 14 new cargo tests (12 failed first), cargo 143, vitest 3291, e2e 16 passed; hosted CI pending on main (runs in handoff)","completed_at":"2026-11-08T01:29:22Z","completed_by":"claude-code-fsbind-20261108T004435Z-abd339b3","branch":"agent/rm-a614ed941ef6abd9/5c9710c3fc4c"} -->
  Agent: completed by claude-code-fsbind-20261108T004435Z-abd339b3 | item: rm-a614ed941ef6abd9
  <details>
  <summary>Validation plan</summary>

  Cause: a script in the webview could name any directory as the root; no script-execution entry was found (DOMPurify and CSP hold), so this is a missing last-line control. Impact: write, rename or delete outside the granted workspace if the webview is ever compromised. Plan: add a failing-first Rust test that calls the command logic with a root different from the active one and expects an error; then inject `tauri::State<ActiveWorkspaceRoot>` into the six commands (the frontend contract stays unchanged) and reject a root that is not the canonical active root. Same pattern as the list_dir gate. Full audit output is kept outside the repository.
  </details>


- ✅ **Find the cause of the editor typing freeze in headless Chromium**: After one edit is pending, the next keyboard.press freezes the page and Debugger.pause never pauses it, so it is not a JavaScript loop; no dialog and no Node binding is involved. Capture a Chromium netlog and trace, try a newer Chromium and Playwright, decide whether it is a browser issue or an app bug, then restore a real multi-key typing test.
  <!-- agent-state: {"schema":1,"id":"rm-3a3cfb6fd7a270c1","state":"done","touch":["CHANGELOG.md","master-spec.md","spec/completed/find-the-cause-of-the-editor-typing-freeze-in-headless-chromium.md","spec/find-the-cause-of-the-editor-typing-freeze-in-headless-chromium.md","tests/e2e/support","tests/e2e/tests"],"resources":[],"note":"Landed da143f9 via PR 104. Freeze characterised, verdict browser-side layout storm, documented; not restored as a test. Local: tsc 0, eslint 0 errors, vitest 3291 passed, e2e 16 passed; PR checks green.","completed_at":"2026-11-08T01:26:30Z","completed_by":"claude-code-e2eclean-20261107T223758Z-6b5b6046","branch":"agent/rm-3a3cfb6fd7a270c1/ae5838b955c7"} -->
  Agent: completed by claude-code-e2eclean-20261107T223758Z-6b5b6046 | item: rm-3a3cfb6fd7a270c1


- ✅ **Fetch main before the pre-push hook judges a ledger push**: A control tree that fetched only the ledger branch holds an old `origin/main`, so the merge base is too old and a metadata-only ledger push runs the full gate (seen three times on 2026-11-08). Make the hook run a quiet `git fetch origin main` before computing the merge base for the ledger branch, and say in `skills/roadmap-workflow.md` to fetch both branches.
  <!-- agent-state: {"schema":1,"id":"rm-5364515acaab34fb","state":"done","touch":["hooks/pre-push","scripts/prePushGuard.test.js","skills/roadmap-workflow.md"],"resources":[],"note":"Merged as PR 103 (8c683b5): hook refreshes origin/main for ledger pushes, skill fetches both branches, 6 guard tests; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-08T01:19:20Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-5364515acaab34fb/998f19953926"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-5364515acaab34fb


- ✅ **Run Android lint in CI**: `./gradlew lint` is not wired. Add it to the android job (or its own workflow), read the first report, fix or baseline each finding with a reason, and keep it non-required until triaged.
  <!-- agent-state: {"schema":1,"id":"rm-b445e0a4d874aa86","state":"done","touch":[".github/workflows/android-lint.yml","android/app","master-spec.md","skills/security-and-static-analysis.md"],"resources":[],"note":"Merged as PR 101 (73d6525); Android lint workflow wired, first run 0 errors/36 warnings, 3 fixed, 33 baselined with reasons; 29 PR checks green incl. android-lint; post-merge run ids in handoff; PDLC gap row left to the claim that owns it","completed_at":"2026-11-08T01:08:10Z","completed_by":"claude-code-androidlint-20261107T233428Z-0b02a711","branch":"agent/rm-b445e0a4d874aa86/2b84cddb5076"} -->
  Agent: completed by claude-code-androidlint-20261107T233428Z-0b02a711 | item: rm-b445e0a4d874aa86


- ✅ **Triage the npm audit findings and add a dependency-vulnerability gate**: `npm audit --omit=dev` on 2026-11-07 reported 8 vulnerabilities (2 critical: `@capacitor/android`, `dompurify`; 5 high incl. `mermaid` via `chevrotain`/`lodash-es`; 1 low `katex`). Confirm which are reachable, upgrade or document each, then add `npm audit` plus `cargo audit`/`cargo deny` as a CI job that is non-blocking until triaged. See skills/security-and-static-analysis.md.
  <!-- agent-state: {"schema":1,"id":"rm-f8a170274cf969d1","state":"done","touch":[],"resources":["npm-audit-triage"],"note":"Superseded and done by other items: all 8 findings fixed in PR 68 (ead4256), blocking npm audit workflow audit.yml added, cargo audit and gitleaks wired (PR 74), tokio updated (PR 83). Hosted CI evidence in the handoffs of those items; hosted CI unavailable for this metadata-only closure","completed_at":"2026-11-08T01:03:36Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-f8a170274cf969d1/56955a245611"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-f8a170274cf969d1


- ✅ **Record the Tier 2 audit in the AGENTIC_PDLC Security tooling row**: The first Tier 2 security audit ran on 2026-11-08 (4 confirmed: 1 medium, 3 low; 3 needs_validation; partial coverage). Update the "Security tooling" row of documentation/AGENTIC_PDLC.md, which still says a full Tier 2 audit has not been run, narrowly. It was claimed by another item when the audit finished.
  <!-- agent-state: {"schema":1,"id":"rm-ad825e12b769cf7b","state":"done","touch":[".agents/handoffs","documentation/AGENTIC_PDLC.md"],"resources":[],"note":"PR 100 merged as 810e1167bba55b08fe2783245fa62a47fd302e21; Security tooling row updated with Tier 2 counts.","completed_at":"2026-11-08T01:02:10Z","completed_by":"claude-code-tier2-20261107T233428Z-e9c4ddbf","branch":"agent/rm-ad825e12b769cf7b/e97c87f8bd13"} -->
  Agent: completed by claude-code-tier2-20261107T233428Z-e9c4ddbf | item: rm-ad825e12b769cf7b


- ✅ **Give each e2e run its own server port**: `tests/e2e/playwright.config.ts` uses fixed port 4173 and reuses any server there outside CI, so concurrent pre-push gates collide or test another agent's build. Take the port from `E2E_PORT`, default to a free port per run, reuse a server only when `E2E_PORT` is set, and document it.
  <!-- agent-state: {"schema":1,"id":"rm-914c68299db1713f","state":"done","touch":["CHANGELOG.md","master-spec.md","spec/completed/give-each-e2e-run-its-own-server-port.md","spec/give-each-e2e-run-its-own-server-port.md","tests/e2e/playwright.config.ts"],"resources":[],"note":"Landed 223b5d0 via PR 95. Local: e2e 16 passed, tsc 0, eslint 0 errors, vitest 3284 passed, build ok; PR checks green. Post-merge runs in the handoff.","completed_at":"2026-11-08T00:54:42Z","completed_by":"claude-code-e2eclean-20261107T223758Z-6b5b6046","branch":"agent/rm-914c68299db1713f/4ed2d5abcf9d"} -->
  Agent: completed by claude-code-e2eclean-20261107T223758Z-6b5b6046 | item: rm-914c68299db1713f


- ✅ **Showcase pass on README and documentation index**: Make the README a verifiable showcase: crisp top section, a section on why the repository is built this way (linking the PDLC, branch model and constitution), a status table checked against the repo and CI, fictional-content screenshots under documentation/screenshots/ with a regeneration note, and a documentation index that links every document in documentation/ with no dead links.
  <!-- agent-state: {"schema":1,"id":"rm-943ba2c688bfa47e","state":"done","touch":["README.md","assets/screenshots","documentation/README.md","documentation/TESTING.md","documentation/screenshots","flatpak/com.leonardschwier.leotheca.metainfo.xml","tests/e2e/screenshots.mjs"],"resources":[],"note":"Merged via PR 96 as d439fe0; README, status table, 4 light/dark screenshots, docs index; CI green; no versioned release exists and main is not server-protected, both stated in README","completed_at":"2026-11-08T00:46:18Z","completed_by":"claude-code-readme-20261107T233419Z-4bdc7de1","branch":"agent/rm-943ba2c688bfa47e/7407cdf726c1"} -->
  Agent: completed by claude-code-readme-20261107T233419Z-4bdc7de1 | item: rm-943ba2c688bfa47e


- ✅ **Run the first full Tier 2 security audit on a capable runner**: The local opencode setup (24 GB GPU, ~27B model) may not complete the multi-phase Cloudflare security-audit skill. Run it with the standard profile on a hosted or larger model, output outside the repo, and seed one item per confirmed or needs_validation finding with its validation plan.
  <!-- agent-state: {"schema":1,"id":"rm-0221192b689a484a","state":"done","touch":[".agents/handoffs","skills/security-and-static-analysis.md"],"resources":[],"note":"First Tier 2 audit (standard, condensed, partial coverage) run 2026-11-08: 4 confirmed (1 medium, 3 low), 3 needs_validation; 3 medium-class items seeded; PR 97 merged as 3be01e1c232c; report kept outside the repo. AGENTIC_PDLC row deferred: file was claimed by the glossary item; follow-up seeded.","completed_at":"2026-11-08T00:45:27Z","completed_by":"claude-code-tier2-20261107T233428Z-e9c4ddbf","branch":"agent/rm-0221192b689a484a/a8a7f69f214e"} -->
  Agent: completed by claude-code-tier2-20261107T233428Z-e9c4ddbf | item: rm-0221192b689a484a


- ✅ **Lint the shape of skills and agent entry files**: Idea from `mattpocock/skills` (`writing-for-agents`), made automatic. Add a check that every `skills/*.md` has frontmatter with name and description, stays under a line limit that a 27B local model can follow, and that `AGENTS.md` and the constitution stay short with links for detail; fix the files that exceed it by splitting. Document the rule in skills/README.md.
  <!-- agent-state: {"schema":1,"id":"rm-4cd49df1bb251119","state":"done","touch":[".github/workflows/rules.yml","hooks/pre-push","master-spec.md","scripts/check-rules.mjs","scripts/check-rules.test.js","skills/README.md"],"resources":[],"note":"Merged as PR 98 (af06956): check-rules shape wired into hook and Rules workflow, 48 script tests; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-08T00:43:30Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-4cd49df1bb251119/a7302a9ab5f1"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-4cd49df1bb251119


- ✅ **Adopt a shared glossary that the PDLC maintains by itself**: Idea from the public MIT-licensed `mattpocock/skills` repository (ubiquitous language, ADRs inline), made automatic.
  <!-- agent-state: {"schema":1,"id":"rm-cd6c1e964400b173","state":"done","touch":[".github/workflows/rules.yml","AGENTS.md","CHANGELOG.md","GLOSSARY.md","documentation/AGENTIC_PDLC.md","hooks/README.md","hooks/pre-push","master-spec.md","scripts/check-rules.mjs","scripts/check-rules.test.js","skills/pdlc-playbook.md","spec/adopt-a-shared-glossary-that-the-pdlc-maintains-by-itself.md"],"resources":[],"note":"PR 94 merged as a253d29e2a75615ef91d4e84cdc474a5118bb7f3; GLOSSARY.md, glossary check with unit tests (44 pass), 24 PR checks green; self-review","completed_at":"2026-11-08T00:22:32Z","completed_by":"claude-code-glossary-20261107T225141Z-a2f6c986","branch":"agent/rm-cd6c1e964400b173/69807f906e53"} -->
  Agent: completed by claude-code-glossary-20261107T225141Z-a2f6c986 | item: rm-cd6c1e964400b173

  <details>
  <summary>Scope and detail</summary>

  Add `GLOSSARY.md` (domain terms of Leotheca: workspace, note, capture, grant, ledger, lease and so on, one line each), read at startup by AGENTS.md, extended by the grill stage when a spec introduces or sharpens a term (`Glossary:` line in the spec, `none` allowed), and checked mechanically: a newly archived spec without a `Glossary:` line fails like the `Reflection:` check. Credit the source in documentation/AGENTIC_PDLC.md.

  </details>


- ✅ **Add scripts/deliver-pr.sh to merge a pull request safely**: Twice a command chain continued after a failed `gh pr merge` and recorded a false finish. Add a script that waits for the required checks (tolerating the stuck cargo-audit job state), merges with the PR title and body file, retries once on "Base branch was modified", verifies the PR state is MERGED, and prints the merge SHA and the post-merge run ids, exiting non-zero otherwise. Test its pure parts and point `skills/pull-request-delivery.md` at it.
  <!-- agent-state: {"schema":1,"id":"rm-c3e388ced6dcf6b9","state":"done","touch":["scripts/deliver-pr.sh","scripts/deliverPr.test.js"],"resources":[],"note":"Merged as PR 93 (a26469c): scripts/deliver-pr.sh merges only after the checks and prints MERGED only when the PR really merged, six stub tests; delivered with the script itself; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T23:44:03Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-c3e388ced6dcf6b9/dfd7f62361e1"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-c3e388ced6dcf6b9


- ✅ **Add a pull request template with evidence and a merge-danger call**: Idea from `mattpocock/skills` (`pr` skill), made automatic. Add `.github/pull_request_template.md` and use it in `skills/pull-request-delivery.md`: summary, before/after evidence, and a merge-danger call (one-way or two-way door, blast radius). Add a Rules check that a pull request body contains the headings, so the squash commit carries them. Update the PDLC document.
  <!-- agent-state: {"schema":1,"id":"rm-924816f694a6fce8","state":"done","touch":[".github/PULL_REQUEST_TEMPLATE.md",".github/pull_request_template.md",".github/workflows/rules.yml","scripts/check-rules.mjs","scripts/prbody.test.js","skills/README.md","skills/pull-request-delivery.md"],"resources":[],"note":"Landed 95ec4f8 via PR 89: .github/pull_request_template.md (Summary, Evidence, Merge danger, trailers), skills/pull-request-delivery.md step 4, Rules pr-body job (check-rules.mjs prbody, body from PR_BODY env, PR events only, bots skipped), scripts/prbody.test.js; vitest scripts 159 pass; PR checks all green (pr-body pass); post-merge Rules 42425290822 and Agent policy 42425290821 and Secret scan 42425290819 success, CI 42425290813, CodeQL 42425290820, Release 42425290843 pending at finish","completed_at":"2026-11-07T23:28:38Z","completed_by":"claude-code-prtemplate-20261107T225126Z-b16fa00f","branch":"agent/rm-924816f694a6fce8/e7f435b6c70a"} -->
  Agent: completed by claude-code-prtemplate-20261107T225126Z-b16fa00f | item: rm-924816f694a6fce8


- ✅ **Move the PDF export spec from the ledger branch to main**: The PDF export agent archived `spec/completed/pdf-export-for-notes.md` on the ledger branch, so a ledger push that merges main looks like an application change and runs the full gate. Add the file to main by pull request and remove it from the ledger branch; tell agents in `skills/roadmap-workflow.md` that spec archives travel with the code pull request.
  <!-- agent-state: {"schema":1,"id":"rm-8260073f3367dc1c","state":"done","touch":["spec/completed/pdf-export-for-notes.md","spec/pdf-export-for-notes.md"],"resources":[],"note":"Merged as PR 92 (c4f6bf4): PDF export spec archived on main, removed from the ledger branch; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T23:27:45Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-8260073f3367dc1c/01aa66c356fb"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-8260073f3367dc1c


- ✅ **Review on two axes: standards and spec**: Idea from `mattpocock/skills` (`code-review` skill), made automatic. Split the review stage of the verification skill into a Standards pass (repo rules, smells) and a Spec pass (does the diff implement the acceptance criteria), run as separate subagents or passes so neither pollutes the other, and record both in the `Review:` trailer and the spec evidence table. Keep it runnable by the small local model.
  <!-- agent-state: {"schema":1,"id":"rm-4951084b07a113bf","state":"done","touch":["CHANGELOG.md","master-spec.md","skills/change-quality-gates.md","skills/pdlc-playbook.md","skills/verification-suite.md"],"resources":[],"note":"Landed in PR 90, merge 7a3a6e1479ed89a54c63c6481d017ef65cf1089c. Standards and Spec review passes split in skills/verification-suite.md and skills/pdlc-playbook.md (Review trailer and evidence table). Tests: docs-only, prettier and rules checks, hosted CI PR run 42423085656 green after a rerun of an unrelated flaky frontend error (hosted CI pending on main, run ids in handoff)","completed_at":"2026-11-07T23:11:38Z","completed_by":"claude-code-reviewaxes-20261107T225137Z","branch":"agent/rm-4951084b07a113bf/d00381cf190a"} -->
  Agent: completed by claude-code-reviewaxes-20261107T225137Z | item: rm-4951084b07a113bf


- ✅ **Commit as a distinct agent identity**: Agent commits currently carry the owner's name and noreply address as author, with only a Co-Authored-By trailer naming the agent.
  <!-- agent-state: {"schema":1,"id":"rm-ded6a0ed0f5513f1","state":"done","touch":["AGENTS.md","CONSTITUTION.md","hooks/README.md","scripts/agent-git-env.sh","scripts/check-rules.test.js","scripts/commit-msg-check.mjs"],"resources":[],"note":"Merged as PR 88 (4d1ddf8): agents commit as Claude Code (agent) with scripts/agent-git-env.sh, rule in AGENTS.md and the constitution, commit-msg warning with tests; required PR checks green; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T23:11:28Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-ded6a0ed0f5513f1/50f0a9f9644a"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-ded6a0ed0f5513f1

  <details>
  <summary>Scope and detail</summary>

  Owner decision 2026-11-07: agents commit as `Claude Code (agent) <noreply@anthropic.com>` (author and committer), keep the trailer, and existing history stays untouched. Put the rule in the constitution and AGENTS.md, add `scripts/agent-git-env.sh` to export the identity, and add a check that warns when an agent-trailer commit is authored under the owner's address.

  </details>


- ✅ **Remove voice dictation and microphone access**: Owner decision 2026-11-07: Leotheca will have no camera and no voice dictation, because both need access that can invade privacy.
  <!-- agent-state: {"schema":1,"id":"rm-80dec1c02fce18c1","state":"done","touch":[".agents/handoffs","CHANGELOG.md","README.md","android","documentation","flatpak","master-spec.md","package-lock.json","package.json","spec","src","src-tauri","tests"],"resources":["speech-dictation"],"note":"Implemented scope; PR 87 merged as ded114dde6ac411446b32d6e882679338212b383; 29 PR checks green, local tsc/eslint/vitest/cargo/e2e green; post-merge run ids in the handoff","completed_at":"2026-11-07T22:59:13Z","completed_by":"claude-code-nomic-20261107T223733Z-4694a3d6","branch":"agent/rm-80dec1c02fce18c1/87cb3da66b93"} -->
  Agent: completed by claude-code-nomic-20261107T223733Z-4694a3d6 | item: rm-80dec1c02fce18c1

  <details>
  <summary>Scope and detail</summary>

  Remove the dictation feature (src/speech, the desktop whisper commands in src-tauri/src/speech_commands.rs, the Android SpeechRecognitionPlugin and capacitorSpeechBridge, the palette and settings entries), drop the RECORD_AUDIO and MODIFY_AUDIO_SETTINGS permissions from the Android manifest, update master-spec.md, README and CHANGELOG, and state the privacy stance (no camera, no microphone) in documentation/PROJECT_RULES.md and the README.

  </details>


- ✅ **Add SAST to the pipeline: eslint-plugin-security, semgrep, CodeQL, Android lint**: None is wired. Trial eslint-plugin-security (4.2.1) and semgrep OSS rules against the tree non-blocking, record noise and false positives, then make the useful ones blocking; add CodeQL (hosted only) and `./gradlew lint` as CI jobs. Each must be run and its output read before it is called wired. See skills/security-and-static-analysis.md.
  <!-- agent-state: {"schema":1,"id":"rm-08680558010b5e1c","state":"done","touch":[".agents/handoffs",".github/workflows/codeql.yml","documentation/AGENTIC_PDLC.md","eslint.config.js","flatpak/node-sources.json","master-spec.md","package-lock.json","package.json","skills/security-and-static-analysis.md","src"],"resources":[],"note":"Merged as PR 86 (8c80349): eslint-plugin-security triaged and wired, semgrep and CodeQL workflows added, one quadratic regex fixed; 29 PR checks green incl. both new scanners; Android lint not wired (separate item); hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T22:38:26Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-08680558010b5e1c/d57049f722ef"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-08680558010b5e1c


- ✅ **Judge ledger branch pushes by what they add on top of main**: The pre-push hook diffs a ledger push against the old ledger tip, so merging main into the ledger branch (required before a finish) looks like an application change and runs the full gate, including e2e that the control tree cannot run. Judge it against the merge base with main instead, so a ledger push that adds only roadmap and handoff files stays metadata-only.
  <!-- agent-state: {"schema":1,"id":"rm-461b469897cfba5d","state":"done","touch":[".agents/handoffs","hooks/README.md","hooks/pre-push","scripts/prePushGuard.test.js"],"resources":[],"note":"Merged as PR 85 (14e7d3f): ledger pushes are judged against the merge base with main, regression test shown failing without the change; required PR checks green; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T22:20:16Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-461b469897cfba5d/025d4aa456be"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-461b469897cfba5d


- ✅ **Run the e2e smoke suite in the pre-push gate and retire the old UI script**: scripts/verify-fast.sh already runs e2e when a root `test:e2e` script exists, but package.json has none, so the gate skips it. Add `"test:e2e": "npm --prefix tests/e2e test"`, correct hooks/README.md, and delete tests/ui once every journey it covers exists in tests/e2e.
  <!-- agent-state: {"schema":1,"id":"rm-0efeca6f8796e476","state":"done","touch":[".agents/handoffs","documentation/AGENTIC_PDLC.md","documentation/TESTING.md","hooks/README.md","master-spec.md","package.json"],"resources":[],"note":"Merged as PR 84 (6006050): root test:e2e script so the pre-push gate runs the 16-journey Playwright suite; retiring tests/ui split into a follow-up item; required PR checks green; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T22:06:21Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-0efeca6f8796e476/5dfbe23a93ce"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-0efeca6f8796e476


- ✅ **Update tokio past the unsound advisory**: The `cargo-audit` job reports `tokio` 1.53.1 as unsound (RUSTSEC-2026-0386). `cargo update -p tokio` offers 1.54.1. Update, confirm with the audit that the advisory is gone, regenerate `flatpak/cargo-sources.json`, run the Rust tests and deliver by pull request.
  <!-- agent-state: {"schema":1,"id":"rm-9b3ed3584209c9f8","state":"done","touch":[".agents/handoffs","flatpak/cargo-sources.json","master-spec.md","src-tauri/Cargo.lock","src-tauri/Cargo.toml"],"resources":[],"note":"Merged as PR 83 (34c8d1c): tokio 1.54.1, cargo-audit no longer lists it; 25 required PR checks green; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T21:34:43Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-9b3ed3584209c9f8/9089ec29d3e8"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-9b3ed3584209c9f8


- ✅ **Anchor self-improvement and a mechanical Reflection check in the process**: Owner permission 2026-11-07: agents may improve the constitution, AGENTS.md, skills, hooks and checks themselves and must reflect at the end of every item. Add a constitution section and an AGENTS.md paragraph, playbook stage 8 Reflect (`Reflection: <finding> -> <applied|seeded|none: reason>`), and a check that fails when a spec newly archived under `spec/completed/` has no such line.
  <!-- agent-state: {"schema":1,"id":"rm-573e5969c54c86fe","state":"done","touch":[".agents/handoffs",".github/workflows/rules.yml","AGENTS.md","CONSTITUTION.md","documentation/AGENTIC_PDLC.md","documentation/DECISIONS.md","hooks","master-spec.md","scripts/check-rules.mjs","scripts/check-rules.test.js","skills/pdlc-playbook.md"],"resources":[],"note":"Merged as PR 82 (f39e185): constitution Self-improvement section, AGENTS.md paragraph, playbook stage 8, check-rules reflection mode in hook and Rules workflow, PDLC gap table brought up to date; 23 required PR checks green; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T21:22:04Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-573e5969c54c86fe/9ec5cc57699b"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-573e5969c54c86fe


- ✅ **Remove two small frictions in hooks and Dependabot**: The pre-push hook treats only ROADMAP.md and .agents/handoffs as metadata, so a push touching .agents/reviews needs node_modules in a control worktree. Count all of .agents as metadata. Move Dependabot to monthly and grouped so its pull requests stop failing the repository rules every week.
  <!-- agent-state: {"schema":1,"id":"rm-6fa2f85b8a0bb8b3","state":"done","touch":[".agents/handoffs",".github/dependabot.yml","documentation/REPO_SETUP.md","hooks/README.md","hooks/pre-push","scripts/prePushGuard.test.js"],"resources":[],"note":"Merged as PR 81 (306f3f9): .agents counted as hook metadata with a regression test, Dependabot monthly; 22 required PR checks green; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T21:07:05Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-6fa2f85b8a0bb8b3/259b99caf52a"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-6fa2f85b8a0bb8b3


- ✅ **Format the whole tree once**: About 333 tracked files are not prettier clean, and the Rules format check covers changed files only, so touching one forces a full reformat and a noisy diff. Run prettier over the tree in one mechanical commit, add its hash to .git-blame-ignore-revs, prove with the full gate that nothing changed behavior, and keep the tree clean afterwards.
  <!-- agent-state: {"schema":1,"id":"rm-b41ebbd3eb6c800c","state":"done","touch":[".agents",".editorconfig",".gitattributes",".github",".gitignore",".gitleaks.toml",".npmrc",".nvmrc",".prettierignore",".prettierrc.json","AGENTS.md","CHANGELOG.md","CLAUDE.md","CODE_OF_CONDUCT.md","CONSTITUTION.md","CONTRIBUTING.md","LICENSE","PHILOSOPHY.md","README.md","SECURITY.md","VERSION","android","assets","capacitor.config.ts","documentation","eslint.config.js","extensions","flatpak","hooks","index.html","master-spec.md","package-lock.json","package.json","packaging","public","resources","scripts","skills","snap","spec","src","src-tauri","tests","tsconfig.json","vite.config.ts","vitest.config.ts"],"resources":[],"note":"Merged as PR 79 (aebfbee) and PR 80 (2e73450): tree formatted once, 311 files, blame-ignore file added; local gate and 23 required PR checks green; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T20:55:45Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-b41ebbd3eb6c800c/4e5bb6cbe257"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-b41ebbd3eb6c800c


- ✅ **Mermaid diagrams: theme-aware, responsive, zoomable rendering (Pele-based)**: Market Solution #2 1.15.0 Desktop (Oct 22, 2026) replaced its Mermaid renderer with the Pele library (Mermaid 12.1.0 syntax): diagrams now inherit the app's theme colors and fonts, scale responsively with note width, and support zoom/pan. Leotheca already renders Mermaid fences (offline, per the P2 item); upgrading the existing renderer to a pure offline SVG-drawing library completes that feature — plain-file, no network, no new convention. (Competitor scan, Market Solution #2 changelog 1.15.0 Desktop, 2026-10-22)
  <!-- agent-state: {"schema":1,"id":"rm-e21b17dd07db2ce3","state":"done","touch":["CHANGELOG.md","master-spec.md","spec","src/editor/MarkdownPreview.tsx","src/markdown","src/styles"],"resources":["mermaid-rendering"],"note":"PR 75 squash-merged as eec6c19e8eabf87b8667272a30d7a994fbdb3b2d: theme-aware (redraw on flip), responsive, zoom/pan/full-screen Mermaid figures, error notice, sanitization at mount. tsc, eslint, vitest 3302, build, e2e 15 (one new, real Chromium), PR checks green except non-required android/appimage-smoke pending at merge. Spec in spec/completed.","completed_at":"2026-11-07T20:16:52Z","completed_by":"claude-code-mermaid2-20261107T194153Z-84b6d85e","branch":"agent/rm-e21b17dd07db2ce3/f7f406db28d3"} -->
  Agent: completed by claude-code-mermaid2-20261107T194153Z-84b6d85e | item: rm-e21b17dd07db2ce3


- ✅ **Wire gitleaks and a dependency-intake check into the hooks and CI**: Add a staged-secret scan (gitleaks, not installed locally yet) to the pre-commit hook with a CI backstop, plus a dependency-intake note requirement and destructive-command guard, coordinating with the Git hooks and enforced quality gates item rather than duplicating it. See skills/security-and-static-analysis.md section 3.
  <!-- agent-state: {"schema":1,"id":"rm-36e443d862bd2230","state":"done","touch":["documentation/AGENTIC_PDLC.md"],"resources":["security-tooling"],"note":"Landed PR 74 (04eabac) and PR 78 (00528e3); gitleaks and cargo-audit jobs ran green, outputs read, false positives allowlisted; CI run ids 42408702988 42408702956 42408702936 success on 04eabac; hosted CI pending on 00528e3 (ids in handoff)","completed_at":"2026-11-07T20:13:47Z","completed_by":"claude-code-sectools-20261107T194147Z-7d97d649","branch":"agent/rm-36e443d862bd2230/6b0446a209f2"} -->
  Agent: completed by claude-code-sectools-20261107T194147Z-7d97d649 | item: rm-36e443d862bd2230


- ✅ **PDF export for notes (mobile and desktop)**: Market Solution #2 1.15.0 Mobile (Oct 22, 2026) added PDF export for notes on mobile (its desktop had it earlier). Leotheca's note export is HTML-based (the Android print/HTML export item is device-blocked); a local, offline PDF export for a single note reuses the existing markdown-to-HTML pipeline and gives the user a portable, plain-file artifact with no proprietary format or network dependency. (Competitor scan, Market Solution #2 changelog 1.15.0 Mobile, 2026-10-22)
  <!-- agent-state: {"schema":1,"id":"rm-fdda583431750499","state":"done","touch":["CHANGELOG.md","master-spec.md","src/app/App.tsx","src/export"],"resources":["note-export"],"note":"Desktop PDF export (print dialog, paginated A4, KaTeX, inlined images) landed 4e7694a via PR 76; Android half untouched (device-bound item). Local: tsc, eslint 0 errors, vitest 3307, build, e2e 15 passed; PR checks all green; hosted post-merge CI pending (CI 42409331733, Release 42409331898, Agent policy 42409331868, Rules 42409331687).","completed_at":"2026-11-07T20:07:15Z","completed_by":"claude-code-pdfexp-20261107T194155Z-3b635f1f","branch":"agent/rm-fdda583431750499/b8ea61c2a79e"} -->
  Agent: completed by claude-code-pdfexp-20261107T194155Z-3b635f1f | item: rm-fdda583431750499


- ✅ **Reject foreign share streams and drop the unused FileProvider**: The exported MainActivity accepts SEND intents whose EXTRA_STREAM is any URI, and CaptureIntentHandler.stageSingleUri opens it with the app's own ContentResolver, which includes the app's own FileProvider (authority applicationId.fileprovider). That provider is unused (no getUriForFile call) and file_paths.xml maps the whole external storage root.
  <!-- agent-state: {"schema":1,"id":"rm-e209b9fc773a53c0","state":"done","touch":[".agents/handoffs","android/app/src/main/AndroidManifest.xml","android/app/src/main/java/com/leonardschwier/leotheca/CaptureIntentHandler.java","android/app/src/main/java/com/leonardschwier/leotheca/NativeBoundaryPolicy.java","android/app/src/main/res/xml/file_paths.xml","android/app/src/test/java/com/leonardschwier/leotheca/NativeBoundaryPolicyTest.java","master-spec.md"],"resources":[],"note":"Merged as PR 77 (): shared streams accepted only as another app's content URI, unused FileProvider removed; 22 required PR checks green incl. android; not exercised on a device; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T20:05:55Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-e209b9fc773a53c0/fafc19c03b3f"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-e209b9fc773a53c0

  <details>
  <summary>Evidence, fix and validation plan</summary>

  Found by the security-audit skill in guidance mode (source trace; severity low, needs_validation for the merged manifest on a device). A sending app could name a path under the provider's roots with an image extension and have it staged as a capture. Fix: remove the provider and file_paths.xml if no caller exists (confirm with a repo-wide search), and add a pure NativeBoundaryPolicy check that only accepts content scheme URIs whose authority is not the app's own, wired into stageSingleUri, with JVM unit tests. Touches android/app/src/main, android/app/src/test and master-spec.md.

  </details>


- ✅ **Confirm the local model name in the docs**: The owner confirmed on 2026-11-07 that the local model is Qwen 3.8 27B. Remove the "unverified" hedges in `CONSTITUTION.md` and `documentation/AGENTIC_PDLC.md`.
  <!-- agent-state: {"schema":1,"id":"rm-8a50a5cd2f6b3a5c","state":"done","touch":[".agents/handoffs","CONSTITUTION.md","documentation/AGENTIC_PDLC.md"],"resources":[],"note":"Merged as PR 73 (eafb708): model name stated as confirmed Qwen 3.8 27B in the constitution and PDLC document; 22 required PR checks green; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T19:50:13Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-8a50a5cd2f6b3a5c/2841542a4b76"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-8a50a5cd2f6b3a5c


- ✅ **Apply the minor and patch dependency updates in one verified change**: Dependabot opened grouped updates for npm (30 packages), GitHub Actions (7), cargo (9) and the e2e package (2), and they fail the repository's own checks, so the pull requests were closed. Apply them as one change per ecosystem: bump, regenerate package-lock.json and flatpak/node-sources.json together, add the Dependency-intake line, run the full local gate, read the hosted Release flatpak and windows jobs, and update master-spec.md.
  <!-- agent-state: {"schema":1,"id":"rm-38376afe85bf361c","state":"done","touch":[".agents/handoffs","flatpak/node-sources.json","master-spec.md","package-lock.json","package.json","tests/e2e/package-lock.json","tests/e2e/package.json"],"resources":[],"note":"Merged as PR 71 (2c9bef9): 20 root and 2 e2e minor/patch updates, Tauri JS packages and majors untouched; 23 required PR checks green; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T19:30:09Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-38376afe85bf361c/64ff48e27350"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-38376afe85bf361c


- ✅ **Align packaging versions with VERSION**: `snap/snapcraft.yaml` and `packaging/homebrew/leotheca.rb` still declare 0.1.0 and `flatpak/README.md` explains a `v0.1.0` tag that was never cut, while `VERSION` is 1.0.0. Align the numbers and rewrite the Flatpak paragraph truthfully (no release tag exists; the rolling dev-build is the only release). Verify every statement against the repository.
  <!-- agent-state: {"schema":1,"id":"rm-5d0e7ab93a652e83","state":"done","touch":[".agents/handoffs","flatpak/README.md","master-spec.md","packaging","snap/snapcraft.yaml"],"resources":[],"note":"Merged as PR 70 (ee79eea): snap and cask at 1.0.0, Flatpak README and STATUS truthful; 22 required PR checks green; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T19:16:28Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-5d0e7ab93a652e83/24737ba54928"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-5d0e7ab93a652e83


- ✅ **Apply the npm audit fixes, regenerate the Flatpak sources and add the audit gate**: Follow-up of the blocked audit triage item; the owner allowed cloning flatpak-builder-tools on 2026-11-07. `npm audit fix --omit=dev` clears all 8 findings; regenerate `flatpak/node-sources.json` per `flatpak/README.md`, verify, add the blocking `npm audit --omit=dev --audit-level=high` CI job, deliver by pull request. See `.agents/handoffs/rm-f8a170274cf969d1.md`.
  <!-- agent-state: {"schema":1,"id":"rm-f9fa3bc295a46b46","state":"done","touch":[".agents/handoffs",".github/workflows/audit.yml","flatpak/node-sources.json","master-spec.md","package-lock.json","package.json"],"resources":[],"note":"Merged as PR 68 (ead4256): npm audit clean (0 of 8 left), Flatpak node sources regenerated, weekly audit workflow added; 23 required PR checks green; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T19:01:13Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-f9fa3bc295a46b46/7997c5aedaf4"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-f9fa3bc295a46b46


- ✅ **Add the scheduled integrator agent**: Phase 5 of `documentation/BRANCH_MODEL.md`. A scheduled agent that finds PRs that are red or conflicting, repairs them on the PR branch under a fresh claim of the same item, and re-queues. It never merges by hand and never bypasses a check. Depends on the pull request protocol item.
  <!-- agent-state: {"schema":1,"id":"rm-146c8931c9e05baa","state":"done","touch":[".agents/handoffs","documentation/AGENTIC_PDLC.md","documentation/BRANCH_MODEL.md","scripts/integrator_report.py","scripts/test_integrator_report.py","skills/README.md","skills/integrator.md"],"resources":[],"note":"Merged as PR 67 (39230f1): integrator skill and read-only report script with tests; 22 required PR checks green; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T18:38:36Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-146c8931c9e05baa/461acbcd36e0"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-146c8931c9e05baa


- ✅ **Restrict the speech model path and model directory commands**: `init_speech_recognition(model_path)` passes a webview-supplied path to the whisper FFI loader and `check_whisper_models(app_dir)` probes file existence in any directory.
  <!-- agent-state: {"schema":1,"id":"rm-cc7afa94052b442d","state":"done","touch":[".agents/handoffs","master-spec.md","spec/restrict-speech-model-paths.md","src-tauri/src/lib.rs","src-tauri/src/speech_commands.rs","src/workspace/speechBridge.ts","src/workspace/speechBridgeImpl.ts"],"resources":[],"note":"Merged as PR 66 (bab275f): speech model names resolved natively from an allow-list; 22 required PR checks green; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T17:53:54Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-cc7afa94052b442d/ed141ba0a740"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-cc7afa94052b442d

  <details>
  <summary>Evidence and validation plan</summary>

  Found by the security-audit skill in guidance mode (source trace; needs_validation because shipping builds compile the whisper stub, see whisper_ffi is_whisper_available). Direction: resolve the model from a fixed set of ggml file names under the app data directory chosen natively, never from a caller path. The frontend currently passes a model size name as the path, so the real contract also needs fixing. Validation: Rust tests that traversal, absolute and unknown names are rejected.

  </details>


- ✅ **Switch the delivery protocol to pull requests and the merge queue**: Phase 4 of `documentation/BRANCH_MODEL.md`. Rewrite the constitution, AGENTS.md, roadmap-workflow, autonomous-roadmap-delivery, pre-push-verification and verification-suite skills and the pre-push hook so a finished item is a merged PR (auto-merge, `gh pr create`, queue), not a push to main. Depends on the ledger branch item and on the owner enabling the ruleset.
  <!-- agent-state: {"schema":1,"id":"rm-4556c57433f27d68","state":"done","touch":[".agents/handoffs","AGENTS.md","CONSTITUTION.md","documentation/AGENTIC_PDLC.md","documentation/BRANCH_MODEL.md","hooks","skills"],"resources":[],"note":"Merged as PR 65 (32613e0): pull-request-delivery skill, AGENTS.md, constitution, skills and pre-push hook updated; all 22 required PR checks green; hosted CI pending for post-merge runs, ids in handoff","completed_at":"2026-11-07T16:54:34Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-4556c57433f27d68/f7eb7946262f"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-4556c57433f27d68


- ✅ **Bind the active workspace root to a native folder grant**: `set_active_workspace_root(path)` accepts any string from the webview and then widens both the unscoped-path allow-list and the asset protocol scope to it, so the per-command containment checks only hold while the webview is trusted.
  <!-- agent-state: {"schema":1,"id":"rm-c3bdf7e55130df3a","state":"done","touch":["CHANGELOG.md","master-spec.md","spec","src-tauri/Cargo.toml","src-tauri/src","src/settings","src/workspace"],"resources":["workspace-lifecycle","workspace-root-grant"],"note":"Implemented native workspace grant registry; landed f8891d6; local gates green (cargo test/clippy/fmt, tsc, eslint, vitest); hosted CI pending (runs 42392463898, 42392463927, 42392463954)","completed_at":"2026-11-07T16:42:48Z","completed_by":"claude-code-sec2-20261107T163030Z-64c6b6fd","branch":"agent/rm-c3bdf7e55130df3a/fd610f611e59"} -->
  Agent: completed by claude-code-sec2-20261107T163030Z-64c6b6fd | item: rm-c3bdf7e55130df3a

  <details>
  <summary>Evidence and validation plan</summary>

  Found by the security-audit skill in guidance mode (design gap, severity needs_validation: exploiting it needs script execution in the webview, and the CSP is script-src self with no remote content). Direction: accept only a root produced by the native folder dialog or already persisted in the app's own workspace list, and reject other values; needs a spec with rulings because the frontend restores roots on start. Validation: Rust test that an arbitrary path is rejected while a dialog-granted or persisted root is accepted.

  </details>


- ✅ **Correct stale documentation claims (CHANGELOG, packaging status, F-Droid README, Obtainium)**: CHANGELOG.md lists Android camera capture and macOS Quick Look as shipped features although no camera code exists and Quick Look is only unbuilt source; packaging/STATUS.md is German and dated 2026-10-01; packaging/f-droid/README.md cites 0.1.0 while VERSION is 1.0.0; Obtainium tracking is unverified. Verify each claim against code and git history, then correct the text.
  <!-- agent-state: {"schema":1,"id":"rm-f8470885b4cb4a0e","state":"done","touch":["CHANGELOG.md","README.md","master-spec.md","packaging/STATUS.md","packaging/f-droid/README.md"],"resources":[],"note":"Corrected stale docs; landed 74c41dc on main; prettier and verify-fast (vitest 3280) green locally; hosted CI pending (runs 42392067995 CI, 42392068077 Rules, 42392068113 Agent policy, 42392068039 Release)","completed_at":"2026-11-07T16:38:41Z","completed_by":"claude-code-docs-20261107T163306Z-a738dbcf","branch":"agent/rm-f8470885b4cb4a0e/c65fb78244d3"} -->
  Agent: completed by claude-code-docs-20261107T163306Z-a738dbcf | item: rm-f8470885b4cb4a0e


- ✅ **Move the ownership ledger to a ledger branch**: Phase 2 of `documentation/BRANCH_MODEL.md`. `agent_ledger.py`, the roadmap and handoff skills and the agent-policy workflow work against `origin/ledger`; `ROADMAP.md` on main becomes a generated snapshot written by the integrator. Must land before the owner enables the main ruleset, because claims and heartbeats may no longer push to main.
  <!-- agent-state: {"schema":1,"id":"rm-7033cafff45bf6ac","state":"done","touch":[".agents/handoffs",".github/workflows/agent-policy.yml","AGENTS.md","CONSTITUTION.md","documentation/BRANCH_MODEL.md","skills/autonomous-roadmap-delivery.md","skills/roadmap-workflow.md"],"resources":[],"note":"Landed 94c5abf: ledger on branch agent-ledger, constitution, roadmap-workflow skill, weekly audit and BRANCH_MODEL.md updated; hosted CI pending, run ids in handoff","completed_at":"2026-11-07T15:45:47Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-7033cafff45bf6ac/e843a3371b9b"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-7033cafff45bf6ac


- ✅ **Record the merge_group triggers in the master specification**: CI, Rules and Agent policy now also run on `merge_group`, and Agent policy runs on every pull request. The master-spec CI rule requires the CI table and change log to say so.
  <!-- agent-state: {"schema":1,"id":"rm-3fcd297d9abb1177","state":"done","touch":[".agents/handoffs","master-spec.md"],"resources":[],"note":"Landed 893b203: master-spec CI table and change log record the merge_group triggers; hosted CI pending, run ids in handoff","completed_at":"2026-11-07T14:54:14Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-3fcd297d9abb1177/baa4e69a22d5"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-3fcd297d9abb1177


- ✅ **Protected main with merge queue and a ledger branch**: Owner decision 2026-11-07: every item works on its own branch, GitHub merges after the required checks pass (auto-merge or merge queue), a scheduled integrator agent resolves conflicts, and the ownership ledger moves to its own branch with direct pushes. Adapt the constitution, AGENTS.md, the roadmap and verification skills, the hooks and the workflows (`merge_group` trigger). The owner enables branch protection and the merge queue in GitHub settings; agents never change hosting settings.
  <!-- agent-state: {"schema":1,"id":"rm-2bd7c66596f17ee0","state":"done","touch":[".agents/handoffs",".github/workflows","AGENTS.md","CONSTITUTION.md","documentation/BRANCH_MODEL.md","hooks","skills","spec/protected-main-merge-queue.md"],"resources":[],"note":"Phase 1 landed bf4c9a7 (merge_group triggers, required-check paths, BRANCH_MODEL.md); hosted CI pending, run ids in handoff; phases 2, 4, 5 seeded","completed_at":"2026-11-07T14:52:39Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-2bd7c66596f17ee0/7561d91a3570"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-2bd7c66596f17ee0


- ✅ **Narrow when the Legal-Check and Review trailers are required**: The trailer check fires on deleted files (removing website/ demanded a legal check) and on lockfiles, so the line becomes ritual. Only consider added, copied, modified or renamed paths, drop package-lock.json, keep the other path classes, and make the error message print the line to paste. Update scripts/check-rules.mjs, its tests and hooks/README.md.
  <!-- agent-state: {"schema":1,"id":"rm-acf217768abf87cb","state":"done","touch":["documentation/DECISIONS.md","hooks/README.md","scripts/check-rules.mjs","scripts/check-rules.test.js","scripts/trailersCli.test.js","skills/pdlc-playbook.md","skills/text-rights-and-legal-check.md","spec/narrow-when-the-legal-check-and-review-trailers-are-required.md"],"resources":["coordination-ledger-rules"],"note":"Implemented: Narrow when the Legal-Check and Review trailers are required; landed d7e6002; vitest check-rules.test.js plus trailersCli.test.js 38 passed (4 red against the original check-rules.mjs); hosted CI pending, run ids go to the handoff file","completed_at":"2026-11-07T14:26:39Z","completed_by":"claude-code-rules-20261107T120549Z-17d81abd-i3","branch":"agent/rm-acf217768abf87cb/4f9371088ef4"} -->
  Agent: completed by claude-code-rules-20261107T120549Z-17d81abd-i3 | item: rm-acf217768abf87cb


- ✅ **Use Leoforma's EmptyState and Icon set in the app**: Leoforma 0.2.0 ships an extended EmptyState (size, primaryAction, secondaryAction, renders a labelled section) and 28 icons. The app's Icon takes `label` and `spin`, Leoforma's takes `title` and has no spin, and the app's EmptyState takes an icon name where Leoforma's takes an element. Replace src/ui/EmptyState.tsx and src/ui/icons.tsx and their callers (4 and 12 files), re-create spin as a CSS class where it is used, and delete the old code.
  <!-- agent-state: {"schema":1,"id":"rm-eb041022ac75bcf8","state":"done","touch":["spec/completed","spec/use-leoforma-emptystate-and-icons.md"],"resources":["ui-primitives"],"note":"Landed 731ed78 (formatting only) and 3238ba7 (swap), pushed as 95b45bc; hosted CI pending: Agent policy 42380835467 and Rules 42380835442 success, CI 42380835405 and Release 42380835402 still running, results go into .agents/handoffs/rm-eb041022ac75bcf8.md. DISCLOSURE: the push happened after my lease had expired during a usage-limit pause because my publication script did not gate on the claim check; no overlapping claim or conflicting commit existed (checked), the item was reclaimed only to finish. Local gate (pre-push hook): tsc 0, eslint 0 errors (3 warnings), vitest 172 files / 3266 tests, build ok, e2e 14 passed; master spec and traceability updated.","completed_at":"2026-11-07T14:24:32Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-eb041022ac75bcf8/871bee38328c"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-eb041022ac75bcf8


- ✅ **Let an item finish before hosted CI, with the evidence added later**: Finishing needs hosted run ids, so a claim is held for 20 to 40 minutes only to wait for a queue, and a blocked item cannot be reclaimed until its retry time. Accept `hosted CI pending` in the finish note when the local gate is green and the push landed, require the run ids in the item's handoff file afterwards, and let the weekly audit fail when a pending note is older than a day without them.
  <!-- agent-state: {"schema":1,"id":"rm-64461514194ebb85","state":"done","touch":["CONSTITUTION.md","documentation/DECISIONS.md","scripts/check_ledger_evidence.py","scripts/test_check_ledger_evidence.py","skills/autonomous-roadmap-delivery.md","skills/verification-suite.md","spec/let-an-item-finish-before-hosted-ci-with-the-evidence-added-later.md"],"resources":["coordination-ledger-rules"],"note":"Implemented: finish may say hosted CI pending, audit enforces handoff run ids after 24 hours; landed 7461d98; unittest 118 OK, 6 new tests red against the original; hosted CI pending, run ids go to the handoff file","completed_at":"2026-11-07T14:22:18Z","completed_by":"claude-code-rules-20261107T120549Z-17d81abd-i2","branch":"agent/rm-64461514194ebb85/23cfc47789d1"} -->
  Agent: completed by claude-code-rules-20261107T120549Z-17d81abd-i2 | item: rm-64461514194ebb85


- ✅ **Stop master-spec.md from being an exclusive claim**: Every code or workflow push must edit master-spec.md, but the ledger allows only one claim on a path, so agents block each other for an hour. Keep the CI requirement and treat master-spec.md like the changelog: touch entries naming it never conflict. Change the overlap check in scripts/agent_ledger.py with tests, then the constitution and skills/roadmap-workflow.md.
  <!-- agent-state: {"schema":1,"id":"rm-ced6b586f1b2f0fc","state":"done","touch":[".agents/handoffs/rm-ced6b586f1b2f0fc.md","spec/stop-master-spec-md-from-being-an-exclusive-claim.md"],"resources":[],"note":"Implemented: master-spec.md and CHANGELOG.md claims no longer conflict; landed f5e1f8a (1125fb4); unittest 112 OK, new test red against the original helper; CI 42371233768, Rules 42371233798, Release 42371233825, Agent policy 42371233975 all success","completed_at":"2026-11-07T14:19:03Z","completed_by":"claude-code-rules-20261107T120549Z-17d81abd-i1b","branch":"agent/rm-ced6b586f1b2f0fc/3ce1952b8b2e"} -->
  Agent: completed by claude-code-rules-20261107T120549Z-17d81abd-i1b | item: rm-ced6b586f1b2f0fc


- ✅ **Use Leoforma's Sheet and StatusIndicator in the app**: Leoforma 0.2.0 ships Sheet (it wraps its Dialog) and StatusIndicator. Replace src/ui/Sheet.tsx and src/ui/StatusIndicator.tsx and their callers (6 and 4 files), keep the Android back-button wiring in src/ui/overlayBackButton.ts, delete the matching CSS in src/ui/primitives.css, and keep every existing test meaning the same behavior.
  <!-- agent-state: {"schema":1,"id":"rm-caa94101255e6ade","state":"done","touch":["master-spec.md","spec/completed","spec/use-leoforma-sheet-and-status-indicator.md","src/app/App.tsx","src/app/CaptureSheet.tsx","src/app/layout/DocumentHeader.tsx","src/ui/Sheet.test.tsx","src/ui/Sheet.tsx","src/ui/StatusIndicator.test.tsx","src/ui/StatusIndicator.tsx","src/ui/overlayBackButton.sheet.test.tsx","src/ui/primitives.css"],"resources":["ui-primitives"],"note":"Landed 1bee0c5 (formatting only) and c91a06c (swap). Hosted on c91a06c: Agent policy 42370369392, Rules 42370369385, CI 42370369419, Release 42370369400 success; Release jobs windows, macos, flatpak, publish success. Local gate in the pre-push hook: tsc 0, eslint 0 errors (3 warnings), vitest 174 files / 3276 tests, build ok, e2e 14 passed; the ported stacking and back-press tests pass against Leoforma's Sheet; master spec and traceability updated.","completed_at":"2026-11-07T12:07:39Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-caa94101255e6ade/2ace754ea329"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-caa94101255e6ade


- ✅ **Repository health files and contributor onboarding**: The repo lacks SECURITY.md, CODE_OF_CONDUCT.md, CODEOWNERS, .editorconfig, .gitattributes, .nvmrc and dependabot.yml, its issue templates are free-form markdown and CONTRIBUTING.md omits the hooks, the ledger and the evidence trailers. Add and correct these files, plus documentation/REPO_SETUP.md mapping each governance file to what enforces it.
  <!-- agent-state: {"schema":1,"id":"rm-0b2c54651c307155","state":"done","touch":[".editorconfig",".gitattributes",".github/CODEOWNERS",".github/FUNDING.yml",".github/ISSUE_TEMPLATE",".github/PULL_REQUEST_TEMPLATE.md",".github/dependabot.yml",".nvmrc","CODE_OF_CONDUCT.md","CONTRIBUTING.md","SECURITY.md","documentation/REPO_SETUP.md"],"resources":["repo-health-files"],"note":"Landed 6dee1f5, a9... see 4887e40 on main: SECURITY.md, CODE_OF_CONDUCT.md, CONTRIBUTING.md, .editorconfig, .gitattributes, .nvmrc, CODEOWNERS, dependabot.yml, YAML issue forms, PR template, documentation/REPO_SETUP.md. Local: prettier --check, YAML parse, git diff --check, link resolution, tidyRepoHygiene 3/3, check-rules trailers/deps/lines/format clean. Hosted for 4887e40: CI 42368835880 success, Rules 42368835993 success, Release 42368835941 still queued (publish only). Earlier 6dee1f5: CI 42365776523 success, Rules 42365776413 success. CODEOWNERS API errors: 0. Owner todo: enable private vulnerability reporting, optional branch protection.","completed_at":"2026-11-07T11:44:36Z","completed_by":"claude-code-health-20261107T104954Z-68f932e3","branch":"agent/rm-0b2c54651c307155/a98ebe56a66a"} -->
  Agent: completed by claude-code-health-20261107T104954Z-68f932e3 | item: rm-0b2c54651c307155


- ✅ **Tidy ROADMAP.md into one consistent, professional ledger**: ROADMAP.md mixes open items into the Done section, has two headings for finished work, carries a stale agent list and about 200 lines of review reports between the entries. Restructure it mechanically (Open split into in progress, available and blocked; one Implemented section; reports moved to documentation/reviews with links), prove that every entry and agent-state line is preserved unchanged, and keep scripts/agent_ledger.py and check_roadmap_format.py passing.
  <!-- agent-state: {"schema":1,"id":"rm-3a89bf2516675952","state":"done","touch":[".agents/reviews","ROADMAP.md"],"resources":["roadmap-structure"],"note":"Landed 693bdf2 (structure: Open split into in progress, available and blocked, one Implemented section, four review reports moved unchanged to .agents/reviews and linked, intro and legend) and b28eef0 (one title-line form for every entry). Hosted on 693bdf2: Rules 42368626128, Agent policy 42368626150, CI 42368626091, Release 42368626272 success; on b28eef0: Agent policy 42368711504 and Rules 42368711035 success (CI and Release ignore ROADMAP-only pushes by design). Proof, run by the scripts before writing: 87 entries kept with identical state, all agent-state lines and every non-first entry line identical, ledger list parses with the same availability counts, check_roadmap_format passes; the full local gate (tsc, eslint, vitest 175 files / 3295 tests) passed in the pre-push hook. Roadmap 643 -\u003e 362 lines.","completed_at":"2026-11-07T11:42:35Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-3a89bf2516675952/72249844c50c"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-3a89bf2516675952


- ✅ **Sniff-test pass on README, screenshots and repository root**: The README is the front page of a repository used as a hiring reference, so every claim must be true and checkable. Re-verify the install section after the rolling-release change, the feature, platform and offline claims and the badges, add a short summary at the top, regenerate the stale screenshots from the current app, tidy the root, and fix stale statements in CONTRIBUTING.md and ARCHITECTURE.md.
  <!-- agent-state: {"schema":1,"id":"rm-b0cc9663aed149a4","state":"done","touch":["CONTRIBUTING.md","PROGRESS.md","README.md","assets/screenshots","documentation","tests/e2e/screenshots.mjs"],"resources":["readme-front-page"],"note":"Landed 2654a942 (README sniff-test, regenerated light/dark screenshots via tests/e2e/screenshots.mjs, ARCHITECTURE/TESTING/CONTRIBUTING fixes). Local: prettier --check, relative-link script over README and documentation (0 bad), git diff --check, vitest run src/tidyRepoHygiene.test.ts 3 passed, check-rules trailers and deps exit 0. Hosted runs on 2654a942: CI 42366421468 success, Release 42366421490 success (all jobs incl. validation/e2e, publish), Rules 42366421442 success.","completed_at":"2026-11-07T11:33:56Z","completed_by":"claude-code-sniff-20261107T104924Z-812b652f","branch":"agent/rm-b0cc9663aed149a4/89a2e65deb0a"} -->
  Agent: completed by claude-code-sniff-20261107T104924Z-812b652f | item: rm-b0cc9663aed149a4


- ✅ **Remove the unused website and keep local agent worktrees out of tests and lint**: The owner decided the README is the front page, so the never-published website/ directory and the gh-pages workflow go, together with their master-spec rows and the website path in the legal-check path list. Also add `.claude/**` to the vitest exclude list and the eslint ignores, because Claude Code keeps worktrees there and a local run otherwise executes about ten times the tests and reports thousands of lint errors.
  <!-- agent-state: {"schema":1,"id":"rm-28da05227613c947","state":"done","touch":[".github/workflows/gh-pages.yml","eslint.config.js","master-spec.md","scripts/check-rules.mjs","scripts/check-rules.test.js","scripts/toolingConfig.test.js","vitest.config.ts","website"],"resources":["tooling-config"],"note":"Landed 9a9cca3 (website and gh-pages.yml deleted) and e64f844 (the rest: vitest and eslint skip .claude, website entries leave check-rules.mjs, master-spec row and change log, scripts/toolingConfig.test.js). Hosted on e64f844: Agent policy 42366297222, Rules 42366297201, CI 42366297203, Release 42366297245 all success. Honest note: the intermediate state fd0003e was red (Agent policy 42366230217: master-spec not updated for the deleted workflow; Rules 42366230200: no Legal-Check for the deleted website files) because 9a9cca3 landed incomplete after a failed git add; e64f844 fixed both. Local: npm run lint 0 errors (3 warnings, previously 4000+), tsc 0, unit tests 175 files / 3295 passed with no extra flags, toolingConfig test red 4 of 4 before and green after.","completed_at":"2026-11-07T11:31:01Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-28da05227613c947/46491583aa43"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-28da05227613c947
- ✅ **Install Leoforma from its release asset with a stable integrity hash**: The app installs Leoforma from a GitHub tag archive, which GitHub does not promise to keep byte-stable, so the lockfile integrity can break. Leoforma 0.2.0 attaches its packed tarball as a release asset: point package.json at that URL with exact integrity, replace the two Flatpak offline-cache entries, and extend scripts/flatpakSources.js to check the cache index entries too.
  <!-- agent-state: {"schema":1,"id":"rm-19febf548e490c2c","state":"done","touch":["flatpak/node-sources.json","master-spec.md","package-lock.json","package.json","scripts/flatpakSources.js","scripts/flatpakSources.test.js"],"resources":["leoforma-dependency","release-pipeline"],"note":"Landed 44da90f: Leoforma 0.2.0 installed from its release asset (lockfile sha512 verified against an independent download), two Flatpak offline-cache entries replaced, flatpakSources.js checks all 653 cache index entries. Hosted on 44da90f: Agent policy 42365291749, Rules 42365291816, CI 42365291767, Release 42365291754 success; Release jobs flatpak, windows, macos, publish success. Local: guard test 13 passed (4 fail with a no-op guard), offline npm ci from a cache built only from the new entries installs 0.2.0 and an empty cache fails ENOTCACHED, unit tests 175 files / 3299 passed (run without .claude worktrees), tsc 0, eslint 0 errors, build ok, e2e 14 passed.","completed_at":"2026-11-07T10:56:55Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-19febf548e490c2c/ed9560c061ba"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-19febf548e490c2c
- ✅ **Require Legal-Check, Database-Review and Review trailers on commits that need them**: The legal check, the database skill and the second-model review exist only as skills. In scripts/check-rules.mjs add a commit rule: a commit touching README.md, website/, assets/, public/, docs, a dependency manifest or a lockfile needs a `Legal-Check:` trailer, a `.sql` file or migrations/ needs `Database-Review:`, and a commit touching src-tauri/src, AndroidManifest.xml, .github/workflows, hooks or CONSTITUTION.md needs `Review: <model>` that names a model other than the author or says `self-review`. Add tests and update hooks/README.md and the playbook.
  <!-- agent-state: {"schema":1,"id":"rm-e524f8ca8647ece6","state":"done","touch":["documentation/AGENTIC_PDLC.md","hooks/README.md","master-spec.md","scripts/check-rules.mjs","scripts/check-rules.test.js","scripts/commit-msg-check.mjs","skills/database-best-practices.md","skills/pdlc-playbook.md","skills/text-rights-and-legal-check.md"],"resources":["git-hooks"],"note":"Landed b1f79da: check-rules.mjs trailers requires Legal-Check, Database-Review and Review trailers by changed paths, wired into hooks/pre-push and the Rules workflow; Resolution column added to the gaps table in AGENTIC_PDLC.md. Hosted on b1f79da: Agent policy 42363182156, Rules 42363182161, CI 42363182170, Release 42363182180 all success. Local: 11 new tests, 6 of 41 fail with a no-op rule (red run), rule run on real commits 4f486ab and da0e208 flags the missing trailers, own push passes. Limit: the trailers prove the result was recorded, not that it is correct, and Review: self-review stays allowed.","completed_at":"2026-11-07T10:23:56Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-e524f8ca8647ece6/51251258d71e"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-e524f8ca8647ece6
- ✅ **Check mechanically that a finished item carries hosted CI evidence**: Evidence rules live only in prose. Add scripts/check_ledger_evidence.py and tests: every item newly under Implemented must have a note holding a hosted run id of 8 or more digits or the phrase `hosted CI unavailable`. Run it in agent-policy.yml on ROADMAP.md changes and in a weekly scheduled run so a violation turns a run red, and record the cooperative enforcement model in documentation/DECISIONS.md.
  <!-- agent-state: {"schema":1,"id":"rm-00b2aa05a9ec7a8a","state":"done","touch":[".github/workflows/agent-policy.yml","documentation/DECISIONS.md","master-spec.md","scripts/check_ledger_evidence.py","scripts/test_check_ledger_evidence.py","skills/verification-suite.md"],"resources":["ledger-policy"],"note":"Landed 562146e: scripts/check_ledger_evidence.py requires a hosted run id or 'hosted CI unavailable' in the finish note of newly finished items; wired into agent-policy.yml on push/PR plus a weekly ledger-audit job (since 2026-11-08); DECISIONS.md records the cooperative enforcement model. Hosted on 562146e: Agent policy 42362305140, Rules 42362305174, CI 42362305150, Release 42362305191 all success. Local: 12 new tests, 4 fail with a no-op check (red run), all 110 policy tests pass, check_master_spec OK. On the real roadmap the check flags 5 items finished on 2026-11-07 without run ids, hence the audit cutoff.","completed_at":"2026-11-07T10:13:30Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-00b2aa05a9ec7a8a/9ef6b2aa841b"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-00b2aa05a9ec7a8a
- ✅ **Show the PDLC stages as tables, list the agents, and make the rolling dev-build the single latest release**: The PDLC document should show each stage as a table and list the agents involved (moved out of the README). The GitHub Releases page marks a six-week-old v1.0.0 as Latest because the rolling dev-build is a pre-release: make dev-build the one normal Latest release, remove the outdated v1.0.0 release and tag, and document it.
  <!-- agent-state: {"schema":1,"id":"rm-381a00b3863c6486","state":"done","touch":[".github/workflows/release.yml","README.md","documentation/AGENTIC_PDLC.md","master-spec.md"],"resources":["release-pipeline"],"note":"Landed da0e208 (PDLC stage tables, agents section, README agents list removed, dev-build published as normal Latest release) and 8c57c47 (macOS DMG publish pattern). Hosted on da0e208: Release 42360753643, CI 42360753568, Rules 42360753592, Agent policy 42360753635 success. Hosted on 8c57c47: Agent policy 42361425749, Rules 42361425759, CI 42361425741, Release 42361425843 success. Observed: gh release list shows only dev-build, normal, Latest; its assets now include Leotheca_1.0.0_universal.dmg. v1.0.0 release and tag deleted with gh release delete --cleanup-tag after owner confirmation. Root cause of the missing DMG read from the downloaded macos-dmg artifact (dmg/ subfolder). Note: Obtainium now sees the rolling build; F-Droid recipe still names commit v1.0.0 and must name a fresh tag at submission.","completed_at":"2026-11-07T10:00:16Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-381a00b3863c6486/49f8b3be60b7"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-381a00b3863c6486
- ✅ **Gate the list_dir desktop command with the active workspace root**: `list_dir(path, workspace_root)` in src-tauri/src/commands.rs takes both the directory and its containment root from the frontend and never consults ActiveWorkspaceRoot, so a compromised webview can list any readable directory by passing the same value twice. Every sibling command (find_*, read_*, workspace_stats) gates `path` with check_unscoped_path_allowed.
  <!-- agent-state: {"schema":1,"id":"rm-fb2df75e971764d1","state":"done","touch":["master-spec.md","src-tauri/src/commands.rs"],"resources":["workspace-lifecycle"],"note":"Landed 4baa123: list_dir checks both path and workspace_root against ActiveWorkspaceRoot or the app config dir (check_list_dir_allowed), core logic kept as list_dir_core. Hosted on 4baa123: Agent policy 42359695016, Rules 42359694956, CI 42359695035, Release 42359694975 all success. Local: cargo test 122 passed, 3 of 4 new gate tests fail with a permissive gate (red run) and pass with the fix, clippy -D warnings and cargo fmt clean, master-spec KG-001 and command table updated. Limit: the Tauri command wrapper itself is not unit-tested (needs live State).","completed_at":"2026-11-07T09:39:52Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-fb2df75e971764d1/33476b0f65d2"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-fb2df75e971764d1

  <details>
  <summary>Evidence, fix and validation plan</summary>

  Found by the security-audit skill in guidance mode (source trace, severity low: names and mtimes only, hidden entries skipped). Fix: take the ActiveWorkspaceRoot state and app handle like find_markdown_files and call check_unscoped_path_allowed on `path` before listing, keeping the existing workspace_root containment check; update the frontend bridge only if its call shape changes. Regression test: a core-function test where the caller passes workspace_root equal to a directory outside the active root and must be rejected, failing before the fix. Touches src-tauri/src/commands.rs and master-spec.md.

  </details>
- ✅ **Pre-commit secret scan must not flag the ledger's own claim lines**: The built-in secret scan flags the `token` field in ROADMAP.md agent-state lines, so claim and renew commits and merge commits that bring in other agents' claims fail once hooks are installed. Exempt only the helper's agent-state metadata lines, keep scanning everything else in ROADMAP.md, and add tests for both directions.
  <!-- agent-state: {"schema":1,"id":"rm-52bc50865852dc8f","state":"done","touch":["hooks/README.md","master-spec.md","scripts/check-rules.mjs","scripts/check-rules.test.js"],"resources":["git-hooks"],"note":"Landed 4f486ab: lineSecretProblems removes only the ledger's 32-hex claim token from ROADMAP.md agent-state lines before the secret scan; real secrets there or elsewhere are still flagged. Hosted on 4f486ab: Rules 42358780220, Agent policy 42358780234, CI 42358780235, Release 42358780391 all success. Local: check-rules tests 30 passed, new test red without the fix and green with it, real pre-commit scan exit 0 on a staged claim line, prettier/eslint/check_master_spec clean.","completed_at":"2026-11-07T09:22:01Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-52bc50865852dc8f/9cc316f0c57b"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-52bc50865852dc8f
- ✅ **Serialise release publish of the dev-build release**: The publish job in .github/workflows/release.yml failed once with Not Found on update-a-release-asset when two runs overlapped. Add a concurrency group with cancel-in-progress false so publishes queue instead of racing.
  <!-- agent-state: {"schema":1,"id":"rm-c8ffcf5d6f415fd5","state":"done","touch":[".github/workflows/release.yml","master-spec.md"],"resources":["release-pipeline"],"note":"Landed 145fb1e: publish job concurrency group per release, cancel-in-progress false; master-spec updated. YAML parse, prettier, check_master_spec local; hosted Release run 42357877866 success incl. publish; Rules and Agent policy success; CI in progress. Race not reproduced.","completed_at":"2026-11-07T09:11:20Z","completed_by":"claude-code-pointers-20261107T081216Z-830cdb5e","branch":"agent/rm-c8ffcf5d6f415fd5/44bd8d02383a"} -->
  Agent: completed by claude-code-pointers-20261107T081216Z-830cdb5e | item: rm-c8ffcf5d6f415fd5

  <details>
  <summary>Scope and validation</summary>

  Touches .github/workflows/release.yml and the workflow table in master-spec.md with a change log line. Validation: YAML parse of the workflow, then read the hosted Release run for the landed SHA and confirm the publish job passes.

  </details>
- ✅ **Shared design system package**: Create a public design system repository with tokens and Preact components, derived from Leotheca's current look with a warm, calm editorial direction, and make the app import it as a pinned, reproducible dependency that still builds offline. Replaces hand-rolled theme tokens without behavior changes.
  <!-- agent-state: {"schema":1,"id":"rm-4cc29a2e6a26d6b3","state":"done","touch":[".agents/handoffs/rm-4cc29a2e6a26d6b3.md","spec/completed","spec/shared-design-system-package.md"],"resources":[],"note":"Fulfilled by the Leoforma extraction and adoption. The design system is the public repo LeonardSchwier/leoforma (MIT, tag v0.1.1 with built dist); the app consumes it as a pinned dependency (tarball URL, lockfile sha512, offline-reproducible Flatpak entries) under item rm-2f5b2690e4717485; packages/design-system is removed from this repo. Hosted on dc5b56f: CI, Release, Rules, Agent policy all success. Open leftovers tracked separately: Sheet, EmptyState, StatusIndicator and icon set still app-local; tag-archive integrity fragility.","completed_at":"2026-11-07T09:04:54Z","completed_by":"claude-code-pdlc-20261106T231246Z-fcf4c9d1","branch":"agent/rm-4cc29a2e6a26d6b3/4eec781fa82f"} -->
  Agent: completed by claude-code-pdlc-20261106T231246Z-fcf4c9d1 | item: rm-4cc29a2e6a26d6b3
- ✅ **Wire the app to Leoforma**: Make the app consume the public Leoforma package (`@leonardschwier/leoforma`, pinned exactly to v0.1.0 by the lockfile, offline-buildable) as the single source of design tokens and shared components. Replace the hand-rolled tokens in `src/styles/theme.css` and `src/ui/primitives.css` with Leoforma's without visible regressions, then delete `packages/design-system` from this repo and repair its references.
  <!-- agent-state: {"schema":1,"id":"rm-2f5b2690e4717485","state":"done","touch":[".github/workflows/ci.yml","documentation/AGENTIC_PDLC.md","eslint.config.js","master-spec.md","package-lock.json","package.json","packages/design-system","spec","src/styles","src/ui","tsconfig.json","vitest.config.ts"],"resources":["design-tokens","npm-dependencies"],"note":"Landed 0baea09, 555e1f3, 4fb5b0c, a1d22ab, dc5b56f; CI, Rules, Agent policy and Release (flatpak, windows) green on dc5b56f; spec archived at spec/completed/wire-the-app-to-leoforma.md","completed_at":"2026-11-07T08:59:21Z","completed_by":"claude-code-leoforma-20261107T081219Z-70375068","branch":"agent/rm-2f5b2690e4717485/233a9ddac72a"} -->
  Agent: completed by claude-code-leoforma-20261107T081219Z-70375068 | item: rm-2f5b2690e4717485
- ✅ **Verify and document the web clipper and the website**: Neither `extensions/web-clipper` nor `website/` has ever been run. The clipper uses the Firefox-only `browser` global, and the Pages site has never deployed (Pages is not enabled) and uses root-absolute asset paths. Test both for real, fix what breaks, narrow unverified claims, and document install and deploy steps.
  <!-- agent-state: {"schema":1,"id":"rm-b02ec2c20b433f2c","state":"done","touch":[".agents/handoffs/rm-clipsite.md",".github/workflows/gh-pages.yml","README.md","documentation/ARCHITECTURE.md","extensions/web-clipper","website"],"resources":["web-clipper","website"],"note":"Landed 385d9e0. Hosted on 385d9e0: CI 42355407172 success, Agent policy 42355407143 success, Rules 42355407138 success; Release 42355407233 failed only in windows and flatpak jobs at npm ci (git dependency leoforma prepare, another claim), publish success. Local: vitest extensions+website 18 passed, full npm test 3365 passed, tsc/eslint clean, prettier clean, Playwright Chromium clip and local site run, Firefox 156 temporary add-on install. Pages not enabled (owner command in website/README.md).","completed_at":"2026-11-07T08:42:35Z","completed_by":"claude-code-clipsite-20261107T081220Z-18c11a28","branch":"agent/rm-b02ec2c20b433f2c/d25278902747"} -->
  Agent: completed by claude-code-clipsite-20261107T081220Z-18c11a28 | item: rm-b02ec2c20b433f2c

  <details>
  <summary>Scope and evidence plan</summary>

  Load the extension in Playwright Chromium and run a real clip; run its unit tests; check it sends nothing anywhere. Serve `website/` locally under a sub-path, open both pages, check links and every claim against the app, and record rulings in `spec/verify-and-document-the-web-clipper-and-the-website.md`.

  </details>
- ✅ **Install and use the Cloudflare security audit skill**: Install the security-audit skill from the Cloudflare skill repository after reading its SKILL.md and license, then run guidance mode once on the Tauri commands and capabilities, the Capacitor plugin and AndroidManifest. Each confirmed finding becomes its own roadmap seed with a validation plan, and the clear ones are fixed under their own claim with regression tests.
  <!-- agent-state: {"schema":1,"id":"rm-102d06409c10e22f","state":"done","touch":[".agents/handoffs/security-audit-skill.md","skills/security-and-static-analysis.md"],"resources":["security-audit"],"note":"Landed 871b439: verified MIT upstream c1c8a8c installed user-level, one Tier 1 guidance run, four findings seeded, docs updated. Local: prettier and check-rules clean; hosted Rules and Agent policy success on 871b439; CI/Release queued (docs only). No full Tier 2 audit; see handoff.","completed_at":"2026-11-07T08:27:38Z","completed_by":"claude-code-pointers-20261107T081216Z-830cdb5e","branch":"agent/rm-102d06409c10e22f/4084a150af9a"} -->
  Agent: completed by claude-code-pointers-20261107T081216Z-830cdb5e | item: rm-102d06409c10e22f

  <details>
  <summary>Scope and validation</summary>

  Install per its README at user or project level and do not commit generated audit output. Record honestly what the local runner could not do and never claim a full audit. Covers todo 5b. Validation: the skill source and license verified before install, guidance run notes in a handoff, seeds validated by scripts/check_roadmap_format.py.

  </details>
- ✅ **Constitution and index pointers**: Add the master specification rule to CONSTITUTION.md with a link from skills/pdlc-playbook.md, add the constitution reference and README row for the security skill, and fix hooks/README.md, which still says the e2e suite is not on main.
  <!-- agent-state: {"schema":1,"id":"rm-fbcbd094e7cc8498","state":"done","touch":["CONSTITUTION.md","hooks/README.md","skills/README.md","skills/pdlc-playbook.md","skills/security-and-static-analysis.md"],"resources":["constitution"],"note":"Landed 6eb2dc7 (9a57542, c15b1e0): master-spec rule, playbook link, security skill pointers, hooks README fixed. prettier and check-rules clean locally; hosted Rules and Agent policy success on 6eb2dc7; CI and Release queued, docs only.","completed_at":"2026-11-07T08:21:21Z","completed_by":"claude-code-pointers-20261107T081216Z-830cdb5e","branch":"agent/rm-fbcbd094e7cc8498/29a68add6ee5"} -->
  Agent: completed by claude-code-pointers-20261107T081216Z-830cdb5e | item: rm-fbcbd094e7cc8498

  <details>
  <summary>Scope and validation</summary>

  Constitution edits stay tiny and weaken no rule. The rule says every implementation push updates master-spec.md, enforced by scripts/check_master_spec.py in CI, and points at skills/master-spec-maintenance.md. Also adds one-line pointers for skills/text-rights-and-legal-check.md and skills/database-best-practices.md. The tests/e2e suite and the required CI job e2e are on main. Validation: scripts/check_roadmap_format.py, prettier --check on changed files, ledger list, hosted Rules and Agent policy runs on the landed SHA. This completes the remaining scope of rm-e0a353c57cfd59e2.

  </details>
- ✅ **Playwright end-to-end suite in the CI pipeline**: A Python browser script exists under tests/ui but no CI job runs it, so nothing in the pipeline drives the real UI. Add a Playwright suite covering the core user journeys against the built frontend with a mocked native bridge, run it as a required CI job, and upload traces on failure.
  <!-- agent-state: {"schema":1,"id":"rm-57a389f7112eb947","state":"done","touch":[".agents/handoffs/2026-11-07-rm-57a389f7112eb947.md","spec/completed","spec/playwright-end-to-end-suite-in-the-ci-pipeline.md"],"resources":[],"note":"Suite landed 07f7a65 (tests/e2e, 14 journeys) with a required e2e job in ci.yml uploading traces on failure; policy fixes landed 4cc8d50. Hosted: CI run 42340859598 on 07f7a65 with job e2e success; on 4cc8d50 CI 42343989613, Release 42343989717, Agent policy 42343989581, Rules 42343989607 all success. Local: 14 passed, eslint 0 errors, tsc 0. Open: typing freeze after a pending edit (cause not found, insertText used in the autosave test); root test:e2e script so the pre-push gate runs the suite.","completed_at":"2026-11-07T08:08:49Z","completed_by":"claude-code-secgate-20261106T231758Z-76f8c3fc","branch":"agent/rm-57a389f7112eb947/b7c1b1b99f45"} -->
  Agent: completed by claude-code-secgate-20261106T231758Z-76f8c3fc | item: rm-57a389f7112eb947
- ✅ **Make the Playwright e2e landing pass Rules and the master-spec check**: The landed e2e suite and CI job failed two policy checks on their push: Prettier flags 11 of the new files, and master-spec.md was not updated for the changed ci.yml. Format the files, update the master spec's CI and test tables and change log, and keep the e2e specs out of the gaps table once green.
  <!-- agent-state: {"schema":1,"id":"rm-78cd5f6a094866cc","state":"done","touch":[".agents/handoffs/rm-78cd5f6a094866cc.md"],"resources":[],"note":"Landed 4cc8d50. Hosted runs on 4cc8d50: CI 42343989613 success, Release 42343989717 success, Agent policy 42343989581 success, Rules 42343989607 success. Local: e2e 14 passed, check_master_spec OK, prettier --check clean. Known permanent: Rules commits-and-lines on 07f7a65 (wip subject in a cherry-picked commit) cannot be fixed without rewriting history.","completed_at":"2026-11-07T08:08:44Z","completed_by":"claude-code-secgate-20261106T231758Z-76f8c3fc","branch":"agent/rm-78cd5f6a094866cc/60769cf40913"} -->
  Agent: completed by claude-code-secgate-20261106T231758Z-76f8c3fc | item: rm-78cd5f6a094866cc
- ✅ **Release pipeline green on main**: The Release workflow has failed on every recent main push while CI stayed green: the Flatpak job stops on a missing offline npm source and the macOS job fails or is cancelled, so the rolling dev-build is not reliably republished. Find the root causes, fix them, and add a guard against the Flatpak sources drifting from the lockfile again.
  <!-- agent-state: {"schema":1,"id":"rm-94b81967ce05739c","state":"done","touch":[".agents/handoffs/rm-94b81967ce05739c-pdlc.md"],"resources":[],"note":"Fix landed on main at 6d14e23 (Flatpak and macOS repair, Flatpak sources guard, explicit Buffer import). Release run 42314850142 on 6d14e23: macos, linux, flatpak, windows, android, version-guard and validation jobs all success; the publish job failed with 'Not Found - update-a-release-asset' (observed error; probable cause is concurrent runs publishing the same dev-build release, not verified). Release run 42315044185 on 1a672b8, which contains 6d14e23, concluded success. Guard tests: scripts/flatpakSources.test.js 7 passed. Open hardening: serialise the publish job (concurrency group) to prevent the 404 race.","completed_at":"2026-11-07T04:13:27Z","completed_by":"claude-code-secgate-20261106T231758Z-76f8c3fc","branch":"agent/rm-94b81967ce05739c/ab800887ba51"} -->
  Agent: completed by claude-code-secgate-20261106T231758Z-76f8c3fc | item: rm-94b81967ce05739c
- ✅ **Git hooks and enforced quality gates**: Rules that exist only as prose in the constitution and skills should be enforced by tooling. Add pre-commit formatting and lint checks, extend the pre-push gate with end-to-end tests, and add CI checks for rules a hook cannot be trusted to run, then shorten the prose to point at the enforcement.
  <!-- agent-state: {"schema":1,"id":"rm-beb6c8d16656ad41","state":"done","touch":[".agents/handoffs/rm-beb6c8d16656ad41.md","spec/completed","spec/git-hooks-and-enforced-quality-gates.md"],"resources":[],"note":"Landed 2f798cf, afa4a2a, b4a6a9e, 4a5ccb1. Hosted CI on 4a5ccb1: CI run 42313896683 success, Rules run 42313896679 success, Agent policy run 42313896798 success; its Release run 42313896810 failed in the release pipeline, tracked and fixed under the separate Release item, and Release is green on 1a672b8 (run 42315044185). Main at 1a672b8 also has CI 42315044064 and Rules 42315044043 success. Local evidence by the implementing session: hooks run for real (pre-commit rejected a staged token, em dash and conflict marker; commit-msg rejected a bad message; pre-push refused a simulated force push and a main deletion), vitest 3287 passed. Not verified: gitleaks run path (binary download refused in the sandbox), Gradle dependency intake, PreToolUse wiring for the guard (documented, not enabled), Playwright step in pre-push (no suite on main).","completed_at":"2026-11-07T04:13:21Z","completed_by":"claude-code-secgate-20261106T231758Z-76f8c3fc","branch":"agent/rm-beb6c8d16656ad41/03a1d197e648"} -->
  Agent: completed by claude-code-secgate-20261106T231758Z-76f8c3fc | item: rm-beb6c8d16656ad41
- ✅ **Quick Capture: optional note template applied on capture**: Market Solution #2 1.14 Mobile (Oct 5, 2026) lets Quick Capture apply an optional template to the captured note (its iOS 1.14.3 entry, Sept 29, 2026, first shipped templates when the capture target is a daily note or a selected note). Leotheca's Quick Capture always appends plain text to the inbox note (the capture-target picker above is already queued); an opt-in per-capture markdown template snippet (a plain text file in the user's own workspace, no network, switchable off) is pure plain-file functionality that completes the existing capture flows without a new convention. (Competitor scan, Market Solution #2 changelog 1.14 Mobile, 2026-10-05)
  <!-- agent-state: {"schema":1,"id":"rm-7ee9751035fa41ff","state":"done","touch":[".agents/handoffs/rm-7ee9751035fa41ff.md","spec/completed","spec/quick-capture-optional-note-template.md"],"resources":[],"note":"Landed a7eb21b (merge 6bf60fa) and 155617e. Hosted CI: CI run 42313292686 success and Agent policy run 42313292622 success on 155617e; its Rules and Release runs failed on an untriaged npm audit finding, a Prettier warning on master-spec.md and a release publish error, all outside this change and fixed by later commits. Main at 1a672b8, which contains 155617e: CI run 42315044064, Release run 42315044185, Rules run 42315044043 all success. Local checks by the implementing session: tsc 0, eslint 0 errors, npm test 174 files / 3264 passed, build ok; four new tests fail when captureCommit.ts is reverted. Not covered: persisted default-template setting, pending and Android-share captures.","completed_at":"2026-11-07T04:13:05Z","completed_by":"claude-code-secgate-20261106T231758Z-76f8c3fc","branch":"agent/rm-7ee9751035fa41ff/60b88b780073"} -->
  Agent: completed by claude-code-secgate-20261106T231758Z-76f8c3fc | item: rm-7ee9751035fa41ff
- ✅ **Import notes from a Market Solution #2 vault**: Market Solution #1 v3.7.13 (Aug 28, 2026) added support for importing notes from Market Solution #2. Since Leotheca already reads plain Markdown, importing a Market Solution #2 vault is plain-file, offline, and requires no new convention. (Competitor scan, Market Solution #1 changelog v3.7.13, 2026-08-28)
  <!-- agent-state: {"schema":1,"id":"rm-a41aae16d492653c","state":"done","touch":[".agents/handoffs/rm-a41aae16d492653c.md","spec/completed","spec/import-notes-from-a-market-solution-2-vault.md"],"resources":[],"note":"Landed 5b394ae, 341eb63, 1a672b8. Hosted CI on 1a672b8: CI run 42315044064 success, Release run 42315044185 success, Rules run 42315044043 success; Agent policy success on 341eb63. Local checks by the implementing session: tsc 0, eslint 0 errors, npm test 178 files / 3345 passed, build ok, cargo clippy -D warnings ok, cargo test 118 passed. Not verified: Android build of the non-desktop stub path, real-app GUI run.","completed_at":"2026-11-07T04:12:46Z","completed_by":"claude-code-secgate-20261106T231758Z-76f8c3fc","branch":"agent/rm-a41aae16d492653c/bb71e66f95ed"} -->
  Agent: completed by claude-code-secgate-20261106T231758Z-76f8c3fc | item: rm-a41aae16d492653c
- ✅ **Legal and text-rights check and database best-practice skills in the PDLC**: Every change that touches shipped text, assets or dependencies needs a check that fixes its own findings (rewrite, replace, remove or narrow) instead of reporting them to a person, and any schema work needs normal-form and key rules. Land both as skills, index them, and run the legal check in stage 6 of the playbook for every change.
  <!-- agent-state: {"schema":1,"id":"rm-04e8d2cdc8ec3fb9","state":"done","touch":["skills/README.md","skills/database-best-practices.md","skills/pdlc-playbook.md","skills/text-rights-and-legal-check.md"],"resources":["pdlc-docs"],"note":"Landed legal/text-rights and database skills, index rows, playbook stage 6 step 5, doc gaps row. Local evidence only: hygiene test 9/9, diff check clean. Hosted CI not inspected (queued).","completed_at":"2026-11-07T00:03:39Z","completed_by":"claude-code-secgate-20261106T231758Z-76f8c3fc","branch":"agent/rm-04e8d2cdc8ec3fb9/74684179cf57"} -->
  Agent: completed by claude-code-secgate-20261106T231758Z-76f8c3fc | item: rm-04e8d2cdc8ec3fb9
- ✅ **Agentic PDLC documentation**: Document how this repository is delivered by agents phase by phase, with the actual tools, settings, gates and known limits, each linked to the file or workflow that enforces it. Reference it visibly from README.md.
  <!-- agent-state: {"schema":1,"id":"rm-09283ac3c8f5a2c4","state":"done","touch":["README.md","documentation/AGENTIC_PDLC.md"],"resources":["pdlc-docs"],"note":"Landed 8550a03 and a follow-up fix; README callout plus documentation/AGENTIC_PDLC.md. Local evidence only: relative links verified, hygiene test 9/9, check_master_spec and check_roadmap_format OK with --root, git diff --check clean. Hosted CI not inspected (queued).","completed_at":"2026-11-06T23:57:18Z","completed_by":"claude-code-secgate-20261106T231758Z-76f8c3fc","branch":"agent/rm-09283ac3c8f5a2c4/e35f7dabb1b2"} -->
  Agent: completed by claude-code-secgate-20261106T231758Z-76f8c3fc | item: rm-09283ac3c8f5a2c4
- ✅ **Crash-hunting review: Android bridge and native plugins**: Bounded forward review of the Capacitor bridge, FolderAccessPlugin and widget providers on current main. Each proven defect lands with a regression test; the record names the scope covered and what was not examined.
  <!-- agent-state: {"schema":1,"id":"rm-6cd0765e3fd31f24","state":"done","touch":["android/app/src/main/java","android/app/src/test/java/com/leonardschwier"],"resources":["android-native-bridge"],"note":"Android crash review: pickFolder/exportHtml reject on no picker, share extras read defensively (styled text kept), onNewIntent null-safe, no share replay on restore. Landed faf7e12/cf18270, merge 683a61f. Branch CI cf18270: android, frontend, backend success; appimage-smoke pending. JVM red 3 fail then 10 pass. Not covered: content:// URI allow-list, widgets, stageSingleUri leaks, speech lifecycle, device runs.","completed_at":"2026-11-06T23:53:39Z","completed_by":"claude-code-crash-20261106T232342Z-e84af8a6","branch":"agent/rm-6cd0765e3fd31f24/d0ac38060224"} -->
  Agent: completed by claude-code-crash-20261106T232342Z-e84af8a6 | item: rm-6cd0765e3fd31f24
- ✅ **Crash-hunting review: filesystem bridge, persistence and capture paths**: Bounded forward review of the highest-risk user paths on current main. Each proven defect lands with a regression test that fails without the fix; the review record names the scope covered and what was not examined.
  <!-- agent-state: {"schema":1,"id":"rm-7da5133cbd5a7ec6","state":"done","touch":["src-tauri/src/commands.rs","src-tauri/src/workspace_mutations.rs"],"resources":["crash-review-fs-commands"],"note":"Landed e164691 on main: write_file_atomically's temp-file name (timestamp+PID only) could collide for two concurrent writes to the same target in the same millisecond on one process, silently swapping which call's content won and spuriously failing the loser's rename. Fixed with a per-process AtomicU64 sequence folded into the temp name; added 2 regression tests (temp_file_path_is_unique_even_with_the_same_timestamp_and_pid, concurrent_writes_to_the_same_target_never_lose_or_corrupt_content), both revert-confirmed 3/3 runs to fail without the fix and pass with it restored. Verified on the final merged tree: cargo fmt/clippy/test(118)/check all clean; tsc clean; vitest 178 files/3345 tests passed; vite build OK; npm run lint 0 errors; check-version passed; check-rules.mjs commits/lines/files/deps/format all pass against origin/main..HEAD; check_master_spec.py and check_roadmap_format.py both OK; agent_ledger and check_master_spec unit tests pass. Full narrative in .agents/handoffs/rm-7da5133cbd5a7ec6.md.","completed_at":"2026-11-06T23:50:53Z","completed_by":"claude-code-crashfs2-20261106T231917Z-ab120eca","branch":"agent/rm-7da5133cbd5a7ec6/5beaf8d0984c"} -->
  Agent: completed by claude-code-crashfs2-20261106T231917Z-ab120eca | item: rm-7da5133cbd5a7ec6
- ✅ **Crash-hunting review: frontend async lifecycle and large inputs**: Bounded forward review of editor, preview, search and tab lifecycle paths on current main. Each proven defect lands with a regression test that fails without the fix; the record names the scope covered and what was not examined.
  <!-- agent-state: {"schema":1,"id":"rm-cb06056f136952e7","state":"done","touch":["src/editor","src/markdown","src/workspace"],"resources":["crash-hunt-frontend-review"],"note":"Frontend crash review: fixed marked RangeError blanking the preview, 3 unhandled clipboard rejections, runSearch/expandFirstLevel rejections; each regression test red before fix. Landed 0e80cd1 (merge f1812eb). Local: tsc, lint, check-version, npm test 3245, build green; hosted CI queued at finish (run 42313044948), not claimed green. Not covered: marked/DOMPurify super-linear parse time, graph/canvas/pdf/settings/capture/App void sites, device runs.","completed_at":"2026-11-06T23:37:12Z","completed_by":"claude-code-crash-20261106T232342Z-e84af8a6","branch":"agent/rm-cb06056f136952e7/29872ca50e6e"} -->
  Agent: completed by claude-code-crash-20261106T232342Z-e84af8a6 | item: rm-cb06056f136952e7
- ✅ **Security review and static analysis in the PDLC test and review stage**: Add a tool-neutral skill that enforces the Cloudflare security-audit skill in two tiers (per-change guidance mode, periodic full audit) and lists the open-source static-analysis stack by design, with each tool marked wired or seeded. Link it from the verification suite's applicable-checks table.
  <!-- agent-state: {"schema":1,"id":"rm-f70f7be3a01e2dff","state":"done","touch":["skills/security-and-static-analysis.md","skills/verification-suite.md"],"resources":["verification-gates"],"note":"Skill skills/security-and-static-analysis.md and verification-suite row landed in 4bc5e25; docs-only, locally verified (tsc 0, eslint 0 errors, hygiene test, ledger tests); hosted CI not applicable to docs-only change. Tools not installed locally are seeded, not claimed.","completed_at":"2026-11-06T23:22:44Z","completed_by":"claude-code-secgate-20261106T231758Z-76f8c3fc","branch":"agent/rm-f70f7be3a01e2dff/654f01b389bc"} -->
  Agent: completed by claude-code-secgate-20261106T231758Z-76f8c3fc | item: rm-f70f7be3a01e2dff
- ✅ **Spec-first delivery playbook (PDLC) enforced by the constitution**: Every roadmap item now moves through one written flow: spec, grill-me rulings, design-system check, implementation, tests plus independent review plus e2e smoke, then the spec is archived with evidence. Add the playbook skill, make the constitution require it, and document that the author runs a small local model so every step must stay small-context.
  <!-- agent-state: {"schema":1,"id":"rm-93b4f2cba4489417","state":"done","touch":["CONSTITUTION.md","CONTRIBUTING.md","README.md","documentation/PROJECT_RULES.md","skills/README.md","skills/autonomous-roadmap-delivery.md","skills/pdlc-playbook.md","spec/README.md","spec/completed"],"resources":["pdlc-playbook"],"note":"Landed f0868c8: skills/pdlc-playbook.md, constitution Spec-first delivery and Author environment sections, index/handoff/README/spec pointers. Local: git diff --check, POLICY_TEST 22 OK, check_roadmap_format OK, tidyRepoHygiene 3 passed. Hosted CI not inspected.","completed_at":"2026-11-06T23:20:15Z","completed_by":"claude-code-pdlc-spec-20261106T231823Z-e3d9703a","branch":"agent/rm-93b4f2cba4489417/ad1fa6996e0e"} -->
  Agent: completed by claude-code-pdlc-spec-20261106T231823Z-e3d9703a | item: rm-93b4f2cba4489417

  <details>
  <summary>Scope and constraints</summary>

  Owner request (2026-11-07). Playwright e2e smoke is owned by the item "Playwright end-to-end suite in the CI pipeline" and security checks by skills/security-and-static-analysis.md; this item only references them as stage-6 gates. Also records opencode as a supported runner and the author's hardware.

  </details>
- ✅ **Repository tidy-up**: The tree tracks a 100 MB AppImage, a leftover control worktree, private session logs and machine-specific paths that break the project's own rules. Remove them from the tip, ignore them going forward, and repair every reference. History is not rewritten.
  <!-- agent-state: {"schema":1,"id":"rm-d46e23fec03cf180","state":"done","touch":[".gitignore","Leotheca-x86_64.AppImage","PROGRESS.md","agent-log","control-hermes-20261010T154327Z-4a73a8ee","docs","logs","mermaid.smoke.test.ts","packaging/homebrew/README.md","scripts/build-appimage.sh","scripts/ci-local.sh","src/tidyRepoHygiene.test.ts"],"resources":["repo-tidy"],"note":"landed d98f117; tsc, lint 0 errors, check-version, build, npm test 173 files 3237 tests pass; release.yml agent-log comment left to the release-pipeline claim","completed_at":"2026-11-06T18:57:35Z","completed_by":"claude-code-tidy-20261106T190000Z-7c3a91e2","branch":"agent/rm-d46e23fec03cf180/33305ca5b6cf"} -->
  Agent: completed by claude-code-tidy-20261106T190000Z-7c3a91e2 | item: rm-d46e23fec03cf180
- ✅ **Recent-notes widget metadata**: `size` and `mtime` fields are dropped during widget sync, blocking future relative-time display.
  <!-- agent-state: {"schema":1,"id":"rm-126935e4949ae25d","state":"done","touch":["android/app/src/main/java/com/leonardschwier/leotheca/LeothecaRecentNotesWidgetFactory.java","android/app/src/main/res/layout/leotheca_widget_recent_notes_item.xml","android/app/src/test","src/workspace/fileTreeStore.test.ts"],"resources":["recent-notes-widget-metadata"],"note":"Relative-time work already landed in d8c7ae7; verified TS-\u003ebridge-\u003eJava chain carries mtime/size. Fixed remainder (blank line for notes without mtime) in this change; behavioural formatRelativeTime tests added. Evidence: CI run 42273976840 android job (testDebugUnitTest, assembleDebug, emulator install) success on branch; landed 8dcc1c0.","completed_at":"2026-11-06T18:54:33Z","completed_by":"claude-code-android-20261106T190000Z-a4c05da4","branch":"agent/rm-126935e4949ae25d/bc8f88e80685"} -->
  Agent: completed by claude-code-android-20261106T190000Z-a4c05da4 | item: rm-126935e4949ae25d
- ✅ **Quick Capture: record and transcribe a voice note (local STT)**: Market Solution #2 1.15.0 Mobile (Oct 22, 2026) lets Quick Capture record a voice note and transcribe it while speaking (even from the Lock Screen), saving the result to the vault. Leotheca already has opt-in local speech-to-text (Settings → General, off by default); wiring the existing local STT pipeline into the Quick Capture flow so a capture can be spoken instead of typed is a plain-file, offline extension of two existing features with no new convention. (Competitor scan, Market Solution #2 changelog 1.15.0 Mobile, 2026-10-22)
  <!-- agent-state: {"schema":1,"id":"rm-f6a0135fc66d7dcd","state":"done","touch":["src/app/CaptureSheet.test.tsx","src/app/CaptureSheet.tsx","src/capture/captureVoice.test.ts","src/capture/captureVoice.ts"],"resources":["capture-sheet"],"note":"Landed c617c87 (feat 3ff6040). Speak control in CaptureSheet via private SpeechController, gated by speechToTextEnabled and engine availability. tsc clean, eslint 0 errors, 3233 tests pass, build ok; 13 new tests. Not verified on device/real engine; Android on-device item stays separate. CHANGELOG entry deferred (CHANGELOG.md held by another claim).","completed_at":"2026-11-06T18:53:28Z","completed_by":"claude-code-capture-20261106T184720Z-b3aab89b","branch":"agent/rm-f6a0135fc66d7dcd/f6c05fe3201a"} -->
  Agent: completed by claude-code-capture-20261106T184720Z-b3aab89b | item: rm-f6a0135fc66d7dcd
- ✅ **Search and link suggestions ignore diacritics (café matches cafe)**: Market Solution #2 1.15.0 Desktop (Oct 22, 2026) made its suggestions and quick switcher match diacritic-insensitively, and it exposed the same behavior to plugin search APIs. Leotheca's recent fuzzy matcher (queued Oct 19 scan, shipped 2026-10-19) is a plain substring/subsequence match that distinguishes accented forms; folding accents in that one standard matcher is a small offline improvement to existing features with no new convention. (Competitor scan, Market Solution #2 changelog 1.15.0 Desktop, 2026-10-22)
  <!-- agent-state: {"schema":1,"id":"rm-2d2ccbe5746bfaf4","state":"done","touch":["src/fuzzyMatch.test.ts","src/fuzzyMatch.ts"],"resources":["fuzzy-match"],"note":"Completed: fuzzyScore folds diacritics via NFD strip (0cecc11). 3124/3124 tests pass.","completed_at":"2026-10-28T12:12:30Z","completed_by":"20261028T120633Z-c5f6753221431f5a","branch":"agent/rm-2d2ccbe5746bfaf4/d07fb29f4fb2"} -->
  Agent: completed by 20261028T120633Z-c5f6753221431f5a | item: rm-2d2ccbe5746bfaf4
- ✅ **Quick Capture target picker**: Capture now supports targeting inbox (append), daily note, or a specific markdown file. Unified `<select>` picker replaces the three-radio "Destination Mode" fieldset; "Specific note…" reveals a note sub-picker populated from workspace files. Submit handler routes through `resolveCaptureTargetPath()` + `captureDestinations.ts`. 11 new tests, 3118/3118 pass. Commit caf18dd.
  <!-- agent-state: {"schema":1,"id":"rm-dd5994dcac66ebf8","state":"done","touch":["ROADMAP.md","src/app/CaptureSheet.test.tsx","src/app/CaptureSheet.tsx","src/capture/captureDestinations.test.ts","src/capture/captureDestinations.ts"],"resources":["capture-target-picker"],"note":"Completed: target picker in CaptureSheet.tsx, 11 new tests, all gates pass. See commit caf18dd on main.","completed_at":"2026-10-21T15:19:03Z","completed_by":"hermes-20261021T150552Z-d6042f54","branch":"agent/rm-dd5994dcac66ebf8/4b542c7232a7"} -->
  Agent: completed by hermes-20261021T150552Z-d6042f54 | item: rm-dd5994dcac66ebf8
- ✅ **GroupOrderMenu reordering destroys table columns / card fields**: Completed 2026-10-20 by hermes-20261020T130000Z-crashhunt. `viewForMode` in `CollectionResults.tsx` rebuilt the view object from scratch, silently dropping `columns` (table) and `fields` (card) when `GroupOrderMenu.move()` or `.hide()` fired. The first group reorder in a table or card view destroyed the user's column/field layout and persisted it to `collections.json`. Fix: `viewForMode` now accepts an optional `existing` view and carries over `columns`/`fields` when present; `GroupOrderMenu` passes the collection's current view. `viewForMode` exported for testability. 8 new tests in `src/collections/viewForMode.test.ts`. tsc clean, vitest 3109/3109 pass, vite build clean.
  <!-- agent-state: {"schema":1,"id":"rm-929af569e2d85cb9","state":"done","touch":["src/collections/CollectionResults.tsx","src/collections/viewForMode.test.ts"],"resources":["group-order-view-preservation"],"note":"viewForMode now preserves table columns and card fields via optional existing-view parameter. GroupOrderMenu passes collection.view. 8 new regression tests.","branch":"agent/rm-929af569e2d85cb9/crashhunt","completed_by":"hermes-20261020T130000Z-crashhunt","completed_at":"2026-10-20T13:11:00Z"} -->
  Agent: completed by hermes-20261020T130000Z-crashhunt | item: rm-929af569e2d85cb9
- ✅ **Quick switcher/link suggestions: fuzzy word-start matching**: Completed 2026-10-19 by hermes-20261019T090343Z-6b8a63. Subsequence matcher (`src/fuzzyMatch.ts`) with word-start/consecutive-run bonuses, wired into wikilink completions, command palette, and workspace switcher. 15 new tests, tsc+vitest+build all pass.
  <!-- agent-state: {"schema":1,"id":"rm-8738c69adbb82548","state":"done","touch":["src/app/CommandPalette.tsx","src/editor/MarkdownEditor.tsx","src/fuzzyMatch.test.ts","src/fuzzyMatch.ts","src/settings/workspaceProfiles.ts"],"resources":["fuzzy-match"],"note":"Fuzzy subsequence matcher (src/fuzzyMatch.ts) wired into wikilink completions, command palette, and workspace switcher. 15 new tests. tsc+vitest+build all pass.","completed_at":"2026-10-19T07:23:31Z","completed_by":"hermes-20261019T090343Z-6b8a63","branch":"agent/rm-8738c69adbb82548/4d2f03a90a1a"} -->
  Agent: completed by hermes-20261019T090343Z-6b8a63 | item: rm-8738c69adbb82548
  <details>
  <summary>Context & rationale</summary>
  Leotheca's note switcher and link suggestions use plain substring matching (no fuzzy matcher in the codebase yet); adopting a standard offline fuzzy-matching algorithm for those paths is a pure local improvement of existing features — no network, plain files, togglable. (Competitor scan, Market Solution #2 changelog 1.14 Desktop, 2026-10-05)
  </details>
- ✅ **`exportNoteHtml` fetches local image files without a path allowlist**: Audit finding S-5. `inlineLocalImages` calls `fetchImpl(src)` on every non-`data:` `<img src>` from user-authored markdown. For `asset://` URLs, the asset protocol's scope is the only control; for `file://` or other schemes, the CSP `img-src` list is the only defense. Add an explicit prefix allowlist so only `asset://`, `data:`, and relative paths are fetched.
  <!-- agent-state: {"schema":1,"id":"rm-81d8ad863ac6b70c","state":"done","touch":["src/export/exportNoteHtml.test.ts","src/export/exportNoteHtml.ts"],"resources":["export-image-allowlist"],"note":"Added scheme allowlist to inlineLocalImages: only asset:// and relative paths are fetched. file://, http://, https://, javascript:, vbscript:, and all other URI schemes are now rejected. 4 new regression tests covering file://, http(s)://, javascript:/vbscript:, and positive (relative + asset://) cases. All 23 tests pass; tsc clean; vitest 3052/3052 pass; vite build clean. Landed on branch agent/rm-81d8ad863ac6b70c/16bd49394540.","completed_at":"2026-10-18T07:19:58Z","completed_by":"hermes-20261018T070706Z-505310b0","branch":"agent/rm-81d8ad863ac6b70c/16bd49394540"} -->
  Agent: completed by hermes-20261018T070706Z-505310b0 | item: rm-81d8ad863ac6b70c

*Action:* S-1 is resolved (see above: `scope: []` is already deny-by-default with runtime-only grants). For S-5 itself, validate that `src` starts with an allowed prefix (`asset://`, `data:`, or relative) before calling `fetchImpl`.
- ✅ **Deep-link `open-note` path is trusted after frontend validation**: Audit finding S-4. The `open-note` deep-link passes `command.path` to `handleOpenFile`; the frontend `isPathWithinWorkspace` check is a UX convenience, while the Rust-side `check_unscoped_path_allowed` in the Tauri commands is the authoritative containment gate. Add a comment in `automationCommands.ts` making that layering explicit so future maintainers do not treat the JS check as the security boundary.
  <!-- agent-state: {"schema":1,"id":"rm-d7c4926987c506d2","state":"done","touch":["src/app/automationCommands.ts"],"resources":["automation-command-security-layering"],"note":"Implemented per audit S-4: added a security-layering comment in src/app/automationCommands.ts (open-note branch) naming handleOpenFile (App.tsx) and check_unscoped_path_allowed (src-tauri/src/commands.rs) as the authoritative containment gate, and marking the JS isPathWithinWorkspace check as a UX convenience rather than the security boundary. Landed SHA 47be3af4a6897c243b0e3b2d5fe25749e9a5aba1 on main. Verification on the integrated tree: tsc --noEmit clean, eslint clean, checkVersion clean, vitest src/app/automationCommands.test.ts 22/22 pass, vitest full (prior tree) 161 files / 3044 tests pass, npm run build successful (chunk-size warning pre-existing and unrelated). Locally verified per verification-suite 'All applicable local checks pass' row.","completed_at":"2026-10-17T09:49:22Z","completed_by":"opencode-20261017T092101Z-ea44c677","branch":"agent/rm-d7c4926987c506d2/cc6b4330702f"} -->
  Agent: completed by opencode-20261017T092101Z-ea44c677 | item: rm-d7c4926987c506d2

*Action:* No code change required. Add a comment in `automationCommands.ts` clarifying that the Rust-side `check_unscoped_path_allowed` is the authoritative containment gate, and the frontend `isPathWithinWorkspace` is a UX convenience, not a security boundary.
- ✅ **macOS Quick Look preview**: ⌥-click a `.md` file in Finder to preview it. Status: done.
  <!-- agent-state: {"schema":1,"id":"rm-d18513b6a2034e1e","state":"done","touch":["ROADMAP.md","packaging/macos/quicklook/LeothecaMarkdownQLPreviewGenerator.m","scripts/test_ql_converter.py"],"resources":["macos-quicklook-qlgenerator"],"note":"Fixed nil-markdown crash in QLPreviewGenerator (non-UTF-8 files now show a notice instead of crashing). Added 34 unit tests (scripts/test_ql_converter.py) validating the markdown-to-HTML converter logic as a cross-language spec. tsc, vitest (3044 tests), and vite build all pass.","completed_at":"2026-10-16T11:15:25Z","completed_by":"hermes-20261016T110629Z-dc99019d","branch":"agent/rm-d18513b6a2034e1e/c35c75d6e53b"} -->
  Agent: completed by hermes-20261016T110629Z-dc99019d | item: rm-d18513b6a2034e1e
- ✅ **`syncRecentNotesWidget` desktop no-op**: Already covered by the performance item above.
  <!-- agent-state: {"schema":1,"id":"rm-9123b0b3110ba29c","state":"done","touch":["ROADMAP.md","src/workspace/fileTreeStore.test.ts"],"resources":["recent-notes-sync-desktoptop"],"note":"Ledger desync: desktop no-op behavior (isAndroid() guard returning Promise.resolve()) was already implemented in the 'Recent-notes widget performance' item (579d804). Added focused regression test 'desktop no-op: resolves immediately without scheduling any timer' that advances fake timers past the 300ms debounce window and asserts no walk/bridge call. All 3044 tests green, tsc clean, vite build OK.","completed_at":"2026-10-16T07:26:37Z","completed_by":"hermes-20261016T070000Z-synccnoop","branch":"agent/rm-9123b0b3110ba29c/372fa5c1e790"} -->
  Agent: completed by hermes-20261016T070000Z-synccnoop | item: rm-9123b0b3110ba29c
- ✅ **Settings export**: No way to export the current settings bundle. Status: open.
  <!-- agent-state: {"schema":1,"id":"rm-261fc73e9f7e4540","state":"done","touch":["ROADMAP.md","src/settings/SettingsPanel.tsx","src/settings/SettingsPanelCurrentTests.tsx"],"resources":["settings-export"],"note":"test: export-settings payload shape + unknown fallback; 2921 tests green; tsc clean; vite build OK","completed_at":"2026-10-15T07:28:32Z","completed_by":"hermes-20261015T070818Z-28fd4a6a","branch":"agent/rm-261fc73e9f7e4540/e8d96222c5fa"} -->
  Agent: completed by hermes-20261015T070818Z-28fd4a6a | item: rm-261fc73e9f7e4540
- ✅ **Collapsible groups in collection list/table/card views**: Market Solution #2 1.14 Desktop (Oct 5, 2026) made the group sections of its Bases list, table, and card views collapsible. Leotheca's Smart Collections board view already groups notes by an indexed frontmatter property (see ARCHITECTURE.md); extending the same grouping to collapsible sections in the other collection views is a plain-file, offline extension of an existing feature with no new convention. (Competitor scan, Market Solution #2 changelog 1.14 Desktop, 2026-10-05)
  <!-- agent-state: {"schema":1,"id":"rm-b4368a36d7c31e5e","state":"done","touch":["src/collections/CollectionResults.tsx","src/collections/collectionCollapsible.test.tsx","src/collections/collectionDecode.test.ts","src/collections/collectionDecode.ts","src/collections/collectionPhase2.test.tsx","src/collections/collectionTypes.ts","src/collections/collections.css"],"resources":["collection-grouping"],"note":"Implemented collapsible group sections in list/table/card collection views when groupBy is set, sharing the groupResults contract (renamed from groupKanbanColumns) with the existing board view. Added GroupSection with accessible per-group collapse toggle, group-by selector now shown for all modes with Ungrouped option, groupBy preserved across non-board mode switches, decodeCollectionView reads groupBy for list/table/card. TDD: new collectionCollapsible.test.tsx (10 tests covering all three views, collapse/expand, backward-compat flat list, persistence across modes). Landed c1e34b9. Evidence: tsc --noEmit clean; eslint . clean; check-version pass; vitest 3035/3035 (160 files); vite build OK; pre-push CI 8 passed/0 failed (4 native builds skipped - unrelated frontend-only change).","completed_at":"2026-10-14T15:09:36Z","completed_by":"opencode-20261014T150154Z-ea47f993","branch":"agent/rm-b4368a36d7c31e5e/4dc1b0007b27"} -->
  Agent: completed by opencode-20261014T150154Z-ea47f993 | item: rm-b4368a36d7c31e5e
- ✅ **Recent-notes widget labels**: Bare basenames collide for same-named notes in different folders; deep-links open the wrong note.
  <!-- agent-state: {"schema":1,"id":"rm-64b66b68ecc3ab77","state":"done","touch":["src/capacitor/widgets/fileTreeStore.test.ts","src/capacitor/widgets/fileTreeStore.ts"],"resources":["widget-labels"],"note":"Code and tests for widget label disambiguation were already in place. Five dedicated tests verify the behavior. Ledger desync - code landed but ROADMAP icon was missing. Icon added in dd81053, item claimed and verified. tsc clean, 6050 tests green, vite build OK.","completed_at":"2026-10-14T07:35:07Z","completed_by":"hermes-20261014T072707Z-119c13d7","branch":"agent/rm-64b66b68ecc3ab77/cf310385d7b7"} -->
  Agent: completed by hermes-20261014T072707Z-119c13d7 | item: rm-64b66b68ecc3ab77
- ✅ **Highlight color picker re-render**: Menu sub-tree rebuilds on every open/close toggle.
  <!-- agent-state: {"schema":1,"id":"rm-2f358fc7b7479397","state":"done","touch":["src/app/HighlightColorPicker.test.tsx","src/app/HighlightColorPicker.tsx"],"resources":["highlight-picker-render"],"note":"Fixed highlight-picker stale-closure: cached per-color handlers now route via onColorSelectRef.current (current insert/onClose) instead of the first-render closure. TDD regression test added (RED-\u003eGREEN). tsc clean, vitest 3025/3025, vite build OK. Commit 689b26a. CI 13/14 pass.","completed_at":"2026-10-13T15:24:04Z","completed_by":"hermes-20261013T151000Z-hlpicker","branch":"agent/rm-2f358fc7b7479397/373bc7a9a007"} -->
  Agent: completed by hermes-20261013T151000Z-hlpicker | item: rm-2f358fc7b7479397
- ✅ **Highlight color picker**: No "Plain" option to remove a previously typed color emoji from an `==highlight==`.
  <!-- agent-state: {"schema":1,"id":"rm-fcd2a44c75a885de","state":"done","touch":["src/app/HighlightColorPicker.test.tsx","src/app/HighlightColorPicker.tsx"],"resources":["highlight-color-contract"],"note":"Plain option (F01) and stable-handler memoization (F05) were already implemented in commit 0edcc2d (Oct 7, 2026). All 8 tests in HighlightColorPicker.test.tsx pass, including the referential-stability regression test at line 73. Code verified on main: src/app/HighlightColorPicker.tsx lines 50-54 (onPlainSelect), lines 65-75 (colorHandlers ref), lines 91-95 (Plain swatch render). Ledger was stale — item had been claimed in Oct 9 but code landed in Oct 7 commit.","completed_at":"2026-10-12T07:43:48Z","completed_by":"hermes-20261012T112900Z-finish-plain","branch":"agent/rm-fcd2a44c75a885de/5e5978fd890b"} -->
  Agent: completed by hermes-20261012T112900Z-finish-plain | item: rm-fcd2a44c75a885de
- ✅ **Duplicate `MAX_WALK_DEPTH` constant**: Present in Java and Rust; TS copy already removed. Cross-language contract test `maxWalkDepthIsConsistentAcrossRustAndJava` added to `WidgetResourcesUnitTest.java` pins both to 40 and fails the build if they diverge.
  <!-- agent-state: {"schema":1,"id":"rm-697b797ae03af96b","state":"done","touch":["ROADMAP.md","android/app/src/test/java/com/getcapacitor/myapp/WidgetResourcesUnitTest.java","src-tauri/src/commands.rs"],"resources":["max-walk-depth-contract"],"note":"Code already landed on main (commits e1dbf11, cbebe07) with CI green (run 37746072890). Cross-language contract test maxWalkDepthIsConsistentAcrossRustAndJava pins MAX_WALK_DEPTH=40 in both Java and Rust. TS copy was removed in a prior commit. Ledger icon/state mismatch was fixed in commit 853a23d.","completed_at":"2026-10-08T11:04:43Z","completed_by":"opencode-20261008T110211Z-d2bf85bb","branch":"agent/rm-697b797ae03af96b/b498740575f0"} -->
  Agent: completed by opencode-20261008T110211Z-d2bf85bb | item: rm-697b797ae03af96b


Leotheca 1.0.0 shipped a complete local-first note-taking experience across desktop (macOS, Windows, Linux) and Android. Highlights:
- ✅ **Collections: filters menu (add/remove/reorder filter rows, split "All views" vs "This view")**: Done 2026-10-29 (hermes-20261029T120416Z-c3570435, rm-7a789af6fd5d8cf6). Pure logic in `src/collections/filterRows.ts` (add/remove/reorder/scope-move of filter clauses, 22 tests), `FilterRowsMenu.tsx` UI panel with up/down reorder, scope toggle, add/remove controls, and clause summaries. Added optional `filters` array to `CollectionViewV1` in `collectionTypes.ts`. Integrated into `CollectionBuilder.tsx` via new `initialView`/`onViewChange` props. All 3176 tests pass, tsc clean, vite build succeeds.
  <!-- agent-state: {"schema":1,"id":"rm-7a789af6fd5d8cf6","state":"done","touch":["src/collections/CollectionBuilder.tsx","src/collections/FilterRowsMenu.tsx","src/collections/collectionTypes.ts","src/collections/collections.css","src/collections/filterRows.test.ts","src/collections/filterRows.ts"],"resources":["collections","filter-rows"],"branch":"agent/rm-7a789af6fd5d8cf6/11a03971663b","completed_by":"hermes-20261029T120416Z-c3570435","completed_at":"2026-10-29T12:21:00Z","note":"implemented+tested+pushed b3e1296"} -->
  Agent: hermes-20261029T120416Z-c3570435 | item: rm-7a789af6fd5d8cf6 | done: 2026-10-29T12:21:00Z
- ✅ **CLI/deep-link: append or prepend content under a specific heading**: Done 2026-10-28 (hermes-20261028T160951Z-6d781376, rm-6971c43573469510). New `leotheca://insert-heading?path=...&heading=...&content=...&position=prepend|append&exactLevel=N` deep-link command. Pure logic in `src/headingInsert.ts` (12 tests), URL parser in `src/app/automationCommands.ts` (13 tests), commit layer in `src/capture/headingInsertCommit.ts` (5 tests). All 30 gates pass.
  <!-- agent-state: {"schema":1,"id":"rm-6971c43573469510","state":"done","touch":["src/app/automationCommands.test.ts","src/app/automationCommands.ts","src/capture/headingInsertCommit.test.ts","src/capture/headingInsertCommit.ts","src/headingInsert.test.ts","src/headingInsert.ts"],"resources":["automation-command","heading-scoped-insert"],"branch":"agent/rm-6971c43573469510/1307c2adf09e","completed_by":"hermes-20261028T160951Z-6d781376","completed_at":"2026-10-28T17:20:00Z","note":"implemented+tested+pushed"} -->
  Agent: hermes-20261028T160951Z-6d781376 | item: rm-6971c43573469510 | done: 2026-10-28T17:20:00Z
- ✅ **Editor font size: increase/decrease commands (persisted in device-local storage)**: Added "A−" / "A+" buttons to the editor toolbar (visible when a text note is open). Each step is ±1px, clamped to 12–24px range, persisted via the existing local settings store (`updateWorkspaceSettings`). Command palette "Increase font size" / "Decrease font size" and settings-panel number input were already present (commit `fc49fe9`). New 3 tests in `App.test.tsx` cover increase/decrease, min clamp, and max clamp. (2026-10-19)
  <details>
  <summary>Why / source</summary>
  Market Solution #2 1.14.3 Desktop added "Increase font size" and "Decrease font size" editor commands and deliberately moved the base font size out of sync into device-local storage. The same shape fits Leotheca's plain-file, local-only settings store and extends the existing editor UI without a new convention.
  </details>
- ✅ **Bases/collections: toolbar "Group by" menu with manual group management**: Done 2026-10-19. `groupOrder?: string[]` added to all view types; `groupResults()` accepts an optional manual order — pinned columns in user order, remaining alphabetical, Unassigned always last. `GroupOrderMenu` component provides up/down/hide per column, persisted via `onViewChange`. Decoder validates entries (non-string/empty dropped, non-array rejected, no corruption flag). 12 new tests (9 groupOrder unit + 3 decode integration). (rm-2429ee0474b3246f)
  <!-- agent-state: {"schema":1,"id":"rm-2429ee0474b3246f","state":"done","touch":["ROADMAP.md","src/collections"],"resources":["collection-group-by-menu"],"branch":"agent/rm-2429ee0474b3246f/23ede27a304c","completed_by":"hermes-20261019T100000Z-grpby1","completed_at":"2026-10-19T17:20:00Z"} -->
  <details>
  <summary>Why / source</summary>
  Market Solution #2 1.14.3 Desktop added a Group menu to its Bases toolbar for choosing the property to group by, plus manual reorder, hide, and add of groups in any view type. The collapsible-groups item (queued from the same scan) covers section collapsing; this covers the grouping controls.
  </details>
- ✅ **Search: relevance sort option**: Market Solution #2 1.15.1 Desktop (Nov 3, 2026) added a "Relevance" sort that ranks notes by best match for the query instead of filename. Leotheca's full-text search already has a ranked scorer; exposing a user-selectable relevance sort (alongside the existing name/date sorts) is an offline extension of the existing search with no new convention. (Competitor scan, Market Solution #2 changelog 1.15.1 Desktop, 2026-11-03)
  - ✅ Completed 2026-11-06 — commit a614245. `scoreSearchResult()` and `queryNeedsContentForScoring()` in searchQuery.ts; `toggleSearchSortMode()` in fileTreeStore.ts; Sidebar toggle button (≣/A/⏱); `searchSortMode` in workspaceSettings.ts (default "relevance"). Tests: 17 new (searchQuery 7, fileTreeStore 5, Sidebar 2, workspaceSettings 3). tsc clean; vitest 3221/3221 (171 files); vite build OK.
- ✅ **Android home-screen "View note" widget (shows note content)**: Market Solution #2 1.15.1 Mobile (Nov 3, 2026) added a "View note" home-screen widget that displays the contents of a chosen note (replacing its "Open note" widget). Leotheca already ships home-screen widgets (New note, Favorites, Recent notes, Quick Capture); adding a content-display widget that reads one plain markdown file locally is a plain-file, offline extension of the existing widget family with no proprietary convention. (Competitor scan, Market Solution #2 changelog 1.15.1 Mobile, 2026-11-03)
  - ✅ Completed 2026-11-06 — commit c137d45. New sixth widget in the family that DISPLAYS one chosen note's title + markdown-stripped content preview on the home screen. `LeothecaViewNoteWidgetProvider.java` (renders stored `{title, path}`, capped dependency-free `stripMarkdownForWidget` preview, deep-links a tap to `leotheca://select-widget-note`, degrades to a "tap to choose a note" prompt when nothing chosen/unreadable); `FolderAccessPlugin.setViewNote` (stores the note + nudges all placed instances, same division of labour as the favorites/recent widgets); `capacitorBridgeImpl.setViewNoteWidget` (best-effort TS wrapper); new `leotheca_widget_view_note` layout + `leotheca_widget_view_note_info` (110×90 content widget); receiver registered in AndroidManifest. Tests (TDD, written first): 5 new resource-contract tests in WidgetResourcesUnitTest. Gates: Android `:app:testDebugUnitTest` green, `npx tsc --noEmit` clean, `npx vitest run` 3221/3221 (171 files), `npx vite build` OK.
- ✅ **Recent-notes widget performance**: Done 2026-10-11 (`579d804`).
  Fixed two bugs in `syncRecentNotesWidget` (fileTreeStore.ts):
  1. **Burst-coalescing bug**: `pendingRecentNotesSync` held a single `resolve` ref; when
     multiple callers scheduled the sync within the 300 ms debounce window, all but the
     last caller's promise never resolved. Changed to a `resolvers` array so every caller
     is called in the `finally` block.
  2. **Timer-clearing bug**: when a second call adopted a pending sync, it cleared the
     timer without rescheduling it, so the sync never fired. Removed the timer-clearing
     from the adopt path.
  Bumped `RECENT_NOTES_WIDGET_MAX` from 5 to 10 in both TS (`fileTreeStore.ts`) and
  Java (`FolderAccessPlugin.java`) to match the native widget's display capacity.
  Un-skipped 3 tests that cover the burst-coalescing path (burst coalescing,
  bridge-failure resolution, two-calls-both-resolve) and added `mockClear()` calls
  to isolate per-test call counts.
  - **Verified:** 3024 tests (159 files) all green · tsc --noEmit clean · vite build OK ·
    full local CI/CD pipeline passed (13/14 checks, 1 skipped Flatpak build).
- ✅ **Platform detection caching**: `isIOS`/`isMobile` re-evaluate the user agent on every call while `isAndroid` is cached.
  - **Fixed by:** `e7930f6` (fix(platform): cache isIOS/isMobile like isAndroid already does) — module-level `let _ios` / `let _mobile` caches with lazy-init pattern, identical to the pre-existing `isAndroid` pattern.
  - **Verified:** 13 tests in `src/lib/platform.test.ts` (11 value-correctness + 2 caching-invariant) — all green. Caching tests spy on `Capacitor.isNativePlatform` and assert 0 calls after warm-up.
  - **Ledger note:** This item was stuck open as a ledger desync — the code landed in `e7930f6` but the ROADMAP icon was missing (bare `- **title**` instead of `- ⬜ **title**`), making it invisible to `agent_ledger.py`'s ITEM regex. Icon added in `259ca9d`.
- ✅ **Android file reads**: `FolderAccessPlugin` read methods buffer whole files with no size cap; risk of `OutOfMemoryError` on large attachments. [Fixed: `MAX_READ_FILE_BYTES` (8 MiB) enforced in `readBoundedBytes` since e988fe7 (2026-10-07); cross-language contract test added 2026-10-15 to pin Java `MAX_READ_FILE_BYTES` ↔ TS `SEARCH_BATCH_MAX_BYTES` consistency]
- ✅ **Set the app as the default handler for `.md` files (OS "Open with")**: Done 2026-11-01 (rm-ae21e6dcf59b26cf).
  <!-- agent-state: {"schema":1,"id":"rm-ae21e6dcf59b26cf","state":"done","touch":["ROADMAP.md","src-tauri/src/default_handler.rs","src-tauri/src/lib.rs","src/settings/SettingsPanel.tsx","src/settings/defaultHandler.test.ts","src/settings/defaultHandler.ts"],"resources":["markdown-default-handler-contract"],"completed_by":"hermes-20261101T170338Z-c98cda","completed_at":"2026-11-01T17:20:00Z","branch":"agent/rm-ae21e6dcf59b26cf/6747ff08a54f"} -->
  Leotheca already *registers* as a `.md` editor (`tauri.conf.json` bundle.fileAssociations, role "Editor") and reads individual notes (the 'Open file from outside the vault' command, F04). The missing piece — letting the user actually **set Leotheca as the default / show it in "Open with"** per platform — is now complete and unit-tested offline.
  - **What shipped:** a pure, platform-parameterized "how to make Leotheca the default `.md` app" contract with a Settings panel section that renders the per-OS steps (Windows / macOS / Linux / iOS / Android / Other), marks desktop platforms `isSettable` and mobile `false`, and keeps a single-source-of-truth invariant `openWithTarget === steps[0].target`.
  - **Rust (source of truth):** `src-tauri/src/default_handler.rs` — `detect_platform`, `default_handler_for_platform`, `markdown_association()` + two Tauri commands (`detect_platform`, `default_handler_for_platform`), declared in `lib.rs`. 7 tests in `default_handler::tests` (all platforms total, association matches `tauri.conf.json`, `is_settable` split, step invariants, command-surface↔pure-function parity).
  - **Frontend:** `src/settings/defaultHandler.ts` (mirror contract + `detectPlatform` + `currentDefaultHandlerContract`) with `defaultHandler.test.ts` (11 tests). New "Make Leotheca the default app for .md files" section in `src/settings/SettingsPanel.tsx` under General, gated on the existing external-file-open row.
  - **Verified:** `cargo test --lib` 94 passed (7 new), `npx tsc --noEmit` clean, `npx vitest run` 3198 passed (11 new), `npx vite build` ✓.
  - **Recovered:** the original claim `hermes-20261009T151025Z-e6d61247` was a dead session (lease expired 2026-10-09, no code ever landed). Recovered and completed by `hermes-20261101T170338Z-c98cda` per the dead-session recovery rule.
  Recovered + completed by: hermes-20261101T170338Z-c98cda | item: rm-ae21e6dcf59b26cf | 2026-11-01
- ✅ **macOS document icons for `.md`**: Done 2026-10-11 (rm-7f4450d7782cc96f).
  Added a custom rounded-square document icon (`docs-icon.icns` + 7 PNG sizes,
  generated from the app icon by `scripts/generate-docs-icon.py`) so macOS
  Finder shows a recognisable icon for `.md`/`.markdown`/`.mdown` files
  instead of a generic blank page. The icon is installed into the `.app`
  bundle's `Resources/` and the `Info.plist` is patched with
  `CFBundleDocumentTypes` + `CFBundleDocumentIcons` in the macOS CI job
  (`.github/workflows/release.yml`). Tests: `scripts/test_docs_icon.py`
  (7 tests, all pass).
- ✅ **Kanban-style collection view**: Done 2026-10-15 (hermes-20261015T170000Z-kanban-dnd). Property-grouped board cards are now draggable; dropping a card on another column rewrites the note's frontmatter grouping property via `onEditProperty`. The "Unassigned" column is always present as a drop target (clearing the property on drop). Folder-grouped boards remain read-only (folder is not editable via frontmatter). TDD: 6 new tests in `kanbanDragDrop.test.tsx`. 3043/3043 tests pass, `tsc --noEmit` clean, `vite build` OK.
- ✅ **File panel searches: exclude term hides matching folder and everything inside it**: Done 2026-10-18. `-Term` now hides a folder named `Term` and every file inside it at any depth in File Explorer, Bookmarks, and Outline search results. Exact-segment match — `-archive` hides `archive/x.md` but not `archivex/y.md`. Root-level files and files whose own name matches are unaffected (content-filter territory). Checked before content read, so no file I/O for excluded entries. 16 new tests (10 unit + 6 integration); all 3070 tests pass.
  <!-- agent-state: {"schema":1,"id":"rm-4ff673a760b13042","state":"done","touch":["CHANGELOG.md","ROADMAP.md","src/workspace/Sidebar.test.tsx","src/workspace/Sidebar.tsx","src/workspace/fileTreeStore.test.ts","src/workspace/fileTreeStore.ts","src/workspace/searchQuery.test.ts","src/workspace/searchQuery.ts"],"resources":["workspace-search"],"completed_at":"2026-10-18T15:24:00Z","completed_by":"hermes-20261018T150834Z-83e51bc0","branch":"agent/rm-4ff673a760b13042/71900831cd9a"} -->
  <details>
  <summary>Context & rationale</summary>
  Leotheca's advanced full-text search already supports `-exclude` on note bodies (with a known-correct filter now shipped); extending the same exclusion semantics to the folder/panel tree views completes an existing convention rather than inventing a new one. (Competitor scan, Market Solution #2 changelog 1.14 Desktop, 2026-10-05)
  </details>
