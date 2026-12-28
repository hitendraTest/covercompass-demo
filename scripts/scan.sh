#!/usr/bin/env bash
# Scans a git repository for leaked secrets (Gitleaks, all commits), unsafe code (Semgrep) and
# vulnerable packages or unsafe configuration (Trivy). Fails when any of them finds something or
# cannot run. Comments in the code cannot hide a finding: exceptions belong in
# platform/scanners/trivyignore.yaml or .gitleaksignore, where a code owner must approve them.
# Usage: scripts/scan.sh [folder]      (needs Docker and internet access)
set -euo pipefail
cd "$(dirname "$0")/.."
target=$(cd "${1:-.}" && pwd)
scanners=$PWD/platform/scanners
logs=$(mktemp -d)
trap 'rm -rf "$logs"' EXIT

image() { sed -n "s/^FROM \(.*\) AS $1\$/\1/p" "$scanners/Dockerfile"; }
run() { docker run --rm --cap-drop ALL --security-opt no-new-privileges -v "$target:/src:ro" -w /src "$@"; }

# "first-parent" also shows what a merge commit itself adds, which git log leaves out by default.
gitleaks() {
  run --network none "$(image gitleaks)" git --redact --verbose --no-banner --no-color \
    --ignore-gitleaks-allow --log-opts="--all --full-history --diff-merges=first-parent" /src
}
# The rules come from the Semgrep registry at the time of the run. No code or metrics are sent.
# Trivy judges how pods are hardened, so the same rules are left out here.
semgrep() {
  local pods=yaml.kubernetes.security
  run -v "$scanners/semgrep.yaml:/rules.yaml:ro" "$(image semgrep)" semgrep scan --error --metrics off --disable-version-check --disable-nosem \
    --exclude-rule $pods.run-as-non-root.run-as-non-root \
    --exclude-rule $pods.allow-privilege-escalation.allow-privilege-escalation \
    --exclude-rule $pods.allow-privilege-escalation-no-securitycontext.allow-privilege-escalation-no-securitycontext \
    --max-target-bytes 0 --exclude /node_modules --exclude /dist \
    --config /rules.yaml --config p/default --config p/typescript --config p/react \
    --config p/security-audit --config p/github-actions --config p/dockerfile .
}
trivy() {
  # The volume keeps the vulnerability database, which Trivy refreshes once a day. Two scans that
  # download it at the same moment break it, so the lock lets them take turns.
  run -v covercompass-trivy:/root/.cache -v "$scanners/trivyignore.yaml:/trivyignore.yaml:ro" \
    --entrypoint flock "$(image trivy)" /root/.cache/lock trivy fs \
    --scanners vuln,misconfig --severity HIGH,CRITICAL --ignore-unfixed --include-dev-deps \
    --exit-code 1 --ignorefile /trivyignore.yaml --skip-dirs node_modules --skip-dirs dist \
    --quiet --disable-telemetry --skip-version-check .
}

# A scanner passes when it sees no files, so first make sure that Docker can read the folder.
run --network none --entrypoint test "$(image gitleaks)" -e /src/.git ||
  { echo "Docker cannot see a git repository in $target" >&2; exit 1; }

names=(gitleaks semgrep trivy) pids=() failed=()
for name in "${names[@]}"; do
  "$name" > "$logs/$name" 2>&1 &
  pids+=($!)
done
for i in "${!names[@]}"; do
  name=${names[i]} result=passed
  wait "${pids[i]}" || { result=FAILED && failed+=("$name"); }
  echo "=== $name: $result"
  cat "$logs/$name"
done
[[ ${#failed[@]} -eq 0 ]] || { echo "Failed: ${failed[*]}" >&2; exit 1; }
echo "All scans passed"
