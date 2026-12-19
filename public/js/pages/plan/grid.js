// Siatka tygodnia, agenda mobilna, pasek „teraz” i legenda.
import { $, el } from '../../lib/dom.js';
import { shortSubject as short, tagKind as kind } from '../../shared/text.js';
import { state } from './state.js';
import { activeCandidate, isMovingOccurrence, visibleGhosts } from './candidates.js';
import {
  DAYS,
  compareGaps,
  eventKey,
  eventLabel,
  eventMeta,
  eventPlace,
  formatDuration,
  gapChangeText,
  gapDelta,
  isSingleWeek,
  nowInfo,
  roomLabel,
  sameSlot,
  shortDay,
  slotFrom,
  slotTo,
  tileTitle,
  toMinutes,
} from './format.js';
import { gapsOf, originalGapsOf } from './gaps.js';
import { findNextUp, layoutLanes, pickInitialMobileDay, rankCandidates } from './logic.js';
import { animateAgendaTabSwitch } from './motion.js';

// Interaktywne moduły ładowane leniwie przy pierwszym kliknięciu (bez wodospadu ES modules przy starcie).
let detailMod, moveMod, conflictMod;
const loadDetail = () => (detailMod ??= import('./detail.js'));
const loadMove = () => (moveMod ??= import('./move-panel.js'));
const loadConflict = () => (conflictMod ??= import('./conflict-map.js'));

// Wysokość jednego slotu w px (zmienna CSS --h).
const rowHeight = () => parseInt(getComputedStyle(document.documentElement).getPropertyValue('--h'));

// Dodatkowe klasy kafelka: odwołane (state.ignored) i właśnie przenoszone (state.moving).
const eventClass = (event) =>
  (state.ignored.has(eventKey(event)) ? ' cancel' : '') + (isMovingOccurrence(event) ? ' moving' : '');

/** Ustawia aktywną zakładkę dnia na telefonie tak, by wskazywała na wybranego kandydata przeniesienia. */
export function syncMobileDayToCandidate(candidate) {
  if (!candidate || !Array.isArray(candidate.cols)) return;
  for (const col of candidate.cols) {
    const space = col.lastIndexOf(' ');
    if (space < 0) continue;
    const day = col.slice(0, space),
      week = col.slice(space + 1);
    if (DAYS.includes(day) && (week === 'A' || week === 'B')) state.mobileDay[week] = day;
  }
}

/** Przełącza zakładkę dnia w mobilnej agendzie danego tygodnia (z animacją, jeśli karta jest widoczna). */
export function activateMobileDay(week, day) {
  if (!DAYS.includes(day)) return;
  state.mobileDay[week] = day;
  const btn = document.querySelector(`.card[data-week="${week}"] .ag-day[data-day="${day}"]`);
  if (btn && !btn.classList.contains('on')) btn.click();
}

// Litera rodzaju zajęć na kafelku i w legendzie, żeby kolor nie był jedynym sygnałem.
const KIND_LETTER = { W: 'W', C: 'Ć', L: 'L' };
const kindBadge = (kindCode) => (KIND_LETTER[kindCode] ? el('span', 'kl', KIND_LETTER[kindCode]) : null);

// Data dnia, który jest `workdays` dni roboczych po dziś (w weekend liczone od poniedziałku).
function workdayDate(workdays) {
  const date = new Date();
  while (date.getDay() === 0 || date.getDay() === 6) date.setDate(date.getDate() + 1);
  for (let left = workdays; left > 0; ) {
    date.setDate(date.getDate() + 1);
    if (date.getDay() !== 0 && date.getDay() !== 6) left--;
  }
  return date;
}

// --- żywy status „teraz / następne”: etykieta, przedmiot, godziny i sala (na telefonie duża karta) ---
function renderLive() {
  const box = $('#live');
  if (!state.timetable.length) {
    box.hidden = true;
    return;
  }
  const now = nowInfo();
  box.hidden = false;
  box.replaceChildren();
  box.className = 'live-pill';
  const found = findNextUp(
    state.timetable.filter((event) => !state.ignored.has(eventKey(event))),
    { w: now.w, day: now.next ? null : now.day, min: now.min },
  );
  box.append(el('span', 'live-dot'));
  if (!found) {
    box.classList.add('idle');
    box.append(el('span', 'live-lbl', 'Brak zajęć w planie'));
    return;
  }
  const { event, current } = found;
  let label;
  if (current) label = 'Teraz · jeszcze ' + (toMinutes(event.to) - now.min) + ' min';
  else {
    const date = workdayDate(found.workdays),
      today = new Date(),
      tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const minutesUntil = toMinutes(event.from_) - now.min;
    if (date.toDateString() === today.toDateString())
      label = 'Następne ' + (minutesUntil < 60 ? 'za ' + minutesUntil + ' min' : 'o ' + event.from_);
    else if (date.toDateString() === tomorrow.toDateString()) label = 'Jutro o ' + event.from_;
    else label = shortDay(event.day.split(' ')[0]) + ' ' + date.getDate() + '.' + (date.getMonth() + 1) + ' o ' + event.from_;
    if (date.toDateString() !== today.toDateString()) box.classList.add('idle');
  }
  box.setAttribute('aria-label', label + ': ' + eventLabel(event));
  box.append(
    el('span', 'live-lbl', label),
    el('b', 'live-subj', tileTitle(event)),
    el('span', 'live-meta', event.from_ + '–' + event.to + ' · ' + roomLabel(event.room)),
  );
}

// --- siatka tygodnia + podgląd na żywo ---
/** Buduje kartę tygodnia (A lub B): siatkę z zajęciami, okienkami i duchami kandydatów oraz agendę na telefon. */
export function renderWeek(week) {
  const now = nowInfo(),
    isCurrentWeek = now.w === week,
    today = isCurrentWeek && !now.next ? now.day : null,
    todayIndex = today ? DAYS.indexOf(today) : -1;
  const active = activeCandidate(),
    ghosts = visibleGhosts(),
    bestCandidate = state.scan ? rankCandidates(state.scan).imp[0] || null : null;
  const box = el('section', 'card' + (isCurrentWeek ? ' cur' : ' other-wk'));
  box.dataset.week = week;
  const header = el('div', 'card-h'),
    title = el('h2', null, 'Tydzień ' + week);
  if (isCurrentWeek) title.append(' ', el('span', 'pill now', (now.next ? 'następny' : 'teraz') + ', ' + now.range));
  header.append(title);
  box.append(header);

  // siatka (tablet i komputer); dni z zajęciami, okienkami lub kandydatami są pełnej szerokości
  const grid = el('div', 'grid'),
    rowPx = rowHeight(),
    rowCount = state.lastSlot - state.firstSlot;
  const isBusyDay = (day) => {
    const dayName = day + ' ' + week;
    return (
      state.timetable.some((event) => event.day === dayName) ||
      gapsOf(dayName).length > 0 ||
      (active && active.cols.includes(dayName)) ||
      ghosts.some((candidate) => candidate.cols.includes(dayName))
    );
  };
  grid.style.gridTemplateColumns =
    '44px ' + DAYS.map((day) => (isBusyDay(day) ? 'minmax(0,1fr)' : 'minmax(0,.45fr)')).join(' ');
  grid.append(el('div'));
  DAYS.forEach((day) => {
    const dayHeader = el('div', 'dh' + (day === today ? ' today' : ''), day);
    // W wąskiej kolumnie dnia bez zajęć znacznik by się nie zmieścił; dzień wyróżnia wtedy tło kolumny.
    if (day === today && isBusyDay(day)) dayHeader.append(' ', el('span', 'pill now', 'dziś'));
    grid.append(dayHeader);
  });
  const timesColumn = el('div', 'times');
  timesColumn.style.height = rowCount * rowPx + 'px';
  for (let slot = state.firstSlot; slot < state.lastSlot; slot++) {
    const label = el('div', null, slotFrom(slot));
    label.style.top = (slot - state.firstSlot) * rowPx + 'px';
    timesColumn.append(label);
  }
  const endLabel = el('div', 'end', slotTo(state.lastSlot - 1));
  endLabel.style.top = rowCount * rowPx - 16 + 'px';
  timesColumn.append(endLabel);
  grid.append(timesColumn);

  for (const day of DAYS) {
    const dayIndex = DAYS.indexOf(day),
      column = el('div', 'col' + (day === today ? ' today' : ''));
    column.style.height = rowCount * rowPx + 'px';
    const dayName = day + ' ' + week;
    column.dataset.day = dayName;
    for (let rowIndex = 1; rowIndex < rowCount; rowIndex++) {
      const line = el('i');
      line.style.top = rowIndex * rowPx + 'px';
      column.append(line);
    }

    // okienka (klikalne w trybie normalnym, symulowane na żywo w trybie przenoszenia)
    const currentGaps = gapsOf(dayName),
      originalGaps = originalGapsOf(dayName);
    for (const run of currentGaps) {
      const isNew =
        state.moving &&
        active &&
        !originalGaps.some((originalRun) => originalRun.i === run.i && originalRun.n === run.n);
      const isStatic = Boolean(state.moving);
      const gapButton = el(
        isStatic ? 'div' : 'button',
        'gap' + (isStatic ? ' gap-static' : '') + (isNew ? ' gap-new' : ''),
      );
      if (!isStatic) {
        gapButton.type = 'button';
        gapButton.onclick = () => loadMove().then((m) => m.fixGap(dayName, run, gapButton));
      }
      gapButton.style.top = (run.i - state.firstSlot) * rowPx + 2 + 'px';
      gapButton.style.height = run.n * rowPx - 4 + 'px';
      gapButton.title = isStatic
        ? 'Okienko ' + slotFrom(run.i) + '–' + slotTo(run.i + run.n - 1)
        : 'Okienko ' +
          slotFrom(run.i) +
          '–' +
          slotTo(run.i + run.n - 1) +
          ' — kliknij, żeby sprawdzić czy da się usunąć';
      gapButton.append(el('span', null, (isNew ? 'Nowe okienko ' : 'Okienko ') + formatDuration(run.n).replace(/ /g, '\xa0')));
      if (!isStatic && run.n >= 2) gapButton.append(el('span', 'gap-cta', 'Sprawdź przeniesienie'));
      column.append(gapButton);
    }

    // zajęcia (kopie, bo layoutLanes dopisuje lane/n)
    for (const event of layoutLanes(
      state.timetable.filter((other) => other.day === dayName).map((other) => ({ ...other })),
    )) {
      const isPast =
        isCurrentWeek &&
        !now.next &&
        !state.moving &&
        (dayIndex < todayIndex || (dayIndex === todayIndex && toMinutes(event.to) <= now.min));
      const isNow =
        isCurrentWeek &&
        !now.next &&
        !state.moving &&
        dayIndex === todayIndex &&
        toMinutes(event.from_) <= now.min &&
        now.min < toMinutes(event.to);
      const button = el(
        'button',
        'ev k-' + kind(event.tag) + eventClass(event) + (isPast ? ' past' : '') + (isNow ? ' now-ev' : ''),
      );
      button.type = 'button';
      button.setAttribute('aria-label', eventLabel(event));
      button.title = eventLabel(event);
      button.style.top = (event.slot - state.firstSlot) * rowPx + 2 + 'px';
      button.style.height = event.len * rowPx - 4 + 'px';
      button.style.left = `calc(${(event.lane / event.n) * 100}% + ${event.lane ? 2 : 0}px)`;
      button.style.width = `calc(${100 / event.n}% - ${event.n > 1 ? 2 : 0}px)`;
      button.style.setProperty('--lines', Math.max(1, Math.min(4, Math.floor((event.len * rowPx - 47) / 17.5))));
      // godziny i znacznik tygodnia w osobnych elementach: znacznik [A]/[B] nigdy nie jest ucinany „…”
      const timeSpan = el('span', 'tm tm-row');
      timeSpan.append(el('span', 'tm-t', event.from_ + '–' + event.to));
      if (isSingleWeek(event)) {
        const only = el('span', 'only', week);
        only.title = 'Tylko w tygodniu ' + week;
        timeSpan.append(only);
      }
      // rodzaj mówi litera przed salą, więc wąski kafelek nie utnie sali jako pierwszej
      const badge = kindBadge(kind(event.tag)),
        place = el('span', null, badge ? eventPlace(event) : eventMeta(event));
      if (badge) place.prepend(badge, ' ');
      button.append(el('b', null, tileTitle(event)), timeSpan, place);
      button.onclick = () => loadDetail().then((m) => m.showDetail(event, button));
      button.ondblclick = () => {
        loadDetail().then((m) => m.startMove(event));
      };
      column.append(button);
    }

    // magnetyczne „duchy” innych kandydatów na siatce (z obsługą nakładania się przez lanes)
    if (state.moving && state.scan) {
      const columnGhosts = ghosts
        .filter((candidate) => candidate.cols.includes(dayName) && !sameSlot(candidate, active))
        .map((candidate) => ({ c: candidate, slot: candidate.slot, len: state.scan.activity.len }));
      let ghostIndex = 0;
      for (const item of layoutLanes(columnGhosts)) {
        const candidate = item.c,
          gapClass = compareGaps(candidate, state.scan),
          isBest = sameSlot(candidate, bestCandidate),
          narrow = item.n >= 2;
        const ghostButton = el(
          'button',
          'ghost ' + gapClass + (candidate.warnings.length ? ' warn' : '') + (narrow ? ' narrow' : ''),
        );
        ghostButton.style.setProperty('--gi', String(ghostIndex++));
        ghostButton.type = 'button';
        ghostButton.style.top = (candidate.slot - state.firstSlot) * rowPx + 2 + 'px';
        ghostButton.style.height = state.scan.activity.len * rowPx - 4 + 'px';
        ghostButton.style.left = `calc(${(item.lane / item.n) * 100}% + ${item.lane ? 2 : 0}px)`;
        ghostButton.style.width = `calc(${100 / item.n}% - ${item.n > 1 ? 2 : 0}px)`;
        // wąski duch: sama zmiana okienek; szeroki: pełny opis, najlepszy kandydat z gwiazdką
        const deltaText = narrow
          ? gapClass === 'same'
            ? ''
            : gapDelta(candidate, state.scan)
          : isBest
            ? 'Najlepszy · ' + gapChangeText(candidate, state.scan)
            : gapChangeText(candidate, state.scan);
        if (deltaText) ghostButton.append(el('span', 'g-delta', deltaText));
        ghostButton.append(el('span', 'g-tm', narrow ? candidate.from_ : candidate.from_ + '–' + candidate.to));
        ghostButton.title =
          candidate.day +
          ' ' +
          candidate.from_ +
          '–' +
          candidate.to +
          ' · ' +
          gapChangeText(candidate, state.scan) +
          ' · sale: ' +
          candidate.free_rooms.join(', ') +
          (candidate.warnings.length ? ' · uwaga: ' + candidate.warnings.join('; ') : '');
        ghostButton.setAttribute(
          'aria-label',
          'Przenieś na ' +
            candidate.day +
            ' ' +
            candidate.from_ +
            '–' +
            candidate.to +
            ', ' +
            gapChangeText(candidate, state.scan),
        );
        ghostButton.onclick = () => {
          state.hovered = null;
          loadConflict().then((m) => m.selectCandidate(candidate, null));
        };
        // najechanie pokazuje szczegóły ducha; zjechanie wraca do aktywnego kandydata
        ghostButton.onmouseenter = () => loadMove().then((m) => m.hoverDetail(candidate));
        ghostButton.onmouseleave = () => loadMove().then((m) => m.leaveDetail());
        column.append(ghostButton);
      }

      // żywy podgląd przeniesionych zajęć w wybranym/najechanym terminie!
      if (active && active.cols.includes(dayName)) {
        const gapClass = compareGaps(active, state.scan),
          previewButton = el('button', 'ev preview k-' + kind(state.moving.tag) + ' ' + gapClass);
        previewButton.type = 'button';
        previewButton.style.top = (active.slot - state.firstSlot) * rowPx + 2 + 'px';
        previewButton.style.height = state.scan.activity.len * rowPx - 4 + 'px';
        previewButton.style.setProperty(
          '--lines',
          Math.max(1, Math.min(2, Math.floor((state.scan.activity.len * rowPx - 52) / 17.5))),
        );
        const roomText = active.free_rooms.length
          ? roomLabel(active.free_rooms[0]) +
            (active.free_rooms.length > 1 ? ' (+' + (active.free_rooms.length - 1) + ')' : '')
          : 'bez sali';
        previewButton.append(
          el('b', null, tileTitle(state.moving)),
          el('span', 'tm', active.from_ + '–' + active.to + ' · ' + roomText),
          el('span', 'pv-badge', gapChangeText(active, state.scan)),
        );
        previewButton.title =
          'Podgląd nowego terminu: ' +
          active.day +
          ' ' +
          active.from_ +
          '–' +
          active.to +
          ', sala ' +
          active.free_rooms.join(', ');
        previewButton.onclick = () => {
          state.hovered = null;
          loadConflict().then((m) => m.selectCandidate(active, null));
        };
        column.append(previewButton);
      }
    }
    grid.append(column);
  }

  // lista dnia (telefon): zakładki dni tygodnia z animowaną podmianą zawartości bez przewijania
  if (!state.mobileDay[week] || !DAYS.includes(state.mobileDay[week])) {
    state.mobileDay[week] = pickInitialMobileDay(state.timetable, week, today);
  }
  let activeDay = state.mobileDay[week];
  const agenda = el('div', 'agenda');
  const dayBar = el('div', 'ag-days');
  dayBar.setAttribute('role', 'tablist');
  dayBar.setAttribute('aria-label', 'Dni tygodnia — Tydzień ' + week);
  dayBar.style.setProperty('--ag-idx', String(DAYS.indexOf(activeDay)));
  const indicator = el('span', 'ag-indicator');
  indicator.setAttribute('aria-hidden', 'true');
  dayBar.append(indicator);

  const stage = el('div', 'ag-stage');
  const dayButtons = new Map();
  const dayPanels = new Map();

  const selectDay = (day, { animate = true, focus = false } = {}) => {
    if (day === activeDay) {
      if (focus) dayButtons.get(day)?.focus({ preventScroll: true });
      return;
    }
    const direction = DAYS.indexOf(day) > DAYS.indexOf(activeDay) ? 1 : -1;
    const prevPanel = dayPanels.get(activeDay);
    const nextPanel = dayPanels.get(day);
    activeDay = day;
    state.mobileDay[week] = day;
    dayBar.style.setProperty('--ag-idx', String(DAYS.indexOf(day)));
    for (const [btnDay, btn] of dayButtons) {
      const isSelected = btnDay === day;
      btn.classList.toggle('on', isSelected);
      btn.setAttribute('aria-selected', String(isSelected));
      btn.tabIndex = isSelected ? 0 : -1;
    }
    if (focus) dayButtons.get(day)?.focus({ preventScroll: true });
    if (animate) {
      animateAgendaTabSwitch(stage, prevPanel, nextPanel, direction);
    } else {
      for (const [panelDay, panel] of dayPanels) panel.hidden = panelDay !== day;
    }
  };

  for (let dayIndex = 0; dayIndex < DAYS.length; dayIndex++) {
    const day = DAYS[dayIndex],
      dayName = day + ' ' + week,
      hasPreview = Boolean(state.moving && state.scan && active && active.cols.includes(dayName)),
      hasAny = state.timetable.some((event) => event.day === dayName) || hasPreview,
      isActive = day === activeDay;
    const dayButton = el(
      'button',
      'ag-day' +
        (isActive ? ' on' : '') +
        (day === today ? ' today' : '') +
        (hasAny ? '' : ' empty') +
        (hasPreview ? ' has-preview' : ''),
      shortDay(day),
    );
    dayButton.type = 'button';
    dayButton.id = 'ag-tab-' + week + '-' + dayIndex;
    dayButton.setAttribute('role', 'tab');
    dayButton.setAttribute('aria-controls', 'ag-panel-' + week + '-' + dayIndex);
    dayButton.setAttribute('aria-selected', String(isActive));
    dayButton.tabIndex = isActive ? 0 : -1;
    dayButton.dataset.day = day;
    dayButton.setAttribute(
      'aria-label',
      day + (day === today ? ', dziś' : '') + (hasAny ? '' : ', brak zajęć'),
    );
    dayButton.onclick = () => selectDay(day, { animate: true });
    dayButton.onkeydown = (event) => {
      let nextIndex = null;
      if (event.key === 'ArrowRight') nextIndex = (dayIndex + 1) % DAYS.length;
      else if (event.key === 'ArrowLeft') nextIndex = (dayIndex - 1 + DAYS.length) % DAYS.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = DAYS.length - 1;
      if (nextIndex === null) return;
      event.preventDefault();
      selectDay(DAYS[nextIndex], { animate: true, focus: true });
    };
    dayButtons.set(day, dayButton);
    dayBar.append(dayButton);
  }
  agenda.append(dayBar, stage);
  // godzina „od” pogrubiona nad godziną „do”
  const stackTime = (fromText, toText) => {
    const timeSpan = el('span', 'ag-tm');
    timeSpan.append(el('strong', null, fromText), el('span', null, toText));
    return timeSpan;
  };
  for (let dayIndex = 0; dayIndex < DAYS.length; dayIndex++) {
    const day = DAYS[dayIndex],
      dayName = day + ' ' + week,
      panel = el('div', 'ag-panel'),
      ul = el('ul'),
      h3 = el('h3', null, day);
    panel.id = 'ag-panel-' + week + '-' + dayIndex;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', 'ag-tab-' + week + '-' + dayIndex);
    panel.dataset.agDay = dayName;
    panel.hidden = day !== activeDay;
    if (day === today) h3.append(' ', el('span', 'pill now', 'dziś'));
    panel.append(h3, ul);
    dayPanels.set(day, panel);
    stage.append(panel);
    // pozycje dnia: zajęcia (e), okienka (r) i podgląd przenoszonych zajęć (pv), posortowane po slocie s
    const agendaItems = [
      ...state.timetable.filter((other) => other.day === dayName).map((event) => ({ s: event.slot, e: event })),
      ...gapsOf(dayName).map((run) => ({ s: run.i, r: run })),
      ...(state.moving && state.scan && active && active.cols.includes(dayName)
        ? [{ s: active.slot, pv: active }]
        : []),
    ].sort((a, b) => a.s - b.s);
    if (!agendaItems.length) ul.append(el('li', 'free', 'Brak zajęć'));
    for (const item of agendaItems) {
      const li = el('li');
      if (item.pv) {
        const gapClass = compareGaps(item.pv, state.scan),
          button = el('button', 'row preview ' + gapClass + ' k-' + kind(state.moving.tag)),
          body = el('span', 'ag-body');
        button.type = 'button';
        body.append(
          el('b', null, 'Nowy termin: ' + short(state.moving.subject)),
          el(
            'small',
            null,
            gapChangeText(item.pv, state.scan) + ' · sala ' + item.pv.free_rooms.map(roomLabel).join(', '),
          ),
        );
        button.append(stackTime(item.pv.from_, item.pv.to), body);
        button.onclick = () => {
          loadConflict().then((m) => m.selectCandidate(item.pv, null));
        };
        li.append(button);
      } else if (item.r) {
        const gapRow = el('button', 'gaprow');
        gapRow.type = 'button';
        gapRow.disabled = Boolean(state.moving);
        gapRow.append(
          stackTime(slotFrom(item.r.i), slotTo(item.r.i + item.r.n - 1)),
          el('span', null, 'Okienko · ' + formatDuration(item.r.n)),
        );
        if (!state.moving) {
          gapRow.append(el('span', 'gap-pill', 'Napraw'));
          gapRow.onclick = () => loadMove().then((m) => m.fixGap(dayName, item.r, gapRow));
        }
        li.append(gapRow);
      } else {
        const event = item.e,
          isPast =
            isCurrentWeek &&
            !now.next &&
            !state.moving &&
            (dayIndex < todayIndex || (dayIndex === todayIndex && toMinutes(event.to) <= now.min));
        const isNow =
          isCurrentWeek &&
          !now.next &&
          !state.moving &&
          dayIndex === todayIndex &&
          toMinutes(event.from_) <= now.min &&
          now.min < toMinutes(event.to);
        const button = el(
            'button',
            'row k-' + kind(event.tag) + eventClass(event) + (isPast ? ' past' : '') + (isNow ? ' now-ev' : ''),
          ),
          body = el('span', 'ag-body');
        button.type = 'button';
        button.setAttribute('aria-label', eventLabel(event));
        const subjectTitle = el('b', null, short(event.subject));
        if (isNow) subjectTitle.append(el('span', 'pill now', 'teraz'));
        if (isMovingOccurrence(event)) subjectTitle.append(el('span', 'only', 'stąd'));
        else if (isSingleWeek(event)) subjectTitle.append(el('span', 'only', 'tylko ' + week));
        body.append(subjectTitle, el('small', null, eventMeta(event) + ' · ' + (event.teacher || '—')));
        button.append(stackTime(event.from_, event.to), body);
        button.onclick = () => loadDetail().then((m) => m.showDetail(event, button));
        li.append(button);
      }
      ul.append(li);
    }
  }
  box.append(grid, agenda);
  return box;
}

/** Rysuje linię „teraz” w dzisiejszej kolumnie bieżącego tygodnia i odświeża pasek statusu na żywo. */
export function placeNowLine() {
  document.querySelectorAll('.nowline,.nowguide,.nowtag').forEach((line) => line.remove());
  const now = nowInfo();
  renderLive();
  if (now.next || !now.day) return;
  const column = document.querySelector('.card.cur .col[data-day="' + now.day + ' ' + now.w + '"]');
  if (!column) return;
  const rowPx = rowHeight();
  let offsetY = null;
  // w trakcie slotu: pozycja proporcjonalna; na przerwie między slotami: początek następnego slotu
  for (let slot = state.firstSlot; slot < state.lastSlot; slot++) {
    const slotStart = toMinutes(slotFrom(slot)),
      slotEnd = toMinutes(slotTo(slot));
    if (now.min >= slotStart && now.min < slotEnd) {
      offsetY = (slot - state.firstSlot + (now.min - slotStart) / (slotEnd - slotStart)) * rowPx;
      break;
    }
    if (now.min >= slotEnd && slot + 1 < state.lastSlot && now.min < toMinutes(slotFrom(slot + 1))) {
      offsetY = (slot + 1 - state.firstSlot) * rowPx;
      break;
    }
  }
  if (offsetY == null) return;
  const line = el('div', 'nowline');
  line.style.top = offsetY + 'px';
  line.title = 'Teraz';
  column.append(line);
  // prowadnica przez cały tydzień i metka godziny na osi (widoczne tylko w motywie kreślarskim)
  const card = column.closest('.card');
  card.querySelectorAll('.col').forEach((other) => {
    if (other === column) return;
    const guide = el('div', 'nowguide');
    guide.style.top = offsetY + 'px';
    other.append(guide);
  });
  const tag = el('span', 'nowtag', Math.floor(now.min / 60) + ':' + String(now.min % 60).padStart(2, '0'));
  tag.style.top = offsetY + 'px';
  const times = card.querySelector('.times');
  // etykieta osi pod metką jest ukrywana w całości, zamiast być przecięta w połowie
  times.querySelectorAll('div').forEach((label) => {
    label.classList.toggle('under-now', Math.abs(parseFloat(label.style.top) + 9 - offsetY) < 17);
  });
  times.append(tag);
}

/** Wypełnia legendę (#legend) rodzajami zajęć obecnymi w planie oraz okienkami i zajęciami co drugi tydzień. */
export function renderLegend() {
  const legend = $('#legend'),
    kinds = new Set(state.timetable.map((event) => kind(event.tag)));
  legend.replaceChildren();
  for (const [kindCode, label] of [
    ['W', 'Wykład'],
    ['C', 'Ćwiczenia'],
    ['L', 'Laboratorium'],
    ['O', 'Inne'],
  ])
    if (kinds.has(kindCode)) {
      const entry = el('span', 'k-' + kindCode),
        swatch = el('i');
      if (KIND_LETTER[kindCode]) swatch.textContent = KIND_LETTER[kindCode];
      entry.append(swatch, label);
      legend.append(entry);
    }
  if (state.gaps.detail.length) {
    const entry = el('span');
    entry.append(el('i', 'gp'), 'Okienko');
    legend.append(entry);
  }
  if (state.timetable.some(isSingleWeek)) {
    const entry = el('span');
    entry.append(el('span', 'only', 'A'), el('span', 'only', 'B'), 'tylko w tygodniu A / B');
    legend.append(entry);
  }
  $('#hint').hidden = Boolean(state.moving) || !state.timetable.length;
}
