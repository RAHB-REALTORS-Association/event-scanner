"""Browser fixture mirrors the account-switcher structure inspected on AgentBook."""
import pytest
import pytest_asyncio
from playwright.async_api import async_playwright
from agentbook.worker import CheckinError

CORNERSTONE = 'Cornerstone Association of REALTORS® (Cornerstone)'
MREB = 'Cornerstone Association of REALTORS® (Mississauga) (MREB)'


@pytest_asyncio.fixture
async def page():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        yield await browser.new_page()
        await browser.close()


async def fixture(page, current):
    await page.set_content('''<button onclick="document.querySelector('#transaction').hidden=false">user image AB</button>
    <button id="transaction" hidden onclick="document.querySelector('#nested-modal-portal').hidden=false">transaction</button>
    <div id="nested-modal-portal" hidden><div class="modal-content">
    <h6>Switch Account</h6><button onclick="document.querySelector('#nested-modal-portal').hidden=true">close</button>
    <div><div><label>Current Account</label></div><div id="current"></div></div>
    <input role="combobox" onclick="document.querySelector('[role=listbox]').hidden=false">
    <div role="listbox" hidden><span id="target" onclick="this.parentElement.hidden=true">Cornerstone Association of REALTORS® (Cornerstone)</span></div>
    <button onclick="window.switches++;document.querySelector('#current').textContent=document.querySelector('#target').textContent;document.querySelector('#nested-modal-portal').hidden=true">Switch</button>
    </div></div><script>window.switches=0</script>''')
    await page.locator('#current').evaluate('(el, value) => el.textContent=value', current)


@pytest.mark.asyncio
@pytest.mark.parametrize('current,expected', [(MREB, 1), (CORNERSTONE, 0)])
async def test_switch_and_reopen_current_account(page, monkeypatch, current, expected):
    from unittest.mock import AsyncMock
    from agentbook import worker
    await fixture(page, current)
    monkeypatch.setattr(worker, '_ensure_agentbook_session', AsyncMock())
    await worker._ensure_cornerstone_instance(page)
    assert await page.evaluate('window.switches') == expected
    assert not await page.locator('#nested-modal-portal').is_visible()


@pytest.mark.asyncio
async def test_cornerstone_elsewhere_cannot_prove_current_account(page, monkeypatch):
    from unittest.mock import AsyncMock
    from agentbook import worker
    await fixture(page, 'Unknown Association')
    await page.locator('body').evaluate('(el, value) => {const p=document.createElement("p");p.textContent=value;el.append(p)}', CORNERSTONE)
    monkeypatch.setattr(worker, '_ensure_agentbook_session', AsyncMock())
    with pytest.raises(CheckinError, match='unverified'):
        await worker._ensure_cornerstone_instance(page)
    assert await page.evaluate('window.switches') == 0

@pytest.mark.asyncio
async def test_waits_for_profile_control_after_navigation(page, monkeypatch):
    from unittest.mock import AsyncMock
    from agentbook import worker
    await fixture(page, CORNERSTONE)
    await page.evaluate('''() => {const b=document.querySelector('button'); b.remove(); setTimeout(()=>document.body.prepend(b),100)}''')
    monkeypatch.setattr(worker, '_ensure_agentbook_session', AsyncMock())
    await worker._ensure_cornerstone_instance(page)
