#!/usr/bin/env bash
# Proves the runtime controls on the local cluster. Run scripts/cluster-up.sh first.
#   1. quote submission can be switched off and on without a rebuild or a restart
#   2. Falco reports a shell inside the app container
#   3. Kyverno refuses an unsigned image, and any image that is not ours
# With IMAGE (a signed digest), GHCR_USER and GHCR_TOKEN set, it also proves that the signed image
# is admitted and that an unsigned digest from the same package is refused.
# The two policies are removed afterwards, so scripts/canary-demo.sh keeps working.
set -euo pipefail
cd "$(dirname "$0")/.."
ns=covercompass-production host=covercompass.example cluster=${CLUSTER_NAME:-covercompass}
policies=platform/kyverno-production
unsigned=docker.io/nginxinc/nginx-unprivileged
unsigned_digest=$(sed -n 's/^FROM nginxinc.*@\(sha256:[0-9a-f]*\).*/\1/p' Dockerfile)
fail() { echo "FAILED: $1" >&2; exit 1; }
# Runs a command every 2 seconds until it succeeds. Usage: until_ok <seconds> <command...>
until_ok() {
  local end=$((SECONDS + $1))
  shift
  until "$@"; do ((SECONDS < end)) || return 1; sleep 2; done
}

kubectl apply --server-side --force-conflicts -k platform/kyverno >/dev/null
kubectl apply --server-side --force-conflicts -f platform/falco/falco.yaml >/dev/null 2>&1
bash scripts/prepare-namespace.sh "$ns"
bash scripts/set-flag.sh production on --cluster >/dev/null
if ! kubectl -n "$ns" get rollout covercompass >/dev/null 2>&1; then
  app=${IMAGE:-covercompass-web:security}
  if [[ -z ${IMAGE:-} ]]; then
    docker build --quiet --provenance=false -t "$app" . >/dev/null
    kind load docker-image "$app" --name "$cluster"
  fi
  bash scripts/render.sh demo "$app" security | kubectl apply -f - >/dev/null
fi
for target in kyverno/deploy/kyverno-admission-controller falco/ds/falco; do
  kubectl -n "${target%%/*}" rollout status "${target#*/}" --timeout=240s
done
kubectl -n "$ns" wait --for=condition=Available --timeout=180s rollout/covercompass >/dev/null

quote() {
  curl -s -o /dev/null -w '%{http_code}' --max-time 5 -X POST -H "Host: $host" \
    http://localhost:8080/api/quotes
}
quote_is() { [[ $(quote) == "$1" ]]; }
pods() { kubectl -n "$ns" get pods -l app=covercompass -o jsonpath='{range .items[*]}{.metadata.uid}{" "}{.status.containerStatuses[0].restartCount}{"\n"}{end}' | sort; }

echo "1. Feature flag"
until_ok 60 quote_is 201 || fail "quotes are not accepted at the start (got $(quote))"
before=$(pods)
bash scripts/set-flag.sh production off --cluster >/dev/null
trap 'bash scripts/set-flag.sh production on --cluster >/dev/null' EXIT

echo "2. Shell in the app container"
pod=$(kubectl -n "$ns" get pods -l app=covercompass -o jsonpath='{.items[0].metadata.name}')
since=$(date -u +%FT%TZ)
kubectl -n "$ns" exec "$pod" -- sh -c true
alerted() {
  local alert
  alert=$(kubectl -n falco logs ds/falco -c falco --since-time="$since" |
    grep -F "$pod" | grep 'Shell started in the app container' || true)
  [[ -n $alert ]] && echo "  alert: ${alert%%$'\n'*}"
}
until_ok 60 alerted || fail "Falco did not report the shell"

echo "3. Signed images only"
trap 'kubectl delete --ignore-not-found -k "$policies" >/dev/null; bash scripts/set-flag.sh production on --cluster >/dev/null' EXIT
admit() { kubectl -n "$1" run signature-test --image="$2" --dry-run=server 2>&1; }
refused() { [[ $(admit "$1" "$2") == *"$3"* ]]; }
# The real policy, pointed at a public image that nobody signed for us.
sed -e "s|ghcr.io/hitendratest/covercompass-demo|$unsigned|" -e '/credentials:/d' -e '/secrets: \[/d' \
  "$policies/signed-image.yaml" | kubectl apply -f - >/dev/null
until_ok 60 refused default "$unsigned@$unsigned_digest" 'not signed by the release workflow' ||
  fail "an unsigned image was admitted: $(admit default "$unsigned@$unsigned_digest")"
echo "  refused: unsigned image"
kubectl apply -f "$policies/only-our-image.yaml" >/dev/null
until_ok 60 refused "$ns" busybox:1 'may run in this namespace' || fail "another image was admitted"
echo "  refused: another image in the app namespace"

if [[ -n ${IMAGE:-} && -n ${GHCR_TOKEN:-} ]]; then
  bash scripts/prepare-namespace.sh kyverno
  kubectl delete -f "$policies/signed-image.yaml" >/dev/null
  kubectl apply -f "$policies/signed-image.yaml" >/dev/null
  # The signature is on the whole package entry. The build for one platform inside it has none.
  child=$(docker buildx imagetools inspect --raw "$IMAGE" | jq -r '.manifests[0].digest')
  until_ok 60 refused "$ns" "${IMAGE%@*}@$child" 'not signed by the release workflow' ||
    fail "an unsigned digest was admitted: $(admit "$ns" "${IMAGE%@*}@$child")"
  echo "  refused: unsigned digest from our own package"
  [[ $(admit "$ns" "$IMAGE") == *created* ]] || fail "the signed image was refused: $(admit "$ns" "$IMAGE")"
  echo "  admitted: the signed image"
fi

echo "4. The flag reached the running pods"
until_ok 150 quote_is 403 || fail "quotes are still accepted"
[[ $(pods) == "$before" ]] || fail "a pod was replaced or restarted"
echo "  quotes are off, with the same pods and no restart"
echo "Passed."
