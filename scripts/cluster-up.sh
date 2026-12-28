#!/usr/bin/env bash
# Creates a local kind cluster with Traefik, Prometheus, Argo Rollouts and the demo outbox.
# If the cluster already exists it is reused.
set -euo pipefail
cd "$(dirname "$0")/.."
name=${CLUSTER_NAME:-covercompass}
if ! kind get clusters 2>/dev/null | grep -qx "$name"; then
  kind create cluster --name "$name" --config "${KIND_CONFIG:-platform/kind.yaml}" --wait 90s
fi
kubectl config use-context "kind-$name" >/dev/null

apply() { kubectl apply --server-side --force-conflicts "$@" >/dev/null; }
apply -k platform/traefik
apply -f platform/prometheus/prometheus.yaml
apply -f platform/outbox/outbox.yaml
apply -k platform/argo-rollouts-demo
kubectl wait --for=condition=Established --timeout=60s \
  crd/rollouts.argoproj.io crd/traefikservices.traefik.io >/dev/null
for target in traefik/traefik monitoring/prometheus monitoring/outbox argo-rollouts/argo-rollouts; do
  kubectl -n "${target%/*}" rollout status "deploy/${target#*/}" --timeout=180s
done
