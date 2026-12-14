import { attendanceLabel } from './attendance-ui.js';
import { SCAN_OUTCOMES } from './ticket.js';

const columns = [
  { key: 'ticketId', label: 'Ticket ID' },
  { key: 'eventId', label: 'Event ID' },
  { key: 'scannedAt', label: 'Scanned', date: true },
  { key: 'outcome', label: 'Result' },
  { key: 'attendanceStatus', label: 'AgentBook attendance', sortable: false },
  { key: 'receivedAt', label: 'Received', date: true },
  { key: 'stationId', label: 'Station ID', identifier: true },
  { key: 'scanId', label: 'Scan ID', identifier: true },
];
const defaultColumns = ['ticketId', 'eventId', 'scannedAt', 'outcome', 'attendanceStatus'];
const preferenceKey = 'scanner-admin-log-view';
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });
const numbers = new Intl.NumberFormat();

function createOption(label, value) {
  const option = document.createElement('label');
  const tick = document.createElement('input');
  tick.type = 'checkbox';
  tick.value = value;
  option.append(tick, label);
  return option;
}

export function setupLogTable(onFilterChange) {
  const headings = document.querySelector('#log-headings');
  const rows = document.querySelector('#central-scans');
  const count = document.querySelector('#log-count');
  const sort = document.querySelector('#log-sort');
  const directionButton = document.querySelector('#log-direction');
  const duplicates = document.querySelector('#hide-duplicates');
  const columnOptions = document.querySelector('#column-options');
  const eventOptions = document.querySelector('#event-options');
  const eventLabel = document.querySelector('#event-filter-label');
  const resetEvents = document.querySelector('#reset-events');
  const popovers = [...document.querySelectorAll('.admin-popover')];
  const selected = new Set();
  let entries = [];
  let selectable = [];
  let direction = 'desc';
  let preferences;
  try { preferences = JSON.parse(localStorage.getItem(preferenceKey)); } catch { /* Use the defaults. */ }
  const showColumns = columns.filter(({ key }) => Array.isArray(preferences?.columns) && preferences.columns.includes(key));
  const visible = new Set(showColumns.length ? showColumns.map(({ key }) => key) : defaultColumns);

  sort.add(new Option('Log order', 'sequence'));
  for (const { key, label, sortable } of columns) {
    if (sortable !== false) sort.add(new Option(label, key));
    columnOptions.append(createOption(label, key));
  }
  if ([...sort.options].some(({ value }) => value === preferences?.sort)) sort.value = preferences.sort;
  if (preferences?.direction === 'asc') direction = 'asc';

  function savePreferences() {
    try { localStorage.setItem(preferenceKey, JSON.stringify({ columns: [...visible], sort: sort.value, direction })); }
    catch { /* Keep the current view for this page. */ }
  }

  function renderHeadings() {
    const active = document.activeElement?.dataset.sortColumn;
    const displayed = columns.filter(({ key }) => visible.has(key));
    headings.replaceChildren();
    directionButton.textContent = direction === 'asc' ? 'Ascending' : 'Descending';
    directionButton.setAttribute('aria-label', `Sort direction: ${directionButton.textContent}. Change direction`);
    for (const { key, label, sortable } of displayed) {
      const heading = document.createElement('th');
      heading.scope = 'col';
      if (key === sort.value) heading.setAttribute('aria-sort', direction === 'asc' ? 'ascending' : 'descending');
      if (sortable === false) {
        heading.textContent = label;
        headings.append(heading);
        continue;
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sort-heading';
      button.textContent = label;
      button.dataset.sortColumn = key;
      heading.append(button);
      headings.append(heading);
      if (active === key) button.focus();
    }
    for (const tick of columnOptions.querySelectorAll('input')) {
      tick.checked = visible.has(tick.value);
      tick.disabled = tick.checked && visible.size === 1;
    }
  }

  function renderRows() {
    const displayed = columns.filter(({ key }) => visible.has(key));
    rows.replaceChildren();
    for (const entry of entries) {
      const row = rows.insertRow();
      for (const { key, date, identifier } of displayed) {
        const cell = row.insertCell();
        cell.dataset.column = key;
        if (identifier || key === 'ticketId') cell.className = 'ticket-value';
        if (key === 'outcome') {
          const badge = document.createElement('span');
          badge.className = 'row-state';
          badge.dataset.outcome = entry.outcome;
          badge.textContent = SCAN_OUTCOMES[entry.outcome];
          cell.append(badge);
        } else if (key === 'attendanceStatus') {
          cell.textContent = attendanceLabel(entry.attendanceStatus);
        } else if (date) {
          const timestamp = new Date(entry[key]);
          const time = document.createElement('time');
          time.dateTime = entry[key];
          const day = document.createElement('span');
          day.textContent = dateFormat.format(timestamp);
          const clock = document.createElement('span');
          clock.textContent = timeFormat.format(timestamp);
          time.append(day, clock);
          cell.append(time);
        } else {
          cell.textContent = entry[key] ?? 'Unassigned';
        }
      }
    }
  }

  function updateEventLabel() {
    eventLabel.textContent = selected.size ? `Events (${selected.size})` : 'All events';
    resetEvents.disabled = selected.size === 0;
  }

  function setEvents(ids) {
    const available = [...new Set([...ids.map((id) => id ?? ''), ...selected])];
    if (available.length === selectable.length && available.every((id, index) => id === selectable[index])) return;
    selectable = available;
    eventOptions.replaceChildren();
    if (!available.length) eventOptions.textContent = 'No event IDs in the log.';
    for (const id of available) {
      const option = createOption(id || 'Unassigned', id);
      option.firstChild.checked = selected.has(id);
      eventOptions.append(option);
    }
  }

  function changeSort(key, reverse) {
    direction = reverse ? (direction === 'asc' ? 'desc' : 'asc') :
      ['sequence', 'scannedAt', 'receivedAt'].includes(key) ? 'desc' : 'asc';
    sort.value = key;
    savePreferences();
    renderHeadings();
    onFilterChange();
  }

  sort.addEventListener('change', () => changeSort(sort.value, false));
  directionButton.addEventListener('click', () => changeSort(sort.value, true));
  headings.addEventListener('click', (event) => {
    const key = event.target.closest('[data-sort-column]')?.dataset.sortColumn;
    if (key) changeSort(key, key === sort.value);
  });
  duplicates.addEventListener('change', onFilterChange);
  columnOptions.addEventListener('change', ({ target }) => {
    if (target.checked) visible.add(target.value);
    else visible.delete(target.value);
    savePreferences();
    renderHeadings();
    renderRows();
  });
  eventOptions.addEventListener('change', ({ target }) => {
    if (target.checked) selected.add(target.value);
    else selected.delete(target.value);
    updateEventLabel();
    onFilterChange();
  });
  resetEvents.addEventListener('click', () => {
    selected.clear();
    for (const tick of eventOptions.querySelectorAll('input')) tick.checked = false;
    updateEventLabel();
    onFilterChange();
  });
  for (const popover of popovers) {
    popover.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !popover.open) return;
      event.preventDefault();
      popover.open = false;
      popover.querySelector('summary').focus();
    });
  }
  function closeOtherMenus(event) {
    for (const popover of popovers) if (!popover.contains(event.target)) popover.open = false;
  }
  document.addEventListener('click', closeOtherMenus);
  document.addEventListener('focusin', closeOtherMenus);

  renderHeadings();
  updateEventLabel();
  eventOptions.textContent = 'No event IDs in the log.';

  return {
    query() {
      const params = new URLSearchParams({ sort: sort.value, direction });
      if (duplicates.checked) params.set('hideDuplicates', '1');
      for (const id of selected) params.append('event', id);
      return params;
    },
    show(page, append) {
      entries = append ? [...entries, ...page.entries] : page.entries;
      setEvents(page.eventIds);
      renderRows();
      count.textContent = `${numbers.format(entries.length)} of ${numbers.format(page.matching)} matching scans shown`;
      count.hidden = false;
    },
    clear(resetEvents = false) {
      entries = [];
      rows.replaceChildren();
      count.hidden = true;
      if (resetEvents) {
        selected.clear();
        setEvents([]);
        updateEventLabel();
        for (const popover of popovers) popover.open = false;
      }
    },
  };
}
