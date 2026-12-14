"""Fresh session and instance verification only; no event or attendance actions."""
import asyncio
import json
import os
from playwright.async_api import async_playwright
from .worker import _ensure_cornerstone_instance, SessionExpired

async def main():
    result={'status':'review'}
    try:
        async with async_playwright() as p:
            browser=await p.chromium.launch(headless=True)
            try:
                context=await browser.new_context(storage_state=os.environ['AGENTBOOK_STORAGE_STATE'])
                page=await context.new_page()
                await page.goto('https://agentbook.com/app',wait_until='domcontentloaded',timeout=30000)
                await _ensure_cornerstone_instance(page)
                await page.goto('https://agentbook.com/app',wait_until='domcontentloaded',timeout=30000)
                await _ensure_cornerstone_instance(page)
                result={'status':'session_ready'}
            finally:
                await browser.close()
    except SessionExpired:
        result={'status':'session_expired'}
    except Exception:
        pass
    print(json.dumps(result),flush=True)

if __name__=='__main__':
    asyncio.run(main())
