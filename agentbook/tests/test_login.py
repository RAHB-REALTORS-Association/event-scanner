from types import SimpleNamespace
from unittest.mock import AsyncMock,Mock
import json
import pytest
from playwright.async_api import async_playwright
from agentbook import login

@pytest.mark.asyncio
async def test_headless_login_uses_observed_exact_form_once_then_verifies_twice(tmp_path,monkeypatch):
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        context=await browser.new_context()
        page=await context.new_page()
        hits=[]
        async def route(r):
            hits.append(r.request.url)
            await r.fulfill(content_type='text/html',body='''<input type="radio" id="withPassword" checked><form><input id="email" name="email"><input id="password" name="password" type="password"><button type="submit">Login</button></form><script>document.querySelector('form').onsubmit=e=>{e.preventDefault();location.href='/app';}</script>''')
        await page.route('https://agentbook.com/**',route)
        verify=AsyncMock();monkeypatch.setattr(login,'_ensure_cornerstone_instance',verify)
        await login.authenticate(page,'fixture@example.invalid','synthetic-password')
        assert verify.await_count==2
        assert len(hits)==3
        assert all('events' not in url for url in hits)
        await browser.close()

@pytest.mark.asyncio
async def test_failed_login_preserves_prior_private_state(tmp_path,monkeypatch,capsys):
    state=tmp_path/'state.json';state.write_text('prior-private-state')
    monkeypatch.setenv('AGENTBOOK_STORAGE_STATE',str(state))
    monkeypatch.setenv('AGENTBOOK_USERNAME','fixture@example.invalid');monkeypatch.setenv('AGENTBOOK_PASSWORD','do-not-print')
    page=SimpleNamespace(set_default_timeout=Mock());context=SimpleNamespace(new_page=AsyncMock(return_value=page),storage_state=AsyncMock())
    browser=SimpleNamespace(new_context=AsyncMock(return_value=context),close=AsyncMock())
    pw=SimpleNamespace(chromium=SimpleNamespace(launch=AsyncMock(return_value=browser)))
    class Manager:
        async def __aenter__(self):return pw
        async def __aexit__(self,*args):pass
    monkeypatch.setattr(login,'async_playwright',Manager)
    monkeypatch.setattr(login,'authenticate',AsyncMock(side_effect=Exception('do-not-print')))
    await login.main()
    output=capsys.readouterr().out
    assert json.loads(output)['status']=='login_required'
    assert 'do-not-print' not in output
    assert state.read_text()=='prior-private-state'
    context.storage_state.assert_not_awaited()
    browser.close.assert_awaited_once()

@pytest.mark.asyncio
async def test_private_state_is_atomic_and_owner_only(tmp_path):
    context=SimpleNamespace(storage_state=AsyncMock(side_effect=lambda path: __import__('pathlib').Path(path).write_text('{"cookies":[]}')))
    path=tmp_path/'private'/'state.json'
    await login.save_private_state(context,path)
    assert path.stat().st_mode & 0o777==0o600
    assert list(path.parent.iterdir())==[path]

@pytest.mark.asyncio
async def test_login_refuses_foreign_form_destination_before_filling():
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        page=await browser.new_page()
        await page.route('https://agentbook.com/**', lambda route: route.fulfill(content_type='text/html',body='<input id="withPassword" type="radio" checked><form action="https://elsewhere.invalid/"><input id="email" name="email"><input id="password" name="password" type="password"><button>Login</button></form>'))
        with pytest.raises(ValueError):
            await login.authenticate(page,'fixture@example.invalid','synthetic-secret')
        assert await page.locator('#password').input_value()==''
        await browser.close()
