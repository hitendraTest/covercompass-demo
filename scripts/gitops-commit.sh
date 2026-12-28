#!/usr/bin/env bash
# The "Release agent": records in git which image an environment must run.
# Writes <environment>/manifests.yaml on the "gitops" branch and pushes it.
# Usage: scripts/gitops-commit.sh <staging|production> <image@digest> <commit> [jira issue]
set -euo pipefail
cd "$(dirname "$0")/.."
environment=$1 image=$2 commit=$3 jira=${4:-}
[[ $image == *@sha256:* ]] || { echo "Use a digest, not a tag: $image" >&2; exit 1; }

tree=$(mktemp -d)
trap 'git worktree remove --force "$tree"' EXIT
if git fetch --quiet origin gitops 2>/dev/null; then
  git worktree add --quiet --detach "$tree" FETCH_HEAD
else
  git worktree add --quiet --detach "$tree"
  git -C "$tree" checkout --quiet --orphan gitops-new
  git -C "$tree" rm -rfq .
fi

mkdir -p "$tree/$environment"
bash scripts/render.sh "$environment" "$image" "$commit" "$jira" > "$tree/$environment/manifests.yaml"
git -C "$tree" add "$environment"
if git -C "$tree" diff --cached --quiet; then
  echo "$environment already runs $image"
  exit 0
fi
git -C "$tree" -c user.name="covercompass-release-agent" \
  -c user.email="release-agent@users.noreply.github.com" \
  commit --quiet -m "$environment: ${image##*@} (commit ${commit:0:7}${jira:+, $jira})"
git -C "$tree" push --quiet origin HEAD:refs/heads/gitops
git -C "$tree" show --stat --oneline HEAD
