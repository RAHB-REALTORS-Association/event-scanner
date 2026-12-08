import json
from urllib.parse import urlsplit,parse_qs
from unittest.mock import AsyncMock
import pytest
from agentbook.batch import BatchBrowser
from agentbook import worker as w

@pytest.mark.asyncio
@pytest.mark.parametrize('search_supported',[True,False,'broken'])
async def test_serial_batch_search_or_qr_fallback_submits_once_and_independently_confirms(tmp_path,monkeypatch,search_supported):
    state=tmp_path/'state.json';state.write_text('{"cookies":[],"origins":[]}')
    monkeypatch.setenv('AGENTBOOK_STORAGE_STATE',str(state));monkeypatch.setenv('AGENTBOOK_MODE','live');monkeypatch.setenv('AGENTBOOK_CONFIRM_WRITES','yes');monkeypatch.setenv('AGENTBOOK_ALLOWED_EVENTS','E')
    monkeypatch.setattr(w,'_ensure_cornerstone_instance',AsyncMock())
    saved=set();writes=[];main_event_visits=[]
    if search_supported=='broken':
        original_search=w._search_ticket_status
        async def fast_search(page,ticket,**kwargs):return await original_search(page,ticket,timeout_ms=100)
        monkeypatch.setattr(w,'_search_ticket_status',fast_search)
    async with BatchBrowser('E','live') as lease:
        async def serve(route):
            url=urlsplit(route.request.url)
            if route.request.method=='POST':
                ticket=json.loads(route.request.post_data)['ticket'];writes.append(ticket);saved.add(ticket)
                return await route.fulfill(content_type='application/json',body='{}')
            if url.path=='/app':return await route.fulfill(content_type='text/html',body='<p>Dashboard fixture</p>')
            if route.request.frame.page==lease.page:main_event_visits.append(route.request.url)
            rows=''
            for ticket in ['001','002']:
                marker='<span class="ab-icons avatar-icon">check</span>' if ticket in saved else f'<button type="button" onclick="openTicket(\'{ticket}\')">Mark as Present</button>'
                rows+=f'<div role="row" class="record" data-ticket="{ticket}"><div role="cell" data-column-id="2">{ticket}</div><div role="cell" data-column-id="10">{marker}</div></div>'
            search='<input placeholder="Search by name or ticket number" oninput="document.querySelectorAll(\'.record\').forEach(row=>row.hidden=!row.dataset.ticket.includes(this.value))">' if search_supported else ''
            if search_supported=='broken':search="<input placeholder='Search by name or ticket number' oninput=\"document.querySelectorAll('.record').forEach(row=>row.hidden=true)\">"
            qr=parse_qs(url.query).get('mark_present',[''])[0]
            html='''<button type="button">Attendees</button>'''+search+'''<div role="table"><div role="row"><div role="columnheader" data-column-id="2">Ticket Number</div><div role="columnheader" data-column-id="10">Present</div></div>'''+rows+'''</div>
            <div id="modal-portal" hidden><div class="modal-content"><span id="identity"></span><form id="mark-as-present-form"><button type="submit" form="mark-as-present-form">Mark as Present</button></form></div></div>
            <script>let target;function openTicket(ticket){target=ticket;document.querySelector('#identity').textContent='Ticket Number '+ticket;document.querySelector('#modal-portal').hidden=false;}
            document.querySelector('form').onsubmit=async event=>{event.preventDefault();await fetch('/save',{method:'POST',body:JSON.stringify({ticket:target})});document.querySelector('#modal-portal').hidden=true;};
            '''+(f"openTicket('{qr}');" if qr else '')+'</script>'
            await route.fulfill(content_type='text/html',body=html)
        await lease.context.route('**/*',serve)
        count=2 if search_supported is True else 1
        for ticket in ['001','002'][:count]:
            status,message=await lease.run(ticket)
            assert status=='success',message
            timings=json.loads(message.split('Timing ')[1])
            assert timings['modal_path']==('search' if search_supported is True else 'automatic')
        assert writes==['001','002'][:count]
        if search_supported is True:assert main_event_visits==['https://agentbook.com/app/events/E']
        assert saved==set(writes)

@pytest.mark.asyncio
@pytest.mark.parametrize('error',[w.SessionExpired(),w.CheckinError('ambiguous'),TimeoutError()])
async def test_search_expiry_ambiguity_or_blocked_action_never_falls_back(tmp_path,monkeypatch,error):
    from types import SimpleNamespace
    state=tmp_path/'state';state.write_text('{}');monkeypatch.setenv('AGENTBOOK_STORAGE_STATE',str(state))
    page=SimpleNamespace(set_default_timeout=lambda n:None,on=lambda *a:None)
    lease=SimpleNamespace(context=object(),page=page,previous_ticket=None)
    monkeypatch.setattr(w,'_prepare_search_page',AsyncMock())
    monkeypatch.setattr(w,'_ensure_agentbook_session',AsyncMock())
    monkeypatch.setattr(w,'_open_search_ticket_modal',AsyncMock(side_effect=error))
    qr=AsyncMock();monkeypatch.setattr(w,'_open_ticket_modal',qr)
    status,_=await w.check_in('https://agentbook.com/app/events/E?mark_present=001','inspect',lease=lease,search_first=True)
    assert status in ('session_expired','review')
    qr.assert_not_awaited()
