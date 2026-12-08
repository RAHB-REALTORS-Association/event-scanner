# Event Scanner — Cornerstone integration

Preserve the existing offline capture, PIN role boundaries, event allowlist,
CSV meaning, persistent SQLite volume and single-instance deployment.

- Run npm ci, npm test, and the Python adapter tests before claiming completion.
- Optional adapter setup: python3 -m venv .venv; install agentbook/requirements-dev.txt;
  install Playwright Chromium; run .venv/bin/python -m pytest -q.
- User authorized guarded live support on 2026-11-20, then explicitly limited this
  work to local tests. Defaults stay off; no deployment settings may change.
  Real attendance changes require a separately approved dummy-ticket test. Live requires server mode, explicit opt-in,
  configured private session and event allowlist; never infer opt-in from a client.
- 2026-12-08 request supersedes scan-triggered/fresh-full-QR authorization:
  scanner assets must match upstream main; capture NEVER enqueues attendance.
  Only authenticated admin batches from accepted event-scoped receipts authorize
  jobs, including historical/offline-synced numeric ticket IDs. Preview membership
  is immutable; start requires fresh Cornerstone/session proof and typed live
  confirmation. No arbitrary client ticket list may authorize writes.
- Modes and canonical locks remain immutable. Inspection history is not promoted.
  Only proven never-attempted input rejections may be replaced by a new approved
  batch. Uncertain outcomes and verified jobs cannot be resubmitted.
- Headless login uses AGENTBOOK_USERNAME/PASSWORD masked runtime secrets. Never
  return them through APIs, log them, store them in SQLite or pass them to ticket
  workers. Verify/reuse private state first, then at most one password attempt per
  minute when an admin action needs it. Stop on 2FA/CAPTCHA or unverified instance.
  Save state atomically as 0600 only after repeated observed Cornerstone proof.
- Process only approved AgentBook event/ticket identities. Verify the authorized
  Cornerstone instance through the observed account-switcher UI, not generic text.
- Preserve QR modal and exact-ticket Attendees fallback. Ticket Number must be
  verified in column 2. Resolve the unique exact Present header and its numeric
  column ID atomically with the row status; custom ticket questions moved Present
  from 9 to 10 in the approved archived event. Do not assume a positional action.
  Missing/duplicate headers, columns or tickets stop safely.
- Persisted attendance requires a separate query-free read. A successful click,
  accepted scan, offline receipt or inspected modal is not a new check-in.
- Admin processing is search-first through the observed "Search by name or ticket
  number" field. Clear stale search state and wait for unfiltered roster data
  before filling. Only missing/no-exact-result search may use the existing QR
  route; ambiguity, expiry, unexpected modals and blocked actions stop instead.
- Reuse one serial browser only within the same immutable batch/event/mode. Each
  ticket still verifies Cornerstone/session and saved attendance on a new query-free
  page. The Node owner claims one durable job per correlated NDJSON request.
  Close on idle, scope change, review/expiry or shutdown. Normal closure sends EOF;
  timeout/protocol errors force cleanup. Never resend a timed-out request.
- Never retry uncertain submissions. Interrupted jobs remain review, and expiry
  pauses jobs durably. No automatic replay of old scans during upgrade.
- Never print/copy tokens, cookies, full QR URLs, attendee details or session JSON.
  Do not copy sibling private state, .env files, diagnostics or databases.
- DATA_DIR/scans.sqlite schema v5 stores capture separately from attendance jobs.
  Test migrations from supported older versions and preserve existing records.
- Synthetic preview data and local fixtures only unless a real inspection or
  controlled test is explicitly authorized. Do not deploy or push without scope.
- Read CODEX_HANDOFF.md, INTEGRATION.md and README.md for current limits and changed-file reasons.

## Current real-test pause
The operator confirmed the five supplied QR tickets are under Voided Attendees
and explicitly paused real AgentBook testing while another person tests. Do not
make further real login/inspection/restore/unvoid/attendance calls until the user
resumes that testing. Local fixture/build work is permitted. Keep off/no defaults,
all private session/input files and prior no-replay locks intact.
