# Changelog

## Unreleased — integrate-agentbook-checkin

### Added

- Default-off five-minute collection of new accepted receipts, frozen event chunks,
  serial processing and optional UTC delayed starts.
- Schema6 durable scheduler enrollment/due/pause state preserving earlier history.
- Cornerstone blueprint alignment, operating/recovery and developer-review guides.

### Fixed

- Early event hydration resetting Attendees after controls became clickable.
- Detached-row preparation before click and missing/replaced modal validation.
- Lost sanitized failure-stage/timing details, capture during login pause, and
  invalid waiting snapshots after clear.

### Verification and restrictions

- Fresh 85 Node / 117 Python tests; local container checks and three real dummy
  automatic successes with separate final PRESENT verification.
- Upstream scanner frontend unchanged; production writes/automation remain off.
- No uncertain retry, main merge, deployment or release authorized. This is an
  unreleased pilot branch/draft PR for developer review. CI/security checks,
  version/tag/image publication and production approval remain release work.
