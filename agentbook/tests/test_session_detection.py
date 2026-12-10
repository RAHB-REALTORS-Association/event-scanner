import pytest
from agentbook.worker import CheckinError, _ensure_agentbook_session

class FakeLocator:
    def __init__(self, count): self._count = count
    async def count(self): return self._count

class FakePage:
    def __init__(self, url, passwords=0):
        self.url = url
        self.passwords = passwords
    def locator(self, selector): return FakeLocator(self.passwords)

@pytest.mark.asyncio
async def test_explicit_login_redirect_is_detected():
    with pytest.raises(CheckinError, match='session expired'):
        await _ensure_agentbook_session(FakePage('https://agentbook.com/login'))

@pytest.mark.asyncio
async def test_visible_login_input_is_detected():
    with pytest.raises(CheckinError, match='login required'):
        await _ensure_agentbook_session(FakePage('https://agentbook.com/app', 1))

@pytest.mark.asyncio
async def test_authenticated_event_page_passes_basic_session_check():
    await _ensure_agentbook_session(FakePage('https://agentbook.com/app/events/E123'))

@pytest.mark.asyncio
async def test_observed_access_redirect_is_expired():
    with pytest.raises(CheckinError, match='AgentBook session expired — login required'):
        await _ensure_agentbook_session(FakePage('https://agentbook.com/?state=access'))

@pytest.mark.asyncio
async def test_same_origin_unauthorized_response_is_expired():
    page = FakePage('https://agentbook.com/app/events/E')
    page._agentbook_unauthorized = True
    with pytest.raises(CheckinError, match='login required'):
        await _ensure_agentbook_session(page)

@pytest.mark.asyncio
async def test_expiry_during_modal_wait_returns_distinct_status(tmp_path, monkeypatch):
    from types import SimpleNamespace
    from unittest.mock import AsyncMock, Mock
    from playwright import async_api
    from agentbook import worker

    state = tmp_path / 'state.json'
    state.write_text('{}')
    monkeypatch.setenv('AGENTBOOK_STORAGE_STATE', str(state))
    page = FakePage('https://agentbook.com/app/events/E')
    page.set_default_timeout = Mock()
    page.on = Mock()
    page.goto = AsyncMock()
    context = SimpleNamespace(new_page=AsyncMock(return_value=page))
    browser = SimpleNamespace(new_context=AsyncMock(return_value=context), close=AsyncMock())
    playwright = SimpleNamespace(chromium=SimpleNamespace(launch=AsyncMock(return_value=browser)))

    class Manager:
        async def __aenter__(self): return playwright
        async def __aexit__(self, *args): pass

    monkeypatch.setattr(async_api, 'async_playwright', Manager)
    async def expire(*args):
        page.url = 'https://agentbook.com/?state=access'
        raise TimeoutError('must not disclose private QR URL')
    monkeypatch.setattr(worker, '_open_ticket_modal', expire)
    monkeypatch.setattr(worker, '_ensure_cornerstone_instance', AsyncMock())
    status, message = await worker.check_in('https://agentbook.com/app/events/E?mark_present=1', 'inspect')
    assert status == 'session_expired'
    assert 'AgentBook session expired — login required' in message
    assert 'private QR' not in message
    browser.close.assert_awaited_once()

@pytest.mark.asyncio
async def test_present_ticket_modal_does_not_require_submit_button(tmp_path,monkeypatch):
    from types import SimpleNamespace
    from unittest.mock import AsyncMock, Mock
    from playwright import async_api
    from agentbook import worker as w
    state=tmp_path/'state.json'; state.write_text('{}')
    monkeypatch.setenv('AGENTBOOK_STORAGE_STATE',str(state))
    p=SimpleNamespace(set_default_timeout=Mock(),on=Mock(),goto=AsyncMock())
    modal=SimpleNamespace(locator=Mock(side_effect=AssertionError('must not locate a submit button for present ticket')))
    context=SimpleNamespace(new_page=AsyncMock(return_value=p))
    browser=SimpleNamespace(new_context=AsyncMock(return_value=context),close=AsyncMock())
    pw=SimpleNamespace(chromium=SimpleNamespace(launch=AsyncMock(return_value=browser)))
    class Manager:
        async def __aenter__(self): return pw
        async def __aexit__(self,*args): pass
    monkeypatch.setattr(async_api,'async_playwright',Manager)
    monkeypatch.setattr(w,'_ensure_cornerstone_instance',AsyncMock())
    monkeypatch.setattr(w,'_ensure_agentbook_session',AsyncMock())
    monkeypatch.setattr(w,'_open_ticket_modal',AsyncMock(return_value=modal))
    monkeypatch.setattr(w,'_verify_persisted_attendance',AsyncMock(return_value='present'))
    status,message=await w.check_in('https://agentbook.com/app/events/E?mark_present=123','inspect')
    assert status == 'already_present'
    modal.locator.assert_not_called()
