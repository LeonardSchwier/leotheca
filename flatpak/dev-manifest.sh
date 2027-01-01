#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
manifest=com.leonardschwier.leotheca.yml
for file in node-sources.json cargo-sources.json; do
  test -s "$file"
  test -s "pinned/$file"
  grep -Fxq "      - pinned/$file" "$manifest"
done

dev=$(sed -E '
  /^ +- type: git$/,/^ +commit: /c\      - type: dir\n        path: ..\n        skip: [flatpak_app, repo, node_modules, src-tauri/target, Leotheca-x86_64.AppImage]
  s|^      - pinned/([a-z]+-sources\.json)$|      - \1|
' "$manifest")
grep -Fxq '      - type: dir' <<<"$dev"
grep -Fxq '      - node-sources.json' <<<"$dev"
grep -Fxq '      - cargo-sources.json' <<<"$dev"
if grep -Eq '^ +(- type: git|commit: |- pinned/)' <<<"$dev"; then
  echo "Unexpected pinned source in development manifest" >&2
  exit 1
fi
printf '%s\n' "$dev"
