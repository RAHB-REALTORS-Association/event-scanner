import assert from 'node:assert/strict';
import test from 'node:test';
import { createKioskFeedbackTimer } from '../public/attendance-ui.js';

test('unchanged four-second attendance polls do not defer seven-second kiosk reset',()=>{
 let now=0;let handle=0;const pending=new Map();const resets=[];
 const timer=createKioskFeedbackTimer(id=>resets.push(id),{
  setTimer(fn,delay){const key=++handle;pending.set(key,{fn,due:now+delay});return key;},
  clearTimer(key){pending.delete(key);},
 });
 const advance=ms=>{now+=ms;for(const [key,event] of pending)if(event.due<=now){pending.delete(key);event.fn();}};
 const result={scanId:'synthetic',state:'queued',headline:'Ticket received',message:'Attendance not verified'};
 timer.update(result);advance(4000);timer.update({...result});advance(3000);
 assert.deepEqual(resets,['synthetic']);
});
test('new scan or changed result restarts the kiosk timer, ready cancels it',()=>{
 let scheduled=0;let cleared=0;
 const timer=createKioskFeedbackTimer(()=>{},{setTimer(){return ++scheduled;},clearTimer(){cleared++;}});
 timer.update({scanId:'one',state:'queued'});timer.update({scanId:'two',state:'queued'});
 timer.update({scanId:'two',state:'saved'});timer.update({state:'ready'});
 assert.equal(scheduled,3);assert.equal(cleared,4);
});
