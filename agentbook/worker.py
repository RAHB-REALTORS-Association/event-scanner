"""Ticket-scoped AgentBook attendance automation.

Inspect mode validates the QR-triggered modal but NEVER submits it.
Live mode requires trusted server configuration and explicit write opt-in.
Submission support remains single-attempt and never treats a click as success.
"""
import os
import re
import json
import time
from datetime import datetime, timezone
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from playwright.async_api import TimeoutError as PlaywrightTimeoutError, Error as PlaywrightError


class CheckinError(Exception):
    pass


class SessionExpired(CheckinError):
    pass


def extract_ticket(url: str) -> tuple[str, str]:
    try:
        parts = urlsplit(url)
        valid = (parts.scheme == "https" and parts.hostname == "agentbook.com"
                 and not parts.username and not parts.password
                 and parts.port in (None, 443) and not parts.fragment
                 and not re.search(r"[\x00-\x20]", url))
    except ValueError:
        valid = False
    if not valid:
        raise CheckinError("QR must use the approved HTTPS AgentBook event URL")
    match = re.fullmatch(r"/app/events/([A-Za-z0-9_-]+)", parts.path)
    params = parse_qs(parts.query, keep_blank_values=True)
    values = params.get("mark_present", [])
    if set(params) != {"mark_present"} or not match or len(values) != 1 or not re.fullmatch(r"[0-9]{1,24}", values[0]):
        raise CheckinError("QR must contain one numeric mark_present ticket for a valid event")
    return match.group(1), values[0]




async def _ensure_agentbook_session(page):
    """Detect common expired-session states; never try to bypass or autofill login."""
    from urllib.parse import urlsplit
    parts = urlsplit(page.url)
    if (parts.hostname != "agentbook.com" or parts.scheme != "https"
            or parse_qs(parts.query).get("state") == ["access"]):
        raise SessionExpired("AgentBook session expired — login required")
    if re.search(r"/(?:login|sign-in|signin|auth)(?:/|$)", parts.path, re.I):
        raise SessionExpired("AgentBook session expired — login required")
    has_password_input = await page.locator('input[type="password"]:visible').count()
    if has_password_input:
        raise SessionExpired("AgentBook session expired — login required")
    if getattr(page, "_agentbook_unauthorized", False):
        raise SessionExpired("AgentBook session expired — login required")


async def _ensure_cornerstone_instance(page):
    """Use the observed nested account dialog; never infer instance from page text."""
    import asyncio
    target = 'Cornerstone Association of REALTORS® (Cornerstone)'
    mreb = 'Cornerstone Association of REALTORS® (Mississauga) (MREB)'

    async def unique_click(locator):
        await locator.wait_for(state="visible", timeout=5000)
        if await locator.count() != 1:
            raise CheckinError('Cornerstone instance is unverified — account control missing/ambiguous')
        await locator.click(timeout=5000)

    async def open_switcher():
        if await page.locator('.modal-content:visible').count():
            raise CheckinError('Cornerstone instance is unverified — close existing modal first')
        await unique_click(page.get_by_role('button', name=re.compile(r'^user image(?:\s|$)')))
        await unique_click(page.get_by_role('button', name='transaction', exact=True))
        modal = page.locator('#nested-modal-portal .modal-content:visible').filter(
            has=page.get_by_role('heading', name='Switch Account', exact=True))
        await modal.wait_for(state='visible', timeout=5000)
        if await modal.count() != 1:
            raise CheckinError('Cornerstone instance is unverified — ambiguous account dialog')
        return modal

    async def current_account(modal):
        label = modal.locator('label').filter(has_text=re.compile(r'^Current Account$'))
        if await label.count() != 1:
            raise CheckinError('Cornerstone instance is unverified — current-account label missing/ambiguous')
        # Observed DOM: label -> .label-holder -> section containing current card.
        section = label.locator('xpath=../..')
        matches = []
        for name in (target, mreb):
            if await section.get_by_text(name, exact=True).count() == 1:
                matches.append(name)
        if len(matches) != 1:
            raise CheckinError('Cornerstone instance is unverified — unknown/ambiguous current account')
        return matches[0]

    try:
        async with asyncio.timeout(25):
            await _ensure_agentbook_session(page)
            modal = await open_switcher()
            current = await current_account(modal)
            if current == mreb:
                # Observed 2026-12-08: React Select exposes a tiny dummy input
                # as combobox. Click its unique visible control, never force/JS-click
                # the input, whose hit point can lie behind the modal backdrop.
                combo = page.get_by_role('combobox')
                control = modal.locator('.react-select__control').filter(has=combo)
                await unique_click(control)
                # The observed label span is not a pointer target; choose its
                # semantic option container, constrained by the exact account label.
                option = modal.get_by_role('listbox').get_by_role('option').filter(
                    has=page.get_by_text(target, exact=True))
                await unique_click(option)
                await unique_click(modal.get_by_role('button', name='Switch', exact=True))
                await modal.wait_for(state='hidden', timeout=5000)
                # The Switch Account heading disappears before AgentBook's observed
                # loading modal/reload finishes. Wait only after our own switch;
                # never dismiss or bypass an unrelated modal at entry.
                await page.locator('#nested-modal-portal .modal-content:visible').wait_for(
                    state='hidden', timeout=10000)
                await _ensure_agentbook_session(page)
                modal = await open_switcher()
                if await current_account(modal) != target:
                    raise CheckinError('Cornerstone instance is unverified — switch did not persist')
            await unique_click(modal.get_by_role('button', name='close', exact=True))
            await modal.wait_for(state='hidden', timeout=5000)
    except (SessionExpired, CheckinError):
        raise
    except Exception:
        raise CheckinError('Cornerstone instance is unverified — authorized interactive bootstrap required') from None

class AttendanceUnavailable(CheckinError):
    pass


class RosterChangedBeforeClick(CheckinError):
    """Native scroll lost its row before any row click or submission."""
    pass


class AlreadyPresent(CheckinError):
    pass


class SearchUnavailable(AttendanceUnavailable):
    """Search absent or no exact result after bounded read-only hydration recovery."""
    pass


async def _read_ticket_status(page, ticket: str, timeout_ms=5000, with_column=False):
    """Atomic exact-ticket read; resolve the unique Present header, never its position."""
    import asyncio
    deadline = time.perf_counter() + timeout_ms / 1000
    try:
        async with asyncio.timeout(timeout_ms / 1000):
            while True:
                result = await page.evaluate(r'''ticket => {
                    const visible = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
                    const all = selector => [...document.querySelectorAll(selector)].filter(visible);
                    const clean = e => e.innerText.trim().replace(/\s+/g,' ');
                    const headers = all('[role="columnheader"]');
                    const ticketHeaders = headers.filter(e=>e.getAttribute('data-column-id')==='2' && clean(e).replace(/[▲▼]/g,'').trim()==='Ticket Number');
                    const presentHeaders = headers.filter(e=>clean(e)==='Present');
                    const cells = all('[role="cell"][data-column-id="2"]').filter(e=>clean(e).replace(/\s*\$$/,'').trim()===ticket);
                    if(cells.length>1 || ticketHeaders.length>1 || presentHeaders.length>1) return {ambiguous:true};
                    if(cells.length!==1 || ticketHeaders.length!==1 || presentHeaders.length!==1) return {status:'unknown'};
                    const presentId=presentHeaders[0].getAttribute('data-column-id');
                    if(!/^[1-9][0-9]{0,2}$/.test(presentId??'') || presentId==='2') return {status:'unknown'};
                    if(headers.filter(e=>e.getAttribute('data-column-id')===presentId).length!==1 || headers.filter(e=>e.getAttribute('data-column-id')==='2').length!==1) return {ambiguous:true};
                    const row=cells[0].closest('[role="row"]');
                    if(!row) return {status:'unknown'};
                    const present=[...row.querySelectorAll('[role="cell"]')].filter(e=>visible(e)&&e.getAttribute('data-column-id')===presentId);
                    if(present.length!==1) return {status:'unknown'};
                    const checks=[...present[0].querySelectorAll('span.ab-icons.avatar-icon')].filter(e=>visible(e)&&clean(e)==='check');
                    const actions=[...present[0].querySelectorAll('button')].filter(e=>visible(e)&&clean(e)==='Mark as Present');
                    if(checks.length===1 && actions.length===0) return {status:'present',present_column:presentId};
                    if(checks.length===0 && actions.length===1) return {status:'not_present',present_column:presentId};
                    return {status:'unknown'};
                }''', ticket)
                if result.get('ambiguous'):
                    raise CheckinError('Ticket or attendance columns are ambiguous; no attendance changed')
                if result.get('status') in ('present', 'not_present'):
                    return result if with_column else result['status']
                await asyncio.sleep(min(.05, max(0, deadline - time.perf_counter())))
    except TimeoutError:
        pass
    raise AttendanceUnavailable('Exact ticket attendance status unavailable — manual review required')


async def _read_roster_status(page, ticket):
    """Recover once from event hydration resetting the selected tab; read-only."""
    import asyncio
    async with asyncio.timeout(20):
        for attempt in range(2):
            await _ensure_agentbook_session(page)
            if await page.locator('.modal-content:visible').count():
                raise CheckinError('Unexpected modal during independent attendance read')
            tabs = page.get_by_role('button', name=re.compile(r'^Attendees(?:\s|$)', re.I))
            await tabs.wait_for(state='visible', timeout=5000)
            if await tabs.count() != 1:
                raise CheckinError('Attendees tab missing/ambiguous during independent verification')
            await tabs.click(timeout=5000)
            try:
                status = await _read_ticket_status(page, ticket)
                await _ensure_agentbook_session(page)
                return status
            except AttendanceUnavailable:
                await _ensure_agentbook_session(page)
                if attempt == 1:
                    raise


async def _verify_persisted_attendance(context, event, ticket, timings, search_first=False):
    """Independent query-free read; never repeats a submission or closes its modal."""
    start = time.perf_counter()
    page = await context.new_page()
    try:
        page.set_default_timeout(5000)
        await page.goto('https://agentbook.com/app', wait_until='domcontentloaded', timeout=30000)
        await _ensure_cornerstone_instance(page)
        if search_first:
            await _goto_initialized_event(page,event)
        else:
            await page.goto(f'https://agentbook.com/app/events/{event}', wait_until='domcontentloaded', timeout=30000)
        await _ensure_agentbook_session(page)
        if search_first:
            try:
                return (await _search_ticket_status(page, ticket))['status']
            except SearchUnavailable:
                if await page.locator('.modal-content:visible').count():
                    raise CheckinError('Unexpected modal before independent QR read')
                # Restore a fully initialized query-free, unfiltered read.
                await _goto_initialized_event(page,event)
                await _ensure_agentbook_session(page)
        return await _read_roster_status(page, ticket)
    finally:
        timings['verification_ms'] = round((time.perf_counter() - start) * 1000)
        await page.close()


async def _submit_once(submit, timings, verify=None):
    """Attempt once, then independently read back even when click times out.

    verify must perform a query-free persisted read, not inspect the submit page.
    An inconclusive/negative read never authorizes another click.
    """
    import asyncio
    start = time.perf_counter()
    try:
        await submit.click(timeout=10000)
        timings['submit_click_outcome'] = 'completed'
    except (TimeoutError, PlaywrightTimeoutError):
        timings['submit_click_outcome'] = 'timeout'
    except Exception:
        timings['submit_click_outcome'] = 'uncertain_error'
    finally:
        timings['submit_click_ms'] = round((time.perf_counter() - start) * 1000)
    if verify is not None:
        verification_start = time.perf_counter()
        try:
            async with asyncio.timeout(45):
                status = await verify()
            if status == 'present':
                return 'success', 'Attendance independently confirmed in a fresh roster read.'
        except SessionExpired:
            return 'session_expired', 'AFTER SUBMIT ATTEMPT — Outcome uncertain. AgentBook session expired — login required. Do not resubmit.'
        except Exception:
            pass  # Never expose private browser errors or retry an uncertain click.
        finally:
            timings['verification_ms'] = round((time.perf_counter() - verification_start) * 1000)
    return 'review', 'AFTER SUBMIT ATTEMPT — Outcome uncertain; independently verify saved attendance. Do not resubmit.'


async def _modal_for_ticket(page, ticket: str):
    """Return the visible confirmation modal only when it belongs to this ticket.

    The QR URL can auto-open this modal. Never click/scroll the table behind it.
    """
    modal = page.locator("#modal-portal .modal-content:visible")
    count = await modal.count()
    if count == 0:
        return None
    if count != 1:
        raise CheckinError("Multiple attendance modals are visible; no attendance changed")
    content = await modal.inner_text()
    if not re.search(r"Ticket Number\s*" + re.escape(ticket) + r"(?=\D|$)", content, re.I):
        raise CheckinError("Open attendance modal belongs to a DIFFERENT ticket; no attendance changed")
    return modal


async def _diagnose_missing_modal(page, event: str, ticket: str) -> str:
    """Read-only local diagnostics. Never click anything or include auth state."""
    path = Path(os.getenv("CHECKIN_DIAGNOSTICS_DIR", "local-diagnostics"))
    path.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S-%f")
    report_file = path / f"modal-missing-{stamp}.json"
    screenshot_file = path / f"modal-missing-{stamp}.png"
    # Keep ticket, attendee details, and QR URLs out of reports shared with others.
    # Screenshots and page excerpts remain sensitive and must be redacted.
    try:
        diagnostic = await page.evaluate("""() => ({
            readyState: document.readyState,
            pathname: location.pathname,
            queryKeys: Array.from(new URLSearchParams(location.search).keys()),
            modalPortalPresent: !!document.querySelector('#modal-portal'),
            modalContentCount: document.querySelectorAll('#modal-portal .modal-content').length,
            modalVisibleCount: [...document.querySelectorAll('#modal-portal .modal-content')].filter(el => el.getClientRects().length).length,
            attendeeTabCandidates: [...document.querySelectorAll('button,[role=tab]')].filter(el => /Attendees/i.test(el.textContent || '')).map(el => ({tag: el.tagName, role: el.getAttribute('role'), selected: el.getAttribute('aria-selected')})),
            attendanceButtonCount: [...document.querySelectorAll('button')].filter(el => /Mark as Present/i.test(el.textContent || '')).length,
            loginInputsPresent: !!document.querySelector('input[type=password]')
        })""")
        diagnostic["eventId"] = event
        diagnostic["ticketLast4"] = ticket[-4:]
        diagnostic["timestamp"] = datetime.now(timezone.utc).isoformat()
        report_file.write_text(json.dumps(diagnostic, indent=2), encoding="utf-8")
        try:
            await page.screenshot(path=str(screenshot_file), full_page=False, timeout=5000)
        except Exception:
            pass
        return f"Details saved locally to {report_file} (screenshot if available: {screenshot_file})."
    except Exception as exc:
        return f"Could not capture page diagnostics: {type(exc).__name__}."


async def _open_ticket_modal(page, ticket: str, timings: dict):
    """Use QR modal if present; otherwise open exact ticket from Attendees.

    Never use .first() for attendee rows or action buttons. A mismatched modal
    is an immediate stop; timeout is the only reason to try the fallback.
    """
    start = time.perf_counter()
    wait_ms = int(os.getenv("AGENTBOOK_AUTO_MODAL_WAIT_MS", "3000"))
    if not 250 <= wait_ms <= 30000:
        raise CheckinError("AGENTBOOK_AUTO_MODAL_WAIT_MS must be 250-30000")
    try:
        await page.locator("#modal-portal .modal-content:visible").wait_for(
            state="visible", timeout=wait_ms
        )
        modal = await _modal_for_ticket(page, ticket)
        if modal is None:
            raise CheckinError('Attendance modal disappeared while opening; no attendance changed')
        timings["modal_path"] = "automatic"
        timings["modal_wait_ms"] = round((time.perf_counter() - start) * 1000)
        return modal
    except CheckinError:
        raise  # A wrong-ticket modal must NEVER trigger fallback.
    except (TimeoutError, PlaywrightTimeoutError):
        # Only absence of the modal triggers fallback (not unexpected errors).
        modal = await _modal_for_ticket(page, ticket)
        if modal is not None:
            timings["modal_path"] = "automatic"
            timings["modal_wait_ms"] = round((time.perf_counter() - start) * 1000)
            return modal
    timings["modal_wait_ms"] = round((time.perf_counter() - start) * 1000)
    timings["modal_path"] = "attendees_fallback"
    fallback_start = time.perf_counter()
    # Button text can contain an icon, e.g. 'Attendees dots_Vertical'.
    tabs = page.get_by_role("button", name=re.compile(r"^Attendees(?:\s|$)", re.I))
    if await tabs.count() != 1:
        raise CheckinError("Attendees tab is missing/ambiguous; no attendance changed")
    await tabs.click(timeout=5000)
    # AgentBook may open the QR modal as a consequence of changing tabs.
    try:
        await page.locator("#modal-portal .modal-content:visible").wait_for(
            state="visible", timeout=1200
        )
        modal = await _modal_for_ticket(page, ticket)
        if modal is not None:
            timings["fallback_ms"] = round((time.perf_counter() - fallback_start) * 1000)
            return modal
    except CheckinError:
        raise
    except (TimeoutError, PlaywrightTimeoutError):
        pass
    reading = await _read_ticket_status(page, ticket, with_column=True)
    if reading['status'] == 'present':
        timings['fallback_ms'] = round((time.perf_counter() - fallback_start) * 1000)
        raise AlreadyPresent('Ticket is already marked present; no submission attempted')
    modal = await _open_exact_roster_modal(page, ticket, reading)
    timings["fallback_ms"] = round((time.perf_counter() - fallback_start) * 1000)
    return modal


async def _open_exact_roster_modal(page, ticket, reading):
    # Exact ticket cell: never search row text (another column may match).
    cells = page.locator('[role="cell"][data-column-id="2"]').filter(
        has_text=re.compile(r"^\s*" + re.escape(ticket) + r"\s*(?:\$\s*)?$")
    )
    if await cells.count() != 1:
        raise CheckinError("Ticket cell not found uniquely on Attendees page; no attendance changed")
    row = cells.locator('xpath=ancestor::*[@role="row"][1]')
    if await row.count() != 1:
        raise CheckinError("Matching attendee row is ambiguous; no attendance changed")
    column = reading['present_column']
    action = row.locator(f'[role="cell"][data-column-id="{column}"]').get_by_role(
        "button", name="Mark as Present", exact=True
    )
    if await action.count() != 1:
        raise CheckinError("Matching ticket has no unique Mark as Present action; check already-present status")
    try:
        await action.scroll_into_view_if_needed(timeout=5000)
    except PlaywrightError as exc:
        if 'Element is not attached to the DOM' in str(exc):
            raise RosterChangedBeforeClick('Roster changed before row click; no attendance changed') from None
        raise
    # This click remains outside recovery: a click error is never repeated.
    await action.click(timeout=5000)
    await page.locator("#modal-portal .modal-content:visible").wait_for(
        state="visible", timeout=5000
    )
    modal = await _modal_for_ticket(page, ticket)
    if modal is None:
        raise CheckinError('Attendance modal disappeared while opening; no attendance changed')
    return modal


async def _capture_submit_diagnostic(page, submit, ticket: str, phase: str) -> str:
    """Read-only clickability snapshot; no names, full ticket or credentials in JSON."""
    folder = Path(os.getenv("CHECKIN_DIAGNOSTICS_DIR", "local-diagnostics"))
    folder.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S-%f")
    dest = folder / f"submit-{phase}-{stamp}.json"
    try:
        record = await submit.evaluate("""el => {
          const r=el.getBoundingClientRect();
          const x=r.left+r.width/2, y=r.top+r.height/2;
          const at=document.elementFromPoint(x,y);
          const st=getComputedStyle(el);
          return {
            visibleRect: {x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)},
            disabled: el.disabled,
            ariaDisabled: el.getAttribute('aria-disabled'),
            pointerEvents: st.pointerEvents,
            visibility: st.visibility,
            display: st.display,
            opacity: st.opacity,
            viewport: {width:innerWidth,height:innerHeight},
            centerHitIsButtonOrChild: at===el || el.contains(at),
            centerHitTag: at?.tagName ?? null,
            centerHitClass: String(at?.className || '').slice(0,120),
            modalPresent: !!document.querySelector('#modal-portal .modal-content')
          };
        }""", timeout=2500)
        record['ticketLast4'] = ticket[-4:]
        record['phase'] = phase
        record['timestamp'] = datetime.now(timezone.utc).isoformat()
        dest.write_text(json.dumps(record, indent=2), encoding='utf-8')
        return str(dest)
    except Exception as exc:
        return f"diagnostic capture unavailable ({type(exc).__name__})"


async def check_in(url: str, mode: str, *, lease=None, search_first=False) -> tuple[str, str]:
    began = time.perf_counter() - (getattr(lease,'ticket_browser_start_ms',0)/1000 if lease else 0)
    timings: dict = {}
    def summary():
        timings["total_ms"] = round((time.perf_counter() - began) * 1000)
        return "Timing " + json.dumps(timings, separators=(",", ":"))

    if mode == "demo":
        return "demo", "Demo only — QR accepted; AgentBook was NOT changed"
    if mode not in ("inspect", "live"):
        return "failed", "Invalid CHECKIN_MODE"
    try:
        event, ticket = extract_ticket(url)
    except CheckinError as exc:
        return "failed", str(exc)
    if mode == 'live' and (os.getenv('AGENTBOOK_MODE') != 'live' or os.getenv('AGENTBOOK_CONFIRM_WRITES') != 'yes'):
        return 'failed', 'Writes disabled: explicit trusted live mode and confirmation required'
    if mode=='live' and event not in {e.strip() for e in os.getenv('AGENTBOOK_ALLOWED_EVENTS','').split(',') if e.strip()}:
        return 'failed', 'Live event is not authorized by server configuration'
    state_path = Path(os.getenv("AGENTBOOK_STORAGE_STATE", ""))
    if str(state_path) in ("", ".") or not state_path.is_file():
        return "failed", "Authenticated AgentBook state is missing"
    submitted = False
    stage = 'browser_start'
    def failure(kind):
        timings['failure_stage'] = stage
        timings['failure_kind'] = kind
    try:
        async with _ticket_context(lease) as (context,page):
            page.set_default_timeout(5000)
            def observe_response(response):
                if (urlsplit(response.url).hostname == "agentbook.com"
                        and response.status == 401
                        and response.request.resource_type in ("document", "xhr", "fetch")):
                    page._agentbook_unauthorized = True
            if not getattr(page, '_agentbook_observed', False):
                page.on("response", observe_response)
                page._agentbook_observed = True
            timings["browser_start_ms"] = round((time.perf_counter() - began) * 1000)
            async def verify():
                if search_first:
                    return await _verify_persisted_attendance(context, event, ticket, timings, search_first=True)
                return await _verify_persisted_attendance(context, event, ticket, timings)
            try:
                if search_first:
                    search_start=time.perf_counter()
                    try:
                        stage='search_prepare'
                        prepare_start=time.perf_counter()
                        try:
                            await _prepare_search_page(page,event,getattr(lease,'previous_ticket',None))
                        finally:
                            timings['prepare_ms']=round((time.perf_counter()-prepare_start)*1000)
                        stage='ticket_search'
                        try:
                            modal=await _open_search_ticket_modal(page,ticket,timings)
                        except SearchUnavailable:
                            await _ensure_agentbook_session(page)
                            if await page.locator('.modal-content:visible').count():
                                raise CheckinError('Unexpected modal before QR fallback; no attendance changed')
                            stage='qr_open'
                            await page.goto(url,wait_until='domcontentloaded',timeout=30000)
                            modal=await _open_ticket_modal(page,ticket,timings)
                            timings['qr_fallback_used']=True
                    finally:
                        timings['search_ms']=round((time.perf_counter()-search_start)*1000)
                else:
                    stage='search_prepare'
                    instance_start=time.perf_counter()
                    await page.goto('https://agentbook.com/app',wait_until='domcontentloaded',timeout=30000)
                    await _ensure_cornerstone_instance(page)
                    timings['instance_ms']=round((time.perf_counter()-instance_start)*1000)
                    stage='qr_open'
                    navigation_start=time.perf_counter()
                    await page.goto(url,wait_until='domcontentloaded',timeout=30000)
                    await _ensure_agentbook_session(page)
                    timings['navigation_ms']=round((time.perf_counter()-navigation_start)*1000)
                    modal=await _open_ticket_modal(page,ticket,timings)
            except AlreadyPresent:
                stage='verify_before'
                if await verify() != 'present':
                    raise CheckinError('Independent attendance read disagrees — manual review required')
                return 'already_present', f'Independently verified already present; no submission attempted. {summary()}'
            except Exception:
                await _ensure_agentbook_session(page)
                raise
            await _ensure_agentbook_session(page)
            # QR may open a ticket modal for an already-present registration.
            # Read saved status before requiring any submission control.
            stage='verify_before'
            before = await verify()
            if before == 'present':
                return 'already_present', f'Independently verified already present; no submission attempted. {summary()}'
            stage='modal_validation'
            # A :visible locator can resolve to a replacement after read-back.
            # Recheck exact ticket for inspect AND live before using its controls.
            modal = await _modal_for_ticket(page, ticket)
            if modal is None:
                raise CheckinError('Attendance modal disappeared during independent verification; no attendance changed')
            submit = modal.locator('button[type="submit"][form="mark-as-present-form"]')
            if await submit.count() != 1 or (await submit.inner_text()).strip() != "Mark as Present":
                raise CheckinError("Cannot uniquely identify confirmation INSIDE attendance modal")
            if mode == "inspect":
                return "inspected", f"Matched exact ticket via {timings['modal_path']}; Cornerstone verified; NOT submitted. {summary()}"
            await _ensure_agentbook_session(page)
            # Instance and saved status were verified on a separate page.
            if await _modal_for_ticket(page, ticket) is None:
                raise CheckinError('Attendance modal changed before submission; no attendance changed')
            # Trial click checks Playwright actionability without submitting.
            # If blocked, stop before ANY real click and capture an actionable report.
            stage='submit_trial'
            trial_start = time.perf_counter()
            try:
                await submit.click(trial=True, timeout=3500)
            except Exception as exc:
                timings["submit_trial_ms"] = round((time.perf_counter() - trial_start) * 1000)
                failure('blocked')
                path = await _capture_submit_diagnostic(page, submit, ticket, "blocked")
                return "review", (
                    f"BEFORE SUBMIT — Confirmation button is not clickable: "
                    f"{type(exc).__name__}. "
                    f"Local diagnostic: {path}. {summary()}"
                )
            timings["submit_trial_ms"] = round((time.perf_counter() - trial_start) * 1000)
            await _ensure_agentbook_session(page)
            if await _modal_for_ticket(page, ticket) is None:
                raise CheckinError('Attendance modal disappeared before submission; no attendance changed')
            stage='submit_confirmation'
            submitted = True
            status, message = await _submit_once(
                submit, timings,
                verify=verify,
            )
            if status in ('review','session_expired'):
                failure('session_expired' if status=='session_expired' else 'uncertain')
            return status, f"{message} {summary()}"
    except SessionExpired:
        failure('session_expired')
        tag='AFTER SUBMIT ATTEMPT — Outcome uncertain. ' if submitted else ''
        return "session_expired", f"{tag}AgentBook session expired — login required. {summary()}"
    except CheckinError as exc:
        failure('guard')
        tag = "AFTER SUBMIT ATTEMPT — " if submitted else "BEFORE SUBMIT — "
        return 'review', f'{tag}{exc}. {summary()}'
    except Exception as exc:
        failure('timeout' if isinstance(exc,(TimeoutError,PlaywrightTimeoutError)) else 'error')
        tag = "AFTER SUBMIT ATTEMPT — " if submitted else "BEFORE SUBMIT — "
        return "review", f"{tag}AgentBook needs review: {type(exc).__name__}. {summary()}"


@asynccontextmanager
async def _ticket_context(lease=None):
    if lease is not None:
        yield lease.context,lease.page
        return
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=os.getenv('AGENTBOOK_HEADLESS','true').lower()=='true')
        try:
            context=await browser.new_context(storage_state=os.environ['AGENTBOOK_STORAGE_STATE'])
            yield context,await context.new_page()
        finally:
            await browser.close()


async def _goto_initialized_event(page,event):
    """Wait passively for the observed event-details load; never call its API.

    DOMContentLoaded precedes event hydration, which resets Attendees and removes
    rows/modals. The observed details response must finish before UI selection.
    """
    import asyncio
    event_url=f'https://agentbook.com/app/events/{event}'
    details_path=f'/api/proxy/acc/events/details/{event}'
    def matches(response):
        parts=urlsplit(response.url)
        return (parts.scheme=='https' and parts.netloc=='agentbook.com'
                and parts.path==details_path
                and response.request.resource_type in ('xhr','fetch'))
    async with asyncio.timeout(30):
        async with page.expect_response(matches,timeout=15000) as response_info:
            await page.goto(event_url,wait_until='domcontentloaded',timeout=30000)
        response=await response_info.value
        if response.status==401:
            raise SessionExpired('AgentBook session expired — login required')
        if response.status!=200:
            raise CheckinError('AgentBook event initialization failed; no attendance changed')
        if await response.finished() is not None:
            raise CheckinError('AgentBook event initialization interrupted; no attendance changed')
        # Let the completed response's React render commit before selecting a tab.
        await page.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
        await _ensure_agentbook_session(page)
        if page.url!=event_url:
            raise CheckinError('Event page changed during initialization; no attendance changed')


async def _prepare_search_page(page,event,previous_ticket=None):
    event_url=f'https://agentbook.com/app/events/{event}'
    visible_modals=await page.locator('.modal-content:visible').count()
    if visible_modals:
        if visible_modals!=1 or previous_ticket is None or await _modal_for_ticket(page,previous_ticket) is None:
            raise CheckinError('Unexpected modal before next ticket; no attendance changed')
        # Only discard our known prior ticket modal, by query-free navigation.
        await _goto_initialized_event(page,event)
    if page.url != event_url:
        await page.goto('https://agentbook.com/app',wait_until='domcontentloaded',timeout=30000)
        await _ensure_cornerstone_instance(page)
        await _goto_initialized_event(page,event)
    else:
        await _ensure_cornerstone_instance(page)
    await _ensure_agentbook_session(page)


async def _search_ticket_status(page,ticket,timeout_ms=5000):
    for attempt in range(2):
        await _ensure_agentbook_session(page)
        if await page.locator('.modal-content:visible').count():
            raise CheckinError('Unexpected modal during ticket search')
        tabs=page.get_by_role('button',name=re.compile(r'^Attendees(?:\s|$)',re.I))
        await tabs.wait_for(state='visible',timeout=5000)
        if await tabs.count()!=1:
            raise CheckinError('Attendees tab missing/ambiguous during search')
        await tabs.click(timeout=5000)
        search=page.get_by_placeholder('Search by name or ticket number',exact=True)
        count=await search.count()
        if count>1:raise CheckinError('Ticket search is ambiguous')
        if count==0:raise SearchUnavailable('Ticket search unavailable')
        try:
            # Event hydration can remove the control even after count() succeeded.
            # Clearing/filling/search reads are read-only and share one recovery.
            await search.fill('',timeout=5000)
            await _wait_roster_ready(page,timeout_ms=timeout_ms)
            await search.fill(ticket,timeout=5000)
            reading=await _read_ticket_status(page,ticket,timeout_ms=timeout_ms,with_column=True)
            await _ensure_agentbook_session(page)
            if await search.input_value()==ticket:
                return reading
        except (AttendanceUnavailable, PlaywrightTimeoutError) as exc:
            await _ensure_agentbook_session(page)
            if await page.locator('.modal-content:visible').count():
                raise CheckinError('Unexpected modal during search recovery; no attendance changed') from None
            if isinstance(exc, PlaywrightTimeoutError):
                count=await search.count()
                # A present/visible blocked control or ambiguous DOM is not proof
                # of hydration. Never retry its action or bypass an overlay.
                if count>1 or (count==1 and await search.is_visible()):
                    raise
                if attempt==1:
                    raise SearchUnavailable('Search control disappeared after bounded recovery') from None
        # Hydration can replace the tab/filter after navigation. Retry this read
        # once by reselecting Attendees and refilling; never retry a submission.
    # A failed search must not poison the QR fallback's event/modal lookup.
    if await page.locator('.modal-content:visible').count():
        raise CheckinError('Unexpected modal after ticket search')
    await page.get_by_placeholder('Search by name or ticket number',exact=True).fill('',timeout=5000)
    raise SearchUnavailable('No exact ticket result after bounded search')


async def _open_search_ticket_modal(page,ticket,timings):
    event_url=page.url
    for attempt in range(2):
        reading=await _search_ticket_status(page,ticket)
        timings['modal_path']='search'
        if reading['status']=='present':
            raise AlreadyPresent('Search independently needs no new submission')
        try:
            return await _open_exact_roster_modal(page,ticket,reading)
        except RosterChangedBeforeClick:
            if attempt==1:
                raise CheckinError('Roster changed again before row click; manual review required') from None
            await _ensure_agentbook_session(page)
            if page.url!=event_url:
                raise CheckinError('Event page changed during row preparation; no attendance changed') from None
            if await page.locator('.modal-content:visible').count():
                raise CheckinError('Unexpected modal during row preparation; no attendance changed') from None
            # The only failed operation was native scrolling. Re-read exact
            # search/row/header on the same event; never repeat a row click.
            timings['row_refreshes']=1


async def _wait_roster_ready(page,timeout_ms=5000):
    import asyncio
    deadline=time.perf_counter()+timeout_ms/1000
    while time.perf_counter()<deadline:
        await _ensure_agentbook_session(page)
        ready=await page.evaluate("""()=>{
            const visible=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
            const headers=[...document.querySelectorAll('[role=columnheader]')].filter(visible);
            const ticket=headers.filter(e=>e.getAttribute('data-column-id')==='2'&&e.innerText.trim().replace(/[▲▼]/g,'').trim()==='Ticket Number');
            const present=headers.filter(e=>e.innerText.trim()==='Present');
            if(ticket.length>1||present.length>1)return 'ambiguous';
            return ticket.length===1&&present.length===1&&[...document.querySelectorAll('[role=cell][data-column-id="2"]')].some(visible)?'ready':'waiting';
        }""")
        if ready=='ambiguous':raise CheckinError('Ticket or attendance columns are ambiguous; no attendance changed')
        if ready=='ready':return
        await asyncio.sleep(.05)
    raise AttendanceUnavailable('Roster not ready before search')
