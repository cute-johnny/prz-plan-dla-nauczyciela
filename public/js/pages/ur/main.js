// Zakładka „Pielęgniarstwo UR”: plan z arkuszy XLSX Uniwersytetu Rzeszowskiego w siatce jak plan PRZ.
// Tylko podgląd: bez okienek i szukania terminów.
import { $, J as fetchJson, el } from '../../lib/dom.js';
import { animateAgendaTabSwitch, animateDetailClose, animateDetailOpen } from '../plan/motion.js';
import { eventsFor, isCurrentWeek, layoutLanes, pickWeek, shortDate, splitText, timeRange, todayIso, toMinutes } from './logic.js';

const KIND_LETTER = { W: 'W', C: 'Ć', L: 'L' };
const KIND_LABEL = [['W', 'Wykład'], ['C', 'Ćwiczenia, seminarium'], ['L', 'Laboratorium, CSM'], ['O', 'Inne']];
const STORE = { plan: 'ur.plan', group: 'ur.group', cache: 'ur.cache.v1' };

const state = { plans: [], plan: null, group: 0, week: 0, mobileDay: null };
const detailPanel = $('#det');
let detailOpener = null;

const remember = (key, value) => { try { localStorage.setItem(key, value); } catch { /* tryb prywatny */ } };
const recall = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const rowHeight = () => parseInt(getComputedStyle(document.documentElement).getPropertyValue('--h')) || 46;
const hhmm = (minutes) => Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0');
const kindBadge = (kind) => (KIND_LETTER[kind] ? el('span', 'kl', KIND_LETTER[kind]) : null);
const groupName = (index) => 'Grupa ' + state.plan.groups[index];
const unit = (week) => (week.kind === 'zjazd' ? 'zjazd' : 'tydzień');

function weekTitle(week) {
  const dates = week.days.map((day) => day.date).filter(Boolean).sort();
  return week.label + (dates.length ? ' · ' + shortDate(dates[0]) + '–' + shortDate(dates.at(-1)) : '');
}

function eventLabel(event, day) {
  return splitText(event.text).title + ', ' + day.name + ' ' + shortDate(day.date) + ', ' + event.from + '–' + event.to;
}

// --- okno szczegółów ---
function hideDetail() {
  animateDetailClose(detailPanel);
  if (detailOpener?.isConnected) detailOpener.focus();
  detailOpener = null;
}

function showDetail(event, day, opener) {
  detailOpener = opener;
  const { title, rest } = splitText(event.text);
  const heading = el('h3', null, title);
  heading.id = 'dt';
  const list = el('dl');
  const groups = event.groups.length === state.plan.groups.length ? 'wszystkie' : event.groups.map((g) => state.plan.groups[g]).join(', ');
  for (const [label, value] of [
    ['Termin', day.name + ' ' + shortDate(day.date) + ', ' + event.from + '–' + event.to],
    ['Grupy', groups],
    ['Opis', rest.join('\n')],
  ])
    if (value) list.append(el('dt', null, label), el('dd', null, value));
  list.querySelectorAll('dd').forEach((dd) => (dd.style.whiteSpace = 'pre-line'));
  const content = $('#dc');
  content.replaceChildren(heading, list);
  if (day.note) content.append(el('p', 'note', day.note));
  if (state.plan.url) {
    const source = el('div', 'det-src');
    source.append(el('span', null, 'Arkusz UR:'), sourceLink(state.plan.url, 'Oryginał XLSX'));
    content.append(source);
  }
  animateDetailOpen(detailPanel, opener, detailPanel.hidden);
  $('#dx').focus({ preventScroll: true });
}

function sourceLink(url, text) {
  const link = el('a', 'src-link', text);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

// --- pasek źródła danych ---
function renderTrustBar() {
  const bar = $('#srcbar');
  const plan = state.plan;
  bar.hidden = false;
  bar.replaceChildren(el('span', 'trust-dot'));
  const live = plan.source === 'db';
  bar.classList.toggle('stale', !live);
  const when = plan.fetched_at ? new Date(plan.fetched_at) : null;
  const time = when && !isNaN(when) ? shortDate(todayIso(when)) + ' ' + hhmm(when.getHours() * 60 + when.getMinutes()) : '';
  const status = el('span', null, (live ? 'Dane z UR' : 'Kopia UR') + (time ? ' · ' + time : ''));
  status.title = live
    ? 'Plan ze strony Uniwersytetu Rzeszowskiego, sprawdzanej codziennie; godzina pobrania arkusza'
    : 'Baza planów jest chwilowo niedostępna: pokazujemy kopię arkusza dołączoną do aplikacji' + (time ? ' z ' + time : '');
  bar.append(status);
  if (plan.url) bar.append(document.createTextNode('·'), sourceLink(plan.url, 'Oryginał na UR'));
}

function renderLegend(events) {
  const legend = $('#legend');
  const kinds = new Set(events.map((event) => event.kind));
  legend.replaceChildren();
  for (const [kind, label] of KIND_LABEL) {
    if (!kinds.has(kind)) continue;
    const swatch = el('i', null, KIND_LETTER[kind] ?? null);
    const entry = el('span', 'k-' + kind);
    entry.append(swatch, label);
    legend.append(entry);
  }
}

// --- siatka tygodnia (komputer) i agenda dnia (telefon) ---
function renderWeek() {
  const plan = state.plan,
    week = plan.weeks[state.week],
    today = todayIso(),
    current = isCurrentWeek(week, today);
  const events = eventsFor(week, state.group);
  const [axisFrom, axisTo] = timeRange(plan, state.group);
  const pxPerMinute = rowHeight() / 45;
  const height = (axisTo - axisFrom) * pxPerMinute;
  const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();

  const box = el('section', 'card' + (current ? ' cur' : ''));
  const header = el('div', 'card-h');
  const title = el('h2', null, weekTitle(week));
  if (current) title.append(' ', el('span', 'pill now', 'teraz'));
  header.append(title, el('p', null, events.length ? events.length + ' zajęć' : 'Brak zajęć w tym ' + (week.kind === 'zjazd' ? 'zjeździe' : 'tygodniu')));
  box.append(header);

  const dayEvents = (day) => events.filter((event) => event.day === day.day);
  const grid = el('div', 'grid');
  grid.style.gridTemplateColumns =
    '46px ' + week.days.map((day) => (dayEvents(day).length ? 'minmax(0,1fr)' : 'minmax(0,.45fr)')).join(' ');
  grid.append(el('div'));
  for (const day of week.days) {
    const isToday = day.date === today;
    const dayHeader = el('div', 'dh' + (isToday ? ' today' : ''), day.name + ' ' + shortDate(day.date));
    if (day.note) dayHeader.title = day.note;
    grid.append(dayHeader);
  }
  const times = el('div', 'times');
  times.style.height = height + 'px';
  for (let minute = axisFrom; minute < axisTo; minute += 60) {
    const label = el('div', null, hhmm(minute));
    label.style.top = (minute - axisFrom) * pxPerMinute + 'px';
    times.append(label);
  }
  grid.append(times);

  for (const day of week.days) {
    const isToday = day.date === today;
    const column = el('div', 'col' + (isToday ? ' today' : ''));
    column.style.height = height + 'px';
    for (let minute = axisFrom + 60; minute < axisTo; minute += 60) {
      const line = el('i');
      line.style.top = (minute - axisFrom) * pxPerMinute + 'px';
      column.append(line);
    }
    const items = dayEvents(day).map((event) => ({ event, start: toMinutes(event.from), end: toMinutes(event.to) }));
    for (const { event, start, end, lane, n } of layoutLanes(items)) {
      const past = day.date < today || (isToday && end <= nowMinutes);
      const now = isToday && start <= nowMinutes && nowMinutes < end;
      const button = el('button', 'ev k-' + event.kind + (past ? ' past' : '') + (now ? ' now-ev' : ''));
      button.type = 'button';
      button.title = eventLabel(event, day);
      button.setAttribute('aria-label', eventLabel(event, day));
      const tileHeight = (end - start) * pxPerMinute;
      button.style.top = (start - axisFrom) * pxPerMinute + 2 + 'px';
      button.style.height = tileHeight - 4 + 'px';
      button.style.left = `calc(${(lane / n) * 100}% + ${lane ? 2 : 0}px)`;
      button.style.width = `calc(${100 / n}% - ${n > 1 ? 2 : 0}px)`;
      button.style.setProperty('--lines', Math.max(1, Math.min(4, Math.floor((tileHeight - 47) / 17.5))));
      const { title: subject, rest } = splitText(event.text);
      const timeRow = el('span', 'tm tm-row');
      timeRow.append(el('span', 'tm-t', event.from + '–' + event.to));
      const place = el('span', null, rest.at(-1) ?? '');
      const badge = kindBadge(event.kind);
      if (badge) place.prepend(badge, ' ');
      button.append(el('b', null, subject), timeRow, place);
      button.onclick = () => showDetail(event, day, button);
      column.append(button);
    }
    grid.append(column);
  }
  box.append(grid, renderAgenda(week, events, today));
  return box;
}

function renderAgenda(week, events, today) {
  const days = week.days;
  if (!days.some((day) => day.day === state.mobileDay))
    state.mobileDay = (days.find((day) => day.date === today) ?? days.find((day) => events.some((e) => e.day === day.day)) ?? days[0]).day;
  let active = state.mobileDay;
  const agenda = el('div', 'agenda');
  const bar = el('div', 'ag-days');
  bar.setAttribute('role', 'tablist');
  bar.setAttribute('aria-label', 'Dni: ' + week.label);
  bar.style.gridTemplateColumns = `repeat(${days.length},minmax(0,1fr))`;
  const indicator = el('span', 'ag-indicator');
  indicator.setAttribute('aria-hidden', 'true');
  indicator.style.width = `calc((100% - var(--ag-pad) * 2 - var(--ag-gap) * ${days.length - 1}) / ${days.length})`;
  bar.append(indicator);
  const stage = el('div', 'ag-stage');
  const buttons = new Map(),
    panels = new Map();
  const index = (dayNumber) => days.findIndex((day) => day.day === dayNumber);
  bar.style.setProperty('--ag-idx', String(index(active)));

  const select = (dayNumber, focus = false) => {
    if (dayNumber === active) return;
    const direction = index(dayNumber) > index(active) ? 1 : -1;
    const previous = panels.get(active);
    active = state.mobileDay = dayNumber;
    bar.style.setProperty('--ag-idx', String(index(dayNumber)));
    for (const [d, button] of buttons) {
      button.classList.toggle('on', d === dayNumber);
      button.setAttribute('aria-selected', String(d === dayNumber));
      button.tabIndex = d === dayNumber ? 0 : -1;
    }
    if (focus) buttons.get(dayNumber).focus({ preventScroll: true });
    animateAgendaTabSwitch(stage, previous, panels.get(dayNumber), direction);
  };

  days.forEach((day, i) => {
    const has = events.some((event) => event.day === day.day);
    const button = el('button', 'ag-day' + (day.day === active ? ' on' : '') + (day.date === today ? ' today' : '') + (has ? '' : ' empty'), day.name.slice(0, 3));
    button.type = 'button';
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', String(day.day === active));
    button.setAttribute('aria-label', day.name + ' ' + shortDate(day.date) + (has ? '' : ', brak zajęć'));
    button.tabIndex = day.day === active ? 0 : -1;
    button.onclick = () => select(day.day);
    button.onkeydown = (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      select(days[(i + step + days.length) % days.length].day, true);
    };
    buttons.set(day.day, button);
    bar.append(button);

    const panel = el('div', 'ag-panel');
    panel.setAttribute('role', 'tabpanel');
    panel.hidden = day.day !== active;
    const heading = el('h3', null, day.name + ' ' + shortDate(day.date));
    if (day.date === today) heading.append(' ', el('span', 'pill now', 'dziś'));
    const list = el('ul');
    const dayEvents = events.filter((event) => event.day === day.day);
    if (!dayEvents.length) list.append(el('li', 'free', 'Brak zajęć'));
    for (const event of dayEvents) {
      const { title, rest } = splitText(event.text);
      const minutes = new Date().getHours() * 60 + new Date().getMinutes();
      const now = day.date === today && toMinutes(event.from) <= minutes && minutes < toMinutes(event.to);
      const row = el('button', 'row k-' + event.kind + (now ? ' now-ev' : ''));
      row.type = 'button';
      row.setAttribute('aria-label', eventLabel(event, day));
      const time = el('span', 'ag-tm');
      time.append(el('strong', null, event.from), el('span', null, event.to));
      const body = el('span', 'ag-body');
      body.append(el('b', null, title), el('small', null, rest.join(' · ') || '—'));
      row.append(time, body);
      row.onclick = () => showDetail(event, day, row);
      const item = el('li');
      item.append(row);
      list.append(item);
    }
    panel.append(heading, list);
    if (day.note) panel.append(el('p', 'muted', day.note));
    panels.set(day.day, panel);
    stage.append(panel);
  });
  agenda.append(bar, stage);
  return agenda;
}

// --- wybór planu, grupy i tygodnia ---
function fillWeekSelect() {
  const select = $('#week');
  const today = todayIso();
  select.replaceChildren(
    ...state.plan.weeks.map((week, i) => {
      const option = el('option', null, weekTitle(week) + (isCurrentWeek(week, today) ? ' (teraz)' : ''));
      option.value = String(i);
      return option;
    }),
  );
  select.value = String(state.week);
}

function render() {
  const plan = state.plan;
  const week = plan.weeks[state.week];
  const events = eventsFor(week, state.group);
  $('#title').textContent = 'Pielęgniarstwo · ' + groupName(state.group);
  $('#sub').replaceChildren(el('b', null, plan.title), ' · ' + plan.groups.length + ' grup · ' + plan.weeks.length + ' ' + (week.kind === 'zjazd' ? 'zjazdów' : 'tygodni'));
  $('#week').value = String(state.week);
  $('#prev').disabled = state.week === 0;
  $('#next').disabled = state.week === plan.weeks.length - 1;
  $('#prev').setAttribute('aria-label', 'Poprzedni ' + unit(week));
  $('#next').setAttribute('aria-label', 'Następny ' + unit(week));
  renderTrustBar();
  renderLegend(events);
  $('#main').replaceChildren(renderWeek());
}

function applyPlan(id, plan) {
  state.plan = plan;
  remember(STORE.plan, id);
  const savedGroup = Number(recall(STORE.group + '.' + id));
  state.group = Number.isInteger(savedGroup) && savedGroup >= 0 && savedGroup < plan.groups.length ? savedGroup : 0;
  state.week = pickWeek(plan.weeks, todayIso());
  state.mobileDay = null;
  const groupSelect = $('#group');
  groupSelect.replaceChildren(
    ...plan.groups.map((name, i) => {
      const option = el('option', null, name);
      option.value = String(i);
      return option;
    }),
  );
  groupSelect.value = String(state.group);
  fillWeekSelect();
  render();
}

async function loadPlan(id) {
  $('#sub').textContent = 'Wczytuję plan…';
  const plan = await fetchJson('/api/ur/plans/' + encodeURIComponent(id));
  applyPlan(id, plan);
  if (state.plans.length) remember(STORE.cache, JSON.stringify({ plans: state.plans, id, plan }));
}

async function init() {
  const saved = recall(STORE.plan);
  let cached = null;
  try {
    const raw = recall(STORE.cache);
    const parsed = raw && JSON.parse(raw);
    if (parsed && Array.isArray(parsed.plans) && parsed.plan && (!saved || parsed.id === saved)) cached = parsed;
  } catch {}

  // Równoległe pobranie listy i zapamiętanego planu (1 runda zamiast 2).
  const listPromise = fetchJson('/api/ur/plans');
  const savedPlanPromise = saved ? fetchJson('/api/ur/plans/' + encodeURIComponent(saved)).catch(() => null) : null;

  const fillPlans = (plans, selectedId) => {
    state.plans = plans;
    const planSelect = $('#plan');
    planSelect.replaceChildren(
      ...plans.map((plan) => {
        const option = el('option', null, plan.title);
        option.value = plan.id;
        return option;
      }),
    );
    if (selectedId) planSelect.value = selectedId;
  };

  $('#plan').onchange = () => loadPlan($('#plan').value).catch(showError);
  $('#group').onchange = () => {
    state.group = Number($('#group').value);
    remember(STORE.group + '.' + state.plan.id, String(state.group));
    render();
  };
  $('#week').onchange = () => {
    state.week = Number($('#week').value);
    render();
  };
  $('#prev').onclick = () => { state.week = Math.max(0, state.week - 1); render(); };
  $('#next').onclick = () => { state.week = Math.min(state.plan.weeks.length - 1, state.week + 1); render(); };
  $('#dx').onclick = hideDetail;
  $('#det-scrim').onclick = hideDetail;
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !detailPanel.hidden) hideDetail();
  });

  if (cached) {
    fillPlans(cached.plans, cached.id);
    applyPlan(cached.id, cached.plan);
  }

  const { plans } = await listPromise;
  const id = plans.some((plan) => plan.id === saved) ? saved : plans[0]?.id;
  if (!id) {
    fillPlans(plans);
    $('#sub').textContent = 'Brak planów pielęgniarstwa.';
    return;
  }
  fillPlans(plans, id);
  const plan = id === saved && savedPlanPromise ? (await savedPlanPromise) : null;
  if (plan) {
    if (!cached || state.plan?.id === id) applyPlan(id, plan);
    remember(STORE.cache, JSON.stringify({ plans, id, plan }));
  } else {
    await loadPlan(id);
  }
}

function showError(error) {
  $('#sub').textContent = 'Nie udało się wczytać planu: ' + error.message;
  $('#main').replaceChildren(el('div', 'card empty err', 'Plan pielęgniarstwa jest chwilowo niedostępny. Spróbuj odświeżyć stronę.'));
}

init().catch(showError);
