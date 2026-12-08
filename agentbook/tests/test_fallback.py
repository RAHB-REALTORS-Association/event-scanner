import pytest
from unittest.mock import AsyncMock
from agentbook.worker import _open_ticket_modal, CheckinError

class FakeLocator:
    def __init__(self, count=1, wait_error=False):
        self.n = count
        self.wait_error = wait_error
        self.clicked = 0
    async def wait_for(self, **kw):
        if self.wait_error: raise TimeoutError('modal absent')
    async def count(self): return self.n
    async def click(self, **kw): self.clicked += 1
    async def scroll_into_view_if_needed(self, **kw): pass
    def filter(self, **kw): return self
    def locator(self, selector): return self
    def get_by_role(self, *args, **kwargs): return self

class FakePage:
    def __init__(self, auto=False, row_count=1):
        self.modal = FakeLocator(wait_error=not auto)
        self.tab = FakeLocator()
        self.cells = FakeLocator(row_count)
        self.action = FakeLocator()
    def locator(self, selector):
        if selector == '#modal-portal .modal-content:visible': return self.modal
        if selector == '[role="cell"][data-column-id="2"]': return self.cells
        raise AssertionError(selector)
    def get_by_role(self, *args, **kwargs): return self.tab
    async def evaluate(self, *args):
        return {'ambiguous': True} if self.cells.n > 1 else {'status':'not_present','present_column':'9'}

@pytest.mark.asyncio
async def test_automatic_modal_does_not_click_tab(monkeypatch):
    import agentbook.worker as w
    p = FakePage(auto=True)
    monkeypatch.setattr(w, '_modal_for_ticket', AsyncMock(return_value=p.modal))
    t = {}
    result = await _open_ticket_modal(p, '20062423', t)
    assert result is p.modal
    assert p.tab.clicked == 0
    assert t['modal_path'] == 'automatic'

@pytest.mark.asyncio
async def test_fallback_opens_exact_ticket(monkeypatch):
    import agentbook.worker as w
    p = FakePage(auto=False)
    async def click_and_show(**kw):
        p.cells.clicked += 1
        p.modal.wait_error = False
    p.cells.click = click_and_show
    monkeypatch.setattr(w, '_modal_for_ticket', AsyncMock(side_effect=[None, p.modal]))
    # First wait fails, second after tab fails, row button is clicked.
    t = {}
    await _open_ticket_modal(p, '20062423', t)
    assert p.tab.clicked == 1
    assert p.cells.clicked == 1
    assert t['modal_path'] == 'attendees_fallback'
    assert 'fallback_ms' in t

@pytest.mark.asyncio
async def test_fallback_ambiguous_ticket_never_clicks(monkeypatch):
    import agentbook.worker as w
    p = FakePage(auto=False, row_count=2)
    monkeypatch.setattr(w, '_modal_for_ticket', AsyncMock(return_value=None))
    with pytest.raises(CheckinError, match='ambiguous'):
        await _open_ticket_modal(p, '20062423', {})
    assert p.cells.clicked == 0

@pytest.mark.asyncio
async def test_wrong_modal_never_falls_back(monkeypatch):
    import agentbook.worker as w
    p = FakePage(auto=True)
    monkeypatch.setattr(w, '_modal_for_ticket', AsyncMock(side_effect=CheckinError('DIFFERENT ticket')))
    with pytest.raises(CheckinError, match='DIFFERENT ticket'):
        await _open_ticket_modal(p, '20062423', {})
    assert p.tab.clicked == 0

@pytest.mark.asyncio
async def test_unexpected_modal_error_never_triggers_fallback(monkeypatch):
    import agentbook.worker as w
    p = FakePage(auto=False)
    async def broken_wait(**kwargs):
        raise RuntimeError('browser disconnected')
    p.modal.wait_for = broken_wait
    monkeypatch.setattr(w, '_modal_for_ticket', AsyncMock(return_value=None))
    with pytest.raises(RuntimeError):
        await _open_ticket_modal(p, '123', {})
    assert p.tab.clicked == 0
