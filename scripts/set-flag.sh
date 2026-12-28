#!/usr/bin/env bash
# Switches quote submission on or off without a rebuild or a restart. Takes up to two minutes.
# Usage: scripts/set-flag.sh <staging|production> <on|off> [--cluster]
#   Default: commits <environment>/flags.yaml to the "gitops" branch, and Argo CD applies it.
#   --cluster: applies it to the current cluster directly. For the local demo.
set -euo pipefail
cd "$(dirname "$0")/.."
environment=$1 state=$2 target=${3:-}
[[ $environment =~ ^(staging|production)$ && $state =~ ^(on|off)$ ]] || {
  echo "Usage: $0 <staging|production> <on|off> [--cluster]" >&2
  exit 1
}
manifest() {
  echo "# Written by scripts/set-flag.sh. Quote submission: $state"
  echo "apiVersion: v1"
  echo "kind: ConfigMap"
  echo "metadata:"
  echo "  name: covercompass-flags"
  echo "  namespace: covercompass-$environment"
  if [[ $state == off ]]; then echo 'data: { quotes-off: "" }'; else echo "data: {}"; fi
}
if [[ $target == --cluster ]]; then
  manifest | kubectl apply -f -
  exit
fi

tree=$(mktemp -d)
trap 'git worktree remove --force "$tree"' EXIT
git fetch --quiet origin gitops
git worktree add --quiet --detach "$tree" FETCH_HEAD
# A release can push at the same moment, so start again from the newest commit if that happens.
for _ in 1 2 3; do
  git -C "$tree" fetch --quiet origin gitops
  git -C "$tree" reset --quiet --hard FETCH_HEAD
  mkdir -p "$tree/$environment"
  manifest > "$tree/$environment/flags.yaml"
  git -C "$tree" add "$environment/flags.yaml"
  if git -C "$tree" diff --cached --quiet; then
    echo "Quote submission is already $state in $environment"
    exit 0
  fi
  git -C "$tree" -c user.name="covercompass-release-agent" \
    -c user.email="release-agent@users.noreply.github.com" \
    commit --quiet -m "$environment: quote submission $state"
  if git -C "$tree" push --quiet origin HEAD:refs/heads/gitops; then
    echo "Quote submission is $state in $environment as soon as Argo CD applies it"
    exit 0
  fi
done
echo "Could not push to the gitops branch" >&2
exit 1
