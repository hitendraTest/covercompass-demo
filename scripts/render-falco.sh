#!/usr/bin/env bash
# Writes platform/falco/falco.yaml from the official Helm chart and platform/falco/values.yaml.
# Needed only after changing the values or the version. Uses Helm in a container.
set -euo pipefail
cd "$(dirname "$0")/.."
chart=9.2.2 # Falco 0.45.2
helm=alpine/helm@sha256:7a67b35df96f2ebc295072d4748a82853224c8ea70eed5aaddc107482d0589ba
{
  echo "# Written by scripts/render-falco.sh from the Falco chart $chart. Change values.yaml instead."
  echo "apiVersion: v1"
  echo "kind: Namespace"
  echo "metadata:"
  echo "  name: falco"
  docker run --rm -i "$helm" template falco falco --version "$chart" --namespace falco \
    --repo https://falcosecurity.github.io/charts --values - < platform/falco/values.yaml
} > platform/falco/falco.yaml.new
mv platform/falco/falco.yaml.new platform/falco/falco.yaml
