"""One stdin request; inspect only. Never emits QR URLs, auth state or PII."""
import asyncio
import json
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
        # No mode comes from the client or environment. Live remains disabled.
        status,message=await check_in(f'https://agentbook.com/app/events/{event}?mark_present={ticket}','inspect')
        match=re.search(r'Timing (\{.*\})$',message)
        timings=json.loads(match.group(1)) if match else {}
        print(json.dumps({'status':status,'message':message,'timings':timings}),flush=True)
    except Exception:
        print(json.dumps({'status':'review','message':'AgentBook inspection unavailable; manual review required','timings':{}}),flush=True)

if __name__=='__main__':
    asyncio.run(main())
