// Czysta logika strony planu: bez DOM i bez obiektu state, więc testowana w Node (tests/plan-logic.test.js).
import { sourcesFrom } from '../../shared/report-codec.js';
import { shortSubject as short } from '../../shared/text.js';
import { REASON_KIND } from './format.js';

const WEEKDAYS = ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek'];
const minutesOf = (time) => {
  const [hours, minutes] = time.split(':');
  return +hours * 60 + +minutes;
};

/**
 * Najbliższe zajęcia od chwili `now` w cyklu dwóch tygodni (A, B).
 * @param {{day: string, from_: string, to: string}[]} events zajęcia, day np. 'Wtorek B'
 * @param {{w: 'A'|'B', day: string|null, min: number}} now jak nowInfo(); day = null w weekend (w to już następny tydzień)
 * @returns {{event: object, current: boolean, workdays: number}|null} workdays: ile dni roboczych naprzód (0 = dziś)
 */
export function findNextUp(events, now) {
  const start = (now.w === 'A' ? 0 : 5) + (now.day ? WEEKDAYS.indexOf(now.day) : 0);
  for (let step = 0; step < 10; step++) {
    const position = (start + step) % 10,
      dayName = WEEKDAYS[position % 5] + ' ' + (position < 5 ? 'A' : 'B');
    const isToday = step === 0 && now.day;
    const dayEvents = events
      .filter((event) => event.day === dayName && (!isToday || minutesOf(event.to) > now.min))
      .sort((a, b) => minutesOf(a.from_) - minutesOf(b.from_));
    if (dayEvents.length) {
      const event = dayEvents[0];
      return { event, current: Boolean(isToday) && minutesOf(event.from_) <= now.min, workdays: step };
    }
  }
  return null;
}

/**
 * Domyślny dzień w mobilnej agendzie: dziś (jeśli podane), pierwszy dzień z zajęciami w danym tygodniu albo Poniedziałek.
 * @param {{day: string}[]} events
 * @param {'A'|'B'} week
 * @param {string|null} today
 * @returns {string}
 */
export function pickInitialMobileDay(events, week, today) {
  if (today && WEEKDAYS.includes(today)) return today;
  const firstBusy = WEEKDAYS.find((day) => events.some((event) => event.day === day + ' ' + week));
  return firstBusy || WEEKDAYS[0];
}

/**
 * Indeksy slotów (w kolejności rosnącej) zgrupowane w ciągłe przerwy.
 * @param {string[]} slots nazwy slotów, np. ['8:45-9:30', '9:30-10:15']
 * @param {string[]} allSlots wszystkie sloty dnia w kolejności (state.slots)
 * @returns {{i: number, n: number}[]} i: pierwszy slot, n: liczba slotów
 */
export function slotRuns(slots, allSlots) {
  const slotIndexes = slots
      .map((slotName) => allSlots.indexOf(slotName))
      .filter((slotIndex) => slotIndex >= 0)
      .sort((a, b) => a - b),
    runs = [];
  for (const slotIndex of slotIndexes) {
    const lastRun = runs[runs.length - 1];
    if (lastRun && lastRun.i + lastRun.n === slotIndex) lastRun.n++;
    else runs.push({ i: slotIndex, n: 1 });
  }
  return runs;
}

/**
 * Rozkład nachodzących na siebie zajęć na tory (kolumny w obrębie dnia). Dopisuje do elementów
 * `lane` (numer toru) i `n` (liczba torów w grupie nachodzących zajęć). Sortuje `items` w miejscu.
 * @param {{slot: number, len: number}[]} items
 */
export function layoutLanes(items) {
  items.sort((a, b) => a.slot - b.slot);
  let cluster = [],
    clusterEnd = -1;
  const placed = [];
  const flushCluster = () => {
    const laneCount = Math.max(0, ...cluster.map((item) => item.lane + 1));
    cluster.forEach((item) => {
      item.n = laneCount;
      placed.push(item);
    });
    cluster = [];
  };
  for (const item of items) {
    if (item.slot >= clusterEnd && cluster.length) {
      flushCluster();
    }
    const usedLanes = new Set(cluster.filter((other) => other.slot + other.len > item.slot).map((other) => other.lane));
    let lane = 0;
    while (usedLanes.has(lane)) lane++;
    item.lane = lane;
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd <= item.slot && !cluster.length ? 0 : clusterEnd, item.slot + item.len);
  }
  flushCluster();
  return placed;
}

/** Dzieli kandydatów skanu na poprawiających (imp) i niezmieniających (same) liczbę okienek; bez ostrzeżeń najpierw. */
export function rankCandidates(scanResult) {
  const improving = [],
    equal = [];
  for (const candidate of scanResult.candidates)
    if (candidate.gaps_after < scanResult.gaps_before) improving.push(candidate);
    else if (candidate.gaps_after === scanResult.gaps_before) equal.push(candidate);
  // stabilne sortowanie: kandydaci bez ostrzeżeń przed tymi z ostrzeżeniami, poza tym kolejność z API
  const sortByWarnings = (list) =>
    list
      .map((candidate, index) => [candidate, index])
      .sort((x, y) => (x[0].warnings.length > 0) - (y[0].warnings.length > 0) || x[1] - y[1])
      .map((pair) => pair[0]);
  return { imp: sortByWarnings(improving), same: sortByWarnings(equal) };
}

/**
 * Okienka grup wspólnych po przeniesieniu do terminu kandydata (z pól shared_gaps skanu).
 * @returns {{total: number, unchanged: number, worse: object[], better: object[], worseSum: number, betterSum: number}|null}
 *   worse/better: [{group, before, after, days, delta}]; null, gdy skan nie liczył grup wspólnych
 */
export function sharedGapSummary(candidate, scanResult) {
  if (!candidate || !candidate.shared_gaps || !scanResult || !scanResult.shared_gaps_before) return null;
  const total = Object.keys(scanResult.shared_gaps_before).length;
  const changes = candidate.shared_gaps.changes.map((change) => ({ ...change, delta: change.after - change.before }));
  const byDelta = (a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.group.localeCompare(b.group, 'pl', { numeric: true });
  const worse = changes.filter((change) => change.delta > 0).sort(byDelta),
    better = changes.filter((change) => change.delta < 0).sort(byDelta);
  return {
    total,
    unchanged: total - changes.length,
    worse,
    better,
    worseSum: worse.reduce((sum, change) => sum + change.delta, 0),
    betterSum: -better.reduce((sum, change) => sum + change.delta, 0),
  };
}

/**
 * Chipy grup wspólnych (summary z sharedGapSummary): wspólny prefiks rocznika i wspólne dni pokazane raz,
 * na chipie tylko podgrupa i zmiana. level: 1–3 pogorszenie (1–2, 3–5, 6+ okienek), 0 poprawa.
 * @returns {{prefix: string, days: string[]|null, chips: {label: string, delta: number, days: string[], level: number}[]}}
 */
export function sharedChips(summary) {
  const changes = [...summary.worse, ...summary.better];
  const heads = changes.map((change) => change.group.replace(/-[^-]+$/, ''));
  const prefix = heads.length && heads.every((head, i) => head === heads[0] && head !== changes[i].group) ? heads[0] : '';
  const dayKeys = changes.map((change) => change.days.join('|'));
  const days = changes.length && dayKeys.every((key) => key === dayKeys[0]) ? changes[0].days : null;
  return {
    prefix,
    days,
    chips: changes.map((change) => ({
      label: prefix ? change.group.slice(prefix.length + 1) : change.group,
      delta: change.delta,
      days: days ? [] : change.days,
      level: change.delta < 0 ? 0 : change.delta >= 6 ? 3 : change.delta >= 3 ? 2 : 1,
    })),
  };
}

/**
 * Raport z wyniku skanu: wybrany kandydat (albo najlepszy z rankingu), werdykt, sprawdzenia i dowody.
 * @param {object} scanResult odpowiedź /api/scan
 * @param {{selected?: object|null, scanGroup: string, apiCalls?: Record<string, object>}} context
 */
export function buildReport(scanResult, { selected = null, scanGroup, apiCalls = {} }) {
  // wybrany kandydat, a gdy brak — najlepszy z rankingu
  const activity = scanResult.activity,
    ranked = rankCandidates(scanResult),
    candidate =
      selected && selected.status === 'ok'
        ? selected
        : ranked.imp[0] || ranked.same[0] || scanResult.candidates[0] || null;
  const sharedSummary = sharedGapSummary(candidate, scanResult);
  const optionLabels = [
    scanResult.options.all_rooms
      ? 'wszystkie sale'
      : scanResult.options.any_room && 'inne sale ' + activity.room.split('.')[0] + '.*',
    scanResult.options.both_weeks && 'A i B razem',
    scanResult.options.avoid_early && 'unikaj 7:00',
    scanResult.options.shared ? 'sprawdzaj grupy wspólne' : 'bez grup wspólnych',
  ].filter(Boolean);
  const ignoredLabels = scanResult.ignored.map((event) => short(event.subject) + ' ' + event.day + ' ' + event.from_);
  // liczba zablokowanych komórek wg rodzaju powodu (każdy rodzaj liczony raz na komórkę)
  const blockedByKind = {};
  scanResult.cells
    .filter((cell) => cell.status === 'blocked')
    .forEach((cell) =>
      new Set(cell.reasons.map((reason) => reason.kind)).forEach(
        (reasonKind) => (blockedByKind[reasonKind] = (blockedByKind[reasonKind] || 0) + 1),
      ),
    );
  const report = {
    title:
      'Skan: ' +
      short(activity.subject) +
      ' (' +
      activity.tag.split(',')[0] +
      ') z ' +
      scanResult.occurrences.map((occurrence) => occurrence.day).join(' i ') +
      ' ' +
      activity.from_,
    group: scanGroup,
    question:
      'Skan z interfejsu (bez AI). Opcje: ' +
      optionLabels.join(', ') +
      '. Odwołane: ' +
      (ignoredLabels.join('; ') || 'brak') +
      '.',
    gaps_before: scanResult.gaps_before,
    not_checked: [
      'Pojemność i wyposażenie sal',
      scanResult.options.all_rooms
        ? 'Sale spoza planu PRZ'
        : scanResult.options.any_room
          ? 'Sale spoza prefiksu ' + activity.room.split('.')[0] + '.*'
          : 'Inne sale niż ' + activity.room,
      sharedSummary ? null : 'Okienka grup wspólnych po zmianie',
      ignoredLabels.length && 'Czy zajęcia oznaczone jako odwołane naprawdę się nie odbędą (podał użytkownik)',
    ]
      .filter(Boolean)
      .concat(scanResult.notes),
  };
  if (candidate) {
    report.verdict = candidate.gaps_after < scanResult.gaps_before ? 'ok' : 'partial';
    report.gaps_after = candidate.gaps_after;
    report.conclusion =
      'Możliwy termin: ' +
      candidate.day +
      ' ' +
      candidate.from_ +
      '–' +
      candidate.to +
      ', sala ' +
      (candidate.room_choice || candidate.free_rooms.slice(0, 5).join(' / ')) +
      '. Okienka ' +
      scanResult.gaps_before +
      ' → ' +
      candidate.gaps_after +
      '.' +
      (candidate.warnings.length ? ' Uwaga: ' + candidate.warnings.join('; ') + '.' : '') +
      ' Wszystkich możliwych terminów: ' +
      scanResult.candidates.length +
      '.';
    report.proposal = {
      subject: activity.subject,
      from:
        scanResult.occurrences.map((occurrence) => occurrence.day).join(' i ') +
        ' ' +
        activity.from_ +
        '–' +
        activity.to +
        ', ' +
        activity.room,
      day: candidate.day,
      time: candidate.from_ + '–' + candidate.to,
      room: candidate.room_choice || candidate.free_rooms.slice(0, 5).join(', '),
      teacher: activity.teacher,
    };
    report.checks = [
      { label: 'Grupa ' + scanGroup + ' wolna w nowym terminie', ok: true },
      {
        label: 'Prowadzący wolny (bez zajęć i -x-)',
        ok: scanResult.notes.some((note) => note.includes('prowadzącego')) ? null : true,
        detail: activity.teacher,
      },
      { label: 'Wolna sala', ok: true, detail: candidate.free_rooms.join(', ') },
      {
        label: 'Grupy wspólne wolne',
        ok: scanResult.shared_groups.length ? (scanResult.shared_checked ? true : null) : true,
        detail: scanResult.shared_groups.join(', ') || 'brak zajęć wspólnych',
      },
    ];
    if (sharedSummary) {
      const changes = [...sharedSummary.worse, ...sharedSummary.better];
      report.checks.push({
        label: 'Okienka grup wspólnych bez pogorszenia',
        ok: !sharedSummary.worse.length,
        detail: changes.length
          ? changes.map((change) => change.group + ' ' + change.before + ' → ' + change.after).join(', ') +
            (sharedSummary.unchanged ? '; bez zmian: ' + sharedSummary.unchanged : '')
          : 'bez zmian we wszystkich (' + sharedSummary.total + ')',
      });
    }
    if (ignoredLabels.length)
      report.checks.push({ label: 'Zajęcia odwołane pominięte w skanie', ok: null, detail: ignoredLabels.join('; ') });
  } else {
    report.verdict = 'no';
    report.conclusion =
      'Brak możliwego terminu. Odrzucone terminy wg powodu: ' +
      Object.entries(blockedByKind)
        .map(([reasonKind, count]) => REASON_KIND[reasonKind][1] + ' ' + count)
        .join(', ') +
      '.';
    report.checks = Object.entries(blockedByKind).map(([reasonKind, count]) => ({
      label: 'Konflikt: ' + REASON_KIND[reasonKind][1],
      ok: false,
      detail: count + ' terminów',
    }));
  }
  // dowody: zapisane wywołania API (bez sparsowanych odpowiedzi)
  const calls = ['timetable', 'gaps', 'scan'].map((callName) => apiCalls[callName]).filter(Boolean);
  report.sources = sourcesFrom(calls);
  report.calls = calls.map(({ parsed, ...call }) => call);
  return report;
}

/** Wybiera salę dla kandydata: przenosi ją na początek free_rooms (nagłówek, siatka i raport biorą pierwszą). */
export function pickRoom(candidate, room) {
  if (!candidate.free_rooms.includes(room)) return candidate;
  candidate.free_rooms = [room, ...candidate.free_rooms.filter((r) => r !== room)];
  candidate.room_choice = room;
  return candidate;
}

/** Grupuje sale po budynku (litery przed kropką, myślnikiem lub cyfrą): [['A', ['A.112', ...]], ...]. */
export function groupRoomsByBuilding(rooms) {
  const groups = new Map();
  for (const room of [...rooms].sort((a, b) => a.localeCompare(b, 'pl', { numeric: true }))) {
    const building = (room.match(/^[^.\-\d]+/) || [room])[0];
    if (!groups.has(building)) groups.set(building, []);
    groups.get(building).push(room);
  }
  return [...groups];
}
