export const ATTENDANCE_LABELS=Object.freeze({success:'Verified present',off:'AgentBook not checked',queued:'AgentBook inspection queued',processing:'Inspecting AgentBook',inspected:'Modal inspected — not submitted',already_present:'Verified already present',review:'AgentBook manual review',session_expired:'AgentBook login required',paused:'AgentBook inspection paused',unsupported:'AgentBook ticket unsupported'});
export function attendanceLabel(status){return ATTENDANCE_LABELS[status]??ATTENDANCE_LABELS.off;}

// Polling the same result must not postpone the kiosk's return to ready.
export function createKioskFeedbackTimer(reset, { setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let previous;
  let timer;
  return {
    update(snapshot) {
      const same = previous && ['scanId', 'state', 'headline', 'message'].every(key => previous[key] === snapshot[key]);
      if (same) return;
      clearTimer(timer);
      previous = { ...snapshot };
      if (snapshot.state !== 'ready') timer = setTimer(() => reset(snapshot.scanId), snapshot.state === 'queued' ? 7000 : 4000);
    },
  };
}
