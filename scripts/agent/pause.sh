#!/usr/bin/env bash
# Stops or restarts all agents. Pausing blocks new runs first, then cancels the running ones and
# waits until they have ended. Labels added during a pause are not picked up later.
# Usage: scripts/agent/pause.sh <pause|resume>    (needs GITHUB_REPOSITORY and a GitHub CLI login)
set -euo pipefail
action=$1
workflows=(agent.yml) # every workflow that starts an agent
api=repos/${GITHUB_REPOSITORY:?}/actions
case $action in
  pause) verb=disable wanted=disabled_manually ;;
  resume) verb=enable wanted=active ;;
  *) echo "Usage: $0 <pause|resume>" >&2; exit 1 ;;
esac

state() { gh api "$api/workflows/$1" --jq .state; }
for workflow in "${workflows[@]}"; do
  [[ $(state "$workflow") == "$wanted" ]] || gh api -X PUT "$api/workflows/$workflow/$verb"
  [[ $(state "$workflow") == "$wanted" ]] || { echo "$workflow is not $wanted" >&2; exit 1; }
done
[[ $action == pause ]] || { echo "Agents can start again"; exit 0; }

active() {
  local workflow status
  for workflow in "${workflows[@]}"; do
    for status in in_progress queued waiting pending requested; do
      gh api --paginate "$api/workflows/$workflow/runs?status=$status&per_page=100" --jq '.workflow_runs[].id'
    done
  done | sort -u
}
cancelled=" "
for try in $(seq 30); do
  runs=$(active)
  [[ -n $runs ]] || { echo "All agents are paused and none is running"; exit 0; }
  for run in $runs; do
    # Once is enough. The job that records the run still finishes. After two minutes, force it.
    if [[ $cancelled != *" $run "* ]]; then
      echo "Cancelling run $run"
      gh api -X POST "$api/runs/$run/cancel" > /dev/null || true # it may just have ended
      cancelled+="$run "
    elif ((try == 24)); then
      echo "Forcing run $run to stop"
      gh api -X POST "$api/runs/$run/force-cancel" > /dev/null || true
    fi
  done
  sleep "${WAIT:-5}"
done
echo "New runs are blocked, but these are still active: $runs" >&2
exit 1
