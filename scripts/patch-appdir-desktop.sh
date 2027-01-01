#!/usr/bin/env bash
set -euo pipefail

appdir="$1"
patched=0
while IFS= read -r -d '' file; do
  if [[ "$(grep -cE '^[[:blank:]]*Exec[[:blank:]]*=' "$file")" != 1 ]] ||
      ! grep -Eq '^Exec=leotheca( %[uU])?$' "$file"; then
    echo "Unexpected Exec line in $file" >&2
    exit 1
  fi
  if ! grep -Eq '^MimeType=([^;]*;)*x-scheme-handler/leotheca(;|$)' "$file"; then
    echo "No leotheca URL scheme in $file" >&2
    exit 1
  fi
  sed -i -E 's/^Exec=leotheca( %U)?$/Exec=leotheca %u/' "$file"
  grep -qx 'Exec=leotheca %u' "$file"
  patched=$((patched + 1))
done < <(find "$appdir" -name '*.desktop' -type f -print0)
[ "$patched" -gt 0 ] || { echo "No desktop entry in $appdir" >&2; exit 1; }
echo "Patched $patched desktop entries"
