import asyncio
import json
import time
from pathlib import Path
import pytest
from playwright.async_api import async_playwright

ROOT=Path(__file__).resolve().parents[2]
A='11111111-1111-4111-a111-111111111111'
B='22222222-2222-4222-a222-222222222222'
def batch(key,event):
    return {'id':key,'eventId':event,'mode':'live','status':'preview','message':'','total':1,'eligible':1,'counts':{'ready':1},'performance':{'confirmed':0},'items':[{'ticketId':'001','status':'ready','timings':{}}]}

@pytest.mark.asyncio
async def test_delayed_refresh_cannot_replace_newly_selected_batch():
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        page=await browser.new_page()
        pending=asyncio.Event();release=asyncio.Event();delay=False
        async def route(r):
            nonlocal delay
            path=__import__('urllib.parse',fromlist=['urlsplit']).urlsplit(r.request.url).path
            data=None
            if path=='/api/session/admin':data={'expiresAt':int(time.time()*1000)+3600000}
            elif path=='/api/admin/scans':data={'entries':[],'matching':0,'summary':{'total':0,'latestId':None},'snapshot':None,'before':None,'eventIds':['E','F']}
            elif path=='/api/admin/agentbook':data={'mode':'live','busy':False,'worker':{'busy':False},'session':'ready','message':'Verified fixture','eventIds':['E','F'],'credentialsConfigured':True}
            elif path=='/api/admin/agentbook/batches':data={'batches':[dict(batch(A,'E'),createdAt='2026-12-08T00:00:00Z'),dict(batch(B,'F'),createdAt='2026-12-08T00:00:00Z')]}
            elif path.endswith('/'+A):
                if delay:
                    pending.set();await release.wait()
                data=batch(A,'E')
            elif path.endswith('/'+B):data=batch(B,'F')
            if data is not None:return await r.fulfill(content_type='application/json',body=json.dumps(data))
            file=ROOT/'public'/('admin.html' if path=='/admin' else path.lstrip('/'))
            await r.fulfill(content_type='text/javascript' if file.suffix=='.js' else 'text/css' if file.suffix=='.css' else 'text/html',body=file.read_text())
        await page.route('http://fixture.invalid/**',route)
        await page.goto('http://fixture.invalid/admin')
        await page.locator('#attendance-history option[value="'+A+'"]').wait_for(state='attached')
        await page.locator('#attendance-history').select_option(A)
        await page.get_by_role('heading',name='Event E · live · preview',exact=True).wait_for()
        await page.wait_for_timeout(50)
        delay=True
        await page.locator('#refresh-attendance').click()
        await asyncio.wait_for(pending.wait(),3)
        await page.locator('#attendance-history').select_option(B)
        await page.get_by_role('heading',name='Event F · live · preview',exact=True).wait_for()
        release.set()
        await page.wait_for_timeout(150)
        assert await page.locator('#attendance-batch-title').inner_text()=='Event F · live · preview'
        assert await page.locator('#attendance-history').input_value()==B
        await browser.close()
