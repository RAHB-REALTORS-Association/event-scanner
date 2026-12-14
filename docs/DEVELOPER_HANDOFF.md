# Developer review handoff

## Requested delivery

Commit/push integrate-agentbook-checkin and open a draft PR into main for another
developer to review and prepare for a later merge. Do not merge/push main, publish
a release, change deployment or enable production writes. Private runtime evidence
stays local and excluded from Git. Do not send separate messages or assign reviewers
unless the owner identifies them.

## Scope

Existing scanner/kiosk frontend is unchanged from upstream main. The server/admin
add-on supports verified Cornerstone sessions, environment-based headless login,
exact-ticket search and the prior QR/modal fallback. Initial event-details response
completion is observed before tab selection, avoiding hydration resetting Attendees.
Modal identity is rechecked after independent reads. Only native-scroll detachment
BEFORE click can re-search once; no click or uncertain-submit retry is allowed.

Opt-in automatic collection runs every five minutes and freezes event-scoped
chunks (default 100). Collection continues while busy; one serial worker drains
queued snapshots. Up to 5000 receipts are collected per interval; excess persists.
Schema6 adds durable enrollment and due/pause state, preserving prior data and
attempts. New receipt intake continues during login pause. UTC delayed starts are
future provision, not daily presence/reset or multi-replica functionality.

## Evidence and reviewer checklist

Fresh pre-commit suites: npm ci, 85 Node and 117 Python tests passed. Local image/
container smoke verified non-root startup, health/PIN denials, off/no defaults,
schema v6 persistence and headless runtime. A real local five-minute cycle submitted
three approved reset dummy targets once each; worker and separate browser confirmed
all present. Capture to final confirmation: 5 min 33.502 s. Queue-to-confirmed images 1/2/3:
16.152/29.686/22.811s. Original and new cycle histories are immutable; never rerun them.
This small sample is not throughput/production acceptance.

- Check schema v6 migration/restore compatibility and actor/mode authority boundaries.
- Preserve default-off gates, manual confirmation and separate automatic opt-in.
- Check session/instance/event/ticket/modal scope, diagnostics and secret isolation.
- Preserve uncertain/review/success locks and prohibit automatic inspect promotion.
- Verify backlog, pause, clear and restart behavior with scheduler tests.
- Keep public assets unchanged unless separately requested; rerun checks after edits.
- Resolve documented pilot exceptions before proposing a production release.

Read [real test](verification/2026-12-10-automatic-live-cycle.md),
[search fix](verification/2026-12-09-search-review-fix.md),
[scheduler tests](verification/2026-12-09-automatic-batches.md),
[README](../README.md), [operations](OPERATIONS.md) and [blueprint](BLUEPRINT.md).
Filled .env, passwords, private sessions, audits, SQLite files and test PINs are
not part of the commit. Persistent mode off/confirm no/automatic off remains.
Detailed dated CODEX_HANDOFF/INTEGRATION sections are historical evidence; the
newest section and this guide define current delivery scope.

[Complete branch file manifest and final checks](verification/2026-12-10-branch-review.md).
