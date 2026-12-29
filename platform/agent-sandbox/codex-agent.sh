#!/bin/sh
# Runs Codex on one ticket, inside the sandbox. The ticket arrives on standard input.
# Codex has no key: it talks to the model gateway (model-proxy.mjs), which adds it.
set -eu
cat > /tmp/ticket.json
export CODEX_HOME=/tmp/codex
mkdir -p "$CODEX_HOME"
cp /opt/sandbox/codex.toml "$CODEX_HOME/config.toml"

# Codex looks at git to see its own changes. This history is thrown away.
git init --quiet
git add -A
git -c user.name=start -c user.email=start@users.noreply.github.com commit --quiet -m start
npm ci --ignore-scripts --no-audit --no-fund --silent --cache /work/.npm-cache
rm -rf .npm-cache
git checkout --quiet . # npm also rewrites yarn.lock, which would make the change unacceptable

status=0
codex exec --ephemeral --model "$MODEL" -c model_reasoning_effort=medium \
  "$(cat /opt/sandbox/agent-instructions.md)" < /tmp/ticket.json || status=$?
rm -rf node_modules dist .git
exit "$status"
