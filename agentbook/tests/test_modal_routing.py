import pytest
from agentbook.worker import _modal_for_ticket, _open_ticket_modal, CheckinError

class Modal:
    def __init__(self, content): self.content = content
    async def count(self): return int(bool(self.content))
    async def inner_text(self): return self.content
    async def wait_for(self, **kwargs):
        if not self.content: raise TimeoutError("No modal")

class Page:
    def __init__(self, content): self.modal = Modal(content)
    def locator(self, selector):
        assert selector == '#modal-portal .modal-content:visible'
        return self.modal

@pytest.mark.asyncio
async def test_premounted_modal_selects_matching_ticket_without_scrolling():
    p = Page('Mark As Present Ticket Number 20062423 Note')
    assert await _modal_for_ticket(p, '20062423') is p.modal

@pytest.mark.asyncio
async def test_rejects_modal_for_other_attendee():
    with pytest.raises(CheckinError, match='DIFFERENT ticket'):
        await _modal_for_ticket(Page('Ticket Number 20911215'), '20062423')

@pytest.mark.asyncio
async def test_does_not_confuse_ticket_prefixes():
    with pytest.raises(CheckinError, match='DIFFERENT ticket'):
        await _modal_for_ticket(Page('Ticket Number 200624230'), '20062423')
