#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
SRC_DIR="$PROJECT_ROOT/packaging/macos/quicklook"
DIST_DIR="$PROJECT_ROOT/dist"
BUNDLE_NAME="LeothecaMarkdown.qlgenerator"
BUNDLE_DIR="$DIST_DIR/$BUNDLE_NAME"

if [[ "$(uname)" != "Darwin" ]]; then
    echo "error: this script must run on macOS (Quick Look is a macOS-only feature)" >&2
    exit 1
fi

if ! command -v clang &>/dev/null; then
    echo "error: clang not found. Install Xcode Command Line Tools:" >&2
    echo "  xcode-select --install" >&2
    exit 1
fi

echo "Building Leotheca Markdown Quick Look generator..."

rm -rf "$BUNDLE_DIR"
mkdir -p "$BUNDLE_DIR/MacOS"

clang \
    -framework Cocoa \
    -framework QuickLook \
    -framework WebKit \
    -fobjc-arc \
    -O2 \
    -o "$BUNDLE_DIR/MacOS/LeothecaMarkdownQL" \
    "$SRC_DIR/LeothecaMarkdownQLPreviewGenerator.m"

cp "$SRC_DIR/Info.plist" "$BUNDLE_DIR/Info.plist"

codesign --force --sign - --timestamp=none "$BUNDLE_DIR" 2>/dev/null || \
    echo "warning: codesign failed (may not be available in this environment)"

echo "Build complete: $BUNDLE_DIR"
echo ""
echo "To install into Leotheca.app:"
echo "  scripts/install-quicklook.sh"
echo ""
echo "To test:"
echo "  1. Build the Leotheca app: npm run tauri dev (or tauri build)"
echo "  2. Run scripts/install-quicklook.sh"
echo "  3. In Finder, ⌥-click a .md file"
