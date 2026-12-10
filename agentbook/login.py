"""Headless, single-attempt password login. Emits status only; never credentials or state."""
import asyncio
import json
import os
import tempfile
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright, TimeoutError as PlaywrightTimeout
from .worker import _ensure_cornerstone_instance


async def save_private_state(context, path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd, name = tempfile.mkstemp(dir=path.parent, prefix='.agentbook-state-')
    os.close(fd)
    try:
        await context.storage_state(path=name)
        os.chmod(name, 0o600)
        os.replace(name, path)
    finally:
        Path(name).unlink(missing_ok=True)


async def authenticate(page, username, password):
    # Observed on 2026-12-08: password radio, email/password IDs and names,
    # shared enclosing form, unique Login submit. No event/attendance navigation.
    await page.goto('https://agentbook.com/?state=access', wait_until='domcontentloaded', timeout=30000)
    radio = page.locator('#withPassword')
    await radio.wait_for(state='attached', timeout=15000)
    if await radio.count() != 1:
        raise ValueError('Unknown login form')
    await radio.check(timeout=5000)
    form = page.locator('form').filter(has=page.locator('#email[name="email"]'))
    if await form.count() != 1:
        raise ValueError('Ambiguous login form')
    email = form.locator('#email[name="email"]')
    secret = form.locator('#password[name="password"][type="password"]')
    submit = form.get_by_role('button', name='Login', exact=True)
    if await email.count() != 1 or await secret.count() != 1 or await submit.count() != 1:
        raise ValueError('Unknown login form')
    destination = urlsplit(await form.evaluate('(form) => form.action'))
    current = urlsplit(page.url)
    if any(part.scheme != 'https' or part.hostname != 'agentbook.com' or part.port not in (None, 443) or part.username or part.password for part in (current, destination)):
        raise ValueError('Unapproved credential destination')
    await email.fill(username, timeout=5000)
    await secret.fill(password, timeout=5000)
    try:
        await submit.click(timeout=15000)  # Exactly one login attempt; never retry credentials.
    except PlaywrightTimeout:
        pass  # A navigation timeout can still mean login completed. Verify independently.
    # Allow the login UI to resolve, then require the observed account switcher.
    # No CAPTCHA, password-reset or 2FA control is solved or bypassed.
    await page.wait_for_url('https://agentbook.com/app**', timeout=20000)
    await _ensure_cornerstone_instance(page)
    await page.goto('https://agentbook.com/app', wait_until='domcontentloaded', timeout=30000)
    await _ensure_cornerstone_instance(page)


async def main():
    result = {'status': 'login_required'}
    try:
        username = os.environ['AGENTBOOK_USERNAME']
        password = os.environ['AGENTBOOK_PASSWORD']
        path = Path(os.environ['AGENTBOOK_STORAGE_STATE'])
        if not username.strip() or not password or len(username)>320 or len(password)>4096:
            raise ValueError('Missing login configuration')
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            try:
                context = await browser.new_context()
                page = await context.new_page()
                page.set_default_timeout(15000)
                await authenticate(page, username, password)
                await save_private_state(context, path)
                result = {'status': 'session_ready'}
            finally:
                await browser.close()
    except Exception:
        pass  # Never expose vendor responses, credentials or session data.
    print(json.dumps(result), flush=True)


if __name__ == '__main__':
    asyncio.run(main())
