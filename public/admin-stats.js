import { requestJson } from './session.js';

const ALL_EVENTS = '*';
const number = new Intl.NumberFormat();
const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const localDateTime = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
});

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function labelInterval(seconds) {
  const [unit, divisor] = seconds < 3600 ? ['minute', 60] : seconds < 86_400 ? ['hour', 3600] : ['day', 86_400];
  return `${number.format(seconds / divisor)}-${unit} intervals · Local scan time`;
}

function intervalRange(start, seconds) {
  return localDateTime.formatRange(new Date(start * 1000), new Date((start + seconds) * 1000));
}

function timeline(buckets, interval, peakIndex) {
  const chart = element('div', 'stats-chart');
  const bars = element('div', 'stats-bars');
  bars.setAttribute('role', 'group');
  bars.setAttribute('aria-label', 'Check-ins by interval');
  const y = element('div', 'stats-y-axis');
  y.setAttribute('aria-hidden', 'true');
  const peak = buckets[peakIndex].count;
  const tick = Math.ceil(peak / 4);
  for (let value = tick * 4; value >= 0; value -= tick) y.append(element('span', '', number.format(value)));
  const x = element('div', 'stats-x-axis');
  x.setAttribute('aria-hidden', 'true');
  const first = new Date(buckets[0].start * 1000);
  const last = new Date(buckets.at(-1).start * 1000);
  const axis = first.toDateString() === last.toDateString() ? time : date;
  const ticks = buckets.length > 2 ? [0, Math.floor(buckets.length / 2), buckets.length - 1] : buckets.map((_, index) => index);
  for (const index of ticks) x.append(element('span', '', axis.format(new Date(buckets[index].start * 1000))));

  const detail = element('p', 'stats-chart-detail');
  detail.setAttribute('aria-live', 'polite');
  const labels = buckets.map(({ start, count }) => `${intervalRange(start, interval)} · ${number.format(count)} ${count === 1 ? 'check-in' : 'check-ins'}`);
  const buttons = buckets.map(({ count }, index) => {
    const button = element('button', 'stats-bar');
    button.type = 'button';
    button.setAttribute('aria-label', labels[index]);
    button.title = labels[index];
    const fill = element('span');
    fill.style.height = `${count / (tick * 4) * 100}%`;
    button.append(fill);
    button.addEventListener('click', () => select(index));
    return button;
  });
  let selected;
  function select(index) {
    if (selected !== undefined) {
      buttons[selected].tabIndex = -1;
      buttons[selected].setAttribute('aria-pressed', 'false');
    }
    selected = index;
    buttons[index].tabIndex = 0;
    buttons[index].setAttribute('aria-pressed', 'true');
    detail.textContent = labels[index];
  }
  for (const button of buttons) {
    button.tabIndex = -1;
    button.setAttribute('aria-pressed', 'false');
    bars.append(button);
  }
  bars.addEventListener('keydown', (event) => {
    const destinations = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: buttons.length - 1 };
    if (!Object.hasOwn(destinations, event.key)) return;
    event.preventDefault();
    const index = Math.max(0, Math.min(destinations[event.key], buttons.length - 1));
    select(index);
    buttons[index].focus();
  });
  select(peakIndex);
  chart.append(y, bars, x);
  return [chart, detail];
}

export function setupAdminStats(onSessionError) {
  const event = document.querySelector('#stats-event');
  const refresh = document.querySelector('#refresh-stats');
  const message = document.querySelector('#stats-message');
  const content = document.querySelector('#stats-content');
  const total = document.querySelector('#stats-total');
  const stationCount = document.querySelector('#stats-station-count');
  const peakMetric = document.querySelector('#stats-peak-metric');
  const peak = document.querySelector('#stats-peak');
  const peakTime = document.querySelector('#stats-peak-time');
  const interval = document.querySelector('#stats-interval-label');
  const chart = document.querySelector('#stats-timeline');
  const stations = document.querySelector('#stats-stations');
  let requestId = 0;

  function updateEvents(ids) {
    const selected = event.value;
    const choices = [...ids];
    if (selected !== ALL_EVENTS && !choices.includes(selected || null)) choices.push(selected || null);
    event.replaceChildren(new Option('All events', ALL_EVENTS),
      ...choices.map((id) => new Option(id ?? 'Unassigned event', id ?? '')));
    event.value = selected;
  }

  function show(data) {
    updateEvents(data.eventIds);
    if (!data.total) {
      message.textContent = 'No accepted check-ins for this selection.';
      return;
    }
    total.textContent = number.format(data.total);
    stationCount.textContent = number.format(data.stations.length);
    peakMetric.hidden = !data.buckets.length;
    if (data.buckets.length) {
      const max = data.buckets.reduce((best, bucket, index) => bucket.count > data.buckets[best].count ? index : best, 0);
      const busiest = data.buckets[max];
      const tied = data.buckets.filter(({ count }) => count === busiest.count).length;
      peak.textContent = number.format(busiest.count);
      peakTime.textContent = intervalRange(busiest.start, data.intervalSeconds) +
        (tied > 1 ? ` · ${number.format(tied)} intervals tied` : '');
      interval.textContent = labelInterval(data.intervalSeconds);
      chart.replaceChildren(...timeline(data.buckets, data.intervalSeconds, max));
    } else {
      interval.textContent = '';
      chart.replaceChildren(element('p', 'stats-note', 'Scan times are unavailable for this selection.'));
    }
    stations.replaceChildren(...data.stations.map(({ stationId, count }) => {
      const row = element('tr');
      const station = element('td', 'stats-station-id');
      station.append(stationId.slice(0, 16), element('wbr'), stationId.slice(16));
      row.append(station, element('td', '', number.format(count)),
        element('td', '', percent.format(count / data.total)));
      return row;
    }));
    const missing = data.total - data.buckets.reduce((sum, bucket) => sum + bucket.count, 0);
    message.textContent = missing ? `${number.format(missing)} ${missing === 1 ? 'check-in has no plottable scan time.' : 'check-ins have no plottable scan time.'}` : '';
    content.hidden = false;
  }

  async function load() {
    const id = ++requestId;
    const query = event.value === ALL_EVENTS ? '' : `?${new URLSearchParams({ event: event.value })}`;
    content.hidden = true;
    message.textContent = 'Loading check-ins…';
    refresh.disabled = true;
    try {
      const data = await requestJson(`/api/admin/stats${query}`);
      if (id === requestId) show(data);
    } catch (error) {
      if (id !== requestId) return;
      if (error.status === 401 || error.status === 503) onSessionError(error.message);
      else message.textContent = 'Could not load stats. Try refreshing.';
    } finally {
      if (id === requestId) refresh.disabled = false;
    }
  }

  event.addEventListener('change', load);
  refresh.addEventListener('click', load);
  return {
    load,
    reset() {
      requestId++;
      refresh.disabled = false;
      event.replaceChildren(new Option('All events', ALL_EVENTS));
      message.textContent = '';
      content.hidden = true;
      for (const node of [total, stationCount, peak, peakTime, interval, chart, stations]) node.replaceChildren();
    },
  };
}
