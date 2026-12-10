import asyncio
import pytest
from unittest.mock import AsyncMock
from playwright.async_api import async_playwright
from agentbook import worker as w

@pytest.mark.asyncio
async def test_prepare_waits_for_observed_event_details_before_selecting_attendees(monkeypatch):
    monkeypatch.setattr(w,'_ensure_cornerstone_instance',AsyncMock())
    monkeypatch.setattr(w,'_ensure_agentbook_session',AsyncMock())
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        page=await browser.new_page()
        release_background=asyncio.Event()
        async def serve(route):
            path=route.request.url.split('agentbook.com')[-1]
            if path=='/api/proxy/acc/events/details/E':
                await asyncio.sleep(.2)
                return await route.fulfill(content_type='application/json',body='{}')
            if path=='/background':
                await release_background.wait()
                return await route.fulfill(body='done')
            if path=='/app':return await route.fulfill(content_type='text/html',body='Dashboard')
            await route.fulfill(content_type='text/html',body='''
            <button id="attendees" onclick="document.querySelector('#roster').hidden=false;document.querySelector('input').hidden=false">Attendees</button>
            <input hidden placeholder="Search by name or ticket number">
            <div id="roster" hidden role="table"><div role="row"><div role="columnheader" data-column-id="2">Ticket Number</div><div role="columnheader" data-column-id="10">Present</div></div><div role="row"><div role="cell" data-column-id="2">001</div><div role="cell" data-column-id="10"><button onclick="window.opens++;document.querySelector('#modal-portal').hidden=false">Mark as Present</button></div></div></div>
            <div id="modal-portal" hidden><div class="modal-content">Ticket Number 001<button type="submit" form="mark-as-present-form">Mark as Present</button></div></div>
            <script>window.initialized=false;window.opens=0;window.unrelatedFinished=false;
            fetch('/background').then(()=>window.unrelatedFinished=true);
            fetch('/api/proxy/acc/events/details/E').then(r=>r.json()).then(()=>{
                document.querySelector('#roster').hidden=true;document.querySelector('input').hidden=true;
                document.querySelector('#modal-portal').hidden=true;window.initialized=true;
            });</script>''')
        await page.route('**/*',serve)
        try:
            await w._prepare_search_page(page,'E')
            assert await page.evaluate('window.initialized') is True
            assert await page.evaluate('window.unrelatedFinished') is False
            await w._open_search_ticket_modal(page,'001',{})
            assert await page.evaluate('window.opens')==1
        finally:
            release_background.set();await browser.close()

@pytest.mark.asyncio
@pytest.mark.parametrize('status,error',[(401,w.SessionExpired),(403,w.CheckinError),(502,w.CheckinError)])
async def test_event_initialization_errors_stop_before_any_row_action(monkeypatch,status,error):
    monkeypatch.setattr(w,'_ensure_cornerstone_instance',AsyncMock())
    monkeypatch.setattr(w,'_ensure_agentbook_session',AsyncMock())
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        page=await browser.new_page()
        async def serve(route):
            if '/api/proxy/acc/events/details/E' in route.request.url:
                return await route.fulfill(status=status,body='{}')
            if route.request.url.endswith('/app'):return await route.fulfill(content_type='text/html',body='Dashboard')
            await route.fulfill(content_type='text/html',body='<script>window.opens=0;fetch("/api/proxy/acc/events/details/E")</script>')
        await page.route('**/*',serve)
        try:
            with pytest.raises(error):await w._prepare_search_page(page,'E')
            assert await page.evaluate('window.opens')==0
        finally:await browser.close()
