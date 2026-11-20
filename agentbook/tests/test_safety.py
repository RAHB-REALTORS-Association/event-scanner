import asyncio
from unittest.mock import AsyncMock

import pytest
from agentbook import worker as w


@pytest.mark.parametrize('url', [
    'http://agentbook.com/app/events/E?mark_present=1',
    'https://evil.test/app/events/E?mark_present=1',
    'https://user@agentbook.com/app/events/E?mark_present=1',
    'https://agentbook.com:444/app/events/E?mark_present=1',
    'https://agentbook.com/app/events/E?mark_present=1&extra=2',
])
def test_worker_rejects_unapproved_qr(url):
    with pytest.raises(w.CheckinError):
        w.extract_ticket(url)


@pytest.mark.asyncio
async def test_live_is_blocked_even_with_write_opt_in(monkeypatch):
    monkeypatch.setenv('AGENTBOOK_CONFIRM_WRITES', 'yes')
    status, message = await w.check_in('https://agentbook.com/app/events/E?mark_present=1', 'live')
    assert status == 'failed'
    assert 'explicit trusted live mode' in message


@pytest.mark.asyncio
async def test_missing_instance_evidence_fails_closed():
    with pytest.raises(w.CheckinError, match='Cornerstone instance is unverified'):
        await w._ensure_cornerstone_instance(object())


@pytest.mark.asyncio
@pytest.mark.parametrize('timeout', [False, True])
async def test_submit_once_never_reports_success_or_retries(timeout):
    submit = type('Button', (), {})()
    submit.click = AsyncMock(side_effect=TimeoutError('private URL') if timeout else None)
    timings = {}
    status, message = await w._submit_once(submit, timings)
    assert status == 'review'
    assert 'uncertain' in message
    assert 'private URL' not in message
    assert submit.click.await_count == 1
    assert 'submit_click_ms' in timings
    assert 'confirmed_checkin_ms' not in timings



@pytest.mark.asyncio
async def test_timeout_reads_back_once_without_resubmission():
    submit = type('Button', (), {})()
    submit.click = AsyncMock(side_effect=TimeoutError('private'))
    verify = AsyncMock(return_value='present')
    status, message = await w._submit_once(submit, {}, verify=verify)
    assert status == 'success'
    submit.click.assert_awaited_once()
    verify.assert_awaited_once()

@pytest.mark.asyncio
async def test_unconfirmed_readback_after_timeout_stays_uncertain():
    submit = type('Button', (), {})()
    submit.click = AsyncMock(side_effect=TimeoutError('private'))
    verify = AsyncMock(return_value='not_present')
    status, message = await w._submit_once(submit, {}, verify=verify)
    assert status == 'review'
    assert 'uncertain' in message
    submit.click.assert_awaited_once()

@pytest.mark.asyncio
async def test_expired_readback_pauses_session_but_preserves_uncertain_outcome():
    submit = type('Button', (), {})()
    submit.click = AsyncMock(side_effect=TimeoutError())
    verify = AsyncMock(side_effect=w.SessionExpired('AgentBook session expired — login required'))
    status, message = await w._submit_once(submit, {}, verify=verify)
    assert status == 'session_expired'
    assert 'uncertain' in message
    submit.click.assert_awaited_once()

@pytest.mark.asyncio
async def test_live_event_must_be_server_authorized(monkeypatch):
    monkeypatch.setenv('AGENTBOOK_MODE','live')
    monkeypatch.setenv('AGENTBOOK_CONFIRM_WRITES','yes')
    monkeypatch.setenv('AGENTBOOK_ALLOWED_EVENTS','OTHER')
    status,message=await w.check_in('https://agentbook.com/app/events/E?mark_present=1','live')
    assert status=='failed'
    assert 'not authorized' in message
