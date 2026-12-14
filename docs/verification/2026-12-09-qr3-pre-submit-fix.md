# QR 3 pre-submission investigation and local fix

## Findings and limits

QR 3 previously stopped for review with attempted=false, total_ms=10414, and no
completed search timing. The Python batch response omitted the detailed reason;
Node persisted a generic review message. No original raw error/trace exists, so
its exact historical cause cannot be recovered or claimed conclusively.

Ticket-free, read-only cold event navigation reproduced AgentBook hydration
resetting Attendees: the initially visible search control disappears, and Ticket
Number/Present headers and roster rows disappear. Four of five normal recovery
observations showed this; reselecting Attendees once restored the roster in each.
A separate three-observation run saw the same disappearance twice. No supplied
ticket was searched/opened/retried. An initial experiment blocked non-GET traffic;
that interfered with normal loading, so its failures are excluded as causal proof.

Code inspection found a specific unhandled race: search.fill('') occurred before
the read-only try/recovery block. A control disappearing during its actionability
wait raised Playwright TimeoutError directly; similar control disappearance could
escape later read steps too. A deterministic real Chromium fixture reproduced
this exact BEFORE SUBMIT failure against the old worker. An end-to-end intercepted
batch also failed on the old worker with review instead of success. Both pass on
the fixed code. This establishes a real defect consistent with the historical
symptoms, not definitive proof of which error QR 3 hit.

## Fix and safety

Search clearing now shares the guarded read block. After a read-only timeout, the
worker checks session and absence of a modal, then recovers at most once only if
the search control is missing/hidden. Visible blocked or ambiguous controls still
stop. Tab clicks and exact-row action clicks are outside this recovery; confirmation
and submission behavior is unchanged. Existing missing-search QR fallback remains.
Session expiry, ambiguity and unrelated modals never authorize a write or dismissal.

Prepare/search timings are recorded even on failure. The worker emits fixed stage
and category labels; Python and Node independently allowlist them. Node stores a
static operator message instead of raw vendor errors, URLs, attendee data or auth
material. Malformed/unknown labels fall back to generic review. Post-submission
uncertainty retains the same durable no-replay behavior and pause semantics.

## Verification

Baseline after npm ci: 65 Node / 92 Python passed. Red evidence: three new browser
cases failed at the unguarded clear timeout, two Python diagnostic cases lacked
stage/timing evidence, and the Node diagnostic case retained only generic text.
The visible-blocked case already passed, confirming stop behavior was preserved.
The intercepted two-ticket hydration batch failed with old HEAD worker before
restoring the fix in a finally block. It passes with the fix and asserts exactly
one synthetic POST per ticket, independent persisted reads, browser reuse and one
main event-page visit. No real attendance API submission was performed.

Targeted browser search: 12 passed; protocol/batch flow: 13 passed before the added
hydration variant; targeted hydration batch and sanitized Node cases passed.
Final full suites: 66/66 Node and 99/99 Python passed. git diff --check passed;
public/ remains byte-identical to HEAD. No source changes followed these checks.
Read-only reviewer found no important safety/correctness issues.

Persistent .env remains off/no; private session remains 0600. QR 3's durable marker
remains review/attempted=false. All prior markers and databases are preserved.
No real ticket retry, merge, push, deployment or frontend modification. No new
real confirmed check-in sample was measured; previous 30.638-second sample remains
historical. A future controlled write requires separate approval and retained locks.

## Files changed for this investigation

- agentbook/worker.py — bounded read-only missing-control recovery, failure stages and finally-recorded timings.
- agentbook/batch.py — allowlisted diagnostic labels in correlated responses.
- attendance.js — sanitized diagnostic labels in persisted operator messages.
- agentbook/tests/test_search.py — disappearance, blocked control, expiry and modal browser regressions.
- agentbook/tests/test_search_batch_flow.py — intercepted two-ticket hydration flow and failed-stage/timing evidence.
- agentbook/tests/test_batch_protocol.py — diagnostic allowlist and raw-error exclusion.
- test/live-attendance.test.js — persisted safe labels and malformed-output exclusion.
- README.md — recovery rules and investigation link.
- AGENTS.md — retain historical uncertainty, QR 3 lock and no-retry/no-merge scope.
- CODEX_HANDOFF.md — findings, limits and current guarded handoff.
- docs/plans/2026-12-09-qr3-pre-submit-recovery.md — scoped test-first implementation plan.
- docs/verification/2026-12-09-qr3-pre-submit-fix.md — this evidence and manifest.

The pre-existing untracked docs/verification/2026-12-09-approved-qr-test.md is carried
forward unchanged from the preceding request. Previous AGENTS/HANDOFF edits are
preserved; there is no cleanup/revert of user or earlier work.

Git-ignored owner-only investigation files added (no secrets committed):

- private/qr3-cold-start-diagnostic.json — initial blocked-traffic experiment; excluded as causal proof.
- private/qr3-cold-start-unfiltered-diagnostic.json — normal read-only event readiness observations.
- private/qr3-cold-start-recovery-diagnostic.json — disappearance snapshots and bounded reselect evidence.

Temporary read-only diagnostic helpers created under /private/tmp:

- qr3-readonly-cold-start.py and qr3-readonly-cold-start.mjs
- qr3-readonly-cold-start-normal.py and qr3-readonly-cold-start-normal.mjs
- qr3-cold-recovery.py and qr3-cold-recovery.mjs

Temporary logs under /private/tmp (local test/tool output, never committed):

- qr3-npm-ci.log
- qr3-baseline-node.log
- qr3-baseline-python.log
- qr3-search-red.log
- qr3-diagnostics-red.log
- qr3-node-red.log
- qr3-search-green.log
- qr3-diagnostics-green.log
- qr3-node-green.log
- qr3-end-to-end-local.log
- qr3-node-hardened.log
- qr3-end-to-end-red.log
- qr3-final-node.log
- qr3-final-python.log
