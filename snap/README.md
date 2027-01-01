# Snap packaging

Status: `snapcraft.yaml` builds the app from source on `core24` with the `gnome` extension, which provides WebKitGTK. `.github/workflows/snap-build.yml` builds it for every pull request that changes this directory and on request (Actions, Snap build, Run workflow), and keeps the snap as an artifact. It is not published.

## Build it yourself

```sh
snapcraft pack
```

Snapcraft needs LXD. The Rust toolchain comes from the `rustup` snap, Node.js from a pinned release archive that is checked against its SHA-256.

## What is missing before a submission

1. A Snap Store account and the registered name (external step).
2. A test of the installed snap on a real desktop: opening a folder below the home directory, saving, and `leotheca://` links.

## Files

- `snapcraft.yaml`: the manifest. The desktop entry comes from `flatpak/`, the icon from `assets/icons/`.
