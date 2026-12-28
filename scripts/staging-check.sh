#!/usr/bin/env bash
# Smoke, contract and load checks against a running environment.
# Usage: scripts/staging-check.sh <base url> <expected commit> [host header]
set -euo pipefail
cd "$(dirname "$0")/.."
url=${1%/} commit=$2 host=${3:-}
header=() && [[ -n $host ]] && header=(-H "Host: $host")
get() { curl -fsS --max-time 10 ${header[@]+"${header[@]}"} "$@"; }

echo "Smoke: waiting for commit $commit"
for _ in $(seq 60); do
  live=$(get "$url/version.json" 2>/dev/null | sed -n 's/.*"commit":"\([^"]*\)".*/\1/p') || true
  [[ $live == "$commit" ]] && break
  sleep 5
done
[[ $live == "$commit" ]] || { echo "Still serving '${live:-nothing}'" >&2; exit 1; }
script=$(get "$url/" | grep -o '/assets/[^"]*\.js' | head -1)
[[ -n $script ]] || { echo "index.html has no script" >&2; exit 1; }
get "$url$script" -o /dev/null
echo "Smoke: ok"

# This app has no database. When a service with one joins, run its migration check here:
# apply the migration to a copy, then run the previous version against the new schema.
echo "Contract: POST /api/quotes matches docs/architecture/openapi-phase1.yaml"
reply=$(get -X POST "$url/api/quotes" -H 'Content-Type: application/json' -w ' %{http_code}' \
  -d '{"clientName":"Staging check","coverType":"property","sumInsured":250000}')
[[ $reply == *'"reference":'*'"status":"received"'*' 201' ]] || { echo "Got: $reply" >&2; exit 1; }
echo "Contract: ok"

echo "Load: 30 seconds"
docker run --rm -i --network host -e BASE_URL="$url" -e HOST_HEADER="$host" -e DURATION=30s \
  "${K6_IMAGE:-grafana/k6:2.4.0}" run --quiet - < tests/load.js
