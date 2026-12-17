# Contributing to Event Scanner

Please open an issue for a bug or proposed feature, then submit a focused pull request against `main`. Include the problem, the resulting behavior, and how you verified it. Support and review depend on maintainer availability.

## Local checks

Use Node.js 22.13 or later. See the [README](../README.md) for setup and configuration.

```sh
npm ci
npm test
```

For scan-flow changes, check accepted, duplicate, and rejected results using synthetic tickets on the affected phone, keyboard-mode reader, or kiosk. Verify the Docker build when changing deployment behavior. Follow the README before a rollout: preserve `/app/data`, use one replica, drain queued scans, and expect stations to unlock again after a restart.

Keep `package-lock.json` in sync with dependency changes. Update documentation when behavior or configuration changes.

## Data and security

Do not commit PINs, live ticket QR codes, attendee information, scan exports, SQLite databases, or backups. Use synthetic data and redact logs and screenshots. Report vulnerabilities privately using the [security policy](SECURITY.md).

## Community and license

Follow the [code of conduct](CODE_OF_CONDUCT.md). Contributions are provided under the repository's [MIT License](../LICENSE).
