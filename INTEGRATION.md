# Cornerstone integration review and handoff

## Delivered boundary

User requested review of teammate event-scanner and combination with the sibling
cornerstone-checkin logic. Branch: codex/integrate-agentbook-checkin, based on main.
The repository was clean before work. Existing architecture and scanner experience
are retained; no rewrite, new network service, Redis or database replacement.

The existing app already supplied offline IndexedDB capture/sync, scanner suffix
handling, local camera decoding, separate operator/admin PIN sessions, event
allowlisting, SQLite migration/duplicate protection, CSV, and a non-root container
with health check. It records capture, not AgentBook attendance.

The integration adds an optional serial Python subprocess per inspection. stdin
contains a bounded event/ticket JSON request, never a client-selected mode or URL.
The Python boundary revalidates identities and constructs only the approved
AgentBook URL, then calls inspect mode explicitly. Node also rejects live mode.
The child inherits only required runtime/browser settings, not the operator/admin
PINs. Output is bounded, timed out, and mapped to stable safe messages. CLI failures
cannot turn an inspected ticket into a new successful check-in.

Reused adapter behavior: session expiry detection, observed account-switcher
selection/verification of Cornerstone, exact ticket and Present-column checks,
QR modal and Attendees fallback, independent query-free saved-status read,
already-present handling, one-attempt submission/read-back primitives retained
behind the hard-disabled live gate, and stage timings. The source is sibling
cornerstone-checkin/app/worker.py at integration time. No credentials, .env,
private sessions, real tickets, screenshots, logs or databases were copied.

## Persistence and API

SQLite user_version is now v3. The compatibility migration preserves either
previous v2 shape (main had cleared_scan_ids; integration had attendance_jobs),
adding only missing tables atomically. attendance_jobs is keyed by event/ticket. An
accepted new numeric ticket enqueues one inspection in the same capture transaction
only when inspect mode is explicitly enabled. Duplicate receipts reference the
same canonical job. Unsupported bare/non-numeric IDs remain valid capture records
but are not sent to AgentBook. Existing historical receipts are never backfilled.

Statuses: queued, processing, inspected, already_present, review, session_expired,
paused, unsupported. Absence of an inspection is off/not checked. Results and
numeric timing fields persist; raw child errors and personal content do not.
Restarted processing jobs become review, never replay. Expiry pauses queued jobs
and new inspection jobs durably. Capture/offline sync continues independently.
An operator-authenticated POST /api/attendance/status returns results for bounded
scan IDs. Admin log lists attendance separately; CSV contract remains unchanged.

## Configuration, recovery and limitations

AGENTBOOK_MODE defaults off and accepts only off/inspect. AGENTBOOK_PYTHON selects
the Python executable. AGENTBOOK_STORAGE_STATE is a private runtime file. See
.env.example for headless/modal wait/diagnostics settings. Docker installs Python
and Playwright/Chromium in fixed paths and still runs the service as node.

Authorized login helper selects/verifies Cornerstone twice and atomically writes
mode-0600 state. After authorized re-login, Admin → Resume AgentBook inspections verifies the saved
session and Cornerstone twice before requeuing only session_expired/paused jobs.
The asynchronous recovery state is admin-only. A failed probe leaves jobs paused.
Review jobs are never replayed. Do not delete history, change scan IDs, or edit
statuses to bypass review/duplicate protections. No live
endpoint is exposed. Unix adapters use an isolated process group; deadlines/output
overflow terminate the group and wait for child close. Container tini reaps orphan
processes; server shutdown terminates active adapters. Windows descendant cleanup
is not certified; the supported deployment remains the Linux container. A prior controlled real write in the sibling project does
not validate this combined app for production writes.

The app remains a single-instance pilot. PINs are shared role secrets, not staff
SSO/individual attribution. Full append-only audit history, production backup/
restore verification, CI/versioned releases and multi-station performance testing
remain out of scope for this merge. The Cornerstone blueprint is applied through
safe defaults, clear authority/status separation, a modular monolith, versioned
migrations, denied-access tests, privacy and persistent storage. Full production
conformance is not claimed.

Back up with SQLite's online backup mechanism and test the backup on a copy before
upgrade. Migration is additive but old scanner releases reject user_version=3.
Do not change PRAGMA user_version to force rollback. Rollback needs a verified
pre-upgrade backup and reconciliation/export of newer receipts; restoring a backup
can lose newer data. Never detach the production volume to fix a release.

## Verification

Baseline after npm ci: 4 Node tests passed (initial run lacked jsqr).
Integrated Node tests cover authorization, v0/v1 migrations, canonical duplicate
inspection, capture-only behavior, expiry pausing, unsupported IDs, crashes,
restart recovery and rejection of fabricated success. Imported Python tests cover
ticket/modal/status/instance safety, independent reads, expiry and click timeout
handling against local/intercepted browser fixtures. Node-to-Python protocol smoke
rejects malformed input before browser launch. No real AgentBook action is used
for integration tests. A synthetic localhost UI scan displayed Ticket logged and
AgentBook not checked separately. No existing service/data was altered.

Container build initially exposed a missing libatomic.so.1 on ARM. libatomic1
was added to the image before installing Chromium. Final build/smoke results are
recorded below when complete.

## Changed-file manifest

- `.dockerignore` — include only the new adapter/runtime sources in the build; exclude private state and tests.
- `.env.example` — document optional off/inspect mode and private runtime configuration.
- `.gitignore` — exclude auth state, diagnostics and Python caches/environments.
- `AGENTS.md` — project safety, persistence, testing and operational rules.
- `Dockerfile` — package Node plus pinned Playwright/Chromium, ARM runtime library and init/reaping; retain non-root service.
- `INTEGRATION.md` — review, design, verification, migration/rollback limits and full file manifest.
- `README.md` — combined setup, separate capture/attendance meanings and verified re-login recovery.
- `agentbook/__init__.py` — Python package for the observed-UI adapter.
- `agentbook/bootstrap.py` — operator-controlled login/2FA, repeated Cornerstone verification and atomic private state save.
- `agentbook/inspect.py` — bounded stdin protocol forcing inspect mode and sanitized result output.
- `agentbook/probe.py` — fresh authorized-session and Cornerstone verification for recovery, without attendance actions.
- `agentbook/requirements-dev.txt` — document adapter test dependencies.
- `agentbook/requirements.txt` — pin the Playwright runtime.
- `agentbook/tests/test_attendance_status.py` — port atomic status/read-back/timeout browser fixtures.
- `agentbook/tests/test_fallback.py` — port exact-ticket fallback and ambiguity tests.
- `agentbook/tests/test_instance.py` — port observed account-switcher browser fixtures.
- `agentbook/tests/test_modal_routing.py` — port automatic modal and wrong-ticket isolation tests.
- `agentbook/tests/test_probe.py` — probe success/expiry, client mode rejection and input-size regressions.
- `agentbook/tests/test_safety.py` — port submission/no-retry/live-gate tests while Node owns queue coverage.
- `agentbook/tests/test_session_detection.py` — port expiry and already-present modal behavior tests.
- `agentbook/tests/test_submit_diagnostic.py` — port read-only diagnostic/trial-click checks.
- `agentbook/tests/test_ticket.py` — port strict approved-QR parsing tests.
- `agentbook/worker.py` — port the sibling adapter with session/instance/exact-ticket/persistence/timeout safeguards; live gate retained.
- `attendance.js` — inspect-only subprocess protocol, bounded process-group cleanup, serial worker and verified recovery.
- `public/admin.html` — separate attendance column and admin recovery control.
- `public/admin.js` — display independent attendance status and asynchronous verified-session recovery.
- `public/app.js` — show attendance separately from offline queue/server capture result.
- `public/attendance-ui.js` — shared explicit attendance labels with safe unknown fallback.
- `public/sw.js` — cache the new shared UI module for offline shell compatibility.
- `pytest.ini` — configure the imported Python adapter test suite and async fixture scope.
- `scans.js` — transactional schema v2, canonical inspection jobs, durable pauses/recovery and status reads.
- `server.js` — wire inspection worker and authenticated operator/admin status/recovery APIs; clean shutdown.
- `test/access-and-scans.test.js` — extend real HTTP permission/migration tests to status/recovery APIs.
- `test/attendance.test.js` — new jobs, deduplication, migrations, recovery, no false success and real process cleanup/privacy tests.

## Final checks

- Node: 16 tests passed; Python: 54 tests passed.
- Node-to-Python protocol smoke passed with malformed input rejected before launch.
- Code review found and resolved verified-session recovery and descendant cleanup;
  follow-up static review found no remaining important issues.
- Docker build passed after adding libatomic1 for ARM and tini for reaping.
- Disposable container smoke passed: node UID 1000, health, PIN API, capture-only
  status, SQLite receipt persistence after restart, headless Chromium local fixture.
  No host port, production volume, credentials or real AgentBook calls were used.
- Synthetic localhost operator UI displayed Ticket logged / AgentBook not checked.
  Admin UI displayed the attendance column and disabled recovery while mode was
  off; 390px responsive check had no document overflow. Viewport was restored.
- Live writes remain disabled, and no deployment or remote push was performed.

Local image tag: event-scanner:agentbook-inspect (unreleased test build only).
A mounted private session must be readable by container node UID 1000 through
restricted ownership/ACLs; do not make credentials globally readable to fix access.

## Merge of updated main (6694284)

Combined the three pulled main commits with the previous integration commit
25fee0d locally on codex/integrate-agentbook-checkin. No push or change to main.
Preserved kiosk/camera wake lock, admin filters/sorting/column preferences,
confirmed log clearing and CSV snapshot behavior alongside AgentBook inspection.

Conflict resolution and additional checks:
- scans.js: monotonic schema3 supports both schema2 histories without deleting
  scan receipts, cleared-ID tombstones or attendance review locks. Capture clear
  retains attendance history and moves pending inspections to review.
- public/log-table.js: AgentBook attendance is a separately selectable column;
  it is not offered as a server sort the API does not support.
- public/admin.html and public/admin.js: dynamic table, filters, clear confirmation
  and verified-session resume coexist. Clear confirmation states attendance is
  unchanged and review locks remain.
- public/app.js and public/attendance-ui.js: kiosk/wake-lock behavior is retained;
  capture alone never claims verified attendance. Identical attendance polls do
  not postpone the kiosk reset timer.
- public/sw.js and server.js: both kiosk and attendance assets are cached/served,
  including /kiosk-assets/attendance-ui.js for a cold kiosk startup.
- test/attendance.test.js: both schema2 upgrade histories and clear/no-replay tests.
- test/attendance-ui.test.js (new): fake-clock kiosk reset regression.
- test/access-and-scans.test.js: cold kiosk module-import graph regression.
- AGENTS.md and INTEGRATION.md: updated schema and merge handoff.

Main-supplied changes also include access.js, public/camera.js, public/index.html,
public/kiosk.html, public/styles.css, public/ticket.js, public/wake-lock.js and
README.md; these are preserved. No AgentBook writes or real-data tests occur in
the merge validation. Final verification results are recorded at handoff.

Merge verification: 24 Node tests, 54 Python tests, syntax checks, final static
review, container build and disposable-container smoke all passed. Cold kiosk
unlock and combined admin filters/attendance UI were also checked with synthetic
local data. No real attendance writes, production database changes or pushes.
