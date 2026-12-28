#!/bin/sh
# Runs inside the sandbox, on code an agent wrote. Reports every check that fails, not only the first.
# The tests of the pipeline itself are left out: agents cannot change what those cover.
set -u
npm ci --ignore-scripts --no-audit --no-fund --cache /work/.npm-cache || exit 1
failed=
check() {
  name=$1
  shift
  echo "--- $name"
  if "$@"; then echo "$name: passed"; else echo "$name: FAILED" && failed="$failed $name"; fi
}
check format npm run --silent format:check
check lint npm run --silent lint
check tests node --test "src/**/*.test.ts"
check build npm run --silent build
rm -rf node_modules dist .npm-cache
[ -z "$failed" ] || { echo "Failed:$failed"; exit 1; }
