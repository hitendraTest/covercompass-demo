#!/usr/bin/env bash
# Proves the production canary on a local cluster:
#   1. a good release goes 5 % -> 25 % -> 50 % -> 100 %
#   2. a broken release is stopped and rolled back without anyone stepping in
# Run scripts/cluster-up.sh first. With no IMAGE set, the image is built here.
#   IMAGE           image to release            PREVIOUS_IMAGE  image running before it
#   COMMIT          its commit                  JIRA_ISSUE      ticket it closes
set -euo pipefail
cd "$(dirname "$0")/.."
ns=covercompass-production host=covercompass.example
cluster=${CLUSTER_NAME:-covercompass}
started=$(date -u +%FT%TZ)
commit=${COMMIT:-good-release} jira=${JIRA_ISSUE:-CCG-101}
if [[ -z ${IMAGE:-} ]]; then
  IMAGE=covercompass-web:$commit
  docker build --quiet --provenance=false --build-arg COMMIT="$commit" -t "$IMAGE" .
  kind load docker-image "$IMAGE" --name "$cluster"
fi

deploy() { bash scripts/render.sh "$@" | kubectl apply -f - >/dev/null; }
field() { kubectl -n "$ns" get rollout covercompass -o jsonpath="{$1}"; }
stable_weight() {
  kubectl -n "$ns" get traefikservice covercompass \
    -o jsonpath='{.spec.weighted.services[?(@.name=="covercompass-stable")].weight}'
}
# Follows the rollout until it is Healthy, Degraded or waiting for a person, printing each traffic change.
follow() {
  local last='' now phase weight
  for _ in $(seq 300); do
    phase=$(field .status.phase) weight=$(field .status.canary.weights.canary.weight)
    now="canary traffic ${weight:-0} %, $phase"
    [[ $now == "$last" ]] || echo "  $(date +%T)  $now"
    last=$now
    [[ $(field .status.observedGeneration) == "$(field .metadata.generation)" ]] &&
      [[ $phase == Healthy || $phase == Degraded || $(field .status.message) == *nconclusive* ]] && return
    sleep 2
  done
  echo "Timed out" >&2
  return 1
}
fail() {
  echo "FAILED: $1" >&2
  kubectl -n "$ns" get rollout,analysisrun,pods >&2
  kubectl -n "$ns" get analysisrun -o jsonpath='{range .items[*].status.metricResults[*]}{.name}{" "}{.phase}{" "}{.message}{" "}{.measurements[*].value}{"\n"}{end}' >&2
  exit 1
}
# Prints the matching message and fails unless it was sent exactly once in this run.
sent_once() {
  local found
  found=$(kubectl -n monitoring logs deploy/outbox --since-time="$started" | grep -F "$1" || true)
  [[ -n $found && $(wc -l <<< "$found") -eq 1 ]] || fail "expected one message matching $1, got: ${found:-none}"
  echo "  sent: $found"
}

bash scripts/prepare-namespace.sh "$ns"
echo "Starting point: the version customers use today"
deploy demo "${PREVIOUS_IMAGE:-$IMAGE}" "previous"
sleep 3 && follow
[[ $(field .status.phase) == Healthy ]] || fail "the starting version is not healthy"

traffic=$(docker run -d --rm -i --network kind \
  -e BASE_URL="http://$cluster-control-plane:30080" -e HOST_HEADER="$host" \
  -e DURATION=20m -e RATE=60 -e NO_THRESHOLDS=1 -v "$PWD/tests:/tests:ro" \
  "${K6_IMAGE:-grafana/k6:2.4.0}" run --quiet /tests/load.js)
trap 'docker stop --time 2 "$traffic" >/dev/null' EXIT

echo "Release 1: good"
deploy demo "$IMAGE" "$commit" "$jira"
sleep 3 && follow
[[ $(field .status.phase) == Healthy ]] || fail "the good release was not promoted"
stable=$(field .status.stableRS)
echo "  promoted to 100 %"
sent_once "/jira/rest/api/2/issue/$jira/transitions"

echo "Release 2: rejects every quote"
deploy demo-bad "$IMAGE" "bad-release" "$jira"
sleep 3 && follow
[[ $(field .status.phase) == Degraded && $(field .status.abort) == true ]] ||
  fail "the bad release was not aborted"
[[ $(field .status.stableRS) == "$stable" ]] || fail "the stable version changed"
[[ $(stable_weight) == 100 ]] || fail "the stable version does not have all the traffic"
echo "  rolled back: $(field .status.message)"
sent_once '"call":"POST /slack"'
sent_once '"call":"POST /jira/rest/api/2/issue"'
echo "Passed: the good release was promoted, the bad one was rolled back."
