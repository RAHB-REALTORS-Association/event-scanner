# Event Scanner operations

This single-process pilot runbook describes authorized operation; it is not an
instruction to change the current deployment. Production writes remain disabled.

## Ownership and runtime

Cornerstone IT owns configuration, credentials, backups and release approval.
Event operations owns allowed events, station readiness and reconciliation.
Named support/on-call contacts have not been supplied; assign them before rollout.

- Exactly one application process/replica and one serial worker.
- Container port 3000 behind HTTPS; GET /api/status is process health only.
- DATA_DIR/scans.sqlite, default /app/data/scans.sqlite in the container; schema v6.
- Preserve the persistent volume. Do not deploy a database inside the image or
  detach/delete storage to fix a release or queue.
- AGENTBOOK_STORAGE_STATE is a service-owned private session file (0600). Use a
  writable restricted directory for authorized headless refresh, never an image.

## Configuration inventory

[.env.example](../.env.example) is the canonical inventory.

| Group | Settings |
| --- | --- |
| Service/storage | HOST, PORT, DATA_DIR |
| Capture | EVENT_IDS, DEFAULT_EVENT_ID, DEFAULT_SCAN_SUFFIX |
| Role access | OPERATOR_PIN, ADMIN_PIN, OPERATOR_SESSION_HOURS, ADMIN_SESSION_MINUTES |
| Vendor/session | AGENTBOOK_USERNAME, AGENTBOOK_PASSWORD, AGENTBOOK_STORAGE_STATE, AGENTBOOK_PYTHON, AGENTBOOK_HEADLESS |
| Manual processing | AGENTBOOK_MODE, AGENTBOOK_CONFIRM_WRITES, AGENTBOOK_AUTO_MODAL_WAIT_MS |
| Automatic processing | AGENTBOOK_AUTO_BATCHES, AGENTBOOK_AUTO_CONFIRM_WRITES, AGENTBOOK_AUTO_BATCH_SIZE, AGENTBOOK_AUTO_START_AT, AGENTBOOK_AUTO_EVENT_STARTS |
| Private diagnostics | CHECKIN_DIAGNOSTICS_DIR |

Keep secrets in masked runtime settings/private local .env, never build arguments,
source, commit messages, screenshots or logs. Coordinate role/session re-unlock
when rotating credentials. Revoke exposed vendor sessions and replace state only
through authorized login. Never print old secret values.

## Everyday operation and failures

Capture-only uses mode off. Read-only validation uses inspect/no; first verify
login and the observed Cornerstone instance. Challenge/2FA requires authorized
handling. Manual live processing needs trusted live/yes plus typed MARK PRESENT.
Automatic processing is separate, default-off standing authority matching main
mode, with its own additional live-write opt-in.

The first automatic collection is after five minutes. New accepted numeric scans
enroll as durable receipts, not jobs; there is no historical sweep. Frozen event
chunks default 100, capped at 5000 per chunk and5000 receipts per collection. Excess
remains durable. Collection continues while processing is busy; one chunk activates
after the preceding queue drains. The interval is not a completion guarantee.
Optional global/per-event UTC starts hold post-enablement receipts for a later day;
this does not add daily attendance identity or reset Present at midnight.

Authenticated admin GET /api/admin/agentbook reports due/pause, pending receipts,
pending jobs and waiting batches. Inspect immutable batch details for per-target
status and timings. Accepted CSV describes capture, not verified AgentBook presence.

- Session expiry pauses jobs. Verify/re-login, then use the existing authorized
  resume control only for known unattempted paused jobs in the current server run.
- Failed automatic preflight pauses collection/activation durably; receipt intake
  continues. Review held reservations/login before an explicit trusted off/on rearm.
  Restart alone cannot clear pause, and rearm cannot replay failed reservations.
- Review/uncertain submit requires manual reconciliation. Do not clear a database,
  marker, receipt or mode history to resend. Independent read-back does not permit
  blindly repeating a submission.
- Event initialization is observed passively. Only pre-click detached native scroll
  can re-search once; failed clicks, wrong/missing modals and ambiguity still stop.
- Restart freezes started batches for review. Valid unstarted snapshots stay durable.
- Clear log preserves attendance/reservation history. Old IDs stay cleared; invalid
  waiting snapshots are interrupted. Voided registrations are not restored/unvoided.

## Consistent database backup

Backups contain sensitive registration/audit data. Use a restricted destination
outside source/image paths. Use SQLite's backup engine, not a copy of an active
main database file. Run this only against an authorized source path:

```sh
python3 - /absolute/path/scans.sqlite /secure/backup/scans-backup.sqlite <<'PY'
from pathlib import Path
import os, sqlite3, sys
source, destination = [Path(value).resolve() for value in sys.argv[1:3]]
if not source.is_file() or destination.exists():
    raise SystemExit('Existing source and new backup filename required')
os.umask(0o077)
with sqlite3.connect(source.as_uri() + '?mode=ro', uri=True) as src:
    with sqlite3.connect(destination) as dst:
        os.chmod(destination, 0o600)
        src.backup(dst)
        if dst.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise SystemExit('Backup integrity failed')
        if dst.execute('PRAGMA foreign_key_check').fetchall():
            raise SystemExit('Backup foreign-key validation failed')
        if dst.execute('PRAGMA user_version').fetchone()[0] != 6:
            raise SystemExit('Unexpected schema; review supported release')
print('Backup created and validated; contents were not printed')
PY
```

Back up session secrets separately under approved secret-management policy.
Define encryption, retention and access ownership before production. No automatic
backup service or browser import/restore endpoint is included in this branch.

## Restore rehearsal and rollback

Rehearse in a fresh restricted directory using a validated standalone backup.
Start the matching application on that copy with mode off and automatic off;
check integrity, foreign keys, schema, accepted scans, canonical locks and held
scheduler state. Never rehearse against production or call AgentBook to restore.

A production restore is separate destructive maintenance: obtain IT approval, stop
the single writer, retain a pre-restore backup, validate a staging copy and replace
state only through the approved storage procedure. Do not mix an older snapshot
with unrelated WAL/SHM companions or casually detach the volume. Start restored
state with attendance and automation OFF.

Older snapshots can lose scans AND later no-replay history. Reconcile post-backup
attempts with retained audits/AgentBook before authorizing any writer. Restore is
not permission to replay attendance. Do not force schema v6 backward: earlier
binaries reject it. Prefer a compatible forward fix; any older backup requires a
verified loss/reconciliation plan and separate approval.

## Release handoff

This branch/draft PR is for review, not deployment. The reviewing developer owns
the later main merge. Follow [blueprint gaps](BLUEPRINT.md), select immutable release
metadata/image, rehearse restore, confirm volume/health/TLS/cache behavior and get
explicit activation approval. No identity-provider/tenant/manifest change is
required by this integration; do not add one for a routine release.
