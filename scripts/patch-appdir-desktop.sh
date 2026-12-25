#!/usr/bin/env bash
set -euo pipefail

appdir="$1"
patched=0
while IFS= read -r -d '' file; do
  sed -i -E 's/^Exec=leotheca$/Exec=leotheca %u/' "$file"
  grep -qx 'Exec=leotheca %u' "$file" || { echo "Unexpected Exec line in $file" >&2; exit 1; }
  grep -q '^MimeType=.*x-scheme-handler/leotheca' "$file" || { echo "No leotheca URL scheme in $file" >&2; exit 1; }
  patched=$((patched + 1))
done < <(find "$appdir" -name '*.desktop' -type f -print0)
[ "$patched" -gt 0 ] || { echo "No desktop entry in $appdir" >&2; exit 1; }
echo "Patched $patched desktop entries"
