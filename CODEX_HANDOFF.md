# Admin AgentBook batches — 2026-12-08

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


## Earlier authorized headless login verification

The saved event-scanner .env credentials were tested with AGENTBOOK_MODE=off and
AGENTBOOK_CONFIRM_WRITES=no. Password sign-in reached the authenticated app.
Three observed instance-UI issues were reproduced and fixed: a tiny dummy
combobox input was not clickable, its account-name span was not a pointer target,
and the Switch Account heading disappeared before the subsequent loading modal
and reload finished. The adapter now clicks the unique visible
.react-select__control containing the combobox, selects the semantic role=option
containing the exact Cornerstone label, and waits up to 10 seconds for its own
switch loading modal to disappear before reopening Current Account. No forced
click, DOM click or unrelated-modal dismissal was introduced.

Final real headless login returned session_ready in 12119 ms. A separate fresh
browser loaded the saved state and independently verified Cornerstone twice,
returning session_ready in 2934 ms. Saved state and .env both have owner-only 0600
permissions and are Git-ignored. No credentials/state content were printed,
committed or copied to deployments. No event page was visited and no attendance
was submitted. These are login/probe timings, not check-in timings.

Final fixture verification: 54 Node tests / 69 Python tests passed. The six added
instance cases cover tiny input, pointer-disabled label, missing/ambiguous control,
post-switch loading transition and preserved entry-modal refusal. Review found
no important safety issues. This proves local headless authentication/instance
selection, not attendance submission or production rollout readiness. Writes remained off/no during the login-only test; the later explicitly approved
dummy batch is recorded above.


Local main fast-forwarded from 6694284 to 0e9889b (Debian Trixie runtime patch,
audio/haptic scanner feedback). Merged main into codex/integrate-agentbook-checkin
as 5c04f13. Main is not pushed or otherwise modified. No deployment or real
attendance changes are authorized for development validation.

User's new direction: keep upstream scanner frontend exactly; remove our scanner
attendance feedback/QR forwarding. Accepted scanner receipts are authoritative
capture. Admin chooses an event-scoped immutable snapshot and authorizes its
inspect/live batch after session/Cornerstone preflight. Historical/offline synced
scans are allowed by explicit batch authorization; scanning itself cannot write.

User clarified headless server operation: use username/password in private runtime
environment, reuse saved session, and select Cornerstone. No per-event interactive
login requirement. Credentials are passed only to agentbook.login and never to
attendance/probe children, APIs, logs or SQLite. The standalone helper remains a
fallback if the vendor requires human 2FA/challenge completion. No bypass exists.

Read-only login DOM observation on 2026-12-08 at AgentBook's access page:
- checked password radio #withPassword; email input #email[name="email"];
- password #password[name="password"][type="password"] in the same enclosing form;
- unique button named Login, type submit, inside that form;
- form has no action attribute; require approved HTTPS same-origin action before
  filling. Attempt login once, wait for app route and verify observed Cornerstone
  switcher twice. Authentication is not considered ready from a login click alone.
No real credentials were entered or real login/attendance submitted in this update.

Existing observed instance/attendance selectors and protections remain in
agentbook/worker.py: nested Switch Account dialog, Current Account card with
exact Cornerstone versus MREB label; Attendees fallback exact Ticket Number in
column 2 and Present via its unique exact header (originally 9, observed 10
after a custom question) with header checks; exact-ticket modal submit
form mark-as-present-form. Persisted status requires an independent query-free
page and instance verification. These vendor DOM facts were previously tested
with a standalone authorized session; they are not a contractual vendor API.

Schema v5 preserves all previous capture/cleared-ID/canonical-job state and adds
immutable batch snapshots, ownership for per-batch new-submission metrics and
status timestamps. Interrupted started batches freeze on restart; uncertain jobs
never replay. Do not downgrade schema manually. Use online SQLite backup and
verify restore on a copy before upgrades. The pilot is still single-process and
shared-role PIN authenticated; no individual actor identity is claimed.

Current default: off/no. Real production rollout remains blocked on controlled
vendor login/Cornerstone verification and an authorized dummy-ticket batch with
independent persisted read-back, plus load/backup/operational gates. Synthetic
fixtures prove orchestration and failure behavior, not vendor production success.
See README for use and INTEGRATION for final test evidence and changed-file list.

Final local verification: 54 Node and 63 Python tests passed. Final Trixie image
build and disposable-container persistence/denial/headless-browser smoke passed.
Synthetic authorized queue-to-confirmed measurement was 794 ms; this is not
AgentBook performance. Scanner/main byte parity and responsive admin/lock checks
passed. No push, deployment configuration change or real attendance write.
