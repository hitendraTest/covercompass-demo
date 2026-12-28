#!/usr/bin/env bash
# Checks an agent's patch before it can become a pull request: format, lint, unit tests and build
# inside the sandbox, and scripts/scan.sh for secrets, unsafe code and vulnerable packages.
# Works on a temporary copy, so this checkout does not change.
# Usage: scripts/agent/check-patch.sh <patch>      (needs Docker and internet access)
set -euo pipefail
patch=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
cd "$(dirname "$0")/../.."
logs=$(mktemp -d)
copy=$(mktemp -d "$PWD/.agent-check.XXXXXX")
trap 'rm -rf "$copy" "$logs"' EXIT
chmod 755 "$copy" # on Linux the scanners run as another user

git clone --quiet . "$copy"
bash scripts/agent/apply-patch.sh "$patch" "$copy"
git -C "$copy" -c user.name="covercompass-agent" -c user.email="agent@users.noreply.github.com" \
  commit --quiet -m "Agent work"

# The patch cannot touch scripts/ or platform/, so these are the trusted versions.
echo '{}' > "$logs/ticket.json"
bash "$copy/scripts/agent/run-sandbox.sh" "$logs/ticket.json" "$logs/unused.patch" \
  sh /opt/sandbox/checks.sh > "$logs/checks" 2>&1 &
checks=$!
bash "$copy/scripts/scan.sh" "$copy" > "$logs/scans" 2>&1 &
scans=$!
failed=0
wait "$checks" || failed=1
wait "$scans" || failed=1
cat "$logs/checks" "$logs/scans"
((failed == 0)) || { echo "The agent's change did not pass, so no pull request is opened" >&2; exit 1; }
echo "The agent's change passed every check"
