"""Bounded serial NDJSON adapter; one immutable event/mode and one browser lease."""
import asyncio
import json
import os
import re
import sys
import time
from pathlib import Path
from playwright.async_api import async_playwright
from .worker import check_in


def validate_request(raw):
    if len(raw)>4096:raise ValueError('Request too large')
    item=json.loads(raw)
    mode=os.getenv('AGENTBOOK_MODE','inspect')
    if mode not in ('inspect','live') or (mode=='live' and os.getenv('AGENTBOOK_CONFIRM_WRITES')!='yes'):
        raise ValueError('Mode not authorized')
    if not isinstance(item,dict):raise ValueError('Invalid request')
    identity,event,ticket=item.get('id'),item.get('eventId'),item.get('ticketId')
    if not isinstance(identity,str) or not re.fullmatch('[a-f0-9]{32}',identity):raise ValueError('Invalid correlation')
    if not isinstance(event,str) or not re.fullmatch('[A-Za-z0-9_-]{1,128}',event):raise ValueError('Invalid event')
    if event!=os.getenv('AGENTBOOK_BATCH_EVENT') or event not in {v.strip() for v in os.getenv('AGENTBOOK_ALLOWED_EVENTS','').split(',')}:
        raise ValueError('Event not authorized')
    if not isinstance(ticket,str) or not re.fullmatch('[0-9]{1,24}',ticket):raise ValueError('Invalid ticket')
    return {'id':identity,'eventId':event,'ticketId':ticket,'mode':mode}


class BatchBrowser:
    def __init__(self,event,mode):
        self.event=event;self.mode=mode;self.previous_ticket=None;self.seen=set()
    async def __aenter__(self):
        began=time.perf_counter()
        path=Path(os.environ['AGENTBOOK_STORAGE_STATE'])
        if not path.is_file():raise ValueError('Missing private state')
        self.manager=async_playwright();self.p=await self.manager.__aenter__()
        self.browser=None
        try:
            self.browser=await self.p.chromium.launch(headless=os.getenv('AGENTBOOK_HEADLESS','true').lower()=='true')
            self.context=await self.browser.new_context(storage_state=str(path))
            self.page=await self.context.new_page()
            self.startup_ms=round((time.perf_counter()-began)*1000)
            return self
        except BaseException:
            await self.__aexit__(None,None,None)
            raise
    async def __aexit__(self,*args):
        try:
            if self.browser is not None:await self.browser.close()
        finally:await self.manager.__aexit__(*args)
    async def run(self,ticket):
        if ticket in self.seen:raise ValueError('Ticket already attempted in this session')
        self.seen.add(ticket)
        self.ticket_browser_start_ms=self.startup_ms if len(self.seen)==1 else 0
        result=await check_in(f'https://agentbook.com/app/events/{self.event}?mark_present={ticket}',self.mode,lease=self,search_first=True)
        self.previous_ticket=ticket
        return result


def response(item,status,message):
    match=re.search(r'Timing (\{.*\})$',message)
    timings=json.loads(match.group(1)) if match else {}
    result={'id':item['id'],'status':status,'timings':timings,
        'persistedVerified':status in ('success','already_present'),
        'submissionAttempted':message.startswith('AFTER SUBMIT ATTEMPT') or status=='success'}
    stages={'browser_start','search_prepare','ticket_search','qr_open','verify_before','modal_validation','submit_trial','submit_confirmation'}
    kinds={'timeout','guard','session_expired','error','blocked','uncertain'}
    stage,kind=timings.get('failure_stage'),timings.get('failure_kind')
    if isinstance(stage,str) and isinstance(kind,str) and stage in stages and kind in kinds:
        result['diagnostic']={'stage':stage,'kind':kind}
    return result


async def main():
    lease=None
    try:
        while True:
            raw=await asyncio.to_thread(sys.stdin.buffer.readline,4097)
            if not raw:break
            item=None
            try:
                item=validate_request(raw)
                if lease is None:lease=await BatchBrowser(item['eventId'],item['mode']).__aenter__()
                if item['eventId']!=lease.event or item['mode']!=lease.mode:raise ValueError('Scope changed')
                status,message=await lease.run(item['ticketId'])
                result=response(item,status,message)
            except Exception:
                # With valid input, unexpected errors may follow a write. Omitting
                # attempt proof makes the Node owner conservatively lock review.
                result={'id':item['id'] if item else None,'status':'review','timings':{}}
                status='review'
            print(json.dumps(result),flush=True)
            if status in ('review','session_expired','failed'):break
    finally:
        if lease is not None:await lease.__aexit__(None,None,None)


if __name__=='__main__':asyncio.run(main())
