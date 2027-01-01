#!/usr/bin/env bash
if [ "$#" -eq 0 ]; then
  echo "usage: retry.sh <command> [args...]" >&2
  exit 2
fi

read -r -a sleeps <<<"${RETRY_SLEEPS:-20 60}"
attempts=$((${#sleeps[@]} + 1))
attempt=1
while true; do
  echo "retry.sh: attempt $attempt of $attempts: $*" >&2
  "$@"
  status=$?
  if [ "$status" -eq 0 ]; then
    exit 0
  fi
  echo "retry.sh: attempt $attempt of $attempts failed with exit code $status" >&2
  if [ "$attempt" -ge "$attempts" ]; then
    exit "$status"
  fi
  echo "retry.sh: sleeping ${sleeps[$((attempt - 1))]}s before the next attempt" >&2
  sleep "${sleeps[$((attempt - 1))]}"
  attempt=$((attempt + 1))
done
