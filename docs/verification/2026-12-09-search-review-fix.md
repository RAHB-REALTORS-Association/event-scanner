# Remaining AgentBook search review — root cause and verification

## Confirmed cause

A sanitized vendor operation trace reproduced the latest search/error: native
Locator.scroll_into_view_if_needed raised an element-detached Error before any
row click. The resulting DOM had no search/roster/modal. Additional inspections
showed a successful row click could also lose its modal before confirmation.

Ticket-free request/DOM observations established the initialization race: the
event page becomes clickable BEFORE the observed exact event-details XHR finishes.
When /api/proxy/acc/events/details/<event> completes and React renders its result,
AgentBook resets Attendees to the default tab, removing roster/search/modal. All three
observations showed this reset after the event-details response; one exposed9
rows before resetting. DOMContentLoaded/first visible row were insufficient proof
that event initialization had finished. No API response body/auth data was read.

Two related concrete code defects were also reproduced locally: helpers could
return None if a modal disappeared between visibility wait and identity read,
causing AttributeError later; and inspect could approve a wrong-ticket replacement
because its stored :visible locator resolved again after independent read-back.
Historical QR3's original raw error remains unavailable; do not claim that every
previous review had the same error. Navigation/network failures still stop safely.

## Fix

Search-path event navigation now passively observes the exact same-origin
initialization response, requires HTTP200/completed body, allows its render to
commit, then checks session and exact final event URL before selecting Attendees.
This also applies to independent query-free read-back pages and unfiltered search
recovery. It does not call APIs, inspect response contents, wait for unrelated
network idle, change account selectors, increase click timeouts or alter legacy
QR navigation. Missing/failed readiness stops instead of proceeding unverified.

If native scrolling alone reports the observed detached-element signature BEFORE
row click, one guarded exact re-search is allowed on the unchanged event page.
It rechecks session/no modal, ticket identity, current status and shifted Present
column. A second detachment stops. The actual row click is outside this recovery;
click failure, modal wait/identity failure or submission uncertainty cannot trigger
another row click, fallback attempt or attendance submission.

Opened modal helpers must return a validated modal or a guard error. Inspect AND
live revalidate the exact ticket/modal after independent verification before
reading submission controls. Wrong/missing modal identity never becomes success.
Existing canonical attempts, expiry pause rules, QR fallback and one-submit/read-back
contract remain intact. The default-off schema6 scheduler was not otherwise changed.

## Evidence

Baseline npm ci:85 Node/99 Python passed. New tests failed before fixes: detached
native scroll, repeated detachment bound, disappearing row/QR modal, wrong-ticket
replacement, early initialization and401/403/502 event-load responses. Final local
suites:85 Node/117 Python passed. Targeted initialization/lifecycle/batch suite:
26 passed. The intercepted two-ticket batch confirms exactly one synthetic submit
per ticket, independent saved-state reads and reuse of the one main event page.
Additional cases cover no retry after row-click error, unrelated scroll error,
shifted columns, already-present status after refresh, duplicate ticket, expiry,
unexpected modal and event-scope change. A delayed event-response fixture resets
the tab, and an unrelated pending background request does not delay readiness.

Read-only safety review found no important issues in the scroll/modal or subsequent
initialization changes. The two render frames are a settling step, not a guarantee
against every later vendor update; subsequent exact identity/session/row guards
still stop safely. Local image event-scanner:search-ready-local built. Disposable-container smoke passed default off/no, automatic disabled, schema6
persistence, PIN denials, blocked write start and packaged headless Chromium.
No ports were published and no AgentBook calls were made by the smoke test. Public assets remain
byte-identical to HEAD; git diff --check passed. Branch/head remain unchanged.

## Real vendor verification with writes disabled

The real correlated batch adapter inspected all three previously approved older tickets
in one inspect-mode browser lease. Each used search, matched its exact modal and
completed an independent query-free attendance read. All three returned inspected and
submissionAttempted=false. Startup timing801/0/0 ms confirms scoped browser reuse.
Total inspection durations were10543/7907/19341 ms. These are inspection times,
NOT confirmed check-in performance or throughput claims. No new attendance-write
speed was measured.

All original per-target markers were compared byte-for-byte and are unchanged.
The adapter stopped. No existing job/batch was resumed, reset, removed or replayed.
Production .env remains off/no, automatic mode defaults off, and no deployment,
merge, commit or push occurred. The earlier failed real300-second timer audit is
retained unchanged as historical evidence. Successful inspection establishes the
fixed search/UI path, not a successful real automatic LIVE attendance write.

## Every changed file for this request

- agentbook/worker.py — observed event-load readiness, bounded pre-click row refresh and missing/replaced modal guards.
- agentbook/tests/test_event_initialization.py — delayed response/reset, unrelated pending traffic and status failures.
- agentbook/tests/test_search_modal_lifecycle.py —13 modal/scroll/status/scope/session/no-click-retry regressions.
- agentbook/tests/test_search_batch_flow.py — observed event-load fixture and detached-scroll two-ticket submission/read-back case.
- README.md — initialization, recovery and modal rules plus evidence link.
- AGENTS.md — observed loading boundary and strict pre-click recovery contract.
- CODEX_HANDOFF.md — current findings, successful inspect-only verification and preserved write gate.
- INTEGRATION.md — latest evidence and distinction from historical failed timer test.
- docs/plans/2026-12-09-search-review-fix.md — test-first investigation/fix plan and confirmed boundary.
- docs/verification/2026-12-09-search-review-fix.md — this evidence/manifest.

All previous uncommitted scheduler/QR3 work remains. Their files are listed in
2026-12-09-automatic-batches.md and2026-12-09-qr3-pre-submit-fix.md; they were not
reverted or merged. Filled .env, existing markers/audits and frontend unchanged.

Private owner-only diagnostic/verification files added (never commit):

- private/search-review-trace-2026-12-09.json
- private/search-review-python-trace-2026-12-09.json
- private/search-review-dom-trace-2026-12-09.json
- private/search-review-query-trace-2026-12-09.json
- private/search-review-operation-trace-2026-12-09.json
- private/search-review-fixed-vendor-2026-12-09.json — intermediate safe review before initialization fix.
- private/search-event-loading-trace-2026-12-09.json
- private/search-initialized-batch-verification-2026-12-09.json

Temporary helpers outside the repository, under /private/tmp:

- trace-agentbook-search.py and trace-agentbook-search.mjs
- trace-agentbook-search-python.py and trace-agentbook-search-python.mjs
- trace-agentbook-search-dom.py and trace-agentbook-search-dom.mjs
- trace-agentbook-search-query.py and trace-agentbook-search-query.mjs
- trace-agentbook-search-operation.py and trace-agentbook-search-operation.mjs
- verify-agentbook-search-fixed.py and verify-agentbook-search-fixed.mjs
- trace-agentbook-event-loading.py and trace-agentbook-event-loading.mjs
- verify-initialized-search-batch.mjs
- event_scanner_search_ready_smoke.py

Temporary logs under /private/tmp:

- search-review-npm-ci.log
- search-review-baseline-node.log
- search-review-baseline-python.log
- search-modal-lifecycle-red.log
- search-row-operation-red.log
- search-row-operation-green.log
- search-review-targeted.log
- search-event-init-red.log
- search-event-init-green.log
- search-review-final-node.log
- search-review-final-python.log
- search-review-docker-build.log
