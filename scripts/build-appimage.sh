#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

echo "=== Building AppImage ==="

echo "Building frontend..."
npm run build

echo "Building tauri backend..."
cd src-tauri
cargo build --release --features tauri/custom-protocol
cd "$REPO_ROOT"

APPDIR="src-tauri/target/release/bundle/appimage/Leotheca.AppDir"
rm -rf "$APPDIR"
mkdir -p "$APPDIR/usr/bin"
mkdir -p "$APPDIR/usr/share/icons/hicolor"

cp src-tauri/target/release/leotheca "$APPDIR/usr/bin/leotheca"

cp -r src-tauri/icons/* "$APPDIR/usr/share/icons/hicolor/"

cat > "$APPDIR/com.leonardschwier.leotheca.desktop" << 'DESKTOP'
[Desktop Entry]
Name=Leotheca
Comment=A Tauri application
Exec=leotheca %u
MimeType=text/markdown;x-scheme-handler/leotheca;
Icon=com.leonardschwier.leotheca
Type=Application
Categories=Utility;
Terminal=false
DESKTOP

cp src-tauri/icons/128x128.png "$APPDIR/com.leonardschwier.leotheca.png" 2>/dev/null || \
  cp src-tauri/icons/32x32.png "$APPDIR/com.leonardschwier.leotheca.png" 2>/dev/null || \
  echo "Warning: No icon found"

cat > "$APPDIR/AppRun" << 'APPRUN'
#!/bin/bash
DIR=$(dirname "$(readlink -f "$0")")
exec "$DIR/usr/bin/leotheca" "$@"
APPRUN
chmod +x "$APPDIR/AppRun"

echo "Running linuxdeploy..."
"${LINUXDEPLOY:-linuxdeploy}" \
  --appdir="$APPDIR" \
  -o appimage

echo "=== AppImage build complete ==="
ls -la "$REPO_ROOT"/Leotheca-x86_64.AppImage 2>/dev/null || echo "AppImage not found in expected location"
