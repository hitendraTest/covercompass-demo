#!/usr/bin/env bash
# Succeeds only when a user may start agent work: write, maintain or admin permission.
# GitHub reports "maintain" as write and "triage" as read in this field.
# Usage: scripts/agent/check-labeler.sh <login>     (needs GH_TOKEN and GITHUB_REPOSITORY)
set -euo pipefail
login=$1
[[ $login =~ ^[A-Za-z0-9_-]+$ ]] || { echo "Not a user who can start agent work" >&2; exit 1; }
permission=$(gh api "repos/$GITHUB_REPOSITORY/collaborators/$login/permission" --jq .permission)
case $permission in
  admin | write) echo "$login has $permission permission" ;;
  *) echo "$login has '$permission' permission and cannot start agent work" >&2; exit 1 ;;
esac
