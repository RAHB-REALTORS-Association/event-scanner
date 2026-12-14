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

# Three-ticket automatic local test completed — recorded 2026-12-10

Latest user explicitly approved a new local dummy cycle for the three older reset
tickets. All prior outcomes were known (two successes, one never-submitted review),
all three were independently not-present, and original history was preserved.
One isolated loopback live process captured exactly three receipts, waited the
actual five-minute timer, and created one automatic event batch 296 ms after due.
All three submitted once and independently confirmed present. Queue-to-confirmed
images1/2/3:16.152/29.686/22.811 s. Capture to last confirmation:5m33.502s.
Separate fresh browser afterward confirmed PRESENT for all three. No retry.

Temporary service stopped before final DB snapshot. Original markers byte-unchanged;
new exclusive cycle audit/database retained, never restart/delete it to replay.
Persistent .env off/no, automatic off, frontend/runtime unchanged; no merge/push/
deployment. Nineteen scheduler tests passed; previous unchanged runtime verification
85 Node/117 Python remains. Successful local controlled automatic writes are now
verified; production activation still needs separate explicit authorization.

[Full evidence and every modified file](docs/verification/2026-12-10-automatic-live-cycle.md).

---

# Remaining search review failure fixed — 2026-12-09

Vendor operation trace reproduced Locator.scroll_into_view_if_needed failing with
detached DOM before any click. Ticket-free network/DOM observations identified
the root: event-details response arrives after clickable UI, then resets Attendees
and removes roster/modal. Search navigation and independent reads now passively
wait for that exact observed response to finish and render before tab selection.
No API write/read payload, global network-idle, larger timeout or repeat click.
A residual native-scroll detachment permits one guarded fresh exact search BEFORE
row click only. Row/click/submission failures remain no-retry. Missing modal cannot
return None, and exact modal identity is revalidated after independent read for
inspect/live. Prior scheduler and QR fallback contracts remain unchanged.

Real correlated adapter inspected all3 older approved tickets successfully:
10.543s /7.907s /19.341s (read-only inspection times, not confirmed check-in speed).
No submissions; original durable markers byte-unchanged; adapter stopped. Final
85 Node /117 Python and26 targeted tests passed; local image and disposable
container smoke passed. Full evidence and package checks are in the report.
Read-only review found no important issues. Persistent .env off/no, automatic off,
frontend unchanged, no merge/push/deployment. Earlier failed five-minute test below
is historical; the successful vendor inspection fixes its search path but does
not establish a real live automatic attendance-write result.

[Full evidence and every changed file](docs/verification/2026-12-09-search-review-fix.md).

---

# Automatic five-minute batches — 2026-12-09

User authorized default-off server automation for newly accepted scans and
single-day focus; configured next-day/global/per-event UTC starts are future
provision. Collections continue while work is busy, split into default100-ticket
frozen event batches, and drain through one writer. Schema6 adds durable receipt,
due/pause state without modifying old locks. Failed preflight pauses durably;
new receipts persist while paused. Canonical jobs in any mode and prior batch
membership exclude auto processing; inspect receipts never promote to live.

Final local suites85 Node /99 Python passed, including19 scheduler cases and a
1000-ticket/ten-batch fixture. Review and local image/container smoke passed.
Real five-minute timer created exactly one inspect-only batch from one older QR
276 ms after deadline. Preflight passed; vendor ticket search stopped review/error
before submission (attempted=0). No raw exception retained. Temporary service
stopped; old marker byte-unchanged. This verifies scheduling, not a successful
real automatic check-in. Vendor search success remains unverified; no live retry.
Persistent .env remains off/no and automatic off. Frontend unchanged; no merge,
push or deployment. Read README for opt-in inspect setup and delayed-start rules.

[Full evidence and every changed file](docs/verification/2026-12-09-automatic-batches.md).

---

# QR 3 pre-submission investigation — 2026-12-09

Found and locally reproduced a cold-event hydration gap: AgentBook resets the
Attendees tab and removes search/roster; clearing search was outside the guarded
read-only recovery. A local browser fixture reproduced a BEFORE SUBMIT TimeoutError
on the old worker; the fix recovers once only for missing/hidden controls, after
session/modal checks. Visible blocked controls, ambiguity, expiry and unexpected
modals stop. Search preparation/elapsed timing and safe failure-stage/kind labels
now survive into persisted operator messages. QR fallback, independent saved-state
verification, canonical locks and one submission remain intact.

Original QR 3's error text was discarded, so exact historical attribution remains
unproven. No QR 3 inspection/retry/submission occurred during this investigation;
only ticket-free event navigation and synthetic intercepted local ticket fixtures.
QR 3 remains review/attempted=false. Final suites: 66 Node / 99 Python passed;
review found no important issues. Production off/no, frontend unchanged, no
merge/push/deployment. See the dated investigation for final tests and file manifest:
[QR 3 fix evidence](docs/verification/2026-12-09-qr3-pre-submit-fix.md).

---

# Latest controlled test — 2026-12-09

User resumed for three new QR images. One new confirmed present (30.638 seconds
queue-to-confirmation), one stopped before submission for review, one skipped
under its existing success lock. Independent query-free read confirmed present
for the successful ticket and not-present for the other two. Inspect-only follow-up
for the review ticket passed; original cause remains unproven. No live retries.
Persistent off/no, frontend unchanged, temporary live service stopped. No merge,
push or deployment. Fresh suites: 65 Node / 92 Python passed. Another controlled
test is required before any merge; keep all success/review locks.

Full evidence, limits and every changed/generated file:
[2026-12-09 verification](docs/verification/2026-12-09-approved-qr-test.md).
The older five-ticket testing pause below is historical; the resumed scope above
applies only to the three new images, with no restore/unvoid authorization.

---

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
