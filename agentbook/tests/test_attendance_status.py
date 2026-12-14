import pytest
import pytest_asyncio
from playwright.async_api import async_playwright
from agentbook import worker as w

@pytest_asyncio.fixture
async def page():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        context=await browser.new_context()
        yield await context.new_page()
        await browser.close()

async def roster(page, ticket='123', present=True, column='9'):
    status = '<span class="ab-icons avatar-icon">check</span><span>Private operator</span>' if present else '<button>Mark as Present</button>'
    await page.set_content(f'''<div role="table"><div role="row"><div role="columnheader" data-column-id="2">Ticket Number ▲</div><div role="columnheader" data-column-id="9">Present</div></div><div role="row"><div role="cell" data-column-id="2">{ticket}</div><div role="cell" data-column-id="{column}">{status}</div><div role="cell" data-column-id="12"><button>qr_code</button></div></div></div>''')

@pytest.mark.asyncio
@pytest.mark.parametrize('present,status',[(True,'present'),(False,'not_present')])
async def test_observed_attendance_signals(page,present,status):
    await roster(page,present=present)
    assert await w._read_ticket_status(page,'123',timeout_ms=200) == status

@pytest.mark.asyncio
async def test_dollar_icon_does_not_break_exact_ticket_match(page):
    await roster(page,ticket='123 <span>$</span>')
    assert await w._read_ticket_status(page,'123',timeout_ms=200) == 'present'

@pytest.mark.asyncio
async def test_ticket_prefix_is_not_a_match(page):
    await roster(page,ticket='1234')
    with pytest.raises(w.CheckinError):
        await w._read_ticket_status(page,'123',timeout_ms=200)

@pytest.mark.asyncio
async def test_duplicate_ticket_stops(page):
    await roster(page)
    await page.locator('[role=table]').evaluate("e=>e.append(e.lastElementChild.cloneNode(true))")
    with pytest.raises(w.CheckinError):
        await w._read_ticket_status(page,'123',timeout_ms=200)

@pytest.mark.asyncio
async def test_qr_control_or_missing_button_is_not_proof_of_presence(page):
    await roster(page,column='12')
    with pytest.raises(w.CheckinError):
        await w._read_ticket_status(page,'123',timeout_ms=200)

@pytest.mark.asyncio
async def test_missing_or_conflicting_marker_stops(page):
    await roster(page)
    await page.locator('[data-column-id="9"][role=cell]').evaluate("e=>e.insertAdjacentHTML('beforeend','<button>Mark as Present</button>')")
    with pytest.raises(w.CheckinError):
        await w._read_ticket_status(page,'123',timeout_ms=200)

@pytest.mark.asyncio
async def test_roster_reselects_tab_after_transient_unavailable_read(page,monkeypatch):
    from unittest.mock import AsyncMock
    await page.set_content('<button onclick="window.tabClicks++">Attendees</button><script>window.tabClicks=0</script>')
    monkeypatch.setattr(w,'_ensure_agentbook_session',AsyncMock())
    monkeypatch.setattr(w,'_read_ticket_status',AsyncMock(side_effect=[w.AttendanceUnavailable('unavailable'),'present']))
    assert await w._read_roster_status(page,'123') == 'present'
    assert await page.evaluate('window.tabClicks') == 2

@pytest.mark.asyncio
async def test_readback_uses_new_query_free_page_and_closes_it(monkeypatch):
    from types import SimpleNamespace
    from unittest.mock import AsyncMock, Mock
    p=SimpleNamespace(set_default_timeout=Mock(),goto=AsyncMock(),close=AsyncMock())
    context=SimpleNamespace(new_page=AsyncMock(return_value=p))
    monkeypatch.setattr(w,'_ensure_cornerstone_instance',AsyncMock())
    monkeypatch.setattr(w,'_ensure_agentbook_session',AsyncMock())
    monkeypatch.setattr(w,'_read_roster_status',AsyncMock(return_value='present'))
    timings={}
    assert await w._verify_persisted_attendance(context,'E','123',timings) == 'present'
    urls=[call.args[0] for call in p.goto.await_args_list]
    assert urls == ['https://agentbook.com/app','https://agentbook.com/app/events/E']
    p.close.assert_awaited_once()
    assert 'verification_ms' in timings

@pytest.mark.asyncio
async def test_readback_closes_page_after_error(monkeypatch):
    from types import SimpleNamespace
    from unittest.mock import AsyncMock, Mock
    p=SimpleNamespace(set_default_timeout=Mock(),goto=AsyncMock(),close=AsyncMock())
    c=SimpleNamespace(new_page=AsyncMock(return_value=p))
    monkeypatch.setattr(w,'_ensure_cornerstone_instance',AsyncMock(side_effect=w.SessionExpired()))
    with pytest.raises(w.SessionExpired):
        await w._verify_persisted_attendance(c,'E','123',{})
    p.close.assert_awaited_once()

@pytest.mark.asyncio
async def test_changed_header_refuses_positional_status_guess(page):
    await roster(page)
    await page.locator('[role=columnheader][data-column-id="9"]').evaluate("e=>e.textContent='QR Code'")
    with pytest.raises(w.AttendanceUnavailable):
        await w._read_ticket_status(page,'123',timeout_ms=200)

@pytest.mark.asyncio
async def test_real_navigation_timeout_after_save_is_read_back_without_retry(page):
    import asyncio
    import json
    writes=[]
    errors=[]
    async def serve(route):
        if route.request.method == 'POST':
            writes.append('saved')
            await asyncio.sleep(1)
            await route.fulfill(status=200,body='saved')
        elif route.request.url.endswith('/status'):
            await route.fulfill(status=200,content_type='text/plain',body=json.dumps({'present':bool(writes)}))
        else:
            await route.fulfill(status=200,content_type='text/html',body='<form method="post" action="/save"><button type="submit">Mark as Present</button></form>')
    await page.context.route('http://attendance.test/**',serve)
    await page.goto('http://attendance.test/')
    button=page.get_by_role('button',name='Mark as Present',exact=True)
    class ShortDeadline:
        async def click(self,**kwargs):
            await button.click(timeout=300)
    async def verify():
        read=None
        try:
            read=await page.context.new_page()
            await read.goto('http://attendance.test/status')
            result=json.loads(await read.locator('body').inner_text())
            return 'present' if result['present'] else 'not_present'
        except Exception as exc:
            errors.append(repr(exc))
            raise
        finally:
            if read is not None:
                await read.close()
    timings={}
    status,message=await w._submit_once(ShortDeadline(),timings,verify=verify)
    assert errors == []
    assert writes == ['saved']
    assert timings['submit_click_outcome'] == 'timeout'
    assert status == 'success'
    await asyncio.sleep(1)  # Let the intercepted delayed navigation complete before fixture cleanup.

@pytest.mark.asyncio
@pytest.mark.parametrize('present,expected', [(True,'present'),(False,'not_present')])
async def test_present_header_moves_after_observed_custom_ticket_question(page,present,expected):
    await roster(page,present=present,column='10')
    await page.locator('[role=columnheader][data-column-id="9"]').evaluate('''header=>{
        header.dataset.columnId='10';
        const question=document.createElement('div');question.setAttribute('role','columnheader');
        question.dataset.columnId='9';question.textContent='Is This An Adult Or Child Ticket?';header.before(question);
    }''')
    await page.locator('[role=cell][data-column-id="2"]').evaluate('''cell=>{
        const decoy=document.createElement('div');decoy.setAttribute('role','cell');decoy.dataset.columnId='9';
        decoy.innerHTML='<span class="ab-icons avatar-icon">check</span><button>Mark as Present</button>';cell.after(decoy);
    }''')
    assert await w._read_ticket_status(page,'123',timeout_ms=200)==expected

@pytest.mark.asyncio
async def test_duplicate_present_headers_cannot_authorize_read_or_action(page):
    await roster(page)
    await page.locator('[role=columnheader][data-column-id="9"]').evaluate('''header=>{
        const extra=header.cloneNode(true);extra.dataset.columnId='10';header.after(extra);
    }''')
    with pytest.raises(w.CheckinError):await w._read_ticket_status(page,'123',timeout_ms=200)

@pytest.mark.asyncio
async def test_fallback_uses_verified_present_header_and_never_custom_question_button(page,monkeypatch):
    monkeypatch.setenv('AGENTBOOK_AUTO_MODAL_WAIT_MS','250')
    await page.set_content('''<button>Attendees</button>
    <div role="table"><div role="row">
    <div role="columnheader" data-column-id="2">Ticket Number</div>
    <div role="columnheader" data-column-id="9">Is This An Adult Or Child Ticket?</div>
    <div role="columnheader" data-column-id="10">Present</div></div>
    <div role="row"><div role="cell" data-column-id="2">123</div>
    <div role="cell" data-column-id="9"><button onclick="window.wrong++">Mark as Present</button></div>
    <div role="cell" data-column-id="10"><button onclick="window.correct++;document.querySelector('#modal-portal').hidden=false">Mark as Present</button></div></div></div>
    <div id="modal-portal" hidden><div class="modal-content">Ticket Number 123<button type="submit" form="mark-as-present-form">Mark as Present</button></div></div>
    <script>window.correct=0;window.wrong=0</script>''')
    await w._open_ticket_modal(page,'123',{})
    assert await page.evaluate('window.correct')==1
    assert await page.evaluate('window.wrong')==0
