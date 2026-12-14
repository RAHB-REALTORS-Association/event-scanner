import inspect
from agentbook.worker import _capture_submit_diagnostic, check_in

def test_trial_click_is_enabled_before_real_click():
    source = inspect.getsource(check_in)
    assert 'submit.click(trial=True, timeout=3500)' in source
    assert source.index('submit.click(trial=True') < source.index('submitted = True')
    assert 'Local diagnostic:' in source

def test_diagnostic_is_read_only():
    source = inspect.getsource(_capture_submit_diagnostic)
    assert 'getBoundingClientRect' in source
    assert '.click(' not in source
    assert 'ticketLast4' in source
