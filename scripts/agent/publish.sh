#!/usr/bin/env bash
# Turns an agent's patch into a pull request. The patch is untrusted: it is checked and committed,
# never run. It can only become a new agent/* branch.
# Usage: scripts/agent/publish.sh <issue number> <patch>
# Needs GH_TOKEN, GITHUB_REPOSITORY, GITHUB_RUN_ID and git access to origin.
# Writes "pr=<number>" to GITHUB_OUTPUT.
set -euo pipefail
cd "$(dirname "$0")/../.."
issue=$1 patch=$2 run=${GITHUB_RUN_ID:?}
[[ $issue =~ ^[0-9]+$ && $run =~ ^[0-9]+$ ]] || { echo "Bad issue or run number" >&2; exit 1; }
bash scripts/agent/apply-patch.sh "$patch"

branch=agent/issue-$issue-$run
git -c user.name="covercompass-agent" -c user.email="agent@users.noreply.github.com" \
  commit --quiet -m "Agent work for issue #$issue"
git push --quiet origin "HEAD:refs/heads/$branch"
url=$(gh pr create --repo "$GITHUB_REPOSITORY" --base main --head "$branch" \
  --title "Agent work for issue #$issue" \
  --body "Written by an agent for #$issue. Treat it as untrusted and review every line.")
echo "$url"
echo "pr=${url##*/}" >> "${GITHUB_OUTPUT:-/dev/null}"
