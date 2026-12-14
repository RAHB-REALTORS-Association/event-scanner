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
  Authenticated admin batches or explicitly enabled trusted automatic snapshots
  from accepted event-scoped receipts authorize
  jobs, including historical/offline-synced numeric ticket IDs. Preview membership
  is immutable; start requires fresh Cornerstone/session proof and typed live
  confirmation for manual live starts. Automatic live also needs separate trusted
  auto-write opt-in. No arbitrary client ticket list may authorize writes.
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
- DATA_DIR/scans.sqlite schema v6 stores capture separately from attendance jobs.
  Test migrations from supported older versions and preserve existing records.
- Synthetic preview data and local fixtures only unless a real inspection or
  controlled test is explicitly authorized. Do not deploy or push without scope.
- Read CODEX_HANDOFF.md, INTEGRATION.md and README.md for current limits and changed-file reasons.

## Current delivery authority — 2026-12-10

Commit/push only integrate-agentbook-checkin and prepare a draft PR into main for
another developer to review. Do not merge or push main, deploy, publish releases,
enable production writes or send separate external messages. Persistent settings
remain off/no/automatic-off. Read docs/DEVELOPER_HANDOFF.md, docs/BLUEPRINT.md and
docs/OPERATIONS.md for current responsibilities, deliberate gaps and recovery.
Dated historical reports do not grant active attendance/replay authority.

## Scheduler and observed event initialization

Schema6 adds durable receipts and due/pause state. Automatic collection enrolls
new accepted numeric scans only, never historical backfill. Collect every five
minutes while busy; bounded event snapshots await serial activation. Intake
continues during login pause; failed preflight pauses collection/activation.
Rearm/restart never replay failed reservations. Clear/restart preserve history;
started work freezes for review. UTC start provision is not daily identity/reset.

Search navigation/read-back passively waits for the observed exact same-origin
/api/proxy/acc/events/details/<event> response (HTTP200, completed body, render).
DOMContentLoaded is not readiness. Do not call attendance APIs or use global
network-idle. Native-scroll detachment BEFORE row click may re-search once after
session/no-modal/same-event checks and fresh exact status/header read. Never retry
row clicks or submits. Missing/replaced modal identity after independent read stops
in inspect/live. All existing QR and one-attempt safeguards remain in force.

## Completed test authorization and current verification

The user explicitly approved one separate local cycle for three older reset dummy
registrations after prior outcomes were proven known (two verified successes, one
never-submitted review; no uncertain prior live outcomes). Each submitted once
and independently confirmed present, including a separate final browser read.
Original histories and the new automatic-live-cycle-2026-12-09-1 audit/database are
immutable no-replay records. That one-time authority is exhausted: no reset,
restart or resend is authorized by this commit/draft PR.

Latest full verification: 85 Node / 117 Python; 19 scheduler cases include1000 tickets.
Local image/container smoke passed. Real capture through final worker confirmation
took 5 min 33.502 s for three tickets; no throughput/SLA claim. Temporary write service
stopped; production/automatic off. No production URL or named support owner was
supplied; do not guess. Existing shared-PIN/single-replica pilot exceptions are
explicitly documented. Backup/restore and future activation require separate scope.
