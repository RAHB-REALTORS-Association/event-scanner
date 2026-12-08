# Admin AgentBook batches — 2026-12-08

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
column 2 and Present in column 9 with header checks; exact-ticket modal submit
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
