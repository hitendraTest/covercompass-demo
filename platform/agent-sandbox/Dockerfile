# The image every ticket runs in, both for the agent and for its outbound proxy.
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
RUN apk add --no-cache bash git ripgrep \
  && adduser -D -H -u 10001 agent \
  && mkdir /work && chown agent /work
COPY package.json package-lock.json /opt/tools/
RUN npm ci --prefix /opt/tools --ignore-scripts --no-audit --no-fund \
  && ln -s /opt/tools/node_modules/.bin/codex /usr/local/bin/codex && codex --version
COPY *.sh *.mjs allowlist.txt codex.toml agent-instructions.md /opt/sandbox/
USER 10001
WORKDIR /work
