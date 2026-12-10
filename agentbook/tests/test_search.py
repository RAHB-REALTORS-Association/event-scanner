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

async def roster(page,present=False,duplicate=False):
    status='<span class="ab-icons avatar-icon">check</span>' if present else '<button onclick="window.opens++;document.querySelector(\'#modal-portal\').hidden=false">Mark as Present</button>'
    row=f'<div role="row" class="record"><div role="cell" data-column-id="2">001</div><div role="cell" data-column-id="10">{status}</div></div>'
    await page.set_content('''<button onclick="window.tabClicks++">Attendees</button>
    <input placeholder="Search by name or ticket number" oninput="window.searches.push(this.value)">
    <div role="table" style="width:150px;overflow:auto"><div style="width:1600px">
    <div role="row"><div role="columnheader" data-column-id="2">Ticket Number</div><div role="columnheader" data-column-id="9">Custom question</div><div role="columnheader" data-column-id="10">Present</div></div>'''+row+(row if duplicate else '')+'''</div></div>
    <div id="modal-portal" hidden><div class="modal-content">Ticket Number 001<button type="submit" form="mark-as-present-form">Mark as Present</button></div></div>
    <script>window.tabClicks=0;window.opens=0;window.searches=[]</script>''')

@pytest.mark.asyncio
async def test_search_exact_ticket_before_opening_modal_and_scrolls_action(page):
    await roster(page)
    modal=await w._open_search_ticket_modal(page,'001',{})
    assert modal is not None
    assert await page.locator('input').input_value()=='001'
    assert await page.evaluate('window.opens')==1

@pytest.mark.asyncio
async def test_search_present_never_clicks_row_action(page):
    await roster(page,present=True)
    with pytest.raises(w.AlreadyPresent):await w._open_search_ticket_modal(page,'001',{})
    assert await page.evaluate('window.opens')==0

@pytest.mark.asyncio
async def test_prefix_match_does_not_open_modal(page):
    await roster(page)
    await page.locator('[role=cell][data-column-id="2"]').evaluate("e=>e.textContent='0012'")
    with pytest.raises(w.SearchUnavailable):await w._search_ticket_status(page,'001',timeout_ms=100)
    assert await page.evaluate('window.opens')==0

@pytest.mark.asyncio
async def test_duplicate_ticket_stops_without_qr_fallback(page):
    await roster(page,duplicate=True)
    with pytest.raises(w.CheckinError) as error:await w._search_ticket_status(page,'001',timeout_ms=100)
    assert not isinstance(error.value,w.SearchUnavailable)
    assert await page.evaluate('window.opens')==0

@pytest.mark.asyncio
async def test_hydration_reset_search_is_refilled_once(page):
    await roster(page)
    await page.locator('input').evaluate('''input=>{
      input.oninput=()=>{window.searches.push(input.value);if(window.searches.length===1){input.value='';document.querySelector('.record').hidden=true;}};
      document.querySelector('button').onclick=()=>{window.tabClicks++;if(window.tabClicks===2)document.querySelector('.record').hidden=false;};
    }''')
    result=await w._search_ticket_status(page,'001',timeout_ms=300)
    assert result['status']=='not_present'
    assert result['present_column']=='10'
    assert await page.evaluate("window.searches.filter(value=>value==='001').length")==2

@pytest.mark.asyncio
async def test_expiry_never_turns_into_search_fallback(page,monkeypatch):
    await roster(page)
    monkeypatch.setattr(w,'_ensure_agentbook_session',AsyncMock(side_effect=w.SessionExpired()))
    with pytest.raises(w.SessionExpired):await w._search_ticket_status(page,'001',timeout_ms=100)
    assert await page.evaluate('window.opens')==0

@pytest.mark.asyncio
async def test_unrelated_modal_is_not_cleared_when_reusing_event_page(page):
    await roster(page)
    await page.locator('#modal-portal').evaluate('e=>e.hidden=false')
    await page.locator('body').evaluate('e=>e.insertAdjacentHTML("beforeend",\'<div class="modal-content">Unrelated modal</div>\')')
    with pytest.raises(w.CheckinError,match='Unexpected modal'):
        await w._prepare_search_page(page,'E',previous_ticket='001')
    assert await page.locator('.modal-content:visible').count()==2

@pytest.mark.asyncio
async def test_waits_for_unfiltered_roster_before_searching_retained_query(page):
    await roster(page)
    await page.locator('input').evaluate('''input=>{
        let query='',loaded=false;
        const row=document.querySelector('.record');row.hidden=true;
        input.oninput=()=>{
            if(input.value===query)return;
            query=input.value;window.searches.push(query);
            row.hidden=!loaded || (query!==''&&query!=='001');
        };
        setTimeout(()=>{loaded=true;if(query==='')row.hidden=false;},150);
    }''')
    result=await w._search_ticket_status(page,'001',timeout_ms=300)
    assert result['status']=='not_present'


@pytest.mark.asyncio
async def test_search_recovers_once_when_hydration_removes_control_during_clear(page):
    await roster(page)
    await page.evaluate('''() => {
        const input=document.querySelector('input'),table=document.querySelector('[role=table]');
        input.disabled=true;
        document.querySelector('button').onclick=()=>{
            window.tabClicks++;
            if(window.tabClicks===1)setTimeout(()=>{input.remove();table.hidden=true;},50);
            else {input.disabled=false;table.before(input);table.hidden=false;}
        };
    }''')
    reading=await w._search_ticket_status(page,'001',timeout_ms=100)
    assert reading['status']=='not_present'
    assert await page.evaluate('window.tabClicks')==2
    assert await page.evaluate('window.opens')==0


@pytest.mark.asyncio
async def test_visible_blocked_search_control_is_not_retried(page):
    from playwright.async_api import TimeoutError as PlaywrightTimeoutError
    await roster(page)
    await page.locator('input').evaluate('input=>input.disabled=true')
    with pytest.raises(PlaywrightTimeoutError):
        await w._search_ticket_status(page,'001',timeout_ms=100)
    assert await page.evaluate('window.tabClicks')==1
    assert await page.evaluate('window.opens')==0


@pytest.mark.asyncio
@pytest.mark.parametrize('interruption',['modal','expired'])
async def test_control_disappearance_does_not_recover_over_modal_or_expiry(page,monkeypatch,interruption):
    await roster(page)
    async def session(p):
        if interruption=='expired' and await p.evaluate('Boolean(window.hydrated)'):
            raise w.SessionExpired('AgentBook session expired — login required')
    monkeypatch.setattr(w,'_ensure_agentbook_session',session)
    await page.evaluate('''interruption=>{
        const input=document.querySelector('input');input.disabled=true;
        document.querySelector('button').onclick=()=>{
            window.tabClicks++;
            setTimeout(()=>{
                input.remove();window.hydrated=true;
                if(interruption==='modal')document.querySelector('#modal-portal').hidden=false;
            },50);
        };
    }''',interruption)
    with pytest.raises(w.SessionExpired if interruption=='expired' else w.CheckinError):
        await w._search_ticket_status(page,'001',timeout_ms=100)
    assert await page.evaluate('window.tabClicks')==1
    assert await page.evaluate('window.opens')==0
