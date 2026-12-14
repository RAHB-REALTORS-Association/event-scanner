# Three-ticket automatic local live test

Recorded on 2026-12-10; the controlled cycle began 2026-12-09 12:40:55 EST.

## Authorization and precheck

The user explicitly requested one new local five-minute automatic test of the
three older dummy registrations after resetting attendance, with production writes
disabled, no uncertain retries and no merge. Two independent query-free prechecks
found all three not_present. Fresh eligibility was bound to the exact approved
manifest digest and unique image correspondence.

Prior live history was inspected across local private/data databases: two
independently confirmed successes and one review with attempted=false before
submission. No uncertain prior live outcome was present for these targets. The
latest explicit request authorized this separate one-time dummy-test cycle;
previous inspect-only restrictions did not authorize any wider activation.
Original markers/jobs/audits were retained, not deleted or rewritten. The new
cycle audit was created exclusively before startup and prevents rerunning it.
No general production replay rule or runtime application source was changed.

## Actual five-minute workflow

An isolated loopback process alone received temporary live/yes, automatic-live
and its separate explicit write opt-in, random role PINs and one approved event
allowlist. Persistent .env remained off/no/automatic-off. Exactly three new scan
receipts were accepted in one request. No manual batch-start request was sent.

The real 300000-ms timer created one immutable event batch 296 ms after its due
time. Fresh login/Cornerstone preflight passed. The serial worker used initialized
search, exact ticket/modal verification, one submission per target and independent
query-free saved-status confirmation. No resend/restart or uncertain retry occurred.

| QR image | Outcome | Submission attempts | Queue-to-confirmed |
| --- | --- | --- | --- |
| 1 | Success, independently confirmed | 1 | 16.152 s |
| 2 | Success, independently confirmed | 1 | 29.686 s |
| 3 | Success, independently confirmed | 1 | 22.811 s |

Processing order was images 1,3,2. Queue-to-confirmed includes time waiting behind
other approved targets and begins after preflight activation, not at capture.
Capture through last worker confirmation was 333502 ms (5 min 33.502 s), including
the real five-minute collection wait and preflight. The batch has three new
confirmed samples: P50=22.811 s and P95/P99=29.686 s. This small dummy sample is
not a throughput/SLA claim; submission click time is not check-in speed.

The service was stopped and its exit awaited BEFORE final SQLite/timing snapshots.
An additional fresh read-only browser then independently confirmed PRESENT for
all three tickets (verification durations 4493/2538/3653 ms). No attendance action
was performed during that final read. All original marker hashes remain unchanged.
The new completed cycle database/audit is retained as additional no-replay history.

## Validation and current state

Nineteen scheduler regression tests passed before the real cycle. The previous
unchanged runtime's full verification remains 85 Node/117 Python, reviewed with
local image/container smoke. The one-time harness received safety review; issues
with precheck binding and snapshot-before-shutdown were corrected before execution.
No remaining important harness findings were reported.

All three current attendance states are confirmed present. Temporary write service
stopped; persistent AgentBook mode off, confirm no, automatic off. No merge, push,
deployment or frontend/runtime source modification. Do not restart this cycle or
remove its audit/database. Any future controlled reset/retest needs new explicit
scope and independent checks; uncertain results must never be resubmitted.

## Every file added or modified for this test

Repository documentation:

- AGENTS.md — record explicit new dummy-cycle authorization and completed no-replay scope.
- CODEX_HANDOFF.md — real automatic success, independent read-back, timings and disabled production state.
- INTEGRATION.md — link current end-to-end evidence; historical failed tests remain intact.
- README.md — latest validated local automatic workflow and production activation remains separate.
- docs/verification/2026-12-10-automatic-live-cycle.md — this result and file manifest.

Private Git-ignored evidence added:

- private/automatic-live-eligibility-2026-12-09.json — first independent not-present precheck.
- private/automatic-live-bound-eligibility-2026-12-09.json — fresh exact-manifest-bound precheck.
- private/controlled-batches/automatic-live-cycle-2026-12-09-1/audit.json — exclusive authorization, prior history digests and final results.
- private/controlled-batches/automatic-live-cycle-2026-12-09-1/scans.sqlite — accepted receipts, immutable batch and three completed jobs.
- private/controlled-batches/automatic-live-cycle-2026-12-09-1/scans.sqlite-wal and scans.sqlite-shm — SQLite companion files if retained.
- private/controlled-batches/automatic-live-cycle-2026-12-09-1/final-independent-read.json — separate final PRESENT proof.

The original per-target marker files and prior audit/job history were not changed.
No filled .env or credentials were copied/printed or committed. Earlier uncommitted
implementation files remain as documented in previous verification manifests.

Temporary tooling/log files under /private/tmp:

- automatic-three-live-cycle.mjs
- verify-automatic-live-eligibility.py and verify-automatic-live-eligibility.mjs
- verify-automatic-live-bound-eligibility.py and verify-automatic-live-bound-eligibility.mjs
- verify-automatic-three-final.py and verify-automatic-three-final.mjs
- automatic-live-cycle-scheduler-tests.log
