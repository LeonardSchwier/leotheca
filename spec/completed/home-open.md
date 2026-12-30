# Opening a suggested note

If a note disappears between indexing and a click, keep the workspace home usable. Announce the same localized error as search, identify the note by name, and remove the error on the next attempt. Keep the existing rules for which read may open a tab.

## Grill and design system

The index can go stale immediately after a refresh. Handle a failed read at the action instead of checking the disk before every click. Use the existing alert style and translations. A missing file must not expose a path or a raw exception. Check a failed read and a successful retry by keyboard or pointer. No file writes or extra reads are needed.

## Verification

A rejected open produced no alert before the fix. All three home tests now pass. The production Chromium test removes an indexed file, checks the alert and opens a second file. The browser fixture checks for uncaught rejections. An independent review raised overlapping reads. The existing file-open authority in App ignores superseded failures and has its own regression test.

The attachment check compared a substring. A generated name ending in llbold-photo.jpg matched the unrelated old-photo.jpg. Reproduced with a fixed suffix and verified the corrected check against the actual written path and bytes. Capture behavior is unchanged.

Reflection: The first home test only exercised the callback -> applied a browser check that removes a file after indexing and verifies a second read succeeds.

Glossary: none
