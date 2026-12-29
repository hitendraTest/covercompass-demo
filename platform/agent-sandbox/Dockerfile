# The image every ticket runs in, both for the agent and for its outbound proxy.
FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400
RUN apk add --no-cache bash git ripgrep \
  && adduser -D -H -u 10001 agent \
  && mkdir /work && chown agent /work
COPY package.json package-lock.json /opt/tools/
RUN npm ci --prefix /opt/tools --ignore-scripts --no-audit --no-fund \
  && ln -s /opt/tools/node_modules/.bin/codex /usr/local/bin/codex && codex --version
COPY *.sh *.mjs allowlist.txt codex.toml agent-instructions.md /opt/sandbox/
USER 10001
WORKDIR /work
