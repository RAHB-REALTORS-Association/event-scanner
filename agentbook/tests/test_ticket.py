import pytest
from agentbook.worker import extract_ticket, CheckinError

def test_qr_parsing():
    assert extract_ticket('https://agentbook.com/app/events/A5p77eVo1J?mark_present=20062423') == ('A5p77eVo1J','20062423')

@pytest.mark.parametrize('url', [
    'https://agentbook.com/app/events/A5p77eVo1J',
    'https://agentbook.com/app/events/A5p77eVo1J?mark_present=12&mark_present=34',
    'https://agentbook.com/app/events/A5p77eVo1J?mark_present=oops',
    'https://agentbook.com/app/contacts/X?mark_present=123',
])
def test_reject_invalid_ticket(url):
    with pytest.raises(CheckinError):
        extract_ticket(url)
