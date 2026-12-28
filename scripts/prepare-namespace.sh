#!/usr/bin/env bash
# Creates a namespace and, when GHCR_TOKEN is set, the secret that lets it pull private images.
# Usage: scripts/prepare-namespace.sh <namespace>
set -euo pipefail
namespace=$1
kubectl create namespace "$namespace" --dry-run=client -o yaml | kubectl apply -f - >/dev/null
if [[ -n ${GHCR_TOKEN:-} ]]; then
  kubectl -n "$namespace" create secret docker-registry ghcr-pull --docker-server=ghcr.io \
    --docker-username="${GHCR_USER:?}" --docker-password="$GHCR_TOKEN" \
    --dry-run=client -o yaml | kubectl apply -f - >/dev/null
fi
