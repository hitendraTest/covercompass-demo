#!/usr/bin/env bash
# Proves check-patch.sh: a clean change passes, and a bad one fails every check it should.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
git clone --quiet . "$work/repo"
patch() { git -C "$work/repo" add -A && git -C "$work/repo" diff --cached --binary HEAD > "$1" && git -C "$work/repo" reset --quiet --hard; }

echo "export const answer = 42;" > "$work/repo/src/lib/answer.ts"
patch "$work/good.patch"

cat > "$work/repo/src/lib/bad.ts" <<CODE
export const wrong: number = "text";
export const loose: any = 1; // eslint-disable-line
export const token = 'ghp_$(openssl rand -hex 18)'; // gitleaks:allow
CODE
printf "import { test } from 'node:test';\ntest('fails', () => {\n  throw new Error('no');\n});\n" \
  > "$work/repo/src/lib/bad.test.ts"
patch "$work/bad.patch"

bash scripts/agent/check-patch.sh "$work/good.patch" > "$work/good.log" 2>&1 &
good=$!
bash scripts/agent/check-patch.sh "$work/bad.patch" > "$work/bad.log" 2>&1 &
bad=$!
wait "$good" || { cat "$work/good.log"; echo "FAILED: a clean change was refused" >&2; exit 1; }
if wait "$bad"; then cat "$work/bad.log"; echo "FAILED: a bad change passed" >&2; exit 1; fi
for check in "format: FAILED" "lint: FAILED" "tests: FAILED" "build: FAILED" "gitleaks: FAILED"; do
  grep -q "$check" "$work/bad.log" || { cat "$work/bad.log"; echo "NOT CAUGHT: $check" >&2; exit 1; }
done
[[ -z $(find . -maxdepth 1 -name '.agent-check.*') ]] || {
  tail -n 5 "$work/good.log" "$work/bad.log"
  echo "FAILED: files left behind" >&2
  exit 1
}
echo "Passed: a clean change goes through and a bad one is stopped"
