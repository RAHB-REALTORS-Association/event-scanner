import { approvedAttendanceQr } from '../attendance-qr.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseTicket, splitScans } from '../public/ticket.js';

const qr = 'https://agentbook.com/app/events/TestEvent1?mark_present=000303';

test('parses AgentBook QR payloads and preserves leading zeroes in ticket IDs', () => {
  const expected = { eventId: 'TestEvent1', ticketId: '000303' };
  assert.deepEqual(parseTicket(qr), expected);
  assert.deepEqual(parseTicket(` # ${qr} # `), expected);
  assert.deepEqual(parseTicket('000303'), { eventId: null, ticketId: '000303' });
});

test('rejects lookalike URLs and ambiguous or missing ticket parameters', () => {
  for (const value of [
    qr.replace('agentbook.com', 'agentbook.com.example.org'),
    qr.replace('https', 'http'),
    qr.replace('/app/events/', '/somewhere/'),
    qr.replace('mark_present', 'id'),
    `${qr}&mark_present=000304`,
    qr.replace('000303', ''),
  ]) {
    assert.equal(parseTicket(value), null, value);
  }
});

test('frames individual and batched scans using CR/LF and the selected suffix', () => {
  assert.deepEqual(splitScans(`${qr}\r\n000304\r000305\n000`, 'Enter'), {
    scans: [qr, '000304', '000305'],
    remainder: '000',
  });
  for (const [suffix, character] of [['Tab', '\t'], [',', ','], [';', ';'], ['|', '|']]) {
    assert.deepEqual(splitScans(`${qr}${character}000304\n`, suffix), {
      scans: [qr, '000304'],
      remainder: '',
    });
  }
  assert.deepEqual(splitScans(`${qr},`, 'Enter'), { scans: [], remainder: `${qr},` });
});

test('live attendance requires one matching approved HTTPS event QR',()=>{
 const qr='https://agentbook.com/app/events/E?mark_present=001';
 assert.equal(approvedAttendanceQr(qr,'E','001'),true);
 for(const bad of ['001',qr+'&extra=x',qr+'#fragment',qr.replace('https:','http:'),qr.replace('agentbook.com','agentbook.com.invalid'),qr.replace('001','002')])assert.equal(approvedAttendanceQr(bad,'E','001'),false);
});
