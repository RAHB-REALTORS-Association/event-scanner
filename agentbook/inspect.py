"""One bounded stdin request; mode is chosen only by trusted server configuration. Never emits QR URLs, auth state or PII."""
import asyncio
import json
import os
import re
import sys
from .worker import check_in

async def main():
    try:
        raw=sys.stdin.buffer.read(4097)
        if len(raw)>4096:
            raise ValueError()
        item=json.loads(raw)
        event,ticket=item['eventId'],item['ticketId']
        if not isinstance(event,str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}',event):
            raise ValueError()
        if not isinstance(ticket,str) or not re.fullmatch(r'[0-9]{1,24}',ticket):
            raise ValueError()
        # Client-supplied mode is ignored. Only the trusted server environment selects live.
        mode=os.getenv('AGENTBOOK_MODE','inspect')
        if mode not in ('inspect','live') or (mode=='live' and os.getenv('AGENTBOOK_CONFIRM_WRITES')!='yes'):
            raise ValueError()
        status,message=await check_in(f'https://agentbook.com/app/events/{event}?mark_present={ticket}',mode)
        match=re.search(r'Timing (\{.*\})$',message)
        timings=json.loads(match.group(1)) if match else {}
        print(json.dumps({'status':status,'message':message,'timings':timings,'persistedVerified':status in ('success','already_present'),'submissionAttempted':message.startswith('AFTER SUBMIT ATTEMPT') or status=='success'}),flush=True)
    except Exception:
        print(json.dumps({'status':'review','message':'AgentBook inspection unavailable; manual review required','timings':{}}),flush=True)

if __name__=='__main__':
    asyncio.run(main())
