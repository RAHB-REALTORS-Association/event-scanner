# Event Scanner

Browser-based ticket capture with a shared SQLite log. Check-in staff can scan with a phone camera or a USB or Bluetooth reader in keyboard mode.

## Run locally

Use Node.js 22.13 or later.

```sh
npm ci
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

## Connect check-in stations

Run one server and open the same server URL on each station. `HOST` defaults to `127.0.0.1`, `PORT` defaults to `3000`, and `DATA_DIR` defaults to `./data`. Keep `DATA_DIR` on persistent storage. Configure HTTPS at the reverse proxy so phones can reopen the page after losing connectivity. The scanner and CSV export use a trusted-network setup without staff logins, so restrict access to the event network.

For a shared Wi-Fi test, start the app with `HOST=0.0.0.0 npm start` and open the server computer’s LAN address on each device. An already open page queues scans over plain HTTP as well. Reopening the app offline requires HTTPS or localhost and an initial successful load.

## Scan tickets

- **Phone camera:** Open the scanner over HTTPS, tap **Use camera**, and allow camera access. Center a ticket QR code in the frame. A code held in view logs once. Move it out of view before scanning it again. Video frames are decoded on the device; the server receives ticket records only.
- **USB or Bluetooth reader:** Set the reader to send **Enter / Return** after each scan, or select **Tab**, **Comma**, **Semicolon**, or **Pipe** under **Scan ends with** to match the reader. Hardware readers work anywhere on the active scanner page.
- **Manual entry:** Enter a ticket ID or paste an AgentBook QR URL, then choose **Log ticket**.

**Scan saved on device** means the scan is queued in the browser. **Ticket logged** means the server has acknowledged it. The app retries automatically while open and when reopened. Wait for **0 queued** on each station before exporting the final log.

The app extracts the event ID and `mark_present` ticket ID from AgentBook event QR URLs. Plain ticket IDs are accepted with the event column left blank. The app reads the QR payload locally and uses the shared log for later attendance reconciliation.

## Reconcile attendance

**Download central log** exports the scan ID, event ID, ticket ID, station ID, scan time, and server receipt time as CSV. Times are UTC. A retry of the same recorded scan appears once. Scanning the same ticket again creates another row so staff can see each scan. When importing the CSV into a spreadsheet, use text for the ID columns to preserve leading zeroes.

Run `npm test` to check QR parsing and suffix handling.

## Deploy with Coolify

1. Connect the private GitHub repository using the organization's GitHub App or a read-only repository deploy key. Select the **Dockerfile** build pack and expose container port `3000` to the Coolify proxy.
2. Attach a persistent volume at `/app/data` before the first deployment. Use a single replica. For a host bind mount, make the directory writable by container user `node` (UID `1000`). Keep the volume attached across releases.
3. Configure an HTTPS hostname and restrict the app and CSV endpoint to the event team through a trusted network or an access policy at the proxy. Open the hostname directly on phones so the browser can ask for camera permission.
4. Use `/api/status` for the health check. After deploying, verify the certificate and health response, then scan a test ticket from a phone and confirm it appears in the central CSV.

Coolify starts with a separate central log. Drain any queued LAN-preview scans before switching URLs and export that preview's CSV if you need its records for reconciliation.
