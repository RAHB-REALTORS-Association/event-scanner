import pytest
import pytest_asyncio
from unittest.mock import AsyncMock
from playwright.async_api import async_playwright
from agentbook import worker as w

@pytest_asyncio.fixture
async def page(monkeypatch):
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        page=await browser.new_page()
        monkeypatch.setattr(w,'_ensure_agentbook_session',AsyncMock())
        yield page
        await browser.close()

async def fixture(page):
    await page.set_content('''<div role="table"><div role="row"><div role="cell" data-column-id="2">001</div><div role="cell" data-column-id="10"><button onclick="window.opens++;document.querySelector('#modal-portal').hidden=false">Mark as Present</button></div></div></div>
    <div id="modal-portal" hidden><div class="modal-content">Ticket Number <span id="ticket">001</span><button type="submit" form="mark-as-present-form">Mark as Present</button></div></div>
    <script>window.opens=0;window.submits=0;document.querySelector('[type=submit]').onclick=()=>window.submits++;</script>''')

@pytest.mark.asyncio
async def test_row_modal_disappearance_never_returns_none_or_clicks_again(page,monkeypatch):
    await fixture(page)
    monkeypatch.setattr(w,'_modal_for_ticket',AsyncMock(return_value=None))
    with pytest.raises(w.CheckinError):
        await w._open_exact_roster_modal(page,'001',{'present_column':'10'})
    assert await page.evaluate('window.opens')==1
    assert await page.evaluate('window.submits')==0

@pytest.mark.asyncio
async def test_qr_modal_disappearance_never_returns_none_or_uses_row_fallback(page,monkeypatch):
    await fixture(page);await page.locator('#modal-portal').evaluate('e=>e.hidden=false')
    monkeypatch.setattr(w,'_modal_for_ticket',AsyncMock(return_value=None))
    with pytest.raises(w.CheckinError):await w._open_ticket_modal(page,'001',{})
    assert await page.evaluate('window.opens')==0
    assert await page.evaluate('window.submits')==0

@pytest.mark.asyncio
@pytest.mark.parametrize('replacement',['other_ticket','missing'])
async def test_inspect_revalidates_exact_modal_after_independent_read(page,monkeypatch,tmp_path,replacement):
    from types import SimpleNamespace
    await fixture(page);await page.locator('#modal-portal').evaluate('e=>e.hidden=false')
    state=tmp_path/'state';state.write_text('{}');monkeypatch.setenv('AGENTBOOK_STORAGE_STATE',str(state))
    await page.goto('about:blank')
    await fixture(page);await page.locator('#modal-portal').evaluate('e=>e.hidden=false')
    modal=await w._modal_for_ticket(page,'001')
    monkeypatch.setattr(w,'_prepare_search_page',AsyncMock())
    async def open_modal(p,t,timings):timings['modal_path']='search';return modal
    monkeypatch.setattr(w,'_open_search_ticket_modal',open_modal)
    async def verify(*args,**kwargs):
        if replacement=='other_ticket':await page.locator('#ticket').evaluate("e=>e.textContent='002'")
        else:await page.locator('#modal-portal').evaluate('e=>e.hidden=true')
        return 'not_present'
    monkeypatch.setattr(w,'_verify_persisted_attendance',verify)
    status,message=await w.check_in('https://agentbook.com/app/events/E?mark_present=001','inspect',lease=SimpleNamespace(page=page,context=object(),previous_ticket=None),search_first=True)
    assert status=='review',message
    assert 'AttributeError' not in message
    assert await page.evaluate('window.submits')==0


async def search_fixture(page):
    await page.set_content('''<button id="attendees" onclick="window.tabs++">Attendees</button>
    <input placeholder="Search by name or ticket number">
    <div id="roster" role="table"><div role="row"><div role="columnheader" data-column-id="2">Ticket Number</div><div role="columnheader" data-column-id="10">Present</div></div>
    <div role="row" id="record"><div role="cell" data-column-id="2">001</div><div role="cell" data-column-id="10"><button onclick="window.opens++;document.querySelector('#modal-portal').hidden=false">Mark as Present</button></div></div></div>
    <div id="modal-portal" hidden><div class="modal-content">Ticket Number 001<button type="submit" form="mark-as-present-form" onclick="window.submits++">Mark as Present</button></div></div>
    <script>window.tabs=0;window.opens=0;window.submits=0;</script>''')

@pytest.mark.asyncio
async def test_detached_scroll_recovers_search_once_before_any_row_click(page,monkeypatch):
    from playwright.async_api import Locator,Error
    await search_fixture(page)
    original=Locator.scroll_into_view_if_needed;scrolls=[]
    async def scroll(locator,**kwargs):
        scrolls.append(1)
        if len(scrolls)==1:
            await page.evaluate('''()=>{
                const input=document.querySelector('input'),roster=document.querySelector('#roster');input.remove();roster.remove();
                document.querySelector('#attendees').onclick=()=>{
                    window.tabs++;document.body.append(input,roster);
                    roster.querySelectorAll('[data-column-id="10"]').forEach(e=>e.setAttribute('data-column-id','11'));
                };
            }''')
            raise Error('Element is not attached to the DOM')
        return await original(locator,**kwargs)
    monkeypatch.setattr(Locator,'scroll_into_view_if_needed',scroll)
    modal=await w._open_search_ticket_modal(page,'001',{})
    assert modal is not None
    assert len(scrolls)==2
    assert await page.evaluate('window.tabs')==2
    assert await page.evaluate('window.opens')==1
    assert await page.evaluate('window.submits')==0

@pytest.mark.asyncio
@pytest.mark.parametrize('failure',['detached_again','other_scroll','row_click'])
async def test_row_preparation_recovery_never_repeats_click_or_other_errors(page,monkeypatch,failure):
    from playwright.async_api import Locator,Error
    await search_fixture(page)
    scrolls=[];clicks=[]
    original_click=Locator.click
    async def scroll(locator,**kwargs):
        scrolls.append(1)
        if failure!='row_click':raise Error('Element is not attached to the DOM' if failure=='detached_again' else 'Unrelated private browser failure')
    async def click(locator,**kwargs):
        if 'Mark as Present' in str(locator):
            clicks.append(1);raise Error('Element is not attached to the DOM')
        return await original_click(locator,**kwargs)
    monkeypatch.setattr(Locator,'scroll_into_view_if_needed',scroll)
    monkeypatch.setattr(Locator,'click',click)
    with pytest.raises(Exception):await w._open_search_ticket_modal(page,'001',{})
    assert len(scrolls)==(2 if failure=='detached_again' else 1)
    assert len(clicks)==(1 if failure=='row_click' else 0)
    assert await page.evaluate('window.submits')==0


@pytest.mark.asyncio
@pytest.mark.parametrize('change',['present','duplicate','expired','modal','event_changed'])
async def test_detached_scroll_recovery_rechecks_status_scope_session_and_modal(page,monkeypatch,change):
    from playwright.async_api import Locator,Error
    await search_fixture(page)
    async def scroll(locator,**kwargs):
        await page.evaluate('''change=>{
            window.detached=true;
            if(change==='present')document.querySelector('#record [data-column-id="10"]').innerHTML='<span class="ab-icons avatar-icon">check</span>';
            if(change==='duplicate')document.querySelector('#record').after(document.querySelector('#record').cloneNode(true));
            if(change==='modal')document.querySelector('#modal-portal').hidden=false;
            if(change==='event_changed')location.hash='changed';
        }''',change)
        raise Error('Element is not attached to the DOM')
    monkeypatch.setattr(Locator,'scroll_into_view_if_needed',scroll)
    async def session(p):
        if change=='expired' and await p.evaluate('Boolean(window.detached)'):raise w.SessionExpired()
    monkeypatch.setattr(w,'_ensure_agentbook_session',session)
    with pytest.raises(w.AlreadyPresent if change=='present' else w.CheckinError):
        await w._open_search_ticket_modal(page,'001',{})
    assert await page.evaluate('window.opens')==0
    assert await page.evaluate('window.submits')==0
