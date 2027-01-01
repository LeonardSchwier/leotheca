# Clear the serde_json advisories that fail cargo-audit

1. **Item**: rm-037d112584598d01, "Clear the serde_json advisories that fail cargo-audit". `cargo-audit` passes again.
2. **Acceptance**: `cargo audit` on `src-tauri/Cargo.lock` reports no vulnerabilities; the Flatpak sources name the same version as the lockfile.
3. **Context**: `serde_json = "1"` in `src-tauri/Cargo.toml` already allows 1.0.157, so only the lockfile and the generated sources move.
4. **Plan**: `cargo update -p serde_json`; regenerate `flatpak/cargo-sources.json`; run the Rust tests; add the change log lines.
5. **Out of scope**: the 15 audit warnings (unmaintained, unsound, yanked) and other crate updates.
6. **Rulings**: Update only this crate? -> Yes | the fix needs nothing else | another advisory would need its own change. Keep the generator's 4-space output? -> No, keep 2 spaces | the diff then shows only the real change | the next regeneration may reindent the file.
   **Design system**: no UI surface.
   **Evidence**: `cargo-audit` 0.22.2 before: 2 vulnerabilities, 15 warnings; after: 0 vulnerabilities, 15 warnings. `cargo test --locked`: 154 passed. The Flatpak offline build is not run locally.

Glossary: none
