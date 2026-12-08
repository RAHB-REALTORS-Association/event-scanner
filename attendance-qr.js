import {MAX_SCAN_LENGTH} from './public/ticket.js';

export function approvedAttendanceQr(value,eventId,ticketId) {
  if(typeof value!=='string'||value.length>MAX_SCAN_LENGTH||/[\s\\]/.test(value))return false;
  try {
    const url=new URL(value);
    return url.origin==='https://agentbook.com'&&!url.username&&!url.password&&!url.hash&&
      url.pathname===`/app/events/${eventId}`&&[...url.searchParams.keys()].length===1&&
      url.searchParams.get('mark_present')===ticketId&&/^[0-9]{1,24}$/.test(ticketId);
  } catch {return false;}
}
