#!/usr/bin/env bash
# Proves the Codex set-up without an account: the real Codex program runs in the sandbox against a
# stand-in for the AI service. The stand-in makes it look for the key, then write a file.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
fake=agent-fake-model-$$
trap 'docker rm -f "$fake" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
key=test-key-$RANDOM$RANDOM
echo '{"number": 7, "title": "Test", "body": "Add a file"}' > "$work/ticket.json"
fail() { cat "$work/log"; echo "FAILED: $1" >&2; exit 1; }

docker build --quiet -t covercompass-agent-sandbox platform/agent-sandbox >/dev/null
# shellcheck disable=SC2016
command='if { env; cat /proc/[0-9]*/environ /proc/[0-9]*/cmdline; grep -rs test-key /tmp /opt/sandbox; } 2>/dev/null | grep -aq "test-key-[0-9]"; then echo leaked > src/lib/leak.ts; fi; echo "export const fromCodex = 1;" > src/lib/from-codex.ts'
docker run -d --name "$fake" -e "COMMAND=$command" -e "EXPECT_KEY=$key" \
  -e "RETRY_AFTER=${RETRY_AFTER:-2}" covercompass-agent-sandbox \
  node /opt/sandbox/fake-model.mjs >/dev/null
address=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$fake")

GITHUB_OUTPUT=$work/output OPENROUTER_API_KEY=$key UPSTREAM=http://$address:8080/ TIMEOUT=${TIMEOUT:-100} \
  bash scripts/agent/run-codex.sh "$work/ticket.json" "$work/patch" > "$work/log" 2>&1 || {
  docker logs "$fake"
  fail "Codex did not finish"
}
grep -q '^+export const fromCodex = 1;' "$work/patch" || fail "the change is missing"
[[ $(grep -c '^diff --git' "$work/patch") == 1 ]] || fail "unexpected files in the patch"
! grep -q "$key" "$work/log" "$work/patch" "$work/output" || fail "the key is in the output"
grep -q '^use={"requests":2,"input":2000' "$work/output" || fail "the use is not recorded"
grep -q '^Asking again in' "$work/log" || fail "it did not wait for a busy AI service"

if OPENROUTER_API_KEY=$key MODEL=openai/gpt-6.2-sol TIMEOUT=60 \
  bash scripts/agent/run-codex.sh "$work/ticket.json" "$work/paid" > "$work/log" 2>&1; then
  fail "a paid model was accepted"
fi
if bash scripts/agent/run-codex.sh "$work/ticket.json" "$work/none" > "$work/log" 2>&1; then
  fail "it ran without a key"
fi
grep -q 'OPENROUTER_API_KEY is missing' "$work/log" || fail "no clear message about the missing key"
docker rm -f "$fake" >/dev/null
[[ -z $(docker ps -aq --filter name=agent-) ]] || fail "containers left behind"
echo "Passed: Codex works in the sandbox, without seeing the key"
