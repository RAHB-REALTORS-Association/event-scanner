"""Run python -m agentbook.bootstrap; operator enters credentials in Chromium."""
import asyncio
import os
import tempfile
from pathlib import Path
from playwright.async_api import async_playwright
from .worker import _ensure_cornerstone_instance

async def main():
    path=Path(os.getenv('AGENTBOOK_STORAGE_STATE','./private/agentbook-state.json'))
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=False)
        try:
            context=await browser.new_context()
            page=await context.new_page()
            await page.goto('https://agentbook.com/?state=access',wait_until='domcontentloaded',timeout=30000)
            print('Complete authorized login and 2FA in the browser. No attendance will be submitted.')
            answer=await asyncio.to_thread(input,'Type READY after login to select and verify Cornerstone: ')
            if answer.strip()!='READY':
                print('Not saved.');return
            await _ensure_cornerstone_instance(page)
            await page.goto('https://agentbook.com/app',wait_until='domcontentloaded',timeout=30000)
            await _ensure_cornerstone_instance(page)
            path.parent.mkdir(parents=True,exist_ok=True)
            fd,name=tempfile.mkstemp(dir=path.parent,prefix='.agentbook-state-')
            os.close(fd)
            try:
                await context.storage_state(path=name)
                os.replace(name,path)
            finally:
                Path(name).unlink(missing_ok=True)
            print('Verified Cornerstone session saved privately. Do not share the state file.')
        finally:
            await browser.close()

if __name__=='__main__':
    asyncio.run(main())
