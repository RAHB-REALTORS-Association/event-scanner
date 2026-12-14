# Automatic five-minute batches — local verification

## Behavior

Trusted, default-off automatic collection enrolls only newly accepted numeric
scans captured after enablement. Capture records immutable receipts, not jobs.
Every five minutes up to 5000 eligible receipts become frozen event snapshots,
split into chunks (default100, configurable1–5000). Excess stays durable. Collection
continues during a busy worker; snapshots queue until the preceding jobs drain.
Fresh login/Cornerstone preflight then authorizes one snapshot. One serial worker
performs exact search, preserved QR fallback, exact-ticket modal validation and
independent saved-state verification. The interval is not a completion deadline.

Automatic authority requires matching trusted main/automatic modes; future live
also needs separate auto-write confirmation and all existing write/session gates.
Clients cannot enable scheduling. Manual starts still need their confirmation.
Any-mode canonical history or existing batch membership excludes automatic work.
Inspect receipts cannot promote to live; success/review/uncertainty never replay.

Login preflight failure pauses collection/activation durably. Capture receipts
continue accumulating while paused. Explicit trusted off/on rearm can process
new held work, but failed reservations remain held. Restart alone does not clear
pause; started work freezes for review. Unstarted valid snapshots remain durable.
Clearing captures interrupts invalid waiting snapshots without releasing identity
reservations or blocking fresh work. All old canonical data survives schema6.

Optional future UTC start configuration can accumulate post-enablement receipts
until the next day, then process continuously. Per-event start overrides are
available. Current scope is single-day: no midnight status resets, per-day capture
identity or additional frontend was introduced. Arm before capture; there is no
implicit historical-import authorization.

## Verification evidence

Baseline npm ci + suites: 66 Node / 99 Python passed. Test-first failures covered
missing scheduler timing/opt-in behavior, capture during login pause, and cleared
waiting snapshots. Fixed cases pass. Final suites: 85 Node / 99 Python passed.
Nineteen scheduler tests include exact clock boundaries, frozen snapshots,
accepted-only/event scoping, serialization, persistent due/pause/locks, schema5
migration with an attempted review job, clear/restart, mode isolation, manual
membership, delayed start/settings validation and blocked authority bypass.
A 1000-ticket fixture creates ten100-ticket batches, drains each ticket exactly
once through inspect, and does not replay at the next interval. These are local
synthetic throughput/queue tests, not AgentBook performance claims.

Read-only review found and fixed a paused-capture loss; independently reran the
18 scheduler cases then present and found no remaining important issues. The
subsequent1000-ticket case also passed in the final suite. Local image
`event-scanner:automatic-local` built; disposable container smoke passed default
off/no, automatic disabled/300000-ms interval, schema6 persistence after restart,
non-root startup/PIN denials, blocked write start and packaged headless runtime.
No ports were published and no deployment or remote push was performed.

## Actual five-minute inspection with an older approved QR

An isolated loopback Node process used one older approved QR identity through
operator capture and the REAL300000-ms timer, automatic inspect mode only.
Persistent .env remained main off/confirm no/automatic off. No batch existed
before the deadline. The first immutable one-ticket scheduler batch was created
276 ms after its deadline; no manual batch-start request was sent.
Login/Cornerstone preflight permitted the job. Vendor ticket search then returned
review/error before submission (worker5621 ms; prepare4662/search5342 ms).
Persisted operator message: AgentBook stopped before submission during ticket
search (error); no automatic retry. There is no original raw vendor exception.

The inspect job has attempted=0, and the older ticket's original durable success
marker is byte-unchanged. The temporary server stopped. This verifies timer,
capture/snapshot/preflight/worker wiring and safety, but DOES NOT establish a
successful real automatic attendance update or resolve that vendor search error.
No real write was attempted, no uncertain submission retried, and no new confirmed
check-in speed is claimed. Production remains disabled; controlled vendor success
is still a rollout gate. Do not delete a marker/database to retry an old target.

## Every changed file for this feature

- automatic-batches.js — trusted config, schema6, durable receipts/due/pause state, bounded snapshots and coordinator.
- scans.js — schema6 migration and accepted capture enrollment; preserve existing jobs/locks.
- batches.js — scheduler actor, queued-preview lifetime and any-mode history refusal.
- batch-admin.js — trusted scheduled-start path using existing fresh preflight/busy gate.
- server.js — coordinator polling and authenticated automatic status, worker stays serial.
- Dockerfile — package automatic-batches.js.
- .dockerignore — include the new runtime module; private data remains excluded.
- .env.example — default-off settings, chunk size and future UTC start provision.
- test/automatic-batches.test.js —19 scheduling/backlog/migration/safety regressions including1000 tickets.
- test/attendance.test.js — migration expectations advance to schema6.
- test/live-attendance.test.js — migration expectation advances to schema6 (prior diagnostic tests preserved).
- README.md — configuration, queue/pause/start semantics, limits and schema6 guidance.
- AGENTS.md — standing opt-in authority and preserved no-replay/single-day guardrails.
- CODEX_HANDOFF.md — current outcome and unresolved vendor gate.
- INTEGRATION.md — latest integration evidence link, historical records preserved.
- docs/plans/2026-12-09-automatic-batches.md — design/updated queue and future-start scope.
- docs/verification/2026-12-09-automatic-batches.md — this evidence and manifest.

Earlier uncommitted QR3 fix files remain in place; they were not removed or
merged. See the prior QR3 report for their complete manifest (agentbook worker,
batch protocol, Python tests and attendance diagnostic handling). Public assets
remain byte-identical to HEAD. The filled .env was not modified.

Private controlled runtime evidence added under
private/automatic-five-minute-inspect-2026-12-09/: audit.json, scans.sqlite and
SQLite WAL/SHM companions. They retain inspection receipts/batches/status; never
commit or remove them to replay work. Existing private auth state was reused by
normal preflight and remains secret. No old per-target marker was modified.

Temporary tooling/log files outside the repository:

- /private/tmp/automatic-five-minute-inspect.mjs
- /private/tmp/write-auto-module.py
- /private/tmp/event_scanner_automatic_smoke.py
- /private/tmp/auto-batch-npm-ci.log
- /private/tmp/auto-batch-baseline-node.log
- /private/tmp/auto-batch-baseline-python.log
- /private/tmp/auto-batches-red.log
- /private/tmp/auto-batches-behavior-red.log
- /private/tmp/auto-batches-initial.log
- /private/tmp/auto-batches-expanded.log
- /private/tmp/auto-batches-full-node.log
- /private/tmp/auto-batches-full-python.log
- /private/tmp/auto-batches-pause-red.log
- /private/tmp/auto-batches-queue-red.log
- /private/tmp/auto-batches-final-focused.log
- /private/tmp/auto-batches-final-node.log
- /private/tmp/auto-batches-final-python.log
- /private/tmp/auto-batches-docker-build.log
