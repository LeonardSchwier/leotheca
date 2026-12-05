#!/usr/bin/env bash
set -euo pipefail

APPIMAGE="$1"
WORK="$(mktemp -d)"
trap 'rm -rf "${WORK}"' EXIT

echo "Extracting AppImage: ${APPIMAGE}"
if ! 7z x "${APPIMAGE}" -o"${WORK}" -y > /dev/null 2>&1; then
  echo "WARNING: 7z could not extract AppImage (Zstd compression unsupported)"
  echo "  URL scheme auto-registration may not work on first launch"
  exit 0
fi

echo "Locating .desktop file"
DESKTOP_FILE=$(find "${WORK}" -name '*.desktop' -not -name '*.desktop.template' | head -1)
if [ -z "${DESKTOP_FILE}" ]; then
  echo "WARNING: No .desktop file found in AppImage"
  exit 0
fi

echo "Patching: ${DESKTOP_FILE}"
grep -qv '^MimeType=' "${DESKTOP_FILE}" && \
  echo 'MimeType=x-scheme-handler/leotheca;' >> "${DESKTOP_FILE}"
sed -i 's/^Exec=leotheca$/Exec=leotheca %u/' "${DESKTOP_FILE}"
echo "  MimeType: $(grep '^MimeType=' "${DESKTOP_FILE}")"
echo "  Exec:     $(grep '^Exec=' "${DESKTOP_FILE}")"

echo "Done: AppImage patched successfully"
