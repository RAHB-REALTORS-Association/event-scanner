# Cornerstone blueprint alignment

This existing Event Scanner application remains a single-instance pilot. The
AgentBook integration adopts relevant Cornerstone standards without redesigning
the upstream scanner or changing deployment/identity infrastructure.

Source reviewed: the user-supplied cornerstone-app-blueprint-skill.zip, reference
cornerstone-app-blueprint/references/application-blueprint.md. The reusable guide
is a standard, not authorization to add unrelated features or production writes.

## Product, authority and architecture

Event staff capture/sync tickets using camera, hardware scanner or manual entry.
The operator role cannot authorize attendance. Admins approve immutable event
snapshots; separately configured automatic processing is standing server authority
and defaults off. AgentBook owns registration and saved Present status. The app
owns accepted receipts, immutable membership, canonical attempts and reservations.
Capture, modal inspection and successful clicks are not proof of remote attendance.

One Node HTTP application serves the existing frontend/API, SQLite and in-process
scheduler. Scoped Python/Playwright children perform observed UI operations.
One process/replica and one serial writer are required. Only the login child gets
password credentials; ticket children never receive them or role PINs.

## Relevant standards and deliberate gaps

| Blueprint area | Current alignment | Limitation or exception |
| --- | --- | --- |
| Workflow/authority §§2,7 | Capture, immutable batches, mode-bound jobs and verified remote status are separate. | No silent history backfill or automatic inspect-to-live promotion. |
| Roles/security §§3,8 | Server-enforced operator/admin roles, PIN throttling, deny tests and secret-isolated children. | Shared PINs are retained for the pilot; no individual SSO or actor attribution. |
| Interface §§4–6 | Existing scanner/kiosk/admin behavior preserved, including offline queues. | No visual-shell redesign or claim of a new comprehensive accessibility audit. |
| Scheduling §§6.4,7.7 | Durable due/pause/receipts, frozen event chunks and no-replay attempt history. | UTC-configured starts only; no local-time picker, daily attendance identity or midnight reset. |
| Audit/health §11 | Safe stage/kind diagnostics, job/batch ownership metrics and minimal health endpoint. | Role/scheduler actor rather than individual identity; no consolidated audit-export UI. |
| Data/recovery §12 | Transactional schema v6, supported migration tests and SQLite-engine backup procedure. | IT-operated backup/restore; no application import/restore endpoint. |
| Container §13 | Reproducible dependencies, non-root UID 1000, port 3000, health and persistent /app/data. | Existing Coolify model retained; no production deployment changed. |
| Release §§14–15 | Unreleased changelog, tests, local container checks and controlled dummy verification. | Approved CI/security scanning, release metadata and immutable production image/tag workflow remain release tasks. |
| Handoff §16 | README, AGENTS, operating guide, developer handoff and verification manifests. | Named support/on-call owners and production URLs must be supplied before rollout. |

A real local five-minute automatic test submitted three approved reset dummy
tickets once each; worker read-back and a separate browser confirmed all present.
Capture to last confirmation was 5 min 33.502 s. This small sample is not a load/SLA claim.
Production mode off, confirmation no and automatic mode off remain unchanged.

The user requests this branch committed/pushed and a draft PR for developer review,
not a main merge or deployment. Before a production proposal, resolve the identity/
audit exceptions, wire approved CI/security checks and immutable release metadata,
rehearse restoration on a copy, establish capacity/recovery expectations and support/
retention ownership, and obtain separate activation approval. Do not add systems
or tenant permissions merely because they appear in the reusable blueprint.

See [operations](OPERATIONS.md), [developer handoff](DEVELOPER_HANDOFF.md) and
[unreleased changes](../CHANGELOG.md).
