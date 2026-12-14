import json
from types import SimpleNamespace
from unittest.mock import AsyncMock
import pytest
from agentbook import batch

@pytest.mark.parametrize('bad',[{'eventId':'OTHER'},{'ticketId':'bad'},{'id':'bad'}])
def test_batch_protocol_rejects_scope_and_identity_tampering(monkeypatch,bad):
    monkeypatch.setenv('AGENTBOOK_MODE','inspect');monkeypatch.setenv('AGENTBOOK_BATCH_EVENT','E');monkeypatch.setenv('AGENTBOOK_ALLOWED_EVENTS','E')
    request={'id':'a'*32,'eventId':'E','ticketId':'001',**bad}
    with pytest.raises(ValueError):batch.validate_request(json.dumps(request).encode())

def test_batch_protocol_mode_comes_from_trusted_environment(monkeypatch):
    monkeypatch.setenv('AGENTBOOK_MODE','inspect');monkeypatch.setenv('AGENTBOOK_BATCH_EVENT','E');monkeypatch.setenv('AGENTBOOK_ALLOWED_EVENTS','E')
    request=batch.validate_request(json.dumps({'id':'a'*32,'eventId':'E','ticketId':'001','mode':'live'}).encode())
    assert request['mode']=='inspect'
    monkeypatch.setenv('AGENTBOOK_MODE','live');monkeypatch.setenv('AGENTBOOK_CONFIRM_WRITES','no')
    with pytest.raises(ValueError):batch.validate_request(json.dumps(request).encode())

@pytest.mark.asyncio
async def test_batch_browser_reuses_one_context_and_cannot_repeat_ticket(monkeypatch,tmp_path):
    state=tmp_path/'state.json';state.write_text('{}');monkeypatch.setenv('AGENTBOOK_STORAGE_STATE',str(state))
    page=SimpleNamespace();context=SimpleNamespace(new_page=AsyncMock(return_value=page))
    browser=SimpleNamespace(new_context=AsyncMock(return_value=context),close=AsyncMock())
    pw=SimpleNamespace(chromium=SimpleNamespace(launch=AsyncMock(return_value=browser)))
    class Manager:
        async def __aenter__(self):return pw
        async def __aexit__(self,*args):pass
    monkeypatch.setattr(batch,'async_playwright',Manager)
    check=AsyncMock(return_value=('inspected','NOT submitted'));monkeypatch.setattr(batch,'check_in',check)
    async with batch.BatchBrowser('E','inspect') as lease:
        await lease.run('001');await lease.run('002')
        with pytest.raises(ValueError):await lease.run('001')
    assert check.await_count==2
    assert all(c.kwargs['search_first'] and c.kwargs['lease'] is lease for c in check.await_args_list)
    browser.new_context.assert_awaited_once();context.new_page.assert_awaited_once();browser.close.assert_awaited_once()


def test_batch_preserves_only_allowlisted_failure_diagnostics():
    item={'id':'a'*32}
    result=batch.response(item,'review','BEFORE SUBMIT — private vendor error. Timing '+json.dumps({'failure_stage':'ticket_search','failure_kind':'timeout','search_ms':12}))
    assert result['diagnostic']=={'stage':'ticket_search','kind':'timeout'}
    assert result['submissionAttempted'] is False
    assert 'private vendor error' not in json.dumps(result)
    unsafe=batch.response(item,'review','BEFORE SUBMIT — Timing '+json.dumps({'failure_stage':'private-token','failure_kind':'timeout'}))
    assert 'diagnostic' not in unsafe
