// Formatowanie i drobne funkcje bez stanu: nazwy dni, sal, przedmiotów, czas, odmiana „okienko”.
import { shortSubject as short, slotEnd, slotStart, tagKind as kind } from '../../shared/text.js';
import { state } from './state.js';

/** Nazwy dni roboczych w kolejności tygodnia. */
export const DAYS = ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek'];

/** Klucz zajęć: dzień|slot oraz (jeśli są) podgrupy — identyfikuje wystąpienie w state.ignored itp. */
export const eventKey = (event) => event.day + '|' + event.slot + (event.groups ? '|' + event.groups.join(',') : '');

/** Zapis zajęć w formacie parametru ignore w API: dzień|slot. */
export const ignoreSpec = (event) => event.day + '|' + event.slot;

/** Krótka nazwa grupy, np. 1FSI-L5 -> L5. */
export const shortGroup = (group) => group.replace(/ Automatic Subgroup$/, '').replace(/^.*-/, '');

/** Etykiety rodzajów zajęć (wynik tagKind). */
export const KIND_LABEL = { W: 'Wykład', C: 'Ćwiczenia', L: 'Lab', O: 'Inne' };

/** Godzina początku slotu o danym indeksie w state.slots. */
export const slotFrom = (slotIndex) => slotStart(state.slots[slotIndex]),
  /** Godzina końca slotu o danym indeksie w state.slots. */
  slotTo = (slotIndex) => slotEnd(state.slots[slotIndex]);

/** Czas trwania n slotów (po 45 min) jako tekst, np. „1 h 30 min”. */
export const formatDuration = (slotCount) => {
  const minutes = slotCount * 45;
  return (
    (minutes >= 60 ? Math.floor(minutes / 60) + ' h ' : '') + (minutes % 60 ? (minutes % 60) + ' min' : '')
  ).trim();
};

/** Odmiana słowa „okienko” przez liczbę. */
export const gapWord = (count) =>
  count === 1
    ? 'okienko'
    : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14)
      ? 'okienka'
      : 'okienek';

// Krótka nazwa do kafelka (pełna w dymku i szczegółach).
// Słowa pomijane przy tworzeniu skrótu.
const ACRONYM_SKIP = new Set(['z', 'ze', 'i', 'w', 'we', 'do', 'na', 'o', 'od', 'dla', 'po', 'oraz', 'a', 'u']);

// Skrót z pierwszych liter (maks. 4) + liczby występujące w nazwie.
const acronym = (text) => {
  const words = text.split(/[\s-]+/).filter((word) => word && !ACRONYM_SKIP.has(word.toLowerCase())),
    numbers = words.filter((word) => /^\d+$/.test(word)).join(' ');
  return (
    words
      .filter((word) => !/^\d+$/.test(word))
      .map((word) => word[0].toUpperCase())
      .join('')
      .slice(0, 4) + (numbers ? ' ' + numbers : '')
  );
};

/** Tytuł kafelka: krótka nazwa przedmiotu, a długie nazwy skracane do akronimu (część po „:” zostaje). */
export const tileTitle = (event) => {
  const name = short(event.subject);
  if (name.length <= 24) return name;
  const colon = name.indexOf(':');
  return colon > 0 ? acronym(name.slice(0, colon)) + ':' + name.slice(colon + 1) : acronym(name);
};

/** Czytelna nazwa sali; zakres sal łączonych (np. „B.1_2_3”) zapisuje jako „B.1–2 (3)”. */
export const roomLabel = (room) => {
  if (!room) return 'bez sali';
  const match = /^(.+?\.)(\d+)((?:_\d+)+)$/.exec(room);
  if (!match) return room;
  const parts = [match[2], ...match[3].slice(1).split('_')];
  return parts.length < 3
    ? room
    : match[1] + parts[0] + '–' + parts[parts.length - 2] + ' (' + parts[parts.length - 1] + ')';
};

/** Linia opisu zajęć: rodzaj · sala · (podgrupy, jeśli nie wszystkie). */
export const eventMeta = (event) => KIND_LABEL[kind(event.tag)] + ' · ' + eventPlace(event);

/** Sala i (jeśli nie cała grupa) podgrupy, np. „P.15 · L5”. */
export const eventPlace = (event) =>
  roomLabel(event.room) +
  (event.groups && event.groups.length < state.subgroups.length ? ' · ' + event.groups.map(shortGroup).join(', ') : '');

/** Czy zajęcia odbywają się tylko w jednym tygodniu (brak odpowiednika w tygodniu A/B). */
export const isSingleWeek = (event) => {
  const dayName = event.day.slice(0, -1),
    otherWeek = event.day.endsWith('A') ? 'B' : 'A';
  return !state.timetable.some(
    (other) =>
      other.day === dayName + otherWeek &&
      other.subject === event.subject &&
      other.from_ === event.from_ &&
      other.to === event.to,
  );
};

// Numer tygodnia ISO 8601 dla daty.
const isoWeek = (date) => {
  const utcDate = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())),
    weekday = utcDate.getUTCDay() || 7;
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - weekday);
  return Math.ceil(((utcDate - Date.UTC(utcDate.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
};

/** Informacje o „teraz”: tydzień A/B, dzień, minuta dnia i zakres dat tygodnia (w weekend — następnego). */
export function nowInfo() {
  const now = new Date(),
    weekday = now.getDay(),
    isWeekend = weekday === 0 || weekday === 6,
    monday = new Date(now);
  monday.setDate(now.getDate() - ((weekday + 6) % 7) + (isWeekend ? 7 : 0));
  const friday = new Date(monday);
  friday.setDate(monday.getDate() + 4);
  const dayMonth = (date) => date.getDate() + '.' + (date.getMonth() + 1);
  return {
    w: isoWeek(monday) % 2 === 0 ? 'B' : 'A',
    next: isWeekend,
    day: isWeekend ? null : DAYS[weekday - 1],
    min: now.getHours() * 60 + now.getMinutes(),
    range: dayMonth(monday) + '–' + dayMonth(friday),
  };
}

/** Zamienia „GG:MM” na liczbę minut od północy. */
export const toMinutes = (time) => {
  const [hours, minutes] = time.split(':');
  return +hours * 60 + +minutes;
};

/** Pełny opis zajęć w jednej linii (np. do aria-label). */
export const eventLabel = (event) =>
  short(event.subject) +
  ', ' +
  event.day +
  ' ' +
  event.from_ +
  '–' +
  event.to +
  ', ' +
  event.tag.split(',')[0] +
  ', sala ' +
  (event.room || '—') +
  ', ' +
  (event.teacher || '—') +
  (isSingleWeek(event) ? ', tylko w tygodniu ' + event.day.slice(-1) : '');

// --- skanowanie terminów (bez AI) ---
/** Rodzaje powodów kolizji: [skrót na chipie, opis]. */
export const REASON_KIND = {
  group: ['G', 'grupa'],
  shared: ['W', 'grupa wspólna'],
  teacher: ['P', 'prowadzący'],
  room: ['S', 'sala'],
  pbednarz: ['X', 'kopia pbednarz (może być nieaktualne)'],
  early: ['7', 'start o 7:00'],
};

/** Skraca nazwy dni w tekście (Poniedziałek -> Pon itd.). */
export const shortDay = (text) =>
  text
    .replace('Poniedziałek', 'Pon')
    .replace('Wtorek', 'Wt')
    .replace('Środa', 'Śr')
    .replace('Czwartek', 'Czw')
    .replace('Piątek', 'Pt');

/** Budynek sali (część przed pierwszą kropką). */
export const roomPrefix = (room) => (room ? room.split('.')[0] : '');

/** Zamienia pierwszy dywiz na półpauzę. */
export const ndash = (text) => text.replace('-', '–');

/** Porównanie okienek kandydata z obecnym planem: 'better' | 'worse' | 'same'. */
export const compareGaps = (candidate, scanResult) =>
  candidate.gaps_after < scanResult.gaps_before
    ? 'better'
    : candidate.gaps_after > scanResult.gaps_before
      ? 'worse'
      : 'same';

/** Zmiana liczby okienek jako krótki znacznik: „−2”, „+1” albo „=”. */
export const gapDelta = (candidate, scanResult) => {
  const delta = candidate.gaps_after - scanResult.gaps_before;
  return delta < 0 ? '−' + -delta : delta > 0 ? '+' + delta : '=';
};

/** Rodzaje powodów (klucze REASON_KIND) występujące u kandydata, w stałej kolejności. */
export const reasonKinds = (candidate) =>
  Object.keys(REASON_KIND).filter((reasonKind) => candidate.reasons.some((reason) => reason.kind === reasonKind));

/** Czy oba terminy istnieją i wskazują ten sam dzień i slot. */
export const sameSlot = (a, b) => !!a && !!b && a.day === b.day && a.slot === b.slot;

/** Zmiana liczby okienek opisana słownie, np. „−1 okienko”, „bez zmian”. */
export const gapChangeText = (candidate, scanResult) => {
  const saved = scanResult.gaps_before - candidate.gaps_after;
  return saved > 0
    ? '−' + saved + ' ' + gapWord(saved)
    : saved < 0
      ? '+' + -saved + ' ' + gapWord(-saved)
      : 'bez zmian';
};

/** Okienka grup wspólnych słownie (summary z sharedGapSummary), np. „inne grupy: +4 okienka (2 z 9)”. */
export const sharedGapText = (summary) =>
  summary.worseSum
    ? 'inne grupy: +' + summary.worseSum + ' ' + gapWord(summary.worseSum) + ' (' + summary.worse.length + ' z ' + summary.total + ')'
    : summary.betterSum
      ? 'inne grupy: −' + summary.betterSum + ' ' + gapWord(summary.betterSum) + ' (' + summary.better.length + ' z ' + summary.total + ')'
      : 'inne grupy bez zmian';

/** Krótki znacznik dla pigułki terminu: „+4” (pogorszenie ma pierwszeństwo), „−2” albo '' bez zmian. */
export const sharedGapTag = (summary) =>
  !summary ? '' : summary.worseSum ? '+' + summary.worseSum : summary.betterSum ? '−' + summary.betterSum : '';

// --- nagłówek i podsumowanie okienek ---
/** Opis ciągu okienek {i, n, day}: „dzień, od–do”. */
export const gapRunLabel = (run) => run.day + ', ' + slotFrom(run.i) + '–' + slotTo(run.i + run.n - 1);

/** Rok i kierunek z nazwy grupy, np. „1FSI-L5” -> ['1', 'FSI']. */
export const yearAndMajor = (groupName) => {
  const match = /^(\d+)([A-ZĄĆĘŁŃÓŚŹŻ]+)-/.exec(groupName);
  return match ? [match[1], match[2]] : ['?', '?'];
};
