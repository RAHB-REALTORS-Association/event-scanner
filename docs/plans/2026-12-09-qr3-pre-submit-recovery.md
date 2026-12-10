# QR 3 pre-submission recovery plan

Goal: fix the reproduced cold-event hydration race without any real ticket retry,
production activation, frontend change or merge. Historical QR 3 lost its detailed
reason, so do not claim definitive historical attribution from timings alone.

Architecture: preserve serial durable jobs and exact-ticket/modal gates. Recover
only a disappeared search control during read-only search setup, once, after
session/no-modal proof. Visible blocked controls, ambiguous DOM, row-action or
submission timeouts remain immediate stops. Preserve every canonical lock.

1. Record baseline (npm ci, 65 Node / 92 Python) and inspect vendor cold event
   navigation without opening/searching supplied tickets. Observed hydration
   removes Attendees search/roster; one tab reselect recovers. No new selector.
2. Add real local browser regressions: control disappears during clear, blocked
   control stays blocked, expiry/unrelated modal during read recovery stops.
   Run first and confirm the disappearing-control regression fails on old code.
3. Move read-only search clearing into the guarded recovery. Handle only proven
   missing/hidden control timeout once, with session/modal checks. Test fallback,
   expiry/ambiguity and exactly-one-submission fixtures unchanged.
4. Add safe failure stage/kind and finally-recorded prepare/search timings, with
   allowlisted protocol/operator messages. Tests first; no browser exception,
   attendee, URL, token or raw vendor text may pass into operator messages.
5. Run full Node/Python suites, reviewer safety audit, public parity, lock/config
   integrity checks; document exact evidence, limits and all changed files. No
   real QR 3 call/submission or merge; production persistent .env remains off/no.
