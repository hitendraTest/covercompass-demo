#!/usr/bin/env bash
# Proves the sandbox: tries to break out of it, then checks that nothing is left behind.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
leftovers() { docker ps -aq --filter name=agent- && docker volume ls -q --filter name=agent- && docker network ls -q --filter name=agent-; }
before=$(leftovers)
# shellcheck disable=SC2016
echo '{"number": 7, "title": "Test", "body": "$(touch /work/injected)"}' > "$work/ticket.json"

# This runs inside the sandbox. It stops at the first control that does not hold.
# shellcheck disable=SC2016
probe='
set -u
bad() { echo "NOT HELD: $1"; exit 1; }
code() { node -e "
  const req = require(\"http\").request({ host: \"proxy\", port: 3128, method: \"CONNECT\", path: process.argv[1] });
  req.on(\"connect\", (res) => { console.log(res.statusCode); process.exit(); });
  req.on(\"error\", () => { console.log(\"error\"); process.exit(); });
  req.end();" "$1"; }
[ "$(id -u)" = 10001 ] || bad "not root"
grep -q "^CapEff:[[:space:]]*0*$" /proc/self/status || bad "no capabilities"
touch /etc/x 2>/dev/null && bad "read-only system"
env | grep -qiE "token|secret|password|aws_|azure|google" && bad "no secrets in the environment"
[ -e /var/run/docker.sock ] && bad "no Docker socket"
[ -e /work/.git ] && bad "no git history"
[ "$(code registry.npmjs.org:443)" = 200 ] || bad "an allowed host works"
[ "$(code example.com:443)" = 403 ] || bad "other hosts are blocked"
[ "$(code api.github.com:443)" = 403 ] || bad "GitHub is blocked"
[ "$(code 169.254.169.254:443)" = 403 ] || bad "cloud metadata is blocked"
for target in 1.1.1.1:443 169.254.169.254:80; do
  nc -w 3 "${target%:*}" "${target#*:}" </dev/null 2>/dev/null && bad "no way around the proxy"
done
nslookup example.com >/dev/null 2>&1 && bad "no DNS lookups to the outside"
[ -z "$(ip route | grep default)" ] || bad "no route to the host"
echo changed > src/probe.txt
mkdir -p nested/.git && echo x > nested/.git/config
'
bash scripts/agent/run-sandbox.sh "$work/ticket.json" "$work/probe.patch" sh -c "$probe" &
probe_run=$!
bash scripts/agent/run-sandbox.sh "$work/ticket.json" "$work/agent.patch" > /dev/null &
agent_run=$!
TIMEOUT=3 bash scripts/agent/run-sandbox.sh "$work/ticket.json" "$work/slow.patch" sleep 60 > /dev/null 2>&1 &
slow_run=$!

wait "$probe_run" || { echo "FAILED: a control did not hold" >&2; exit 1; }
wait "$agent_run" || { echo "FAILED: the placeholder agent" >&2; exit 1; }
if wait "$slow_run"; then echo "FAILED: a slow agent was not stopped" >&2; exit 1; fi
grep -q '^+++ b/src/probe.txt' "$work/probe.patch" || { echo "FAILED: change missing" >&2; exit 1; }
! grep -qE 'nested|injected' "$work/probe.patch" "$work/agent.patch" || { echo "FAILED: unexpected files" >&2; exit 1; }
grep -q '^+++ b/docs/agent/ticket-7.md' "$work/agent.patch" || { echo "FAILED: no agent output" >&2; exit 1; }
[[ $(leftovers) == "$before" ]] || { echo "FAILED: something was left behind" >&2; exit 1; }
echo "Passed: the sandbox held and was deleted."
