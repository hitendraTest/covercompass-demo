#!/usr/bin/env bash
# Runs Codex on one ticket in the sandbox and saves its changes as a patch.
# Usage: scripts/agent/run-codex.sh <ticket.json> <output.patch>
#   PROVIDER   openrouter (default, free models only) or openai (paid)
#   MODEL      default: a free coding model, or gpt-6.2-sol for openai
#   OPENROUTER_API_KEY or OPENAI_API_KEY, for the chosen provider
set -euo pipefail
export PROVIDER=${PROVIDER:-openrouter} MODEL=${MODEL:-} MODEL_KEY=
case $PROVIDER in
  openrouter) name=OPENROUTER_API_KEY MODEL=${MODEL:-particle-ai/particle-1:free} ;;
  openai) name=OPENAI_API_KEY MODEL=${MODEL:-gpt-6.2-sol} ;;
  *) echo "PROVIDER must be openrouter or openai" >&2; exit 1 ;;
esac
MODEL_KEY=${!name:-}
unset OPENROUTER_API_KEY OPENAI_API_KEY
[[ -n $MODEL_KEY ]] || {
  echo "The secret $name is missing. Add it under Settings → Environments → agent." >&2
  exit 1
}
USAGE_FILE=$(mktemp)
export USAGE_FILE TIMEOUT=${TIMEOUT:-1800}
echo "Codex works with $MODEL ($PROVIDER)"
failed=0
bash "$(dirname "$0")/run-sandbox.sh" "$1" "$2" sh /opt/sandbox/codex-agent.sh || failed=1
{
  echo "model=$MODEL"
  echo "use=$(jq -c . "$USAGE_FILE" 2>/dev/null || true)"
} >> "${GITHUB_OUTPUT:-/dev/null}"
rm -f "$USAGE_FILE"
exit "$failed"
