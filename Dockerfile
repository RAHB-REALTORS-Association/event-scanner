FROM node:24-trixie-slim AS dependencies

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM debian:trixie-slim

RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && apt-get install -y --no-install-recommends ca-certificates libatomic1 libstdc++6 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 1000 node \
    && useradd --uid 1000 --gid node --create-home --shell /usr/sbin/nologin node \
    && install -d -m 0750 -o node -g node /app/data

WORKDIR /app
COPY --from=dependencies /usr/local/bin/node /usr/local/bin/node
COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json ./
COPY agentbook/requirements.txt /tmp/agentbook-requirements.txt
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv libatomic1 tini \
    && python3 -m venv /opt/agentbook-venv \
    && /opt/agentbook-venv/bin/pip install --no-cache-dir -r /tmp/agentbook-requirements.txt \
    && PLAYWRIGHT_BROWSERS_PATH=/opt/agentbook-browsers /opt/agentbook-venv/bin/python -m playwright install --with-deps chromium \
    && chmod -R a+rX /opt/agentbook-browsers \
    && rm -rf /var/lib/apt/lists/* /tmp/agentbook-requirements.txt
COPY agentbook/ ./agentbook/
COPY server.js access.js http.js kiosk-content.js scans.js attendance.js batches.js batch-admin.js attendance-qr.js batch-runner.js automatic-batches.js ./
COPY public/ ./public/

ENV AGENTBOOK_MODE=off AGENTBOOK_CONFIRM_WRITES=no AGENTBOOK_PYTHON=/opt/agentbook-venv/bin/python PLAYWRIGHT_BROWSERS_PATH=/opt/agentbook-browsers
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/app/data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e 'fetch("http://127.0.0.1:" + process.env.PORT + "/api/status", { signal: AbortSignal.timeout(4000) }).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))'
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "server.js"]
