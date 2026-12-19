// Mapa konfliktów „Kto blokuje?”.
import { $, el } from '../../lib/dom.js';
import { state } from './state.js';
import { rankCandidates } from './logic.js';
import {
  REASON_KIND,
  compareGaps,
  gapChangeText,
  gapDelta,
  ndash,
  reasonKinds,
  roomPrefix,
  sameSlot,
  shortDay,
  slotFrom,
} from './format.js';
import { render } from './main.js';
import { syncMobileDayToCandidate } from './grid.js';
import { animatePreviewFlight, scrollMobileToScanTop, snapshotPreviewRelativeRect } from './motion.js';
import { renderMovePanel } from './move-panel.js';

/** Wybiera kandydata (state.selected), zapamiętuje pole do fokusu i odświeża panel przenoszenia oraz widok. */
export function selectCandidate(candidate, cellKey) {
  const prevRelRect = snapshotPreviewRelativeRect();
  state.selected = candidate;
  syncMobileDayToCandidate(candidate);
  state.focusedCandidateKey = cellKey;
  $('#rlink').replaceChildren();
  renderMovePanel();
  render();
  if (candidate && candidate.status === 'ok') animatePreviewFlight({ prevRelRect });
  if (window.innerWidth <= 640 && !cellKey) scrollMobileToScanTop(560);
}

// Legenda mapy: pokazuje tylko te rodzaje pól, które faktycznie występują, plus przyciski podświetlania powodów blokady.
function renderConflictLegend(scan) {
  const box = el('div', 'lg'),
    okCells = scan.cells.filter((cell) => cell.status === 'ok'),
    blockedCells = scan.cells.filter((cell) => cell.status === 'blocked');
  const item = (cls, swatchText, label) => {
    const span = el('span', 'it'),
      swatch = el('span', 'sw ' + cls, swatchText);
    span.append(swatch, document.createTextNode(label));
    return span;
  };
  if (okCells.some((cell) => compareGaps(cell, scan) === 'better'))
    box.append(item('ok better', '−2', 'mniej okienek'));
  if (okCells.some((cell) => compareGaps(cell, scan) === 'same')) box.append(item('ok same', '=', 'bez zmian'));
  if (okCells.some((cell) => compareGaps(cell, scan) === 'worse'))
    box.append(item('ok worse w1', '+1', 'więcej okienek'));
  if (okCells.some((cell) => cell.warnings.length)) box.append(item('ok same warn', '=', 'z uwagą'));
  box.append(item('current', 'teraz', 'obecny termin'));
  if (blockedCells.length) {
    box.append(item('blocked', '', 'zajęty'));
    box.append(el('span', 'it', ' Pokaż, kto blokuje:'));
    // przełącznik state.highlightedReason dla każdego rodzaju powodu, który występuje na mapie
    for (const reasonKind of Object.keys(REASON_KIND))
      if (blockedCells.some((cell) => cell.reasons.some((reason) => reason.kind === reasonKind))) {
        const button = el('button', 'lk' + (state.highlightedReason === reasonKind ? ' on' : ''));
        button.type = 'button';
        button.append(
          el('b', null, REASON_KIND[reasonKind][0]),
          document.createTextNode(' ' + REASON_KIND[reasonKind][1]),
        );
        button.setAttribute('aria-pressed', state.highlightedReason === reasonKind);
        button.onclick = () => {
          state.highlightedReason = state.highlightedReason === reasonKind ? null : reasonKind;
          renderConflictMap();
        };
        box.append(button);
      }
  }
  return box;
}

// Lista przycisków kandydatów z nagłówkiem (pusta tablica, gdy brak kandydatów).
function candidateList(title, list, scan) {
  if (!list.length) return [];
  const ul = el('ul', 'cands');
  for (const candidate of list) {
    const li = el('li'),
      button = el('button'),
      heading = el('b');
    button.type = 'button';
    if (sameSlot(state.selected, candidate)) button.classList.add('on');
    heading.append(
      candidate.day + ' ' + candidate.from_ + '–' + candidate.to + ' ',
      el('span', 'pill ' + (candidate.gaps_after < scan.gaps_before ? 'ok' : ''), gapChangeText(candidate, scan)),
    );
    button.append(heading, el('small', null, 'Sale: ' + candidate.free_rooms.join(', ')));
    if (candidate.warnings.length) button.append(el('small', 'warn', 'Uwaga: ' + candidate.warnings.join('; ')));
    button.onclick = () => selectCandidate(candidate, null);
    li.append(button);
    ul.append(li);
  }
  return [el('h3', null, title), ul];
}

/** Rysuje mapę konfliktów (#sres) dla state.scan: podsumowanie, tabelę dzień × godzina, listy kandydatów i szczegóły wybranego. */
export function renderConflictMap() {
  const scan = state.scan,
    output = $('#sres');
  if (!scan || !state.showConflictMap) {
    output.hidden = true;
    return;
  }
  output.hidden = false;
  output.replaceChildren();
  const activity = scan.activity,
    ranked = rankCandidates(scan),
    lead = el('p', 'lead');
  const roomsText = !activity.room
    ? 'Zajęcia nie mają sali, więc sale nie były sprawdzane.'
    : scan.options.all_rooms
      ? 'Sprawdzono wszystkie sale z planu (' + scan.options.rooms_checked + ').'
      : scan.options.any_room
        ? 'Sprawdzono ' + scan.options.rooms_checked + ' sal ' + roomPrefix(activity.room) + '.'
        : 'Sprawdzono tylko salę ' + activity.room + '.';
  const sharedText = !scan.shared_groups.length
    ? 'Zajęcia nie są wspólne z inną grupą.'
    : 'Zajęcia wspólne z: ' +
      scan.shared_groups.join(', ') +
      (scan.shared_checked ? ' (ich plan też sprawdzono).' : ' (ich planu nie sprawdzono).');
  lead.append(
    el(
      'b',
      null,
      scan.candidates.length
        ? 'Możliwych terminów: ' +
            scan.candidates.length +
            ', w tym ' +
            ranked.imp.length +
            ' z mniejszą liczbą okienek.'
        : 'Brak możliwego terminu.',
    ),
    document.createTextNode(
      ' Okienka teraz: ' +
        scan.gaps_before +
        (scan.gaps_before !== scan.gaps_published ? ' (w opublikowanym planie ' + scan.gaps_published + ')' : '') +
        '. ' +
        roomsText +
        ' ' +
        sharedText,
    ),
  );
  output.append(lead);
  for (const note of scan.notes) output.append(el('p', 'info', note));
  const wrap = el('div', 'scanout'),
    left = el('div'),
    right = el('div', 'side');
  // kolumny: dni widoczne w bieżącym widoku tygodnia (state.view); wiersze: sloty startowe
  const days = [...new Set(scan.cells.map((cell) => cell.day))].filter(
      (day) => state.view === 'AB' || day.endsWith(' ' + state.view),
    ),
    startSlots = [...new Set(scan.cells.map((cell) => cell.slot))].sort((a, b) => a - b);
  const baseDay = (day) => day.replace(/ [AB]$/, ''),
    dayGroups = [...new Set(days.map(baseDay))],
    hasWeekColumns = days.length > dayGroups.length,
    // klasa d0 oznacza pierwszą kolumnę dnia (pionowa linia oddzielająca dni)
    dayStartClass = (day) => (!hasWeekColumns || day.endsWith(' A') ? 'd0' : null);
  left.append(
    renderConflictLegend(scan),
    el(
      'p',
      'muted',
      'Kliknij dowolne zajęte pole, żeby sprawdzić, kto blokuje dany termin (grupa, prowadzący lub sala).',
    ),
  );
  const table = el('table', 'hm' + (state.highlightedReason ? ' hlmode' : '')),
    thead = el('thead'),
    tbody = el('tbody'),
    cellsByKey = new Map();
  table.setAttribute('aria-label', 'Mapa konfliktów: wiersze to godzina rozpoczęcia, kolumny to dni');
  const dayRow = el('tr');
  dayRow.append(el('th'));
  for (const dayName of dayGroups) {
    const headerCell = el('th', 'd0', shortDay(dayName));
    headerCell.title = dayName;
    headerCell.colSpan = days.filter((day) => baseDay(day) === dayName).length;
    dayRow.append(headerCell);
  }
  thead.append(dayRow);
  if (hasWeekColumns) {
    const weekRow = el('tr', 'wk');
    weekRow.append(el('th'));
    for (const day of days) weekRow.append(el('th', dayStartClass(day), day.slice(-1)));
    thead.append(weekRow);
  }
  table.append(thead, tbody);
  // podświetla wszystkie sloty, które zajęłyby zajęcia przeniesione na danego kandydata
  const highlightSpan = (candidate, on) => {
    for (let slot = candidate.slot; slot < candidate.slot + activity.len; slot++) {
      const td = cellsByKey.get(candidate.day + '|' + slot);
      if (td) td.classList.toggle('span', on);
    }
  };
  for (const slot of startSlots) {
    const tr = el('tr');
    tr.append(el('th', null, slotFrom(slot)));
    for (const day of days) {
      const candidate = scan.cells.find((cell) => cell.day === day && cell.slot === slot),
        td = el('td', dayStartClass(day));
      cellsByKey.set(day + '|' + slot, td);
      if (candidate) {
        const cellKey = day + '|' + slot,
          whenText = shortDay(candidate.day) + ' ' + candidate.from_ + '–' + candidate.to;
        let description;
        td.classList.add(candidate.status);
        td.dataset.k = cellKey;
        if (candidate.status === 'ok') {
          const gapDiff = candidate.gaps_after - scan.gaps_before;
          td.textContent = gapDelta(candidate, scan);
          td.classList.add(compareGaps(candidate, scan));
          if (gapDiff > 0) td.classList.add('w' + Math.min(3, gapDiff));
          if (candidate.warnings.length) td.classList.add('warn');
          description =
            'okienka ' +
            scan.gaps_before +
            ' → ' +
            candidate.gaps_after +
            ' · sale: ' +
            candidate.free_rooms.join(', ') +
            (candidate.warnings.length ? ' · uwaga: ' + candidate.warnings.join('; ') : '');
        } else if (candidate.status === 'current') {
          td.textContent = 'teraz';
          description = 'obecny termin';
        } else {
          const kinds = reasonKinds(candidate);
          if (state.highlightedReason && kinds.includes(state.highlightedReason)) {
            td.classList.add('hl');
            td.textContent = kinds.map((reasonKind) => REASON_KIND[reasonKind][0]).join('');
          }
          description =
            'zajęty: ' +
            candidate.reasons.map((reason) => REASON_KIND[reason.kind][1] + ' (' + reason.text + ')').join('; ');
        }
        td.title = whenText + ' · ' + description;
        td.setAttribute('aria-label', whenText + ': ' + description);
        td.tabIndex = 0;
        td.setAttribute('role', 'button');
        if (sameSlot(state.selected, candidate)) td.classList.add('sel');
        td.onclick = () => selectCandidate(candidate, cellKey);
        td.onkeydown = (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            selectCandidate(candidate, cellKey);
          }
        };
        td.onmouseenter = td.onfocus = () => highlightSpan(candidate, true);
        td.onmouseleave = td.onblur = () => highlightSpan(candidate, false);
      }
      tr.append(td);
    }
    tbody.append(tr);
  }
  const tableWrap = el('div', 'hm-wrap');
  tableWrap.append(table);
  left.append(tableWrap);
  right.append(
    ...candidateList('Mniej okienek', ranked.imp.slice(0, 8), scan),
    ...candidateList('Bez zmian w okienkach', ranked.same.slice(0, 5), scan),
  );
  // szczegóły wybranego kandydata (state.selected)
  if (state.selected) {
    right.append(
      el('h3', null, 'Wybrany: ' + state.selected.day + ' ' + state.selected.from_ + '–' + state.selected.to),
    );
    const detailList = el('dl');
    const listOrNone = (items) => {
      if (!items.length) return 'brak';
      const ul = el('ul');
      items.forEach((text) => ul.append(el('li', null, text)));
      return ul;
    };
    const detailRows =
      state.selected.status === 'ok'
        ? [
            ['Okienka', scan.gaps_before + ' → ' + state.selected.gaps_after],
            ['Wolne sale', state.selected.free_rooms.join(', ')],
            ['Ten sam tydzień', state.selected.same_week_parity ? 'tak' : 'nie'],
            ['Uwagi', state.selected.warnings.join('; ') || 'brak'],
            [
              'Okienka po zmianie',
              listOrNone(
                state.selected.gaps_detail.map(
                  (gapDay) => gapDay.day + ': ' + gapDay.empty_slots.map(ndash).join(', '),
                ),
              ),
            ],
          ]
        : state.selected.status === 'blocked'
          ? state.selected.reasons.map((reason) => [REASON_KIND[reason.kind][1], reason.text])
          : [['Status', 'obecny termin']];
    for (const [label, value] of detailRows) {
      const dd = el('dd');
      dd.append(value);
      detailList.append(el('dt', null, label), dd);
    }
    right.append(detailList);
  }
  wrap.append(left, right);
  output.append(wrap);
  // przywróć fokus na pole mapy po przerysowaniu (state.focusedCandidateKey)
  if (state.focusedCandidateKey) {
    const td = output.querySelector('td[data-k="' + CSS.escape(state.focusedCandidateKey) + '"]');
    if (td) td.focus();
    state.focusedCandidateKey = null;
  }
}
