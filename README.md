# Event Scanner

Browser-based ticket capture with a shared SQLite log. Check-in staff can scan with a phone camera or a USB or Bluetooth reader in keyboard mode.

## Documentation

- [Cornerstone blueprint alignment and gaps](docs/BLUEPRINT.md)
- [Developer review handoff](docs/DEVELOPER_HANDOFF.md)
- [Operations, configuration, backup and recovery](docs/OPERATIONS.md)
- [Unreleased changes](CHANGELOG.md)
- [Real automatic-cycle evidence](docs/verification/2026-12-10-automatic-live-cycle.md)

This integration branch/draft PR is for review. Production writes remain disabled;
commit/push is not main-merge or deployment approval.

## Run locally

Use Node.js 22.13 or later.

```sh
npm ci
cp .env.example .env
# Fill in the PINs and EVENT_IDS before starting.
node --env-file=.env server.js
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

## Connect check-in stations

Run one server and open the same HTTPS URL on each station. Unlock it with the operator PIN while connected. The station can queue scans offline until its session expires and will sync them when it reconnects. The first load and first unlock need a connection. Server restarts require stations to unlock again when they reconnect.

## Environment variables

| Variable | Purpose | Default |
| --- | --- | --- |
| `OPERATOR_PIN` | Operator unlock PIN, 6–32 digits. Keep leading zeroes. | Required to scan |
| `ADMIN_PIN` | Separate admin unlock PIN, 6–32 digits. | Required to view or export central data |
| `EVENT_IDS` | Comma-separated list of allowed AgentBook event IDs. | Required to scan |
| `DEFAULT_EVENT_ID` | Assigns bare ticket IDs to this allowed event. With multiple events and no default, scan the full event URL. | The sole allowed event, if there is one |
| `DEFAULT_SCAN_SUFFIX` | Default scanner terminator. Use `Enter`, `Tab`, `,`, `;`, or `\|`. A station can override it. | `Enter` |
| `OPERATOR_SESSION_HOURS` | Operator session length, 1–72 hours. | `12` |
| `ADMIN_SESSION_MINUTES` | Admin session length, 1–240 minutes. | `30` |
| `HOST` | Bind address. | `127.0.0.1` locally, `0.0.0.0` in Docker |
| `PORT` | Server port. | `3000` |
| `DATA_DIR` | SQLite directory. | `./data` locally, `/app/data` in Docker |
| `KIOSK_CONTENT` | Optional public agenda or map image. Use a direct HTTPS URL or an image file under `DATA_DIR`. | Unset |

Set the PINs as runtime secrets. Docker sets `NODE_ENV=production` so session cookies are HTTPS-only. PIN attempts are throttled separately for operator and admin access.

## Scan tickets

- **Phone camera:** Open the scanner over HTTPS, tap **Use camera**, and allow camera access. Center an AgentBook event QR code in the frame. A code held in view triggers one attempt. Video frames are decoded on the device; the server receives ticket records only.
- **USB or Bluetooth reader:** Set the reader to send **Enter / Return** after each scan, or select **Tab**, **Comma**, **Semicolon**, or **Pipe** under **Scan ends with** to match the reader. Hardware readers work anywhere on the active scanner page.
- **Manual entry:** Enter a ticket ID or paste an AgentBook QR URL, then choose **Log ticket**.

**Scan queued** means the scan is stored on the device. **Ticket logged** means the server accepted it. **Ticket already logged** means that ticket already has an accepted scan for this event. If two offline stations scan the same ticket, the first scan to sync is accepted. **Event not allowed** means the code is outside the configured event list. Wait for **0 queued** on each station before exporting the final log.

The app extracts the event ID and `mark_present` ticket ID from AgentBook event QR URLs. Validation checks the QR format and the event allowlist. With the default `AGENTBOOK_MODE=off`, it does not look the ticket up in AgentBook. AgentBook processing is available separately in Admin; scanner capture never starts attendance jobs.

## Self-serve kiosk

Open `/kiosk` over HTTPS and unlock with the operator PIN. Choose **Use USB scanner** for a reader in USB keyboard mode. Set the reader to send **Enter / Return** after each scan, or match its terminator under **Scan ends with**. Leave the kiosk page active. The reader works regardless of which page control has focus. The browser remembers USB mode and restores it after unlock. Choose **Stop USB scanner** to switch back.

For camera scanning, tap **Enable camera**, allow access, and hold the QR code in the frame. Both modes expect a full AgentBook ticket QR code and share the staffed scanner’s event allowlist, offline queue, duplicate handling, and central log. The kiosk shows a brief check-in result before returning to the ready screen.

The kiosk requests a screen wake lock while either scan mode is active. If you switch away and return, it attempts to reacquire the wake lock and restart the camera if it was running. **Screen kept awake** confirms the browser granted it. Power-saving settings and older browsers can prevent screen wake lock. Stopping the active mode releases the lock.

### Widescreen kiosk agenda or map

On a landscape display at least 1,000 CSS pixels wide, USB scanner mode puts the event image on the left and a large scan prompt on the right. Position the reader below the right side of the screen. The camera and smaller screens use the single-panel layout.

Set `KIOSK_CONTENT` as a Coolify **Runtime Variable** and redeploy. It accepts a public, direct HTTPS image URL such as `https://events.example.com/agenda.png` or a path such as `/app/data/kiosk/agenda.png` on the existing volume. The kiosk supports PNG, JPEG and WebP up to 8 MiB. Use a URL that serves the image directly, and keep the source readable by the app. The image is public so use a guest-facing copy.

Open USB mode once while connected so the browser can cache the image. The kiosk checks for changes every minute and on reconnect. If the connection or image source fails, it keeps the last image that displayed successfully. Replace the mounted image at the same path to update it without restarting. Clearing `KIOSK_CONTENT` clears the prior image from each kiosk on its next successful refresh.

## Reconcile attendance

Open **Admin** and enter the admin PIN to view the central log. **Export accepted scans** downloads the scan ID, event ID, ticket ID, station ID, scan time, and server receipt time as CSV. Times are UTC. The central view shows duplicate attempts that reached the server, while the CSV contains the first accepted scan for each ticket and event. When importing the CSV into a spreadsheet, use text for the ID columns to preserve leading zeroes.

Use the **Stats** tab for accepted check-ins over time and counts by browser station. The **Event** picker filters both views. The timeline groups scans into intervals sized for the selected event and shows times in the browser’s local timezone. Select a bar to see its exact window and count, or use the arrow keys while a bar has focus. **Refresh** reads the current central log.

Use **All events** to select one or more event IDs and **Hide duplicates** to focus the table on other results. Choose a sort field or select a column heading to sort, and use **Columns** to show optional fields such as Station ID, Scan ID, and Received. The browser remembers the selected columns and sort. Filters apply to the table across every page; the accepted CSV export covers all events.

**Clear log** permanently removes entries from all events and resets duplicate detection for future scans. The confirmation shows the total and requires typing `CLEAR ALL SCANS` and re-entering the admin PIN. If a scan arrives before confirmation, review the updated log before trying again. A retry of a previously recorded scan stays cleared. Scans still waiting to sync on devices can arrive afterward, so wait for **0 queued** on every station if you want a clean cutoff.

Run `npm test` to check QR parsing, suffix handling, PIN permissions, migration, duplicate decisions and CSV output.

## Deploy with Coolify

1. Connect the private GitHub repository using the organization's GitHub App or a read-only repository deploy key. Select the **Dockerfile** build pack and expose container port `3000` to the Coolify proxy.
2. Attach a persistent volume at `/app/data` before the first deployment. Use a single replica. For a host bind mount, make the directory writable by container user `node` (UID `1000`). Keep the volume attached across releases.
3. Set `OPERATOR_PIN`, `ADMIN_PIN` and `EVENT_IDS` as **Runtime Variables**. Keep **Build Variable** off for both PINs. To change the active events or PINs, update the runtime variables and redeploy.
4. Configure an HTTPS hostname. Open the hostname directly on phones so the browser can ask for camera permission.
5. Use `/api/status` for the health check. After deploying, verify the certificate and health response, then scan a test ticket from a phone and confirm it appears in the admin log.

Coolify starts with a separate central log. Drain any queued LAN-preview scans before switching URLs and export that preview's CSV if you need its records for reconciliation.

## AgentBook attendance — admin batches

The scanner and kiosk are unchanged from upstream `main`, including offline
capture, camera, wake lock and sound/haptic feedback. AgentBook is an optional
server/admin add-on. **Ticket logged** and the accepted-scans CSV mean capture,
not verified attendance. Scanning never starts an AgentBook job in any mode.

### Configure privately

Defaults are `AGENTBOOK_MODE=off` and `AGENTBOOK_CONFIRM_WRITES=no`. No deployed
configuration has been changed. For local read-only testing install the adapter:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r agentbook/requirements-dev.txt
.venv/bin/python -m playwright install chromium
```

Configure the Node runtime in a private `.env` (see `.env.example`):

```env
AGENTBOOK_MODE=inspect
AGENTBOOK_CONFIRM_WRITES=no
AGENTBOOK_PYTHON=/absolute/path/to/.venv/bin/python
AGENTBOOK_STORAGE_STATE=./private/agentbook-state.json
AGENTBOOK_USERNAME=
AGENTBOOK_PASSWORD=
```

Set username/email and password as **masked runtime secrets**, never build
variables or committed files. The application never returns them through an API,
logs them, saves them in SQLite, or passes them to attendance-processing children.
No username/password fields are exposed to scanner operators. The admin login
button uses these server-configured secrets.

The state file is an authentication secret. For headless login its parent must be
a private writable persistent directory owned by the service user (UID 1000 in
the container). Sessions are saved atomically with file mode 0600 only after
Cornerstone is verified twice. A read-only secret mount supports reuse of an
existing state but cannot refresh it; use a writable restricted session directory
when enabling password login. Do not make it world-readable or bake it into an
image. The image includes Python/Chromium; default off operation requires Node only
outside Docker. The existing `/app/data` SQLite volume must remain attached.

Start with `node --env-file=.env server.js`. In Admin, **Verify / log in to
AgentBook** first probes the saved session. If verification fails and credentials
are configured, it attempts one headless password login, selects Cornerstone and
independently probes the saved state. Password attempts are limited to one per
minute and are not automatically looped. CAPTCHA, 2FA, invalid credentials,
changed vendor UI or an unverified instance block processing. If a challenge
requires a person, an authorized administrator can use the existing standalone
helper in an appropriate browser environment:

```sh
AGENTBOOK_STORAGE_STATE=./private/agentbook-state.json .venv/bin/python -m agentbook.bootstrap
```

No automation bypasses a challenge. Keep the verified state private when
transferring it into a restricted server secret directory.

### Process the scanned-ticket list

1. Unlock Admin. Wait for **0 queued** on stations if this is the final event batch.
2. Under **AgentBook attendance**, select one authorized event and choose
   **Preview accepted scans**. This snapshots the current accepted log, including
   historical/offline-synced receipts. Duplicate attempts and wrong-event scans
   are excluded. Numeric ticket IDs preserve leading zeroes. Unsupported IDs are
   listed without submission. The server constructs the approved event/ticket URL;
   arbitrary client ticket lists and URLs cannot authorize jobs.
3. Review the event, mode, count and ticket list. New scans arriving afterward
   require a new preview. Previews expire after ten minutes; each is capped at
   5000 tickets, with the first 200 displayed in Admin.
4. In inspect mode choose **Inspect batch — no attendance writes**. A new login
   and Cornerstone preflight is required before jobs enter the queue. Each job
   checks the exact ticket and modal without submitting.
5. Live processing requires deliberate trusted runtime configuration
   `AGENTBOOK_MODE=live` plus `AGENTBOOK_CONFIRM_WRITES=yes` and a configured private
   state path. The admin must also type **MARK PRESENT** for the exact preview.
   Use only approved dummy tickets during validation. No live configuration is
   activated by this code change, login button or preview.
6. Inspect recent batches and per-ticket results. `Verified present` requires one
   modal submit followed by independent saved-status read-back. `Verified already
   present` needs no write. A click timeout, crash or missing confirmation stays
   manual review, with no retry from a rescan, overlapping batch, clear or restart.

Manual batches can start after the event or as soon as scans have synced.
Automatic collection is a separate, trusted opt-in described below; it defaults off. Batches run serially
and continue after the admin page closes. Session expiry pauses affected jobs.
Verify/login again, then **Resume approved paused jobs** to resume only known
unattempted jobs in this server run. Review locks remain blocked. Restarting
interrupts started batches and stops pending jobs for review; never restart to
replay them. Clearing the log invalidates draft membership and retains attendance
history and review locks.

Inspection history is never promoted to a write. A separately approved live batch
may create a live job for the same accepted ticket. A batch may replace a previous
input rejection only when the server knows no submission was attempted. Existing
verified or uncertain live jobs are never resubmitted.

### Optional automatic five-minute batches

Latest local controlled verification: three explicitly approved reset dummy tickets
were captured, collected by the real five-minute timer, submitted once each, and
independently confirmed present (including a separate final browser read). Capture
to last worker confirmation was 5 min 33.502 s. This is a three-ticket sample, not
a throughput guarantee. The temporary write service stopped; persistent production
and automatic processing remain off. The completed cycle and original markers
must never be replayed. [Evidence](docs/verification/2026-12-10-automatic-live-cycle.md).


Production settings remain off/no. To validate automatic collection locally,
start the server with `AGENTBOOK_MODE=inspect` and `AGENTBOOK_AUTO_BATCHES=inspect`;
keep `AGENTBOOK_CONFIRM_WRITES=no` and `AGENTBOOK_AUTO_CONFIRM_WRITES=no`.
Use the normal scanner after startup. Accepted numeric tickets enroll as durable
receipts, not attendance jobs. Existing captures are not swept in on enablement.
Manual previews and all existing canonical job history exclude automatic work.
Inspection history is never automatically promoted to live.

The first collection runs five minutes after enablement, then every five minutes.
It collects even while a previous batch is processing. Collections produce frozen,
event-scoped chunks of `AGENTBOOK_AUTO_BATCH_SIZE` (default 100, maximum 5000).
Up to 5000 eligible receipts are collected per interval; excess remains durable
for later collections. Only one batch starts after the preceding queue drains,
with fresh login/Cornerstone preflight. Tickets run serially; later collections
wait behind existing work. A five-minute interval is not a completion guarantee.
The admin status API reports pending receipts, waiting batches and pending jobs.
No frontend or scanner behavior changed, and clients cannot enable scheduling.

Failed preflight pauses automatic collection/activation durably. Scans arriving
while paused keep enrollment receipts. Failed reservations remain held for manual
review and are not automatically retried. After reviewing login and held batches,
a deliberate trusted off/on configuration cycle can rearm future queued work;
a restart alone cannot clear the pause. Existing paused jobs still require the
normal authorized resume workflow. Uncertain/review/success locks never replay.
Cleared captures invalidate their waiting snapshot without releasing reservations.
Started batches freeze on restart; unstarted valid snapshots remain durable.

Future provision: arm the scheduler before scanning and set
`AGENTBOOK_AUTO_START_AT` to a canonical UTC timestamp to collect scans during the
event but start processing the next day. Start occurs on the first collection
at/after that time, within five minutes when available. Optional
`AGENTBOOK_AUTO_EVENT_STARTS` is a JSON mapping of event IDs to UTC start times.
Without start times processing runs continuously; it does not reset at midnight.
These are scheduling controls, not daily attendance records. Separate daily
presence would require day-specific event identities or a separately verified
day-level workflow; this iteration retains one canonical event/ticket status.

Future automatic live processing additionally requires the existing trusted
live/yes/private-session gates, `AGENTBOOK_AUTO_BATCHES=live` and separate
`AGENTBOOK_AUTO_CONFIRM_WRITES=yes`. Do not activate production before controlled
validation. Resetting an older AgentBook ticket to not-present does not remove
its local immutable history or authorize automatic resubmission.

### Search-first processing

Admin batches now open the event page, select Attendees, clear any stale search,
wait for roster data, then search each exact ticket number. The worker resolves
Present by its unique header and scrolls the matching row's action into view.
The exact ticket must appear in the confirmation modal before the single submit.
A missing search control or no exact result can fall back to the existing approved
QR route. Ambiguous tickets/headers, session expiry, unexpected modals and blocked
actions stop safely; they do not trigger an alternative submission attempt.

On search-path navigation, the worker passively waits for AgentBook's observed
event-details response and its completed render before selecting Attendees. The
page can become clickable earlier; its later event load resets the selected tab.
This is a read-only readiness check, not an API attendance write or a wait for
all background network traffic. Missing/failed initialization stops processing.

Cold event loading can reset the Attendees tab and remove its search field.
The worker recovers once from a disappeared/hidden field during read-only search
setup, after checking session and modal safety. A visible blocked field, ambiguous
controls, expiry or an unexpected modal stops processing. Row-action/submission
clicks are never retried. Review messages retain fixed failure-stage/category
labels and elapsed timings, without vendor error text or private details.
If hydration detaches a row during native scrolling, the worker can re-search
once before any row click, rechecking session, unchanged event, absence of modals,
exact ticket, status and Present column. Click failures are never retried. Modal
presence and exact identity are checked again after independent attendance reads,
including inspect mode; a disappeared/replaced modal stops safely.
See [remaining search fix](docs/verification/2026-12-09-search-review-fix.md) for
vendor reproduction and read-only verification with all three approved tickets.

See [QR 3 investigation](docs/verification/2026-12-09-qr3-pre-submit-fix.md) for
local regression evidence and the limit on attributing the historical failure.

One browser/context is reused serially within the same batch, event and mode.
An independent new query-free page still verifies persisted status per ticket.
If search is unavailable during verification, a fresh query-free reload restores
the original unfiltered roster read. Existing uncertain/verified canonical locks,
admin confirmation, event allowlist and session-recovery rules are unchanged.
The scanner, kiosk, offline queue and existing admin frontend files are unchanged.

The adapter accepts one bounded, correlated request at a time from the durable
Node queue. Each request has a 150-second deadline; malformed or mismatched output
is manual review and never automatically resent. Idle adapters close after ten
seconds. Normal closure lets Python release Chromium; a five-second hard cleanup
bounds closure. Scope changes, review/expiry and application shutdown close the
session. This is still one application process and one serial worker.

Historical December8 inspection: the five supplied QR images were decoded locally
and checked read-only; all
stopped for review before any new submission. The operator confirmed they are
under Voided Attendees and paused real testing because someone else is testing.
Those records remain untouched. Resuming real tests requires the operator's
instruction and confirmed targets; normal batch processing does not restore or
unvoid registrations or bypass missing active-attendee identity proof.

### Timing, tests and limits

The admin reports queue-to-independent-confirmation milliseconds and P50/P95/P99
for **new verified submissions owned by that batch**. Previously processed tickets
retain their status but do not count as that batch's new submissions or speed.
Timing starts when the authorized job is queued after preflight; it excludes time
between the physical event scan and later batch authorization. Small samples and
synthetic tests do not establish production performance.

Run `npm test` and `.venv/bin/python -m pytest -q`. All current development tests
use temporary databases, synthetic subprocesses and intercepted/local browser
fixtures. Local headless password login and Cornerstone selection were verified with an
authorized real account while writes stayed off/no; an independent fresh-browser
probe also passed. Login took 12.1 seconds and the fresh probe 2.9 seconds. These
are authentication timings, not attendance speed. A separately authorized local
one-dummy admin batch subsequently passed capture, preview, explicit confirmation,
one submission and independent persisted read-back. Its queue-to-confirmed time
was 16.273 seconds; a final separate query-free browser read also confirmed present.
This is one sample, not a throughput guarantee. Production writes remain disabled;
activation/deployment is a separate explicitly authorized action. The now-present
dummy is locked against resubmission. See CODEX_HANDOFF.md for sanitized evidence.

Schema v6 retains batch snapshots, job ownership and all old locks, and adds
durable automatic enrollment receipts plus scheduler due/pause state. Older
application versions reject v6; do not force the
version number backward. Back up with SQLite online backup before upgrade and
test restoration on a copy. This remains a single-process, single-replica pilot
using shared role PINs, not individual staff SSO. No new queue service or database
platform has been introduced. See [CODEX_HANDOFF.md](CODEX_HANDOFF.md) and
[INTEGRATION.md](INTEGRATION.md) for evidence, remaining gates and changed files.
