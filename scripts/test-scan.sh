#!/usr/bin/env bash
# Proves the scanners: plants problems in a throwaway repository, each with a comment or a folder
# name that would normally hide it, and checks that every one is reported.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d "$PWD/.scan-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
chmod 755 "$work" # on Linux the scanners run as another user
git_() { git -C "$work" -c user.name=test -c user.email=test@example.com "$@"; }

git_ init --quiet
cp .semgrepignore "$work/"
mkdir -p "$work/src/tests"
# Random, and put together here, so that this file holds no secret itself.
token="ghp_$(openssl rand -hex 18)"
echo "export const token = '$token'; // gitleaks:allow" > "$work/src/leak.ts"
git_ add -A && git_ commit --quiet -m leak
git_ rm --quiet src/leak.ts && git_ commit --quiet -m "remove it again"
cat > "$work/src/tests/run.ts" <<'CODE'
import { exec } from 'node:child_process';
export function run(name: string) {
  exec(`ls ${name}`); // nosemgrep
  return eval(name); // nosemgrep
}
CODE
cat > "$work/src/view.tsx" <<'CODE'
export function View({ html }: { html: string }) {
  return <div dangerouslySetInnerHTML={{ __html: html }} />; // nosemgrep
}
CODE
cat > "$work/package-lock.json" <<'LOCK'
{ "name": "x", "lockfileVersion": 3, "packages": {
  "": { "dependencies": { "lodash": "4.17.4" } },
  "node_modules/lodash": { "version": "4.17.4" } } }
LOCK
printf 'FROM alpine:3.22\nUSER root\n' > "$work/Dockerfile"
git_ add -A && git_ commit --quiet -m problems

if output=$(bash scripts/scan.sh "$work" 2>&1); then
  echo "$output"
  echo "NOT CAUGHT: the scan passed" >&2
  exit 1
fi
expect() { grep -qE "$2" <<< "$output" || { echo "$output"; echo "NOT CAUGHT: $1" >&2; exit 1; }; }
expect "a deleted secret, marked as allowed" 'RuleID: +github-pat'
expect "a file in a tests folder" 'src/tests/run\.ts'
expect "a shell command built from input" 'shell-command-from-input'
expect "eval" 'eval-detected'
expect "raw HTML" 'raw-html'
expect "a vulnerable package" 'CVE-2019-10744'
expect "a container that runs as root" 'DS-0002'
! grep -qF "$token" <<< "$output" || { echo "The secret is printed in the log" >&2; exit 1; }
echo "Every planted problem was caught"
