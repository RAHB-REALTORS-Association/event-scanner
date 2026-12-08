# Event Scanner

Browser-based ticket capture with a shared SQLite log. Check-in staff can scan with a phone camera or a USB or Bluetooth reader in keyboard mode.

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

Set the PINs as runtime secrets. Docker sets `NODE_ENV=production` so session cookies are HTTPS-only. PIN attempts are throttled separately for operator and admin access.

## Scan tickets

- **Phone camera:** Open the scanner over HTTPS, tap **Use camera**, and allow camera access. Center an AgentBook event QR code in the frame. A code held in view triggers one attempt. Video frames are decoded on the device; the server receives ticket records only.
- **USB or Bluetooth reader:** Set the reader to send **Enter / Return** after each scan, or select **Tab**, **Comma**, **Semicolon**, or **Pipe** under **Scan ends with** to match the reader. Hardware readers work anywhere on the active scanner page.
- **Manual entry:** Enter a ticket ID or paste an AgentBook QR URL, then choose **Log ticket**.

**Scan queued** means the scan is stored on the device. **Ticket logged** means the server accepted it. **Ticket already logged** means that ticket already has an accepted scan for this event. If two offline stations scan the same ticket, the first scan to sync is accepted. **Event not allowed** means the code is outside the configured event list. Wait for **0 queued** on each station before exporting the final log.

The app extracts the event ID and `mark_present` ticket ID from AgentBook event QR URLs. Validation checks the QR format and the event allowlist. With the default `AGENTBOOK_MODE=off`, it does not look the ticket up in AgentBook. AgentBook processing is available separately in Admin; scanner capture never starts attendance jobs.

## Self-serve kiosk

Open `/kiosk` over HTTPS, unlock with the operator PIN, then tap **Enable camera** and allow access. Guests hold an AgentBook QR code in the frame. The kiosk shows a brief check-in result before returning to the ready screen. Camera scans use the same event allowlist, offline queue, duplicate handling, and central log as the staffed scanner.

The kiosk requests a screen wake lock while the camera is running. If you switch away and return, it attempts to resume the camera and reacquire the wake lock. **Screen kept awake** confirms the browser granted it. Power-saving settings and older browsers can prevent screen wake lock. **Stop camera** releases the lock.

## Reconcile attendance

Open **Admin** and enter the admin PIN to view the central log. **Export accepted scans** downloads the scan ID, event ID, ticket ID, station ID, scan time, and server receipt time as CSV. Times are UTC. The central view shows duplicate attempts that reached the server, while the CSV contains the first accepted scan for each ticket and event. When importing the CSV into a spreadsheet, use text for the ID columns to preserve leading zeroes.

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

Create a batch after the event or as soon as scans have synced; there is no
background rule that automatically authorizes future scans. Batches run serially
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

### Search-first processing

Admin batches now open the event page, select Attendees, clear any stale search,
wait for roster data, then search each exact ticket number. The worker resolves
Present by its unique header and scrolls the matching row's action into view.
The exact ticket must appear in the confirmation modal before the single submit.
A missing search control or no exact result can fall back to the existing approved
QR route. Ambiguous tickets/headers, session expiry, unexpected modals and blocked
actions stop safely; they do not trigger an alternative submission attempt.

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

The five supplied QR images were decoded locally and checked read-only; all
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

Schema v5 adds batch snapshots and job-ownership history without deleting scans
or old canonical locks. Older application versions reject v5; do not force the
version number backward. Back up with SQLite online backup before upgrade and
test restoration on a copy. This remains a single-process, single-replica pilot
using shared role PINs, not individual staff SSO. No new queue service or database
platform has been introduced. See [CODEX_HANDOFF.md](CODEX_HANDOFF.md) and
[INTEGRATION.md](INTEGRATION.md) for evidence, remaining gates and changed files.
