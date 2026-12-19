// Pasek przenoszenia: skan terminów, kandydaci, opcje i naprawianie okienka.
import { $, J as fetchJson, el } from '../../lib/dom.js';
import { now, shortSubject as short, tagKind as kind } from '../../shared/text.js';
import { state } from './state.js';
import { apiGet } from './api.js';
import { activeCandidate } from './candidates.js';
import { groupRoomsByBuilding, pickRoom, rankCandidates, sharedChips, sharedGapSummary } from './logic.js';
import { renderConflictMap, selectCandidate } from './conflict-map.js';
import { ensureScanVisible, startMove } from './detail.js';
import {
  KIND_LABEL,
  compareGaps,
  eventKey,
  gapChangeText,
  gapDelta,
  gapWord,
  ignoreSpec,
  roomLabel,
  roomPrefix,
  sameSlot,
  sharedGapTag,
  sharedGapText,
  shortDay,
  slotFrom,
  slotTo,
  tileTitle,
} from './format.js';
import { originalGapsOf } from './gaps.js';
import { syncMobileDayToCandidate } from './grid.js';
import { render, setView } from './main.js';
import {
  animateCollapse,
  animateHeadlineChange,
  animateMovePanelTransition,
  animatePreviewFlight,
  animateRoomPicker,
  animateSwap,
  prefersReducedMotion,
  snapshotMovePanel,
  snapshotPreviewRelativeRect,
} from './motion.js';
import { renderScanSources } from './sources.js';

// --- naprawianie okienka jednym kliknięciem ---
/** Szuka zajęć z danego dnia, których przeniesienie najbardziej zmniejszy okienko (run = {i, n}), i ustawia najlepszą opcję. */
export async function fixGap(dayName, run, clickedEl = null) {
  const range = slotFrom(run.i) + '–' + slotTo(run.i + run.n - 1);
  const dayActs = state.timetable.filter((event) => event.day === dayName && !state.ignored.has(eventKey(event)));
  if (!dayActs.length) return;
  if (clickedEl && clickedEl.classList) clickedEl.classList.add('gap-fixing');
  const requestId = ++state.scanRequestId;
  state.moving = null;
  state.scan = null;
  state.selected = null;
  state.hovered = null;
  state.showConflictMap = false;
  state.gapFix = { day: dayName, range, run, loading: true, options: [], dayActs };
  renderMovePanel();
  if (window.innerWidth <= 640) ensureScanVisible();
  const anyRoom = $('#o_room').checked,
    allRooms = $('#o_all').checked,
    both = $('#o_both').checked,
    early = $('#o_early').checked,
    shared = $('#o_shared').checked;
  const runOne = async (event) => {
    const eventGroup = event.groups ? event.groups[0] : state.group;
    const query = new URLSearchParams({
      group: eventGroup,
      subject: event.subject,
      day: event.day,
      slot: event.slot,
      explain: 1,
    });
    if (anyRoom) query.set('any_room', 1);
    if (allRooms) query.set('all_rooms', 1);
    if (both) query.set('both_weeks', 1);
    if (early) query.set('avoid_early', 1);
    if (!shared) query.set('shared', 0);
    for (const ignored of state.ignored.values())
      if (!ignored.groups || ignored.groups.includes(eventGroup)) query.append('ignore', ignoreSpec(ignored));
    try {
      const scanResult = await fetchJson('/api/scan?' + query);
      if (scanResult.error) return null;
      const ranked = rankCandidates(scanResult);
      if (!ranked.imp.length) return null;
      // preferuj kandydata, który zmniejsza okienka właśnie w klikniętym dniu lub najbardziej w sumie
      const daySlotsBefore = state.gaps.detail.find((dayGaps) => dayGaps.day === dayName)?.empty_slots.length || 0;
      const score = (candidate) => {
        const after = candidate.gaps_detail.find((dayGaps) => dayGaps.day === dayName)?.empty_slots.length || 0;
        return (
          (daySlotsBefore - after) * 10 +
          (scanResult.gaps_before - candidate.gaps_after) * 3 +
          (candidate.cols.includes(dayName) ? 2 : 0) -
          (candidate.warnings.length ? 1 : 0) -
          // remis rozstrzyga mniejsza szkoda dla grup wspólnych (ułamek nie przeważy pozostałych składników)
          (candidate.shared_gaps?.delta ?? 0) / 100
        );
      };
      const best = [...ranked.imp].sort((first, second) => score(second) - score(first))[0];
      return {
        ev: event,
        sg: eventGroup,
        res: scanResult,
        cand: best,
        delta: scanResult.gaps_before - best.gaps_after,
        score: score(best),
      };
    } catch {
      return null;
    }
  };
  const found = (await Promise.all(dayActs.map(runOne)))
    .filter(Boolean)
    .sort((first, second) => second.score - first.score);
  if (requestId !== state.scanRequestId) return;
  state.gapFix = { day: dayName, range, loading: false, options: found, dayActs };
  if (found.length) {
    const pick = found[0];
    state.moving = pick.ev;
    state.scanGroup = pick.sg;
    state.scan = pick.res;
    state.selected = pick.cand;
    syncMobileDayToCandidate(pick.cand);
    state.highlightedReason = null;
    // zapisz wywołanie skanu do dowodów raportu
    state.apiCalls.scan = {
      time: now(),
      path: '/api/scan',
      query: 'group=' + encodeURIComponent(state.scanGroup) + '&subject=' + encodeURIComponent(state.moving.subject),
      response: JSON.stringify(state.scan).slice(0, 20000),
      parsed: state.scan,
    };
    renderMovePanel();
    render();
    animatePreviewFlight({ fromOrigin: true, guideScroll: true });
  } else {
    renderMovePanel();
    render();
    ensureScanVisible();
  }
}

// ikona „inne grupy” (dwie osoby) przy znaczniku okienek grup wspólnych na pigułce terminu
const PEOPLE_ICON =
  '<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true" fill="currentColor">' +
  '<circle cx="5.5" cy="5" r="2.5"/><circle cx="11.5" cy="5.5" r="2"/>' +
  '<path d="M1 13.5c0-2.5 2-4.2 4.5-4.2s4.5 1.7 4.5 4.2z"/><path d="M10.6 13.5c0-1.4-.4-2.6-1.2-3.5 1.9-.4 5.6.3 5.6 3.5z"/></svg>';

// liczba włączonych opcji skanu (do plakietki na przycisku „Opcje”)
function activeOptionCount() {
  let count = 0;
  if ($('#o_room').checked) count++;
  if ($('#o_all').checked) count++;
  if ($('#o_both').checked) count++;
  if ($('#o_early').checked) count++;
  if (!$('#o_shared').checked) count++;
  if ($('#o_worse').checked) count++;
  return count;
}

// Najechanie na termin (przycisk albo duch w siatce) pokazuje jego szczegóły. Powrót do aktywnego kandydata
// jest opóźniony, żeby przejście kursora między sąsiednimi terminami nie zwijało i nie rozwijało wierszy.
let leaveTimer = 0;
// kursor tylko przelatujący nad terminami (krócej niż HOVER_INTENT_MS) nie przesuwa planu
let enterTimer = 0;
const HOVER_INTENT_MS = 120;

function swapDetail(candidate, isHover) {
  animateSwap($('#mdetail'), () => renderDetailLine(candidate, isHover));
  animateSwap($('#msources'), () => renderScanSources(candidate));
}

/** Kursor wszedł na termin: `onEnter` (opcjonalnie) aktualizuje stan, potem płynnie podmienia szczegóły. */
export function hoverDetail(candidate, onEnter) {
  clearTimeout(leaveTimer);
  clearTimeout(enterTimer);
  enterTimer = setTimeout(() => {
    onEnter?.();
    swapDetail(candidate, true);
  }, HOVER_INTENT_MS);
}

/** Kursor zszedł z terminu: po chwili wraca szczegóły aktywnego kandydata (anulowane przez kolejne wejście). */
export function leaveDetail(onLeave) {
  clearTimeout(enterTimer);
  clearTimeout(leaveTimer);
  leaveTimer = setTimeout(() => {
    onLeave?.();
    swapDetail(activeCandidate(), false);
  }, 90);
}

// Ostatnio pokazane: chipy grup wspólnych, wynik skanu w pigułkach, wybrany termin i nagłówek.
// Animacje wejścia grają tylko przy zmianie, nie przy każdej przebudowie paska.
let lastChipsKey = null;
let lastStripScan = null;
let lastSelectedKey = null;
let lastHeadKey = null;

/** Grupy wspólne jako chipy: „Grupy wspólne 1FSI · Pt B · razem +38 (9 z 9)”, pod spodem [L2 +6] … i wyjaśnienie „?”. */
function sharedGapsBlock(summary) {
  const { prefix, days, chips } = sharedChips(summary);
  const signed = (n) => (n > 0 ? '+' + n : '−' + -n);
  const head = ['Grupy wspólne' + (prefix ? ' ' + prefix : '')];
  if (days && days.length) head.push(days.map(shortDay).join(', '));
  if (summary.worseSum) head.push('razem +' + summary.worseSum + ' (' + summary.worse.length + ' z ' + summary.total + ')');
  if (summary.betterSum) head.push('lepiej −' + summary.betterSum + ' (' + summary.better.length + ' z ' + summary.total + ')');
  if (summary.unchanged) head.push(summary.unchanged + ' bez zmian');

  const help = el('button', 'sg-help-btn', '?');
  help.type = 'button';
  help.id = 'sg-help-btn';
  help.setAttribute('aria-label', 'Co znaczą grupy wspólne?');
  help.setAttribute('aria-expanded', state.sharedHelpOpen);
  help.setAttribute('aria-controls', 'sg-help');

  // kaskada chipów tylko przy nowej treści (nie przy przebudowie z tymi samymi danymi, np. po wyborze sali)
  const chipsKey = JSON.stringify([prefix, days, chips]);
  const list = el('div', 'sg-chips' + (chipsKey !== lastChipsKey ? ' sg-enter' : ''));
  lastChipsKey = chipsKey;
  for (const [index, chip] of chips.entries()) {
    const item = el('span', 'sg-chip ' + (chip.level ? 'sg-w' + chip.level : 'sg-b'));
    item.style.setProperty('--i', index);
    item.append(el('b', null, chip.label), ' ' + signed(chip.delta));
    if (chip.days.length) item.append(el('small', null, ' · ' + chip.days.map(shortDay).join(', ')));
    item.title =
      (prefix ? prefix + '-' : '') + chip.label + ': ' + signed(chip.delta) + ' ' + gapWord(Math.abs(chip.delta));
    list.append(item);
  }

  const text = el('div', 'sg-help');
  text.id = 'sg-help';
  text.hidden = !state.sharedHelpOpen;
  text.append(
    el('p', null, 'Grupy wspólne to inne podgrupy, które mają przenoszone zajęcia razem z Tobą (np. wspólny wykład albo ćwiczenia). Przeniesienie zmienia więc także ich plan.'),
    el('p', null, 'Liczba na chipie to zmiana liczby okienek (przerw między zajęciami, po 45 min) w tej grupie: +6 to sześć nowych okienek, −2 to dwa mniej. Im ciemniejszy kolor, tym większe pogorszenie; zielony oznacza poprawę.'),
    el('p', null, '„razem +N (X z Y)” to suma nowych okienek we wszystkich grupach i liczba grup, którym się pogarsza. Dzień (np. Pt B) to dzień, w którym okienka się zmieniają; gdy wszystkie grupy mają ten sam, jest podany raz w nagłówku.'),
  );
  help.onclick = () => {
    state.sharedHelpOpen = !state.sharedHelpOpen;
    help.setAttribute('aria-expanded', state.sharedHelpOpen);
    if (state.sharedHelpOpen) {
      text.hidden = false;
      animateCollapse(text, true);
    } else animateCollapse(text, false, () => (text.hidden = !state.sharedHelpOpen));
  };

  const block = el('div', 'shared-gaps');
  const title = el('div', 'sg-head', head.join(' · ') + ' ');
  title.append(help);
  block.append(title, list, text);
  return block;
}

/** Pokazuje linię szczegółów kandydata (wolne sale, ostrzeżenia, grupy wspólne, uwagi). */
export function renderDetailLine(candidate, isHover = false) {
  const detailBox = $('#mdetail');
  if (!state.moving || !state.scan || !candidate || candidate.status !== 'ok') {
    detailBox.hidden = true;
    return;
  }
  const scanResult = state.scan;
  detailBox.hidden = false;
  // przebudowa po kliknięciu sali nie może przewijać listy sal na początek
  const oldPick = detailBox.querySelector('.room-pick'),
    oldToggle = detailBox.querySelector('.room-toggle'),
    pickScroll = oldPick?.scrollTop || 0;
  // podgląd pod kursorem nie zamyka listy sal: lista i przycisk zostają (lista przygaszona, bo dotyczy wybranego terminu)
  const keepPick = isHover && state.roomsOpen && oldPick && oldToggle;
  detailBox.replaceChildren();
  const parts = [];
  // wiersz terminu i sal jest zawsze (także dla wybranego terminu): najechanie na inny termin zmienia tylko
  // jego treść, więc plan pod paskiem się nie przesuwa
  {
    const roomsText = candidate.free_rooms.length
      ? candidate.free_rooms.slice(0, 5).map(roomLabel).join(', ') +
        (candidate.free_rooms.length > 5 ? ' (+' + (candidate.free_rooms.length - 5) + ')' : '')
      : 'bez sali';
    parts.push(
      el(
        'span',
        null,
        candidate.day + ' ' + candidate.from_ + '–' + candidate.to + ' · Wolne sale: ',
      ),
      el('b', null, roomsText),
    );
    // pełna lista sal do wyboru (nie przy podglądzie pod kursorem)
    if (keepPick) parts.push(oldToggle);
    else if (!isHover && candidate.free_rooms.length > 1) {
      const toggle = el(
        'button',
        'btn sm room-toggle',
        state.roomsOpen ? 'Zwiń sale' : 'Wybierz salę (' + candidate.free_rooms.length + ')',
      );
      toggle.type = 'button';
      toggle.setAttribute('aria-expanded', state.roomsOpen);
      toggle.onclick = () => {
        if (state.roomsOpen) {
          // zwijanie: najpierw animacja starej listy, potem przebudowa linii bez niej
          state.roomsOpen = false;
          toggle.textContent = 'Wybierz salę (' + candidate.free_rooms.length + ')';
          toggle.setAttribute('aria-expanded', false);
          animateRoomPicker(detailBox.querySelector('.room-pick'), false, () => {
            if (!state.roomsOpen) renderDetailLine(candidate, false);
          });
        } else {
          state.roomsOpen = true;
          renderDetailLine(candidate, false);
          animateRoomPicker(detailBox.querySelector('.room-pick'), true);
        }
      };
      parts.push(toggle);
    }
  }
  if (candidate.warnings.length) parts.push(el('span', 'warn-txt', 'Uwaga: ' + candidate.warnings.join('; ')));
  const sharedSummary = sharedGapSummary(candidate, scanResult);
  if (sharedSummary) parts.push(sharedGapsBlock(sharedSummary));
  else if (scanResult.shared_groups.length)
    parts.push(
      el(
        'span',
        null,
        'Grupy wspólne: ' +
          scanResult.shared_groups.join(', ') +
          (scanResult.shared_checked ? ' (sprawdzono)' : ' (pominięto)'),
      ),
    );
  for (const note of scanResult.notes) parts.push(el('span', null, note));
  const isBlock = (part) => part?.classList?.contains('shared-gaps');
  parts.forEach((part, index) => {
    if (index && part.tagName !== 'B' && part.tagName !== 'BUTTON' && !isBlock(part) && !isBlock(parts[index - 1]))
      detailBox.append(el('span', null, '·'));
    detailBox.append(part);
  });
  if (keepPick) {
    oldPick.classList.add('dim');
    detailBox.append(oldPick);
    oldPick.scrollTop = pickScroll;
  } else if (!isHover && state.roomsOpen && candidate.free_rooms.length > 1) {
    const pick = roomPicker(candidate);
    detailBox.append(pick);
    pick.scrollTop = pickScroll;
    // powrót z podglądu: płynne rozjaśnienie zamiast skoku
    if (oldPick?.classList.contains('dim') && pick.animate && !prefersReducedMotion())
      pick.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
  }
}

/** Pełna lista wolnych sal kandydata pogrupowana po budynku; kliknięcie wybiera salę dla tego terminu. */
function roomPicker(candidate) {
  const box = el('div', 'room-pick');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Wolne sale w terminie ' + candidate.day + ' ' + candidate.from_);
  for (const [building, rooms] of groupRoomsByBuilding(candidate.free_rooms)) {
    const row = el('div', 'room-grp');
    row.append(el('b', null, building));
    for (const room of rooms) {
      const chosen = candidate.free_rooms[0] === room;
      const button = el('button', 'cand-chip' + (chosen ? ' on' : ''), roomLabel(room));
      button.type = 'button';
      button.title = room;
      button.setAttribute('aria-pressed', chosen);
      button.onclick = () => selectCandidate(pickRoom(candidate, room), null);
      row.append(button);
    }
    box.append(row);
  }
  return box;
}

/** Odświeża pasek przenoszenia: odwołane zajęcia, opcje, naprawę okienka i kandydatów ze skanu. */
export function renderMovePanel() {
  const box = $('#scan');
  const prevPanel = snapshotMovePanel();
  const open = Boolean(state.moving || state.ignored.size || state.gapFix);
  if (!open) {
    box.classList.remove('expanded', 'has-better');
    animateMovePanelTransition(prevPanel, false);
    return;
  }
  box.hidden = false;
  try {
    renderMovePanelInner(box);
  } finally {
    animateMovePanelTransition(prevPanel, true);
  }
}

function renderMovePanelInner(box) {
  $('#sh').classList.remove('is-loading');
  const expanded = Boolean(state.showConflictMap);
  box.classList.toggle('expanded', expanded);

  // odwołane zajęcia
  const ignoredBox = $('#ign');
  ignoredBox.replaceChildren();
  $('#ignrow').hidden = !state.ignored.size;
  for (const [key, event] of state.ignored) {
    const chip = el('span', 'chip', short(event.subject) + ' · ' + event.day + ' ' + event.from_);
    const restoreButton = el('button', null, '×');
    restoreButton.type = 'button';
    restoreButton.setAttribute('aria-label', 'Przywróć ' + short(event.subject));
    restoreButton.onclick = () => {
      state.ignored.delete(key);
      onIgnoredChanged();
    };
    chip.append(restoreButton);
    ignoredBox.append(chip);
  }

  // dodatkowe opcje są ZAWSZE rozwinięte
  $('#o_room_l').textContent =
    'Szukaj też w innych salach' + (state.moving && state.moving.room ? ' ' + roomPrefix(state.moving.room) : '');
  $('#optsbox').hidden = false;

  const mapButton = $('#mapbtn');
  mapButton.setAttribute('aria-expanded', state.showConflictMap);
  $('#sres').hidden = !state.showConflictMap || !state.scan;

  // stan szukania poprawki okienka (gdy jeszcze ładuje lub brak szybkiego rozwiązania)
  const fixrow = $('#fixrow');
  fixrow.replaceChildren();
  fixrow.hidden = true;
  if (state.gapFix && !state.moving) {
    box.classList.remove('has-better');
    $('#mstrip').hidden = true;
    $('#mdetail').hidden = true;
    $('#msources').hidden = true;
    $('#savebtn').hidden = true;
    $('#rlink').replaceChildren();
    $('#sm').textContent = 'Okienko: ' + state.gapFix.day + ' ' + state.gapFix.range;
    if (state.gapFix.loading) {
      $('#sh').textContent = 'Sprawdzam, które zajęcia mogą usunąć to okienko…';
      $('#sh').classList.add('is-loading');
    } else {
      const headline = $('#sh');
      headline.replaceChildren(document.createTextNode('W obecnych salach nie da się załatać tego okienka'));
      fixrow.hidden = false;
      if (!$('#o_room').checked) {
        const tryRooms = el('button', 'btn pri sm', 'Sprawdź też w innych salach');
        tryRooms.type = 'button';
        tryRooms.onclick = () => {
          $('#o_room').checked = true;
          const day = state.gapFix.day,
            gapRun = originalGapsOf(day).find(
              (run) => slotFrom(run.i) + '–' + slotTo(run.i + run.n - 1) === state.gapFix.range,
            );
          if (gapRun) fixGap(day, gapRun);
        };
        fixrow.append(tryRooms);
      }
      fixrow.append(el('span', 'muted', 'Lub sprawdź ręcznie:'));
      for (const event of state.gapFix.dayActs) {
        const button = el('button', 'cand-chip', tileTitle(event) + ' (' + event.from_ + ')');
        button.type = 'button';
        button.onclick = () => startMove(event);
        fixrow.append(button);
      }
    }
    return;
  }

  // tylko odwołane zajęcia bez przenoszonych zajęć (state.moving)
  if (!state.moving) {
    box.classList.remove('has-better');
    $('#sm').textContent = 'Odwołane zajęcia (uwzględniane przy szukaniu terminów)';
    $('#sh').textContent = 'Kliknij zajęcia na planie, żeby szukać dla nich terminu';
    $('#mstrip').hidden = true;
    $('#mdetail').hidden = true;
    $('#msources').hidden = true;
    $('#savebtn').hidden = true;
    $('#rlink').replaceChildren();
    return;
  }

  // state.moving ustawione: nagłówek z przenoszonymi zajęciami
  $('#sm').textContent =
    (state.gapFix ? 'Okienko ' + state.gapFix.day + ' ' + state.gapFix.range + ' · przenosisz: ' : 'Przenosisz: ') +
    short(state.moving.subject) +
    ' (' +
    KIND_LABEL[kind(state.moving.tag)] +
    ', ' +
    state.moving.day +
    ' ' +
    state.moving.from_ +
    '–' +
    state.moving.to +
    ', sala ' +
    roomLabel(state.moving.room) +
    ')';

  // jeśli kliknięto okienko i >1 zajęcia mogą pomóc — pokaż przełącznik
  if (state.gapFix && state.gapFix.options.length > 1) {
    fixrow.hidden = false;
    fixrow.append(el('span', 'muted', 'Zajęcia zmniejszające okienka:'));
    for (const opt of state.gapFix.options) {
      const button = el(
        'button',
        'cand-chip' + (eventKey(opt.ev) === eventKey(state.moving) ? ' on better' : ''),
        tileTitle(opt.ev) + ' (−' + opt.delta + ')',
      );
      button.type = 'button';
      button.onclick = () => {
        const prevRelRect = snapshotPreviewRelativeRect();
        state.moving = opt.ev;
        state.scanGroup = opt.sg;
        state.scan = opt.res;
        state.selected = opt.cand;
        syncMobileDayToCandidate(opt.cand);
        state.hovered = null;
        renderMovePanel();
        render();
        animatePreviewFlight({ fromOrigin: true, prevRelRect });
      };
      fixrow.append(button);
    }
  }

  // ładowanie skanu
  if (!state.scan) {
    box.classList.remove('has-better');
    $('#sh').textContent = 'Szukam wolnych terminów…';
    $('#sh').classList.add('is-loading');
    lastHeadKey = null;
    $('#mstrip').hidden = true;
    $('#mdetail').hidden = true;
    $('#msources').hidden = true;
    $('#savebtn').hidden = true;
    return;
  }

  // wyniki skanu: Hero Answer + pigułki kandydatów
  const scanResult = state.scan,
    ranked = rankCandidates(scanResult),
    active = activeCandidate(),
    headline = $('#sh');
  headline.replaceChildren();
  const hasBetter = ranked.imp.length > 0;
  box.classList.toggle('has-better', hasBetter);

  if (active) {
    const comparison = compareGaps(active, scanResult),
      gapDiff = scanResult.gaps_before - active.gaps_after;
    const roomsText = active.free_rooms.length
      ? roomLabel(active.free_rooms[0]) +
        (active.free_rooms.length > 1 ? ' (+' + (active.free_rooms.length - 1) + ')' : '')
      : 'bez sali';
    headline.append(
      document.createTextNode(
        active.day + ', ' + active.from_ + '–' + active.to + ' ',
      ),
      el(
        'span',
        // pomarańczowy, gdy grupy wspólne pominięto: wynik nie jest pewny
        'pill ' +
          (comparison === 'worse' || (!scanResult.shared_checked && scanResult.shared_groups.length)
            ? 'part'
            : comparison === 'better'
              ? 'ok'
              : ''),
        gapChangeText(active, scanResult) +
          (gapDiff !== 0 ? ' (' + scanResult.gaps_before + ' → ' + active.gaps_after + ')' : ''),
      ),
      el('span', 'mb-room', '· sala ' + roomsText),
    );
    // druga pigułka: okienka grup wspólnych (szczegóły w linii pod spodem)
    const sharedSummary = sharedGapSummary(active, scanResult);
    if (sharedSummary) {
      const sharedPill = sharedSummary.worseSum
        ? el('span', 'pill part', sharedGapText(sharedSummary))
        : sharedSummary.betterSum
          ? el('span', 'pill ok', sharedGapText(sharedSummary))
          : el('span', 'mb-room', '· ' + sharedGapText(sharedSummary));
      sharedPill.classList.add('mb-shared');
      headline.append(' ', sharedPill);
    }
  } else if (!scanResult.candidates.length) {
    headline.append(
      document.createTextNode(
        'Brak wolnego terminu' +
          (scanResult.options.any_room || scanResult.options.all_rooms
            ? ''
            : ' w sali ' + roomLabel(state.moving.room)),
      ),
    );
    if (!scanResult.options.any_room && !scanResult.options.all_rooms && state.moving.room) {
      const button = el('button', 'btn pri sm', 'Sprawdź inne sale ' + roomPrefix(state.moving.room));
      button.type = 'button';
      button.onclick = () => {
        $('#o_room').checked = true;
        runScan();
      };
      headline.append(' ', button);
    } else if (!scanResult.options.all_rooms && state.moving.room) {
      const button = el('button', 'btn pri sm', 'Sprawdź wszystkie sale');
      button.type = 'button';
      button.onclick = () => {
        $('#o_all').checked = true;
        runScan();
      };
      headline.append(' ', button);
    }
  } else {
    headline.append(
      document.createTextNode('Dostępne terminy (' + scanResult.candidates.length + '), wybierz jeden na planie'),
    );
  }

  const headKey = headline.textContent;
  if (headKey !== lastHeadKey) animateHeadlineChange(headline);
  lastHeadKey = headKey;

  // przycisk Zapisz propozycję
  const saveButton = $('#savebtn');
  saveButton.hidden = !(active || scanResult.candidates.length);
  saveButton.disabled = !(state.selected && state.selected.status === 'ok') && !scanResult.candidates.length;

  // pigułki najlepszych i neutralnych kandydatów (bez przytłaczania gorszymi!)
  const strip = $('#mstrip'),
    candidatesBox = $('#mcands');
  strip.hidden = false;
  candidatesBox.replaceChildren();
  const list = [...ranked.imp.slice(0, 6), ...ranked.same.slice(0, 5)];
  const showList = list.length ? list : scanResult.candidates.slice(0, 5);
  // nowy skan: pigułki wchodzą kaskadą; ten sam skan (np. wybór terminu): stoją, wybrana „wyskakuje”
  const newScan = scanResult !== lastStripScan,
    selectedKey = state.selected ? state.selected.day + ' ' + state.selected.from_ : null;
  for (const [index, candidate] of showList.entries()) {
    const comparison = compareGaps(candidate, scanResult),
      button = el(
        'button',
        'cand-chip ' + (comparison === 'better' ? 'better' : '') + (sameSlot(state.selected, candidate) ? ' on' : ''),
      );
    button.type = 'button';
    button.style.setProperty('--i', index);
    if (!newScan) button.classList.add('still');
    if (!newScan && selectedKey !== lastSelectedKey && sameSlot(state.selected, candidate)) button.classList.add('pop');
    button.setAttribute('role', 'option');
    button.setAttribute('aria-selected', sameSlot(state.selected, candidate));
    button.append(document.createTextNode(shortDay(candidate.day) + ' ' + candidate.from_));
    if (comparison !== 'same') button.append(el('span', 'cd-tag', gapDelta(candidate, scanResult)));
    const sharedSummary = sharedGapSummary(candidate, scanResult),
      sharedTag = sharedGapTag(sharedSummary);
    if (sharedTag) {
      const others = el('span', 'cd-oth' + (sharedSummary.worseSum ? '' : ' good'));
      others.innerHTML = PEOPLE_ICON;
      others.append(sharedTag);
      button.append(others);
    }
    if (candidate.warnings.length) button.append(el('span', 'cd-dot'));
    button.title =
      candidate.day +
      ' ' +
      candidate.from_ +
      '–' +
      candidate.to +
      ' · ' +
      gapChangeText(candidate, scanResult) +
      (sharedSummary ? ' · ' + sharedGapText(sharedSummary) : '') +
      (candidate.warnings.length ? ' · ' + candidate.warnings.join('; ') : '');
    button.onclick = () => {
      state.hovered = null;
      selectCandidate(candidate, null);
    };
    button.onmouseenter = () => {
      if (sameSlot(state.hovered, candidate)) {
        clearTimeout(leaveTimer); // powrót na ten sam termin przed upływem opóźnienia
        return;
      }
      hoverDetail(candidate, () => {
        state.hovered = candidate;
        render();
      });
    };
    button.onmouseleave = () =>
      leaveDetail(() => {
        if (state.hovered) {
          state.hovered = null;
          render();
        }
      });
    candidatesBox.append(button);
  }
  lastStripScan = scanResult;
  lastSelectedKey = selectedKey;
  const hiddenWorse = scanResult.candidates.length - ranked.imp.length - ranked.same.length;
  if (list.length && hiddenWorse > 0 && !state.showWorse) {
    const more = el('span', 'muted', '+' + hiddenWorse + ' z większą liczbą okienek');
    candidatesBox.append(more);
  }
  // jeśli użytkownik ma włączony widok 1 tygodnia, a najlepszy kandydat jest w drugim tygodniu — podpowiedz przełączenie
  if (state.view !== 'AB' && active && !active.cols.some((column) => column.endsWith(' ' + state.view))) {
    const switchButton = el('button', 'pill-btn', 'Pokaż oba tygodnie');
    switchButton.type = 'button';
    switchButton.onclick = () => {
      setView('AB');
    };
    candidatesBox.append(switchButton);
  }

  renderDetailLine(active);
  renderScanSources(active);
  if (state.showConflictMap) renderConflictMap();
}

/** Po zmianie listy odwołanych zajęć czyści skan i uruchamia go ponownie. */
export function onIgnoredChanged() {
  state.scan = null;
  state.hovered = null;
  $('#rlink').replaceChildren();
  renderMovePanel();
  render();
  if (state.moving) runScan();
}

/** Wysyła /api/scan dla przenoszonych zajęć (state.moving) i wybiera najlepszego kandydata. */
export async function runScan() {
  if (!state.moving) return;
  const requestId = ++state.scanRequestId,
    resultsBox = $('#sres');
  state.scanGroup = state.moving.groups ? state.moving.groups[0] : state.group;
  const query = new URLSearchParams({
    group: state.scanGroup,
    subject: state.moving.subject,
    day: state.moving.day,
    slot: state.moving.slot,
    explain: 1,
  });
  if ($('#o_room').checked) query.set('any_room', 1);
  if ($('#o_all').checked) query.set('all_rooms', 1);
  if ($('#o_both').checked) query.set('both_weeks', 1);
  if ($('#o_early').checked) query.set('avoid_early', 1);
  if (!$('#o_shared').checked) query.set('shared', 0);
  for (const event of state.ignored.values())
    if (!event.groups || event.groups.includes(state.scanGroup)) query.append('ignore', ignoreSpec(event));
  if (resultsBox.children.length) resultsBox.classList.add('busy');
  try {
    const scanResult = await apiGet('/api/scan?' + query, 'scan');
    if (requestId !== state.scanRequestId) return;
    if (scanResult.error) throw new Error(scanResult.error);
    const prevRelRect = snapshotPreviewRelativeRect();
    state.scan = scanResult;
    const ranked = rankCandidates(state.scan);
    state.selected = ranked.imp[0] || ranked.same[0] || state.scan.candidates[0] || null;
    syncMobileDayToCandidate(state.selected);
    state.highlightedReason = null;
    renderMovePanel();
    render();
    animatePreviewFlight({ fromOrigin: !prevRelRect, prevRelRect, guideScroll: !prevRelRect });
  } catch (error) {
    if (requestId === state.scanRequestId) {
      state.showConflictMap = true;
      renderMovePanel();
      resultsBox.replaceChildren(el('p', 'err', 'Nie udało się sprawdzić terminów: ' + error.message));
    }
  } finally {
    if (requestId === state.scanRequestId) resultsBox.classList.remove('busy');
  }
}
