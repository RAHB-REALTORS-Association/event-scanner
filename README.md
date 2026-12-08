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

The app extracts the event ID and `mark_present` ticket ID from AgentBook event QR URLs. Validation checks the QR format and the event allowlist. With the default `AGENTBOOK_MODE=off`, it does not look the ticket up in AgentBook. Optional inspect mode checks the exact ticket in a verified Cornerstone session; it never submits attendance.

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

## Combined Cornerstone AgentBook integration

This branch preserves the scanner/offline/admin/CSV application and incorporates
Cornerstone check-in's observed-UI adapter. **Live support requires explicit server opt-in; the default remains off.**
`Ticket logged` records capture only. The separate AgentBook result can report
`Verified already present`, `Modal inspected — not submitted`, a login requirement,
or manual review. Neither scan acceptance nor modal inspection means attendance
was changed. CSV remains a capture/reconciliation export, not confirmed attendance.

Default operation needs Node only. For optional local read-only inspection:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r agentbook/requirements-dev.txt
.venv/bin/python -m playwright install chromium
AGENTBOOK_STORAGE_STATE=./private/agentbook-state.json .venv/bin/python -m agentbook.bootstrap
```

Complete authorized login/2FA in the visible browser, then type `READY` in its
terminal. The helper selects and verifies Cornerstone and saves private state.
Never share or commit that file. In local runtime configuration set
`AGENTBOOK_MODE=inspect`, `AGENTBOOK_PYTHON` to the absolute `.venv/bin/python` path,
and `AGENTBOOK_STORAGE_STATE` to the private file. Keep station/admin PINs private.
Run Node with the existing env-file command. Inspect mode never submits attendance.
The optional live path is described below; no deployed settings have been changed.

The Docker image includes the optional Python/Chromium runtime. Mount authorized
state read-only at `/secrets/agentbook-state.json`; do not bake it into the image.
The runtime still defaults off. Continue to deploy a single replica with the
existing persistent `/app/data` volume; do not replace or detach it.

Tests: `npm test` and `.venv/bin/python -m pytest -q`. Python browser fixtures
use local HTML/intercepted requests, not AgentBook. See [INTEGRATION.md](INTEGRATION.md)
for architecture, review, migration, safety limits and the full changed-file list.

If AgentBook expires, complete the authorized login helper again and replace the
mounted state securely. In Admin choose **Resume AgentBook inspections**. The
server verifies login and Cornerstone before resuming paused inspections; manual
review jobs remain blocked. This action cannot submit attendance.

## Local guarded live add-on

Event Scanner remains the main application; AgentBook is an optional add-on. The
operator/kiosk PIN, event allowlist, camera, offline capture, admin filters and CSV
continue to work. No deployment was changed to enable writes.

After authorized login with the bootstrap helper, a local operator may explicitly
configure the server for an approved test event:

```env
AGENTBOOK_MODE=live
AGENTBOOK_CONFIRM_WRITES=yes
AGENTBOOK_STORAGE_STATE=./private/agentbook-state.json
# Set EVENT_IDS to the approved event(s), and AGENTBOOK_PYTHON to your venv Python.
```

Start the server using the existing `node --env-file=.env server.js` command.
These are instructions for deliberate opt-in; `.env.example` stays off/no. Live
mode writes to AgentBook even when the application runs locally. Use approved
test tickets for local validation. This change was tested only with local fixtures
and synthetic adapters, not a new real attendance submission or deployment.

- Scan the full approved HTTPS AgentBook event QR. Bare IDs remain capture-only
  for live attendance; missing/mismatched QR input cannot submit.
- Cornerstone and exact ticket/status are checked before one modal submission.
  Green verified attendance requires an independent query-free saved-status read.
- Inspect jobs never become live jobs. A new explicit eligible QR scan can create
  a separate live job for a previously inspected ticket without replaying its history.
- Old offline payloads, bad-clock scans and live pending jobs predating server
  startup require review; restarting/refreshing login cannot auto-submit that backlog.
- Session recovery resumes only same-run, unattempted paused jobs of the active
  mode after login/Cornerstone verification. Uncertain attempts remain review and
  cannot be retried by rescanning, restarting, clearing the capture log or resuming.
- A fresh eligible QR may replace only an input-rejected job known never attempted.
- The full QR is retained on the device while offline/queued, discarded after
  acknowledgment, and never stored in server SQLite or printed in logs. Device
  receipts retain event/ticket IDs as before.
- `confirmed_ms` measures server acceptance through saved-status confirmation,
  including queue time. Click duration alone is not check-in speed. Synthetic
  tests do not establish production throughput or an AgentBook SLA.

The operator and kiosk display the configured add-on mode. Use `AGENTBOOK_MODE=off`
to stop automation or `inspect` for read-only checks; neither mode can submit.

Upstream scan feedback provides audible and haptic confirmation; its controls remain unchanged.
