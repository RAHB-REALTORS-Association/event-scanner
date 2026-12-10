# Automatic five-minute batch plan

Goal: trusted opt-in server scheduling for newly accepted captures, preserving
frontend, exact-ticket/Cornerstone proof, immutable membership and no replay.
User explicitly authorizes standing scheduled batches, superseding per-batch
manual confirmation only when trusted scheduler configuration is enabled.

Architecture: schema v6 adds immutable enrollment receipts (accepted AFTER
scheduler enablement only) and a durable next-due/pause state. Capture enrolls
receipts, never jobs. Every five minutes one coordinator reserves per-event snapshots, even while
workers are busy. Default 100-ticket chunks wait durably; one batch activates
after the prior queue drains, with fresh preflight under the existing busy lock.
Canonical jobs in ANY mode and previous batch membership exclude auto enrollment
or selection. Inspect receipts cannot be promoted to live. Clear/restart preserve
receipts, review locks and failed reservations. No history backfill on enable.

Settings: AGENTBOOK_AUTO_BATCHES=off|inspect|live (default off), must match main
mode. Automatic live additionally needs AGENTBOOK_AUTO_CONFIRM_WRITES=yes plus
existing explicit live/yes/private-state gates. Persistent .env unchanged off/no.
First due is five minutes after enablement. Busy workers defer activation, never collection; missed intervals
coalesce, not replay. Capture enrollment continues while login is paused. Preflight failure pauses scheduling durably; selected
reservations stay held for manual review. A deliberate off/on trusted config
cycle may rearm future scheduling; it never replays failed batch reservations.

1. Fresh baseline npm ci, 66 Node / 99 Python. Add fake-clock and SQLite tests
   for timing, frozen membership, events, restart, clear, no replay/promotion,
   disabled/default gates, expired-session pause and preflight concurrency.
2. Watch failures before implementation. Add schema6 migration and receipt store;
   preserve all previous migrations and records. Update version expectations.
3. Add trusted scheduled-start pathway, shared existing login/Cornerstone verify;
   keep manual typed confirmation unchanged and serialize with worker/admin.
4. Wire coordinator to server tick and authenticated status; package in Docker.
   No public assets change. No recurring ChatGPT automation or deployment change.
5. Test local isolated HTTP capture/scheduler/browser fixtures; old approved IDs
   may be read only, with private existing markers preserved. No reset/retry of
   uncertain/success/review tickets. User has not confirmed resets finished.
6. Run full tests, review, image/package smoke as appropriate; document how to
   enable inspect locally, scheduling limits and every modified file. No merge.

User clarified backlog requirements: retain every newly accepted receipt while
older work drains, bound per-event chunks and serialize writes. User requested
both continuous and future next-day start options, then limited current focus to
single-day events. Optional global/per-event UTC starts hold post-enablement
receipts; no per-day identity/reset feature is introduced.
