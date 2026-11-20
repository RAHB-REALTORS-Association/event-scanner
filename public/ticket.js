export const MAX_SCAN_LENGTH = 2048;
export const BATCH_SIZE = 50;
export const CLEAR_LOG_CONFIRMATION = 'CLEAR ALL SCANS';
export const SCAN_OUTCOMES = Object.freeze({
  accepted: 'Logged',
  duplicate: 'Duplicate',
  invalid_event: 'Wrong event',
  cleared: 'Cleared',
});

export const SUFFIXES = new Map([
  ['Enter', '\n'],
  ['Tab', '\t'],
  [',', ','],
  [';', ';'],
  ['|', '|'],
]);

export function isIdentifier(value) {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value);
}

export function parseTicket(raw) {
  let value = raw.trim();
  if (value.startsWith('#') && value.endsWith('#')) value = value.slice(1, -1).trim();
  if (isIdentifier(value)) return { ticketId: value, eventId: null };
  if (value.length > MAX_SCAN_LENGTH || /[\s\\]/.test(value)) return null;

  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.origin !== 'https://agentbook.com' || url.username || url.password) return null;

  const eventId = /^\/app\/events\/([A-Za-z0-9_-]+)\/?$/.exec(url.pathname)?.[1];
  const tickets = url.searchParams.getAll('mark_present');
  if (!isIdentifier(eventId) || tickets.length !== 1 || !isIdentifier(tickets[0])) return null;
  return { ticketId: tickets[0], eventId };
}

export function splitScans(value, suffix) {
  // Enter remains available for phone keyboard actions and multiline paste.
  const text = value.replace(/\r\n?/g, '\n');
  const separator = SUFFIXES.get(suffix);
  const parts = (separator === '\n' || !separator ? text : text.replaceAll(separator, '\n')).split('\n');
  const remainder = parts.pop();
  return { scans: parts, remainder };
}

// Live writes require the full approved QR, not a bare ID/default-event guess.
export function approvedAttendanceQr(value,eventId,ticketId) {
  if(typeof value!=='string'||value.length>MAX_SCAN_LENGTH||/[\s\\]/.test(value))return false;
  try {
    const url=new URL(value);
    return url.origin==='https://agentbook.com'&&!url.username&&!url.password&&!url.hash&&
      url.pathname===`/app/events/${eventId}`&&[...url.searchParams.keys()].length===1&&
      url.searchParams.get('mark_present')===ticketId&&/^[0-9]{1,24}$/.test(ticketId);
  } catch {return false;}
}
