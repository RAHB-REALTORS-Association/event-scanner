from types import SimpleNamespace
from unittest.mock import AsyncMock,Mock
import pytest
from playwright import async_api
from agentbook import worker as w

@pytest.mark.asyncio
@pytest.mark.parametrize('saved,expected',[('present','success'),('not_present','review'),('expired','session_expired')])
async def test_live_attempt_once_then_independent_read(tmp_path,monkeypatch,saved,expected):
    state=tmp_path/'state.json';state.write_text('{}')
    monkeypatch.setenv('AGENTBOOK_STORAGE_STATE',str(state))
    monkeypatch.setenv('AGENTBOOK_MODE','live');monkeypatch.setenv('AGENTBOOK_CONFIRM_WRITES','yes')
    monkeypatch.setenv('AGENTBOOK_ALLOWED_EVENTS','E')
    p=SimpleNamespace(set_default_timeout=Mock(),on=Mock(),goto=AsyncMock())
    button=SimpleNamespace(count=AsyncMock(return_value=1),inner_text=AsyncMock(return_value='Mark as Present'),click=AsyncMock())
    modal=SimpleNamespace(locator=Mock(return_value=button))
    context=SimpleNamespace(new_page=AsyncMock(return_value=p))
    browser=SimpleNamespace(new_context=AsyncMock(return_value=context),close=AsyncMock())
    pw=SimpleNamespace(chromium=SimpleNamespace(launch=AsyncMock(return_value=browser)))
    class Manager:
        async def __aenter__(self):return pw
        async def __aexit__(self,*args):pass
    monkeypatch.setattr(async_api,'async_playwright',Manager)
    monkeypatch.setattr(w,'_ensure_cornerstone_instance',AsyncMock())
    monkeypatch.setattr(w,'_ensure_agentbook_session',AsyncMock())
    async def open_modal(page,ticket,timings):
        timings['modal_path']='fixture';return modal
    monkeypatch.setattr(w,'_open_ticket_modal',open_modal)
    monkeypatch.setattr(w,'_modal_for_ticket',AsyncMock(return_value=modal))
    after=w.SessionExpired('AgentBook session expired — login required') if saved=='expired' else saved
    read=AsyncMock(side_effect=['not_present',after]);monkeypatch.setattr(w,'_verify_persisted_attendance',read)
    status,message=await w.check_in('https://agentbook.com/app/events/E?mark_present=123','live')
    assert status==expected
    assert button.click.await_count==2
    assert button.click.await_args_list[0].kwargs['trial'] is True
    assert 'trial' not in button.click.await_args_list[1].kwargs
    assert read.await_count==2
    if saved=='expired':assert message.startswith('AFTER SUBMIT ATTEMPT')
    browser.close.assert_awaited_once()
