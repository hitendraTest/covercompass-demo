# The image every ticket runs in, both for the agent and for its outbound proxy.
FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400
RUN apk add --no-cache git \
  && adduser -D -H -u 10001 agent \
  && mkdir /work && chown agent /work
COPY placeholder-agent.sh checks.sh proxy.mjs allowlist.txt /opt/sandbox/
USER 10001
WORKDIR /work
