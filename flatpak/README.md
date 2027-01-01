# Flatpak packaging

The standalone submission pins the application source to commit `3753600bc5e914df5a9f6fcc88f420b128d56916`. Keep the submission files and their relative paths together. The rolling `dev-build` packages the current checkout.

## Files

The submission set is:

- `com.leonardschwier.leotheca.yml`, the application manifest.
- `com.leonardschwier.leotheca.desktop`, the desktop entry.
- `com.leonardschwier.leotheca.metainfo.xml`, the store metadata.
- `pinned/node-sources.json`, offline npm sources for the pinned commit.
- `pinned/cargo-sources.json`, offline Cargo sources for the pinned commit.
- `cargo-config.toml`, the Cargo source replacement configuration used during the sandboxed build.

The release workflow runs `bash flatpak/dev-manifest.sh` to replace the Git source with the checkout and select `flatpak/node-sources.json` and `flatpak/cargo-sources.json`. This lets development builds and the standalone submission use different dependency versions offline.

## Verification

`.github/workflows/flathub-submission-verify.yml` is the independent submission gate. On a full checkout, run `node flatpak/verify-pinned.mjs` to check the npm cache and the Cargo vendor tree against the lockfiles at the manifest commit. The workflow runs this check on changes to the manifest, pinned lists or verification code. It then runs the official AppStream and manifest linter, builds the exact standalone submission candidate, and lints the resulting repository on both x86_64 and ARM64. No linter exceptions are accepted by this workflow.

The ordinary project CI remains required as well. A green packaging build does not replace frontend tests, Rust checks and tests, or the Android build.

The cloud automation sandbox is not expected to install a desktop runtime locally. The repository's containerized build job is the supported verification path when the sandbox cannot install or execute the required runtime.

## Regenerating dependency sources

Regenerate the two development lists whenever either lockfile changes. Use the same Flatpak Builder Tools checkout for npm and Cargo. Run these commands from the repository root in an isolated Python environment.

```sh
git clone https://github.com/flatpak/flatpak-builder-tools.git /tmp/flatpak-builder-tools
tools=/tmp/flatpak-builder-tools
git -C "$tools" checkout --detach 9d86d336a39b9af38b86f114b6ce5820fe260f91
python3 -m pip install aiohttp pyyaml tomlkit
(cd "$tools/node" && python3 -m flatpak_node_generator npm \
  -o "$OLDPWD/flatpak/node-sources.json" "$OLDPWD/package-lock.json")
python3 "$tools/cargo/flatpak-cargo-generator.py" src-tauri/Cargo.lock -o flatpak/cargo-sources.json
npx prettier --write flatpak/node-sources.json flatpak/cargo-sources.json
npx vitest run scripts/flatpakSources.test.js
```

For a new standalone release, change the manifest commit and release metadata together. Generate both lists from that commit's exact lockfiles in a separate worktree. Copy the results into `flatpak/pinned/` in the submission tree. Verify the manifest with the submission workflow on both architectures. Keep all generated entries intact, including optional build tools for x86_64 and ARM64.

## Current submission process

Current upstream submission documentation requires a pull request against the external repository's `new-pr` branch, not its default branch.

1. Fork `https://github.com/flathub/flathub` with all branches available.
2. Create the submission branch from `new-pr`.
3. Copy the manifest, desktop entry, AppStream metadata and `cargo-config.toml` to the submission repository root. Keep both generated lists in `pinned/` under that root. The manifest filename stays `com.leonardschwier.leotheca.yml`.
4. Commit and push that submission branch.
5. Open the pull request against `new-pr` with the title `Add com.leonardschwier.leotheca`.
6. Address automated lint/build findings and reviewer comments without closing the pull request. A test build is requested through the submission review process once reviewers are ready for it.
7. After acceptance, publication, and collaborator access to the new application repository, open the developer portal and use its Verification page. The portal generates the real verification token for `leonardschwier.com`; publish that exact token using the method it specifies. Do not invent a verification token or pre-create a guessed value.

The domain behind the application ID is reachable over HTTPS. Domain ownership still cannot be marked verified before the application exists in the external service and its developer portal issues the application-specific token.

## Permissions

The manifest grants no broad filesystem access. Both the submission and development builds select the `xdg-portal` backend for `tauri-plugin-dialog`. The user chooses a directory through the desktop portal. Leotheca works within the chosen path.

This scoped access is required by the submission linter and is also a better fit for the application's local-first model than a blanket home-directory grant. The repository CI can prove the manifest lints and builds, but it cannot click a real desktop folder chooser. A real packaged-app smoke test should therefore confirm selecting a workspace, reopening it, and creating/editing a note before the submission is called complete.
