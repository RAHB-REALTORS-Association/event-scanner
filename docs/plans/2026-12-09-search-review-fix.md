# Remaining AgentBook search review fix

Goal: resolve concrete search/modal UI failures with local regression evidence;
no attendance submission, uncertain retry, merge, production configuration or
frontend change. Existing schema6 scheduler and QR3 work remain intact.

Baseline npm ci:85 Node/99 Python. Read-only operation traces record category,
worker function/line and DOM counts only; _submit_once hard-blocked. Ticket-free
network payload output and browser state remain private. Distinguish network
navigation timeouts (safe stop) from correctable application code races.

1. Isolate browser operation and modal lifecycle failure. Never increase timeout
   or repeat a matched-row action to hide an unknown failure.
2. Test first: modal disappears after wait, modal replaced with another ticket
   during independent read, and any identified exact row-action race. Watch the
   old code fail. Preserve one row click and zero/one submissions as appropriate.
3. Implement bounded readiness/identity checks at the observed UI boundaries,
   preserving wrong-ticket/duplicate/session/unknown-modal hard stops. Independent
   query-free confirmation and uncertain-submission lock semantics stay intact.
4. Run targeted/browser and full suites, a correlated local batch fixture, and
   authorized vendor INSPECT ONLY verification. Keep all durable attempt markers
   and the prior real five-minute batch audit unchanged.
5. Safety review, static/frontend/config/lock checks; document exact findings,
   real versus synthetic evidence, limits and every modified file. No merge/push.

Confirmed vendor reproduction: Locator.scroll_into_view_if_needed raises Error /
element_detached at worker394; DOM snapshot has no roster/search/modal, proving
Attendees reset before any row action. Recovery belongs only around native scroll,
not click. Raise typed RosterChangedBeforeClick, re-run exact search at most once
on the unchanged event URL after session/no-modal proof, then re-resolve column
and row. Non-detachment scroll errors, clicks, repeated changes, scope/identity
ambiguity and expiry still stop. Add exact browser-operation regressions first.

Root initialization boundary confirmed: event-details XHR completes after the
page/tab is clickable and resets Attendees on response render in all3 ticket-free
observations. Wait passively for exact observed event-details response, success
status/body completion and render frames on search-path event navigation, including
independent reads. Do not make API calls or wait for unrelated network idle.
Preserve original QR path and serial reuse. Add delayed-response/reset/status
browser fixtures first (all4 fail on old navigation). No row click retries.
