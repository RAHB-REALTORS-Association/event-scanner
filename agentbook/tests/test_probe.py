import io
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock
import pytest
from agentbook import probe, inspect as cli
from agentbook.worker import SessionExpired

@pytest.mark.asyncio
@pytest.mark.parametrize('expired',[False,True])
async def test_session_probe_verifies_twice_or_stays_blocked(monkeypatch,capsys,expired):
    page=SimpleNamespace(goto=AsyncMock())
    context=SimpleNamespace(new_page=AsyncMock(return_value=page))
    browser=SimpleNamespace(new_context=AsyncMock(return_value=context),close=AsyncMock())
    pw=SimpleNamespace(chromium=SimpleNamespace(launch=AsyncMock(return_value=browser)))
    class Manager:
        async def __aenter__(self):return pw
        async def __aexit__(self,*args):pass
    monkeypatch.setattr(probe,'async_playwright',Manager)
    monkeypatch.setenv('AGENTBOOK_STORAGE_STATE','private-test-only.json')
    verify=AsyncMock(side_effect=SessionExpired() if expired else None)
    monkeypatch.setattr(probe,'_ensure_cornerstone_instance',verify)
    await probe.main()
    result=json.loads(capsys.readouterr().out)
    assert result['status']==('session_expired' if expired else 'session_ready')
    assert verify.await_count==(1 if expired else 2)
    assert all(call.args[0]=='https://agentbook.com/app' for call in page.goto.await_args_list)
    browser.close.assert_awaited_once()

@pytest.mark.asyncio
async def test_cli_ignores_client_live_mode(monkeypatch,capsys):
    monkeypatch.delenv('AGENTBOOK_MODE',raising=False)
    monkeypatch.delenv('AGENTBOOK_CONFIRM_WRITES',raising=False)
    monkeypatch.setattr(cli.sys,'stdin',SimpleNamespace(buffer=io.BytesIO(b'{"eventId":"E","ticketId":"0001","mode":"live"}')))
    check=AsyncMock(return_value=('inspected','NOT submitted'))
    monkeypatch.setattr(cli,'check_in',check)
    await cli.main()
    assert check.await_args.args[1]=='inspect'
    assert json.loads(capsys.readouterr().out)['status']=='inspected'

@pytest.mark.asyncio
async def test_cli_rejects_oversized_input_before_browser(monkeypatch,capsys):
    monkeypatch.setattr(cli.sys,'stdin',SimpleNamespace(buffer=io.BytesIO(b'x'*4097)))
    check=AsyncMock();monkeypatch.setattr(cli,'check_in',check)
    await cli.main()
    check.assert_not_awaited()
    assert json.loads(capsys.readouterr().out)['status']=='review'
