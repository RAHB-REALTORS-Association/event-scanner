# Event Scanner — Cornerstone integration

Preserve the existing offline capture, PIN role boundaries, event allowlist,
CSV meaning, persistent SQLite volume and single-instance deployment.

- Run npm ci, npm test, and the Python adapter tests before claiming completion.
- Optional adapter setup: python3 -m venv .venv; install agentbook/requirements-dev.txt;
  install Playwright Chromium; run .venv/bin/python -m pytest -q.
- User authorized guarded live support on 2026-11-20, then explicitly limited this
  work to local tests. Defaults stay off; no deployment settings or real attendance
  may change during local validation. Live requires server mode, explicit opt-in,
  configured private session and event allowlist; never infer opt-in from a client.
- Jobs retain immutable inspect/live modes. Do not promote inspect/offline backlog
  into writes. Only a fresh full approved QR may create a new live job. Proven
  never-attempted input rejections may be replaced by a fresh eligible QR; uncertain
  live review locks can never be replaced or replayed.
- Process only approved AgentBook event/ticket identities. Verify the authorized
  Cornerstone instance through the observed account-switcher UI, not generic text.
- Preserve QR modal and exact-ticket Attendees fallback. Match columns 2 and 9
  with their observed headers. Unknown/ambiguous states stop safely.
- Persisted attendance requires a separate query-free read. A successful click,
  accepted scan, offline receipt or inspected modal is not a new check-in.
- Never retry uncertain submissions. Interrupted jobs remain review, and expiry
  pauses jobs durably. No automatic replay of old scans during upgrade.
- Never print/copy tokens, cookies, full QR URLs, attendee details or session JSON.
  Do not copy sibling private state, .env files, diagnostics or databases.
- DATA_DIR/scans.sqlite schema v4 stores capture separately from attendance jobs.
  Test migrations from supported older versions and preserve existing records.
- Synthetic preview data and local fixtures only unless a real inspection or
  controlled test is explicitly authorized. Do not deploy or push without scope.
- Read INTEGRATION.md and README.md for current limits and changed-file reasons.
