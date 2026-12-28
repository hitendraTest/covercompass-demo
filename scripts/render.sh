#!/usr/bin/env bash
# Prints the finished manifests for one overlay.
# Usage: scripts/render.sh <staging|production|demo|demo-bad> <image reference> <commit> [jira issue]
set -euo pipefail
cd "$(dirname "$0")/.."
overlay=$1 image=$2 commit=$3 jira=${4:-}
[[ $image =~ ^[A-Za-z0-9./:@_-]+$ ]] || { echo "Bad image reference: $image" >&2; exit 1; }
[[ $commit =~ ^[A-Za-z0-9._-]+$ ]] || { echo "Bad commit: $commit" >&2; exit 1; }
[[ $jira =~ ^([A-Z][A-Z0-9]+-[0-9]+)?$ ]] || { echo "Bad Jira issue: $jira" >&2; exit 1; }
# Without a ticket there is nothing to close, so that subscription is left out.
skip='^$'
[[ -n $jira ]] || skip='subscribe\.on-rollout-completed\.jira'
kubectl kustomize "deploy/overlays/$overlay" |
  grep -v -e "$skip" |
  sed -e "s|IMAGE_PLACEHOLDER|$image|g" \
    -e "s|COMMIT_PLACEHOLDER|\"$commit\"|g" \
    -e "s|JIRA_PLACEHOLDER|\"$jira\"|g"
