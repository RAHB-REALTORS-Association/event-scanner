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
| `KIOSK_CONTENT` | Optional public agenda or map image. Use a direct HTTPS URL or an image file under `DATA_DIR`. | Unset |

Set the PINs as runtime secrets. Docker sets `NODE_ENV=production` so session cookies are HTTPS-only. PIN attempts are throttled separately for operator and admin access.

## Scan tickets

- **Phone camera:** Open the scanner over HTTPS, tap **Use camera**, and allow camera access. Center an AgentBook event QR code in the frame. A code held in view triggers one attempt. Video frames are decoded on the device; the server receives ticket records only.
- **USB or Bluetooth reader:** Set the reader to send **Enter / Return** after each scan, or select **Tab**, **Comma**, **Semicolon**, or **Pipe** under **Scan ends with** to match the reader. Hardware readers work anywhere on the active scanner page.
- **Manual entry:** Enter a ticket ID or paste an AgentBook QR URL, then choose **Log ticket**.

**Scan queued** means the scan is stored on the device. **Ticket logged** means the server accepted it. **Ticket already logged** means that ticket already has an accepted scan for this event. If two offline stations scan the same ticket, the first scan to sync is accepted. **Event not allowed** means the code is outside the configured event list. Wait for **0 queued** on each station before exporting the final log.

The scanner and kiosk play a high beep for an accepted ticket, a double beep for a duplicate, and a falling tone for a rejected scan. If a saved scan is still waiting to sync, it gets a softer queue cue. Phones with browser vibration support also pulse. Interact with the page to enable audio, and use **Scan sound** to mute or unmute it on this browser.

The app extracts the event ID and `mark_present` ticket ID from AgentBook event QR URLs. Validation checks the QR format and the event allowlist. It does not look the ticket up in AgentBook.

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

## Contributing and security

See the [contribution guide](.github/CONTRIBUTING.md), [code of conduct](.github/CODE_OF_CONDUCT.md), and [security policy](.github/SECURITY.md). Use issues for bugs and feature requests; report vulnerabilities privately.

## License

[MIT](LICENSE) © 2026 Cornerstone Association of REALTORS®. Third-party dependencies and assets retain their own licenses.
