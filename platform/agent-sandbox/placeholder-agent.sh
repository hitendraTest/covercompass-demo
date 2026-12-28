#!/bin/sh
# PLACEHOLDER. Stands in for the real agent and calls no AI service.
# Reads the cleaned ticket from standard input and writes one harmless file.
set -eu
number=$(node -p 'Number(JSON.parse(require("fs").readFileSync(0, "utf8")).number)')
mkdir -p docs/agent
printf '# Ticket %s\n\nWritten by the placeholder agent.\n' "$number" > "docs/agent/ticket-$number.md"
