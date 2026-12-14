# Local QR batch test — 2026-12-09

The operator resumed testing for the three newly attached QR images only, before
any merge. Earlier voided tickets were not restored/unvoided. Production and
persistent .env stayed off/no. No frontend/runtime source changes, merge, push or
deployment were made. Only an isolated loopback server received temporary live/yes
for the eligible approved event and private test database; that server stopped.

## Evidence

- Decoded three unique approved-shape tickets in one event locally; URLs and
  identities remain private. Existing .env and session state are owner-only 0600.
- Initial inspection detected session_expired before submission. One authorized
  password login succeeded in 10299 ms; a separate fresh Cornerstone probe passed
  in 4050 ms. No password attempt loop or challenge bypass.
- All three then passed read-only exact-ticket search, Cornerstone and independent
  not-present checks. The serial inspect browser was reused (startup 297/0/0 ms).
- Image 1 matches the prior successful controlled target and retains its original
  immutable no-replay lock. Its current not-present state does not authorize replay.
- Images 2/3 were accepted through operator capture, then exact immutable admin
  preview, typed MARK PRESENT and fresh session/Cornerstone preflight. Durable
  per-target markers were saved before the single batch-start request.
- Image 2: success; exactly one submission reported. Queue-to-independent-confirmation
  30638 ms (queue 11749 ms, worker total 18799 ms). Submit click 43 ms is not check-in
  speed; independent verification 7627 ms. A separate browser subsequently confirmed
  present with a query-free read (2998 ms).
- Image 3: review before submission, attempted=false; worker 10414 ms. A separate
  browser confirmed not_present (7235 ms). One later INSPECT-ONLY diagnosis passed
  exact search/modal and independent not-present verification in 17903 ms. The
  original failure did not reproduce; its precise cause is unproven because the
  batch protocol sanitizes the worker reason to generic review. No retry, lock
  deletion or replacement live job was performed. Keep this review lock.
- Image 1 final query-free read: not_present; unchanged by this test.
- Fresh regression suites: 65/65 Node and 92/92 Python passed. public/ byte-identical
  to HEAD. The original persistent .env remains off/no and was not modified.

This is a partial real batch result, not full production readiness. Only one new
confirmed sample exists here, so no meaningful throughput/percentile claim is made.
The pre-submission intermittent failure needs better reproduction/diagnosis before
release. The operator requires another controlled test before any merge. Previously
verified/uncertain/review locks remain authoritative; use separately authorized
fresh eligible targets for future write tests.

## Every file added or modified in this test

Tracked documentation:

- AGENTS.md — scope the resumed authorization to these three images and retain locks.
- CODEX_HANDOFF.md — link current results and pending merge/release gate.
- docs/verification/2026-12-09-approved-qr-test.md — this evidence and file manifest.

Git-ignored private runtime/evidence files (never commit):

- private/agentbook-state.json
- private/approved-inputs-2026-12-09.json
- private/inspection-results-2026-12-09.json
- private/final-verification-2026-12-09.json
- private/read-only-diagnostic-2026-12-09.json
- private/controlled-batches/c710456f9942ebdbf724/one-attempt.json
- private/controlled-batches/d59d7b6006392925877d/one-attempt.json
- private/controlled-batches/approved-three-2026-12-09/batch-audit.json
- private/controlled-batches/approved-three-2026-12-09/scans.sqlite
- private/controlled-batches/approved-three-2026-12-09/scans.sqlite-shm
- private/controlled-batches/approved-three-2026-12-09/scans.sqlite-wal

The session file was refreshed only by verified login. Input/inspection/final-read
files contain private canonical target evidence; markers prevent replay. The
isolated SQLite database, WAL/SHM and batch audit retain capture, immutable preview,
job results and timing history. Original prior-success marker was not changed.

Temporary test harness files outside the repository:

- /private/tmp/inspect-approved-three.mjs
- /private/tmp/controlled-three-admin-batch.mjs
- /private/tmp/verify-approved-three-final.py
- /private/tmp/verify-approved-three-final.mjs
- /private/tmp/diagnose-approved-third.py
- /private/tmp/diagnose-approved-third.mjs

These decode/inspect orchestration, controlled local HTTP and independent read-only
checks are test tooling; none is a production frontend/runtime modification.
