#!/usr/bin/env bash
# Checks an agent's patch and stages it in a checkout. The patch is untrusted: nothing in it is run.
# Usage: scripts/agent/apply-patch.sh <patch> [folder of the checkout]
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
patch=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
cd "${2:-$here/../..}"
[[ -s $patch ]] || { echo "The agent changed nothing" >&2; exit 1; }
(($(wc -c < "$patch") <= 1000000)) || { echo "The patch is over 1 MB" >&2; exit 1; }

git apply --index --whitespace=nowarn "$patch"
git diff --cached --name-only --no-renames -z | node "$here/check-paths.mjs"
# Mode 120000 is a symbolic link and 160000 a submodule. Both can point outside the repository.
if git diff --cached --raw --no-renames | grep -E '^:[0-7]+ (120000|160000) '; then
  echo "Symbolic links and submodules are not allowed" >&2
  exit 1
fi
