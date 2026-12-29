#!/usr/bin/env bash
# Runs one ticket in a fresh, locked-down container and saves its changes as a patch.
# The container gets the files of the current commit and the ticket. It gets no token, no git
# history and no network except the allowlist proxy. Everything is deleted afterwards.
# The agent reads the ticket from standard input.
# With MODEL_KEY set, the agent can also reach the model gateway. Only the gateway gets the key.
# Usage: scripts/agent/run-sandbox.sh <ticket.json> <output.patch> [command...]
#   TIMEOUT   seconds before the agent is stopped (default 600)
#   PROVIDER, MODEL, MODEL_KEY   the AI service, see platform/agent-sandbox/model-proxy.mjs
set -euo pipefail
cd "$(dirname "$0")/../.."
ticket=$1 patch=$2
shift 2
[[ $# -gt 0 ]] || set -- sh /opt/sandbox/placeholder-agent.sh
image=covercompass-agent-sandbox
id=agent-$$-$RANDOM
out=$(mktemp -d)

cleanup() {
  docker rm -f "$id" "$id-proxy" "$id-model" >/dev/null 2>&1 || true
  docker volume rm -f "$id" >/dev/null 2>&1 || true
  docker network rm "$id" >/dev/null 2>&1 || true
  rm -rf "$out" "$out.index" "$out.patch"
}
trap cleanup EXIT

docker build --quiet -t "$image" platform/agent-sandbox >/dev/null
locked=(--user 10001 --read-only --cap-drop ALL --security-opt no-new-privileges
  --pids-limit 512 --memory 2g --cpus 2)

# An internal network has no route out, and "isolated" also hides the host itself.
# Only the proxy is on a normal network as well.
docker network create --internal -o com.docker.network.bridge.gateway_mode_ipv4=isolated "$id" >/dev/null
docker run -d --name "$id-proxy" "${locked[@]}" "$image" \
  node /opt/sandbox/proxy.mjs /opt/sandbox/allowlist.txt >/dev/null
docker network connect --alias proxy "$id" "$id-proxy"

if [[ -n ${MODEL_KEY:-} ]]; then
  # The key goes in by name, so that it is not in the arguments of a process.
  docker run -d --name "$id-model" "${locked[@]}" -e MODEL_KEY -e PROVIDER -e MODEL \
    -e "MAX_REQUESTS=${MAX_REQUESTS:-40}" ${UPSTREAM:+-e "UPSTREAM=$UPSTREAM"} "$image" \
    node /opt/sandbox/model-proxy.mjs >/dev/null
  docker network connect --alias model "$id" "$id-model"
  for _ in $(seq 20); do
    docker logs "$id-model" 2>&1 | grep '^Gateway ready' && break
    sleep 0.5
  done
  [[ $(docker inspect -f '{{.State.Running}}' "$id-model") == true ]] ||
    { docker logs "$id-model" 2>&1 | grep Error >&2; echo "The model gateway did not start" >&2; exit 1; }
fi

# Files go in and out as an archive through a volume, so the agent never touches this checkout.
docker volume create "$id" >/dev/null
git archive HEAD | docker run --rm -i --network none "${locked[@]}" -v "$id:/work" "$image" tar -x -C /work

proxy=http://proxy:3128
docker run -i --name "$id" --network "$id" "${locked[@]}" --tmpfs /tmp:size=512m,exec \
  -e HOME=/tmp -e HTTPS_PROXY=$proxy -e https_proxy=$proxy -e HTTP_PROXY=$proxy -e http_proxy=$proxy \
  -e NO_PROXY=model -e no_proxy=model -e "MODEL=${MODEL:-}" \
  -v "$id:/work" "$image" "$@" < "$ticket" &
agent=$!
deadline=$((SECONDS + ${TIMEOUT:-600}))
while kill -0 "$agent" 2>/dev/null; do
  if ((SECONDS >= deadline)); then
    echo "The agent took too long and was stopped" >&2
    docker rm -f "$id" >/dev/null
    break
  fi
  sleep 1
done
finished=0
wait "$agent" || finished=$?
if [[ -n ${MODEL_KEY:-} ]]; then
  echo "Model gateway:"
  docker logs "$id-model" 2>&1 | grep -v '^USAGE' || true
  usage=$(docker logs "$id-model" 2>&1 | sed -n 's/^USAGE //p' | tail -1)
  echo "Use: ${usage:-none}"
  [[ -z ${USAGE_FILE:-} ]] || echo "${usage:-null}" > "$USAGE_FILE"
fi
echo "Outbound requests:"
docker logs "$id-proxy" | sort | uniq -c
((finished == 0)) || { echo "The agent did not finish successfully" >&2; exit 1; }

# Compare the files outside the container, without checking them out over this repository.
docker run --rm --network none "${locked[@]}" -v "$id:/work:ro" "$image" \
  tar -c --exclude .git -C /work . | tar -x -C "$out"
export GIT_INDEX_FILE="$out.index" GIT_DIR="$PWD/.git" GIT_WORK_TREE="$out"
git read-tree HEAD
git -C "$out" add -A
git -C "$out" diff --cached --binary --no-renames --no-ext-diff HEAD > "$out.patch"
unset GIT_INDEX_FILE GIT_DIR GIT_WORK_TREE
mv "$out.patch" "$patch"
echo "Patch: $(wc -c < "$patch" | tr -d ' ') bytes"
