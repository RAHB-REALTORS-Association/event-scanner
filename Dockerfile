FROM node:24-bookworm-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund \
    && install -d -m 0750 -o node -g node /app/data

# Optional AgentBook runtime stays in the same single-service deployment.
USER root
COPY agentbook/requirements.txt /tmp/agentbook-requirements.txt
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv libatomic1 tini \
    && python3 -m venv /opt/agentbook-venv \
    && /opt/agentbook-venv/bin/pip install --no-cache-dir -r /tmp/agentbook-requirements.txt \
    && PLAYWRIGHT_BROWSERS_PATH=/opt/agentbook-browsers /opt/agentbook-venv/bin/python -m playwright install --with-deps chromium \
    && chmod -R a+rX /opt/agentbook-browsers \
    && rm -rf /var/lib/apt/lists/* /tmp/agentbook-requirements.txt
COPY agentbook/ ./agentbook/
COPY server.js access.js http.js scans.js attendance.js ./
COPY public/ ./public/
ENV AGENTBOOK_MODE=off AGENTBOOK_CONFIRM_WRITES=no AGENTBOOK_PYTHON=/opt/agentbook-venv/bin/python PLAYWRIGHT_BROWSERS_PATH=/opt/agentbook-browsers
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/app/data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e 'fetch("http://127.0.0.1:" + process.env.PORT + "/api/status", { signal: AbortSignal.timeout(4000) }).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))'
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "server.js"]
