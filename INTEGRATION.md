# Current review delivery — integrate-agentbook-checkin

The user authorized commit/push of this branch and a draft PR into main for another
developer's review. No main merge/push, deployment or production-write activation.
Defaults remain off/no/automatic-off; completed dummy histories must not replay.

Start with [developer handoff](docs/DEVELOPER_HANDOFF.md),
[blueprint alignment](docs/BLUEPRINT.md), [operations](docs/OPERATIONS.md) and
[unreleased changes](CHANGELOG.md). Dated sections below are historical evidence,
not current test/replay permissions. Latest verification:85 Node/117 Python;
three real automatic dummy successes and independent final PRESENT checks.

---

# Latest verified automatic local cycle — recorded 2026-12-10

Three approved reset dummy tickets passed a real five-minute automatic batch,
one submission each with independent persisted verification and separate final
PRESENT checks. Temporary write process stopped; original history remains intact.
Persistent production mode off/no and automatic off. No merge/push/deployment.
Earlier failed timer/search sections below are historical; this is the current
controlled end-to-end evidence, not authorization for production activation.

[Results, timings and changed-file manifest](docs/verification/2026-12-10-automatic-live-cycle.md).

---

# Latest search-readiness fix — 2026-12-09

Fixed observed early event hydration and pre-click row detachment; modal identity
is rechecked after independent reads in inspect/live. All3 approved older tickets
passed real inspect-only correlated batch processing with unchanged attempt locks.
No attendance submitted. Defaults remain off/no/automatic off; no frontend changes
or merge/push/deployment. Earlier automatic-timer search review is historical;
real automatic LIVE attendance success is still not established.

[Current fix evidence and changed files](docs/verification/2026-12-09-search-review-fix.md).

---

# Latest automatic-batch integration — 2026-12-09

Schema6 adds default-off, opt-in five-minute scheduling with bounded event chunks,
durable paused receipts and a serial queue. Manual confirmation remains; trusted
scheduled processing requires separate server authorization. No frontend change.
Local85 Node/99 Python suites and container smoke passed. The real300-second
inspect-only test created one batch, then vendor search stopped for review before
submission. Production off/no, no merge/push/deployment. This remains a pilot.

[Current evidence, limits and file manifest](docs/verification/2026-12-09-automatic-batches.md).
Older integration sections below are historical; their schema5/manual-only
statements are superseded by the current opt-in schema6 behavior.

---

# Search-first update

## Search-first implementation — 2026-12-08

Admin batches now use exact ticket search first and the existing QR workflow as
fallback. The scanner and admin public assets are unchanged. One serial Python
browser lease is scoped to batch/event/mode; Node keeps durable per-ticket claims,
canonical locks, timing ownership and correlated single-job requests. A new
query-free page independently verifies every saved status. No client selects live.

Search clears stale filters, waits for unfiltered roster data, fills the observed
"Search by name or ticket number" input and validates the exact Ticket Number /
unique Present header together. It retries only read-only hydration recovery once.
Missing/no-result search may fall back to QR; ambiguity, expiry, blocked actions
or unrelated modals stop. A failed search is cleared before QR navigation, and
independent QR verification resets to a clean query-free unfiltered roster.
Native scrolling reveals only the matched row action. Modal identity and exactly
one real submission remain mandatory. Browser reuse can clear only the uniquely
identified prior ticket modal by query-free navigation, never an unrelated modal.

The serial child is bounded by request size, response size, correlation ID,
150-second per-ticket deadline and immutable event/mode. Timeouts/crashes/malformed
output become review without resending. Normal EOF releases Chromium, with a
five-second force cleanup fallback; scope change, idle, review/expiry and shutdown
close adapters. The child never receives login credentials or operator/admin PINs.

Baseline: 54 Node / 73 Python. Final local fixtures: 65 Node / 92 Python passed.
Real browser fixtures verify two distinct saved tickets with one submission each,
one main event-page load and independent read-backs; missing and broken-search
QR fallbacks, hydration/retained filters, ambiguity/expiry refusal and unrelated
modals are covered. Node tests cover canonical HTTP batches, correlation, timeout,
descendant cleanup, secret isolation, concurrent admission and graceful EOF.
The local image event-scanner:search-first-local built; disposable-container
smoke passed non-root startup, PIN/API denials, default off/no, preview, blocked
write start, receipt/batch persistence and packaged Python/batch/Chromium runtime.
Review found no important issues. No public/ file changed; schema stays v5.

Five supplied images decoded to five unique approved-shape QR tickets in one
event. Only canonical IDs and per-image results are stored privately as 0600
Git-ignored files. User clarified 45 minutes referred to agent usage, not a batch
rule; no ticket-delay or 45-minute application timer was added.

Real test status: read-only checks of all five returned review before submission.
The previous control ticket is one of them; its old success/no-replay marker is
retained. Fresh headless login/Cornerstone verification passed, but the normal
Attendees view did not expose those exact records. The unchanged pre-search
8fbbf28 worker reproduced BEFORE SUBMIT / review for the control as well.
The operator then confirmed the tickets are under Voided Attendees and that
another person is testing. The user explicitly paused real AgentBook testing.
Do not perform more login, inspection, restore/unvoid or attendance actions until
the user resumes that testing and confirms the approved targets/workflow.
No new attendance submission was attempted for any of these five. Keep identity
guards and old locks; do not treat missing active attendees as permission to
restore voided registrations or silently search another lifecycle view.

Production and persistent .env remain off/no. No deployment, push, real-data import
or production database change was made. The earlier controlled dummy success
below remains historical evidence, not a successful real search-first write test.

## Files changed for search-first processing

- `.dockerignore` — include the serial runtime modules while excluding private QR/session files.
- `AGENTS.md` — search/fallback, browser scope, independent verification and no-resend safety rules.
- `CODEX_HANDOFF.md` — current implementation, tests, real read-only outcome and pending external gate.
- `Dockerfile` — package the new server batch runner; retain off/no defaults and existing runtime.
- `INTEGRATION.md` — design/evidence/limits and this full file manifest.
- `README.md` — automatic admin search flow, session lifecycle, fallback and current test limitation.
- `agentbook/batch.py` — bounded serial NDJSON scope, one browser lease and duplicate-ticket refusal.
- `agentbook/tests/test_batch_protocol.py` — trusted mode/event/input gates and browser reuse/no-repeat coverage.
- `agentbook/tests/test_fallback.py` — existing fallback fixture supports native scrolling.
- `agentbook/tests/test_search.py` — exact search, hydration, prefix/ambiguity, expiry and modal-scope fixtures.
- `agentbook/tests/test_search_batch_flow.py` — real intercepted multi-ticket POST/read-back and QR fallback fixtures.
- `agentbook/worker.py` — search/hydration/scroll helpers, browser lease, QR fallback and independent verification.
- `attendance.js` — shared secret-isolated adapter spawning and idle runner closure hook.
- `batch-runner.js` — correlated serial requests, scoped reuse, deadlines, EOF and process-group cleanup.
- `docs/plans/2026-12-08-search-first-batches.md` — implementation plan and clarified usage-limit scope.
- `scans.js` — derive trusted owning batch identity for each durable claim without schema change.
- `server.js` — wire the serial runner only on the server/admin side.
- `test/batch-runner.test.js` — reuse, scope, correlation, secrets, timeouts, process cleanup and concurrency regressions.
- `test/live-api.test.js` — synthetic correlated one/two-ticket admin batches with denied operator writes.

---

# Current workflow — 2026-12-08

This update supersedes the historical scan-triggered integration below.
Local main is 0e9889b and was merged as 5c04f13 into the existing integration
branch. Upstream Debian Trixie and audio/haptic feedback changes are included.
The operator scanner assets match main byte-for-byte; AgentBook is admin/server
only. No deployment or real attendance has changed and defaults remain off/no.

The admin snapshots accepted scans for one allowed event, reviews the immutable
list, then starts inspect/live only after fresh session/Cornerstone verification.
Historical numeric ticket IDs are authorized by this explicit batch, superseding
the old fresh-full-QR rule. Duplicate/rejected scans cannot authorize attendance.
New arrivals need another snapshot. Canonical event/ticket/mode locks span all
batches and survive clears and restarts. Started batches freeze after restart;
uncertain or verified jobs cannot replay. Per-batch new-success percentiles use
only jobs that batch actually created. Shared PIN actors are identified as the
admin role; individual operator identity is not claimed.

User explicitly requested headless username/password login for server operation.
Private runtime secrets are supplied only to the login subprocess. The saved
session is probed/reused first; a single password attempt is allowed at most once
per minute when an admin action needs it. The vendor login form was first inspected read-only on 2026-12-08. Later, an
authorized real headless login and fresh Cornerstone session probe passed with
attendance writes disabled; runtime credentials were never disclosed.
The session is saved atomically as 0600 after repeated Cornerstone verification.
2FA/CAPTCHA, failed login, instance ambiguity and changed DOM block processing;
the standalone helper remains an authorized human fallback, never a bypass.

Baseline before changes: npm ci then 38 Node / 58 Python tests passed.
Current verification after the login fixes: 54 Node / 69 Python tests passed. Coverage includes
supported migrations (v0/v1, both v2 histories, v3, v4 to v5), role denials,
immutable old/offline accepted snapshots, overlapping batches, expiry/restart
freezing, no retry after uncertainty, credential isolation/origin checks,
private state save, real intercepted Playwright login/timeout fixtures and
P50/P95/P99 aggregation. Synthetic real-HTTP batch measured 794 ms from approved
job enqueue through synthetic confirmation; this is not a vendor check-in speed.
No new real AgentBook submission timing is claimed.

Review reproduced and fixed two important issues before completion: a delayed
poll replacing a newer selected batch (real browser regression), and attributing
earlier/overlapping batch confirmations to a new batch (ownership regression).
Follow-up static review found no remaining important issues.
Local visual checks passed at default desktop, 1024px laptop and 390px phone
widths, including default-off disabled actions, unsupported IDs, preview counts,
retained filters/CSV and admin lock clearing. Viewport overrides were restored.

Final local Trixie image `event-scanner:admin-batches-local` built successfully.
Disposable-container smoke passed non-root UID, health/PIN API, denied operator
attendance access, off-mode admin preview, blocked live start, receipt/batch
persistence after restart, packaged login module and a headless Chromium fixture.
No port was published and no real credentials or AgentBook calls were used.
Local headless credential login and Cornerstone selection are now verified; a
controlled attendance batch and production verification remain acceptance gates. Full SSO, resilient multi-worker queue,
load certification, CI/releases and operational backup certification remain pilot
limitations. No unrelated services or deployment changes are introduced.

## Authorized real headless login result

Real login returned session_ready in 12119 ms; a separate browser loaded the saved
state and verified Cornerstone twice in 2934 ms. No event/attendance route was
visited. Mode remained off and confirmation no; session and .env permissions are
0600, and both remain Git-ignored. No check-in performance claim is made.

Real DOM inspection identified two non-clickable child targets (the tiny React
Select dummy input and the account-name span) plus a post-switch loading-modal
race. Browser regressions reproduced each before the fix. The adapter clicks
unique observed control/semantic option containers, preserves exact Cornerstone
identity and reopened Current Account proof, and waits only after its own switch
for the observed nested loading modal to disappear. Existing unrelated modals
still stop immediately. Final review found no important safety issues.

Files modified specifically for this login test/fix:
- `agentbook/worker.py` — observed visible control, semantic option and bounded own-switch loading wait.
- `agentbook/tests/test_instance.py` — realistic observed DOM plus six safety/regression cases.
- `CODEX_HANDOFF.md` — sanitized real test evidence, timings, selectors and remaining write gate.
- `README.md` — verified local login status and continuing dummy-ticket batch requirement.
- `INTEGRATION.md` — investigation, final test results and this manifest.

Local-only files: `.env` contains user-entered credentials and safe off/no settings;
`.venv/` supplies the runtime; `private/agentbook-state.json` is the verified private
session. These are ignored and are not committed. No deployment or push occurred.

## Latest controlled admin batch verification — 2026-12-08

The operator explicitly approved the earlier dummy ticket in the archived event
for one local batch test. Independent read-only inspection found the exact ticket
not present. The archived event remained accessible; no unarchive action was used.

Inspection first stopped safely: a custom ticket question had moved Present from
column 9 to 10. The detector and Attendees fallback now resolve the unique exact
Present header atomically with the exact Ticket Number (column 2) and its status.
A valid unique numeric column ID is required; duplicate/missing headers and
conflicting/missing status signals still stop. The fallback uses that verified
column; it cannot click a custom-question button in the old positional column.
Four new browser regressions failed before this fix and pass afterward.

The real local HTTP workflow used operator-PIN capture -> admin-PIN login ->
immutable one-item preview -> explicit MARK PRESENT confirmation -> fresh
session/Cornerstone preflight -> serial worker. Only that isolated loopback
process received temporary live/yes and the one approved event allowlist. The
normal .env remained off/no throughout; no deployment configuration changed.

Outcome: completed / success. One real modal submission attempt took 53 ms;
independent persisted read-back took 2506 ms. Queue-to-confirmed duration was
16273 ms (queue 126 ms, worker total 16015 ms). This is one real confirmed check-in
sample, not a throughput/SLA claim. A final separate headless browser performed
a query-free roster read and confirmed PRESENT. No second submission occurred.

The temporary write service is stopped. A private deterministic per-target SQLite
batch/job history and one-attempt marker are retained under private/controlled-batches/
to block rerunning the test after uncertainty or success. Do not delete/bypass
these locks or resubmit the now-present dummy. Credentials/session remain private.

Final tests: 54 Node / 73 Python passed; review found no important issues. The
controlled local dummy path is verified. Production writes remain disabled;
activation/deployment is a separate explicitly authorized action.

Files modified for the controlled batch test and shifted-column fix:
- `agentbook/worker.py` — unique header-based Present detection and exact-ticket fallback action column.
- `agentbook/tests/test_attendance_status.py` — shifted present/not-present, duplicate-header denial and decoy-action regressions.
- `agentbook/tests/test_fallback.py` — fixture includes the verified attendance column metadata.
- `AGENTS.md` — observed custom-column contract and explicit dummy-test authority.
- `CODEX_HANDOFF.md` — real test sequence, timings, independent confirmation and no-replay record.
- `README.md` — verified local batch status, one-sample timing and disabled production settings.
- `INTEGRATION.md` — final evidence, limitations and per-file manifest.

## Modified/added files for this update

- `.dockerignore` — include only the new runtime modules; continue excluding private state and tests.
- `.env.example` — empty masked-runtime username/password placeholders and private writable session guidance.
- `AGENTS.md` — record admin-only authority, immutable batches, runtime-secret rules and schema v5.
- `CODEX_HANDOFF.md` — current workflow, actual observed login DOM, migration and external verification gates.
- `Dockerfile` — retain upstream Trixie patch and package batch/headless-login runtime with safe defaults.
- `INTEGRATION.md` — current design, verification evidence, limitations and this complete manifest.
- `README.md` — admin usage, headless login, batch confirmation/recovery and safe configuration.
- `agentbook/login.py` — observed single-attempt headless form login, approved credential destination and private atomic state.
- `agentbook/tests/test_admin_ui.py` — real browser regression for delayed refresh versus batch selection.
- `agentbook/tests/test_login.py` — intercepted login, foreign destination refusal, failure privacy and owner-only state save.
- `attendance-qr.js` — move legacy server-side QR eligibility validation out of the upstream scanner module.
- `attendance.js` — isolate password credentials to the login subprocess; keep probes/ticket children secret-free.
- `batch-admin.js` — admin preflight, existing-session reuse, bounded headless login and explicit live confirmation.
- `batches.js` — v5 immutable snapshots, accepted-source validation, job ownership, no-replay and percentiles.
- `docs/plans/2026-12-08-admin-attendance.md` — implementation design, tests and user clarification on server login.
- `public/admin-attendance.css` — admin-only responsive styling without changing scanner styles.
- `public/admin-attendance.js` — admin login/preview/start/history/results with race guards and no secret fields.
- `public/admin.html` — batch controls within authenticated management workspace.
- `public/admin.js` — activate/clear attendance panel with admin unlock/lock, replacing old recovery polling.
- `public/app.js` — restore exact upstream scanner, removing our attendance polling/feedback and QR forwarding.
- `public/attendance-ui.js` — mode-neutral admin job labels.
- `public/index.html` — restore upstream staffed scanner with new feedback and no add-on mode indicator.
- `public/kiosk.html` — restore upstream kiosk with new feedback and no add-on mode indicator.
- `public/scan-feedback.js` — include new upstream audible/haptic feedback implementation unchanged.
- `public/storage.js` — restore upstream offline receipt behavior; no add-on QR payload retention.
- `public/styles.css` — preserve new upstream scan-feedback styles.
- `public/sw.js` — restore exact upstream offline shell, including scan feedback, without add-on imports.
- `public/ticket.js` — restore upstream parser; remove attendance-specific frontend validator.
- `scans.js` — v5 migration, no scan-triggered jobs in admin mode, approved-batch claim scope and recovery.
- `server.js` — admin-only batch/login APIs; remove operator mode coupling and preserve upstream asset routes.
- `test/access-and-scans.test.js` — require admin rather than operator for legacy attendance-status API.
- `test/admin-batches.test.js` — upstream parity, capture-only behavior, accepted snapshots, migrations, locks and percentiles.
- `test/attendance.test.js` — schema v5 fixtures and credential isolation across actual child invocations.
- `test/batch-admin.test.js` — confirmation/preflight, failure pausing, password reuse/isolation and attempt bounds.
- `test/live-api.test.js` — synthetic end-to-end admin-authorized historical batch and denied operator writes.
- `test/live-attendance.test.js` — retain previous canonical safety regressions with accurate old-schema fixtures.
- `test/ticket.test.js` — exercise moved server QR validator while scanner parser remains upstream.

---

## Historical integration records

# Cornerstone integration review and handoff

## Current local live-support update

Guarded live add-on support is now implemented per explicit user authorization.
The user then restricted work to local tests only: no deployment or real attendance
changes. Defaults stay off/no. Earlier hard-disabled/inspect-only statements below
are historical integration notes, superseded by the current README live section.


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

## Guarded live design and validation

- Trusted runtime mode + explicit confirmation + private state are required at
  Node and Python boundaries. The Python worker also checks the server event list.
  Client mode fields are ignored. Inspection and session probes force read-only.
- Schema v4 preserves earlier jobs as inspect, adds immutable mode, attempted flag,
  eligibility-rejection flag and verified-success status. Canonical identity is
  event/ticket/mode. No historical job is promoted to live.
- New live jobs require a matching full approved QR, numeric ticket, current
  event authorization and timestamp at/after this server startup (not over a
  minute into the future). Input-rejected never-attempted jobs can accept a fresh
  valid QR; all other review locks stay immutable.
- Startup locks old live queued/paused/session-expired jobs to review. Recovery
  requeues only unattempted paused jobs of the active mode, never uncertain writes.
  Post-submit expiry stores review and pauses other jobs. Child timeout/crash is
  conservative review; no automatic submit retry exists.
- One submit attempt is followed by an independent query-free read, even on click
  timeout. Both new-success and already-present results require persistence proof.
- API/client show mode and separate capture/attendance outcomes. Offline full-QR
  payload is removed after acknowledgment and is not persisted server-side.
- Node acceptance-to-confirmation timing includes the queue; no click-only SLA.

The local real-HTTP test uses a synthetic child executable to prove one canonical
job, explicit mode propagation and verified-result persistence without contacting
AgentBook. Python full-flow tests use fake controls; existing browser fixtures
exercise actual Playwright navigation timeout/read-back against intercepted local
pages. They do not certify the vendor's production UI under load. A prior sibling
controlled write remains historical evidence, not a new deployment validation.

Changed files for this update:
- `.env.example` — safe opt-in configuration inventory.
- `AGENTS.md` — authorized local-only live safety rules.
- `Dockerfile` — explicit safe defaults and reusable dependency layers.
- `INTEGRATION.md` — design, evidence, limitations and file manifest.
- `README.md` — local usage and clear mode/recovery semantics.
- `agentbook/inspect.py` — trusted environment selection and structured verification/attempt proof.
- `agentbook/tests/test_live_flow.py` — fake full-flow tests for one submission, persisted read-back and expired sessions.
- `agentbook/tests/test_probe.py` — isolate read-only probe tests from inherited mode configuration.
- `agentbook/tests/test_safety.py` — explicit live confirmation and event authorization regressions.
- `agentbook/worker.py` — explicit live/event gates with existing exact-modal and single-attempt verification.
- `attendance.js` — guarded live child protocol, proof/status handling and queue timing.
- `public/admin.html` — mode-neutral job recovery label.
- `public/admin.js` — active-mode recovery handling.
- `public/app.js` — full-QR forwarding, mode indicator and accurate verified feedback.
- `public/attendance-ui.js` — verified success label.
- `public/index.html` — staff mode indicator.
- `public/kiosk.html` — kiosk mode indicator.
- `public/storage.js` — discard full QR after queued acknowledgment.
- `public/ticket.js` — strict matching live-QR validation.
- `scans.js` — v4 migration, immutable modes and no-replay eligibility locks.
- `server.js` — trusted mode metadata and mode-aware status/recovery.
- `test/attendance.test.js` — preserve migration and verified-result expectations under schema v4.
- `test/live-api.test.js` — synthetic HTTP-to-child integration, canonical deduplication and confirmed timing.
- `test/live-attendance.test.js` — live gates, immutable modes, migrations, expiry, stale backlog and uncertain locks.
- `test/ticket.test.js` — strict approved full-QR validation for live eligibility.

Final local verification: 38 Node tests and 58 Python tests passed. The local
`event-scanner:live-addon-local` image built successfully. Its disposable-container
smoke passed non-root execution, health/PIN APIs, default off/no attendance,
receipt persistence across restart and a headless Chromium fixture. No ports were
published and no real AgentBook calls or deployment changes were made.
Acceptance-to-confirmation timing is tested with synthetic results; no new real
check-in speed or production performance claim is established by this validation.
