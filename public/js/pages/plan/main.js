// Strona planu: wczytanie grupy, render, widok, selektor grup i start.
import { $, J as fetchJson, el } from '../../lib/dom.js';
import { now } from '../../shared/text.js';
import { state } from './state.js';
import { apiGet } from './api.js';
import { activeCandidate, visibleGhosts } from './candidates.js';
import { formatDuration, gapRunLabel, gapWord, nowInfo, shortGroup, yearAndMajor } from './format.js';
import { gapRuns, longestGap } from './gaps.js';
import { initGroupPicker } from './group-picker.js';
import { activateMobileDay, placeNowLine, renderLegend, renderWeek } from './grid.js';
import { renderTrustBar } from './sources.js';

// Moduły interaktywne ładowane dopiero przy użyciu (brak wodospadu ES modules przy pierwszym malowaniu).
let detailMod, moveMod, reportMod;
const loadDetail = () => (detailMod ??= import('./detail.js'));
const loadMove = () => (moveMod ??= import('./move-panel.js'));
const loadReport = () => (reportMod ??= import('./report-builder.js'));
const maybeRenderMovePanel = () => { if (moveMod) moveMod.renderMovePanel(); };

const BOOT_CACHE_KEY = 'prz-boot-v1';
let bootMeta = null; // { slots, config, groups, exercise_groups } do odświeżania cache po zmianie grupy

function readBootCache() {
  try {
    const raw = localStorage.getItem(BOOT_CACHE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    return d && Array.isArray(d.slots) && Array.isArray(d.timetable) && d.gaps && Array.isArray(d.groups) ? d : null;
  } catch { return null; }
}

function writeBootCache(payload) {
  try { localStorage.setItem(BOOT_CACHE_KEY, JSON.stringify(payload)); } catch {}
}

function recordApiCall(slot, path, data) {
  state.apiCalls[slot] = {
    time: now(),
    path,
    query: '',
    response: JSON.stringify(data).slice(0, 20000),
    parsed: data,
  };
}

// Nagłówek grupy: nazwa, rok i kierunek oraz podsumowanie okienek (#sub).
function renderSummary() {
  const summaryEl = $('#sub'),
    groupName = state.group.replace(/ Automatic Subgroup$/, '');
  $('#title').textContent = groupName;
  const [year, major] = yearAndMajor(groupName);
  $('#gmeta').textContent =
    (year !== '?' ? year + '. rok · ' + major : '') + (state.groupKind === 'C' ? ' · cała grupa' : '');
  const part = (label, count, extra) => {
    const span = el('span');
    span.append(label + ': ', el('b', null, count + ' ' + gapWord(count)), extra ? ' (' + extra + ')' : '');
    return span;
  };
  const separator = () => document.createTextNode(' · ');
  let parts;
  if (state.groupKind === 'C') {
    // cała grupa ćwiczeniowa: osobne podsumowanie dla każdej podgrupy
    parts = state.gaps.subgroups.map((subgroupGaps) => {
      const longest = longestGap(subgroupGaps.detail);
      return part(
        'Podgrupa ' + shortGroup(subgroupGaps.group),
        subgroupGaps.total,
        longest ? 'najdłuższa przerwa ' + gapRunLabel(longest) : '',
      );
    });
  } else {
    // liczba pustych slotów osobno dla tygodnia A i B (dzień ma postać „Pon A”)
    const daysOfWeek = (week) => state.gaps.detail.filter((day) => day.day.endsWith(' ' + week)),
      gapCount = (week) => daysOfWeek(week).reduce((sum, day) => sum + day.empty_slots.length, 0);
    const weekA = gapCount('A'),
      weekB = gapCount('B'),
      longest = longestGap(state.gaps.detail);
    parts = [];
    if (!state.gaps.total) parts.push(el('span', null, 'Brak okienek w tygodniu A i B'));
    else
      parts.push(
        part('Tydzień A', weekA, weekA ? formatDuration(weekA) : ''),
        part('Tydzień B', weekB, weekB ? formatDuration(weekB) : ''),
      );
    if (longest) {
      const span = el('span');
      span.append('Najdłuższa przerwa: ', el('b', null, gapRunLabel(longest)), ' (' + formatDuration(longest.n) + ')');
      parts.push(span);
    }
  }
  summaryEl.replaceChildren(...parts.flatMap((item, index) => (index ? [separator(), item] : [item])));
  renderTrustBar();
}

/** Rysuje cały plan (tygodnie A/B), podsumowanie okienek, legendę i linię „teraz”. */
export function render() {
  const mainEl = $('#main');
  mainEl.replaceChildren();
  mainEl.classList.toggle('moving-mode', Boolean(state.moving && state.scan));
  // zakres godzin obejmuje też propozycje przeniesienia (duchy) i aktywnego kandydata
  const extraSlots =
    state.moving && state.scan
      ? visibleGhosts().flatMap((candidate) => [candidate.slot, candidate.slot + state.scan.activity.len])
      : [];
  const active = activeCandidate();
  if (active && state.scan) extraSlots.push(active.slot, active.slot + state.scan.activity.len);
  const boundaries = state.timetable
    .map((event) => [event.slot, event.slot + event.len])
    .flat()
    .concat(
      ...state.gaps.detail.map((day) => gapRuns(day.empty_slots).flatMap((run) => [run.i, run.i + run.n])),
      extraSlots,
    );
  state.firstSlot = boundaries.length ? Math.min(...boundaries) : 0;
  state.lastSlot = boundaries.length ? Math.max(...boundaries) : state.slots.length;
  for (const week of ['A', 'B']) if (state.view.includes(week)) mainEl.append(renderWeek(week));
  renderSummary();
  renderLegend();
  placeNowLine();
}

/** Ustawia widok tygodni ('A', 'B' lub 'AB'), zaznacza przycisk i odświeża plan. */
export function setView(view) {
  state.view = view;
  document.querySelectorAll('#seg button').forEach((button) => {
    const isOn = button.dataset.v === view;
    button.classList.toggle('on', isOn);
    button.setAttribute('aria-pressed', isOn);
  });
  if (state.gaps) render();
  if (state.moving && state.scan) maybeRenderMovePanel();
}

// Zamyka tryb przenoszenia i czyści stan skanu (state.moving, state.scan, state.selected, state.gapFix…).
function closeMove() {
  state.moving = null;
  state.ignored.clear();
  state.scan = null;
  state.selected = null;
  state.hovered = null;
  state.gapFix = null;
  state.showConflictMap = false;
  $('#rlink').replaceChildren();
  maybeRenderMovePanel();
  render();
}

function applyGroupData(group, kind, tt, gapsData) {
  state.group = group;
  state.groupKind = kind;
  state.timetable = tt;
  if (kind === 'C') {
    state.subgroups = gapsData.subgroups.map((subgroupGaps) => subgroupGaps.group);
    state.gaps = { ...gapsData, detail: [] };
  } else {
    state.subgroups = [];
    state.gaps = gapsData;
  }
}

// Wczytuje plan i okienka grupy; kind 'L' = grupa/podgrupa, 'C' = cała grupa ćwiczeniowa.
async function loadGroup(group, kind = 'L') {
  if (group !== state.group || kind !== state.groupKind) {
    state.moving = null;
    state.ignored.clear();
    state.scan = null;
    state.selected = null;
    state.hovered = null;
    state.gapFix = null;
    state.showConflictMap = false;
    state.mobileDay = { A: null, B: null };
  }
  state.group = group;
  state.groupKind = kind;
  state.apiCalls = {};
  try {
    localStorage.setItem('prz-group', kind + ':' + group);
  } catch {}
  maybeRenderMovePanel();
  const basePath = (kind === 'C' ? '/api/exercise-groups/' : '/api/groups/') + encodeURIComponent(group);
  try {
    const [tt, gapsData] = await Promise.all([
      apiGet(basePath + '/timetable', 'timetable'),
      apiGet(basePath + '/gaps', 'gaps'),
    ]);
    applyGroupData(group, kind, tt, gapsData);
    if (bootMeta) writeBootCache({ ...bootMeta, group, kind, timetable: tt, gaps: gapsData });
    render();
  } catch (error) {
    const card = el('div', 'card'),
      retryButton = el('button', 'btn', 'Spróbuj ponownie');
    retryButton.type = 'button';
    retryButton.onclick = () => loadGroup(group, kind);
    card.append(el('p', 'err', 'Nie udało się wczytać grupy „' + group + '”: ' + error.message), retryButton);
    $('#main').replaceChildren(card);
    $('#sub').textContent = '';
    $('#live').hidden = true;
  }
}

setInterval(placeNowLine, 60000);

// --- inicjalizacja i selektor grup ---
(async () => {
  let savedKind = null, savedGroup = null;
  try {
    const saved = localStorage.getItem('prz-group');
    if (saved && saved.includes(':')) {
      const colon = saved.indexOf(':');
      savedKind = saved.slice(0, colon) === 'C' ? 'C' : 'L';
      savedGroup = saved.slice(colon + 1);
    }
  } catch {}

  // Jedno zapytanie /api/bootstrap zamiast 7 zapytań w 3 rundach; jednocześnie startuje w tle zanim zrobimy cokolwiek innego.
  const bootUrl = savedGroup
    ? `/api/bootstrap?group=${encodeURIComponent(savedGroup)}&kind=${savedKind}`
    : '/api/bootstrap';
  const freshPromise = fetchJson(bootUrl);

  let openGpop = () => {}, closeGpop = () => {};
  let pickerSig = null;

  const applyBootstrap = (data) => {
    state.slots = data.slots;
    if (data.config?.semester_label) {
      for (const e of document.querySelectorAll('[data-semester]')) e.textContent = data.config.semester_label;
    }
    bootMeta = {
      slots: data.slots,
      config: data.config,
      groups: data.groups,
      exercise_groups: data.exercise_groups,
    };
    const sig = data.groups.length + ':' + data.exercise_groups.length + ':' + (data.config?.default_group || '');
    if (sig !== pickerSig) {
      pickerSig = sig;
      const picker = initGroupPicker({
        groupNames: data.groups,
        exerciseGroups: data.exercise_groups,
        config: data.config,
        loadGroup,
      });
      openGpop = picker.open;
      closeGpop = picker.close;
    }
    const basePath = (data.kind === 'C' ? '/api/exercise-groups/' : '/api/groups/') + encodeURIComponent(data.group);
    state.apiCalls = {};
    recordApiCall('timetable', basePath + '/timetable', data.timetable);
    recordApiCall('gaps', basePath + '/gaps', data.gaps);
    applyGroupData(data.group, data.kind, data.timetable, data.gaps);
    render();
  };

  if (window.innerWidth <= 640) setView(nowInfo().w);

  // Natychmiastowy render z ostatniego cache (stale-while-revalidate), zanim przyjdą świeże dane z Redisa.
  const cached = readBootCache();
  const cacheMatchesSaved = cached && (!savedGroup || (cached.group === savedGroup && cached.kind === savedKind));
  if (cacheMatchesSaved) applyBootstrap(cached);

  $('#seg').onclick = (event) => {
    const button = event.target.closest('button');
    if (button) setView(button.dataset.v);
  };
  for (const checkboxId of ['o_room', 'o_all', 'o_both', 'o_early', 'o_shared'])
    $('#' + checkboxId).onchange = () => {
      if (state.moving) loadMove().then((m) => m.runScan());
      else if (state.gapFix?.run) loadMove().then((m) => m.fixGap(state.gapFix.day, state.gapFix.run));
      else maybeRenderMovePanel();
    };
  $('#o_worse').onchange = () => {
    state.showWorse = $('#o_worse').checked;
    maybeRenderMovePanel();
    render();
  };
  $('#mapbtn').onclick = () => {
    state.showConflictMap = !state.showConflictMap;
    maybeRenderMovePanel();
  };
  $('#savebtn').onclick = () => loadReport().then((m) => m.saveReport());
  $('#sx').onclick = closeMove;
  $('#dx').onclick = () => loadDetail().then((m) => m.hideDetail());
  // Kliknięcie w zamglone tło (#det-scrim) zamyka okno szczegółów i NIE klika elementów planu pod spodem
  $('#det-scrim').onclick = () => loadDetail().then((m) => m.hideDetail());

  // Escape zamyka kolejno: szczegóły, selektor grup, tryb przenoszenia; „/” otwiera wyszukiwanie grupy
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (!$('#det').hidden) loadDetail().then((m) => m.hideDetail());
      else if (!$('#gpop').hidden) closeGpop();
      else if (state.moving || state.gapFix) closeMove();
    } else if (event.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '')) {
      event.preventDefault();
      openGpop();
    }
  });

  // „Teraz”: przełącza na bieżący tydzień i dzień oraz na telefonie przewija do bieżących zajęć
  $('#live').onclick = () => {
    const now = nowInfo();
    if (now.next || !now.day) return;
    if (state.view !== 'AB' && state.view !== now.w) {
      state.mobileDay[now.w] = now.day;
      setView(now.w);
    } else {
      activateMobileDay(now.w, now.day);
    }
    const target =
      document.querySelector('.agenda .row.now-ev') ||
      document.querySelector('.agenda .ag-panel[data-ag-day="' + now.day + ' ' + now.w + '"]');
    if (target && window.innerWidth <= 640) target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  try {
    const fresh = await freshPromise;
    // Jeśli użytkownik zdążył już zmienić grupę po renderze z cache, nie nadpisuj jego wyboru.
    if (!cacheMatchesSaved || (state.group === fresh.group && state.groupKind === fresh.kind)) {
      applyBootstrap(fresh);
      writeBootCache(fresh);
    }
  } catch (error) {
    if (!cacheMatchesSaved) {
      const card = el('div', 'card'),
        retryButton = el('button', 'btn', 'Spróbuj ponownie');
      retryButton.type = 'button';
      retryButton.onclick = () => location.reload();
      card.append(el('p', 'err', 'Nie udało się wczytać planu: ' + error.message), retryButton);
      $('#main').replaceChildren(card);
      $('#sub').textContent = '';
    }
  }

  // Nie blokuje pierwszego renderu: status danych (pasek zaufania) dociągamy w tle.
  fetchJson('/api/data-status')
    .then((ds) => {
      state.dataStatus = ds;
      renderTrustBar();
    })
    .catch(() => {});
})();
