#!/usr/bin/env bash
# Builds the app for Netlify, with the two small files that the container adds itself.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
printf '{"commit":"%s"}\n' "${COMMIT_REF:-local}" > dist/version.json
echo '{"quoteSubmission":true}' > dist/flags.json
