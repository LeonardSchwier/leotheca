#!/usr/bin/env bash
set -u

pr="${1:?usage: deliver-pr.sh <pr-number> <subject> <body-file>}"
subject="${2:?missing squash subject}"
body="${3:?missing body file}"
timeout_min="${DELIVER_TIMEOUT_MIN:-30}"
poll="${DELIVER_POLL_SEC:-30}"
ignore_pending="${DELIVER_IGNORE_PENDING:-cargo-audit}"
[ -f "$body" ] || { echo "deliver-pr: body file not found: $body" >&2; exit 2; }

deadline=$(($(date +%s) + timeout_min * 60))
while :; do
  checks_status=0
  out="$(gh pr checks "$pr" 2>&1)" || checks_status=$?
  case "$checks_status" in
    0 | 1 | 8) ;;
    *)
      echo "deliver-pr: gh pr checks exited $checks_status on PR $pr:" >&2
      printf '%s\n' "$out" >&2
      exit 1
      ;;
  esac
  if printf '%s\n' "$out" | awk -F'\t' '$2=="fail"{f=1} END{exit !f}'; then
    echo "deliver-pr: a check failed on PR $pr:" >&2
    printf '%s\n' "$out" | awk -F'\t' '$2=="fail"{print "  " $1}' >&2
    exit 1
  fi
  pending="$(printf '%s\n' "$out" | awk -F'\t' '$2=="pending"{print $1}')"
  for name in $ignore_pending; do
    pending="$(printf '%s\n' "$pending" | SKIP="$name" awk '$0 != ENVIRON["SKIP"]')"
  done
  [ -z "$(printf '%s' "$pending" | tr -d '[:space:]')" ] && break
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "deliver-pr: checks still pending after ${timeout_min} minutes on PR $pr" >&2
    exit 1
  fi
  sleep "$poll"
done

merge() { gh pr merge "$pr" --squash --subject "$subject" --body-file "$body" 2>&1; }
if ! result="$(merge)"; then
  if printf '%s' "$result" | grep -q "Base branch was modified"; then
    sleep "$poll"
    if ! result="$(merge)"; then
      echo "deliver-pr: the retried merge of PR $pr failed" >&2
    fi
  fi
fi

if ! info="$(gh pr view "$pr" --json state,mergeCommit -q '.state + " " + (.mergeCommit.oid // "")')"; then
  echo "deliver-pr: could not read the state of PR $pr" >&2
  exit 1
fi
state="${info%% *}"
sha="${info#* }"
if [ "$state" != "MERGED" ] || [ -z "$sha" ] || [ "$sha" = "$state" ]; then
  echo "deliver-pr: PR $pr is not merged (state: ${state:-unknown}). Last merge output:" >&2
  printf '%s\n' "${result:-}" >&2
  exit 1
fi

echo "MERGED $sha"
sleep "${DELIVER_RUNS_WAIT_SEC:-20}"
if ! run_lines="$(gh run list --commit "$sha" --json databaseId,name -q '.[] | (.name + " " + (.databaseId|tostring))')"; then
  echo "deliver-pr: merged as $sha, but listing its workflow runs failed" >&2
  exit 1
fi
runs="$(printf '%s\n' "$run_lines" | paste -sd, -)"
echo "RUNS ${runs}"
exit 0
