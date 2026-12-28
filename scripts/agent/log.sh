#!/usr/bin/env bash
# Adds one record to the "agent-log" branch. Records are only added, never changed.
# Usage: scripts/agent/log.sh <runs|controls>/<name>.json < record.json
set -euo pipefail
cd "$(dirname "$0")/../.."
path=$1
[[ $path =~ ^(runs|controls)/[0-9-]+\.json$ ]] || { echo "Bad record name: $path" >&2; exit 1; }
record=$(jq -e 'objects')

tree=$(mktemp -d)
trap 'git worktree remove --force "$tree"' EXIT
git worktree add --quiet --detach "$tree"
# Another run can push at the same moment, so start again from the newest commit if that happens.
for _ in 1 2 3 4 5; do
  if git -C "$tree" ls-remote --exit-code origin refs/heads/agent-log > /dev/null; then
    git -C "$tree" fetch --quiet origin agent-log
    git -C "$tree" checkout --quiet --force --detach FETCH_HEAD
  else
    git -C "$tree" update-ref -d refs/heads/agent-log-new
    git -C "$tree" checkout --quiet --orphan agent-log-new
    git -C "$tree" rm -rfq --ignore-unmatch .
  fi
  [[ ! -e $tree/$path ]] || { echo "Already recorded: $path" >&2; exit 1; }
  mkdir -p "$tree/${path%/*}"
  printf '%s\n' "$record" > "$tree/$path"
  git -C "$tree" add "$path"
  git -C "$tree" -c user.name="covercompass-agent-log" \
    -c user.email="agent-log@users.noreply.github.com" commit --quiet -m "Record $path"
  if git -C "$tree" push --quiet origin HEAD:refs/heads/agent-log; then
    echo "Recorded $path on the agent-log branch"
    exit 0
  fi
  sleep $((RANDOM % 3 + 1))
done
echo "Could not write to the agent-log branch" >&2
exit 1
