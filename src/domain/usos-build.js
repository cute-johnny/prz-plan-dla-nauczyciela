// Tabele planu (plan, teach, rooms) z zajęć USOS. Czyste funkcje, bez I/O.
//
// Źródła:
// - zajęcia (termin, sala, prowadzący): USOS;
// - podgrupy (kto chodzi na które zajęcia): reguła z docs/USOS-przypisanie-podgrup-lab-cwiczenia.md;
// - „-x-” (prowadzący albo sala niedostępni) i rezerwacje „Zajęcia” spoza planów grup: kopia planu FET (pbednarz).
//   Takie komórki mają `source: 'pbednarz'` (rezerwacje) albo są napisem 'x' (zawsze z pbednarz).
// Tydzień: USOS „nieparzyste” = kolumna A, „parzyste” = B (sprawdzone na danych zima 2026).

import { timetable, isAct } from './timetable.js';
import { minutes } from './usos-parser.js';
import { slotStart, slotEnd } from '../../public/js/shared/text.js';

const TAG = { LAB: 'Laboratorium', ĆW: 'Ćwiczenia', WYK: 'Wykład', PRO: 'Projekt', SEM: 'Seminarium' };
const WEEK_COLS = { all: ['A', 'B'], irregular: ['A', 'B'], odd: ['A'], even: ['B'] };
const LAB_LIKE = new Set(['LAB', 'PRO']);
const EXERCISE_LIKE = new Set(['ĆW', 'SEM']);

const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();
/** Imię i nazwisko bez kolejności i bez „(FF)”: „Stagraczyński Stefan (FF)” i „Stefan Stagraczyński” → to samo. */
const personKey = (s) => norm(s.replace(/\([^)]*\)/g, '')).split(' ').sort().join(' ');
/** Sala bez dopisków: „V.5(V-D.49)” → „v.5”, „L-27.110” → „l.110”. */
const roomKey = (r) => r.replace(/\(.*\)$/, '').replace(/^([A-ZŁ]+)-\d+\./, '$1.').toLowerCase();

/**
 * Podgrupy rocznika z numerów grup USOS. Ćwiczenia i seminarium n = laby 2n−1 i 2n; laby i projekty n = lab n;
 * wykład = cały rocznik. Ćwiczenia bez labów są osobną podgrupą (jak w FET: „2FSI-C5 Automatic Subgroup”).
 * @returns {{groups: string[], members: (type: string, nr: number) => string[], students: (type, nr) => string}}
 */
export function subgroups(year, lessons) {
  const labs = new Set(lessons.filter((e) => LAB_LIKE.has(e.type)).map((e) => e.nr));
  const exercises = new Set(lessons.filter((e) => EXERCISE_LIKE.has(e.type)).map((e) => e.nr));
  const lab = (n) => `${year}-L${n}`;
  const solo = (n) => `${year}-C${n} Automatic Subgroup`;
  const groups = [...labs].sort((a, b) => a - b).map(lab);
  for (const c of [...exercises].sort((a, b) => a - b)) if (!labs.has(2 * c - 1) && !labs.has(2 * c)) groups.push(solo(c));
  if (!groups.length) groups.push(`${year}-W1`);
  const members = (type, nr) => {
    if (LAB_LIKE.has(type)) return labs.has(nr) ? [lab(nr)] : [solo(nr)];
    if (EXERCISE_LIKE.has(type)) {
      const m = [2 * nr - 1, 2 * nr].filter((n) => labs.has(n)).map(lab);
      return m.length ? m : [solo(nr)];
    }
    return groups; // wykład i inne: cały rocznik
  };
  // Jak w FET: ćwiczenia „1FSI-C3”, wykład „1FSI-W1”, laboratorium bez opisu grupy.
  const students = (type, nr) => (EXERCISE_LIKE.has(type) ? `${year}-C${nr}` : LAB_LIKE.has(type) ? '' : `${year}-W1`);
  return { groups, members, students };
}

function nearest(slots, pick, m) {
  let best = 0;
  slots.forEach((s, i) => {
    if (Math.abs(minutes(pick(s)) - m) < Math.abs(minutes(pick(slots[best])) - m)) best = i;
  });
  return best;
}

/**
 * @param usos {Map<string, object[]>} rocznik (np. '1FSI') → zajęcia z parseUsos
 * @param tpl snapshot FET (pbednarz): slots, cols, teach, rooms, plan — źródło „-x-”, rezerwacji i nazw prowadzących/sal
 * @param urls {Map<string, string>} rocznik → adres strony USOS
 * @returns {{tables: {plan: Map, teach: Map, rooms: Map}, warnings: string[]}}
 */
export function buildFromUsos(usos, tpl, urls = new Map()) {
  const { slots, cols } = tpl;
  const warnings = [];
  // Nazwy jak w FET, żeby „-x-” z pbednarz trafiało do właściwego prowadzącego i sali.
  const teacherNames = new Map([...tpl.teach.keys()].map((t) => [personKey(t), t]));
  const roomNames = new Map([...tpl.rooms.keys()].map((r) => [roomKey(r), r]));
  const teacher = (p) => teacherNames.get(personKey(p)) || p.replace(/^(.*) (\S+)$/, '$2 $1'); // „Imię Nazwisko” → „Nazwisko Imię”
  const room = (r) => (r ? (tpl.rooms.has(r) ? r : roomNames.get(roomKey(r)) || r) : '');

  // Z pbednarz w planach prowadzących i sal zostają „-x-” i rezerwacje spoza planów grup („Zajęcia”).
  // Zajęcia z USOS mają pierwszeństwo: zastępują je w całości.
  const planSubjects = new Set([...tpl.plan.values()].flatMap((tb) => timetable(tb).map((a) => a.subject)));
  const carried = new WeakSet();
  const fromPbednarz = (tb) => {
    const copies = new Map();
    return tb.grid.map((row) => row.map((c) => {
      if (c === 'x') return c;
      if (!isAct(c) || planSubjects.has(c.subject)) return null;
      if (!copies.has(c)) {
        const copy = { ...c, source: 'pbednarz' };
        carried.add(copy);
        copies.set(c, copy);
      }
      return copies.get(c);
    }));
  };
  const blank = () => ({ slots, cols, grid: slots.map(() => new Array(cols.length).fill(null)), url: null });
  const overlay = (tb) => ({ slots, cols, grid: fromPbednarz(tb), url: null, pbednarz_url: tb.url });
  const teach = new Map([...tpl.teach].map(([t, tb]) => [t, overlay(tb)]));
  const rooms = new Map([...tpl.rooms].map(([r, tb]) => [r, overlay(tb)]));
  const plan = new Map();

  const place = (tables, name, cell, ci, label, url = null) => {
    if (!tables.has(name)) tables.set(name, blank());
    const tb = tables.get(name);
    tb.url ??= url; // źródło: strona sali albo osoby w USOS
    const g = tb.grid;
    for (let r = cell.start; r < cell.start + cell.len; r++) {
      const old = g[r][ci];
      if (isAct(old) && !carried.has(old)) {
        warnings.push(`${label}: ${cols[ci]} ${slots[r]} już zajęte (${old.subject})`);
        continue;
      }
      if (carried.has(old)) for (const row of g) if (row[ci] === old) row[ci] = null;
      g[r][ci] = cell;
    }
  };

  for (const [year, lessons] of usos) {
    const sg = subgroups(year, lessons);
    for (const g of sg.groups) plan.set(g, { ...blank(), url: urls.get(year) || null });
    const key = (e) => [e.subject, e.type, e.nr].join('|');
    // Zajęcia nieregularne („wielokrotnie”, „jednokrotnie”) to zwykle dodatkowe spotkania. Pomijamy je, gdy te same
    // zajęcia mają też termin co tydzień albo co dwa tygodnie; inaczej wstawiamy je w oba tygodnie.
    const regular = new Set(lessons.filter((e) => e.weeks !== 'irregular').map(key));
    for (const e of lessons) {
      if (e.weeks === 'irregular' && regular.has(key(e))) continue;
      const start = nearest(slots, slotStart, e.from);
      const end = Math.max(start, nearest(slots, slotEnd, e.to));
      const persons = e.people.map((p, i) => ({ name: teacher(p), url: e.people_urls?.[i] || null }));
      const base = {
        subject: e.subject, tag: `${TAG[e.type] || e.type}, U${e.nr}`, students: sg.students(e.type, e.nr),
        teacher: persons.map((p) => p.name).join(', '), room: room(e.room), len: end - start + 1, start,
      };
      for (const w of WEEK_COLS[e.weeks]) {
        const ci = cols.indexOf(`${e.day} ${w}`);
        if (ci < 0) {
          warnings.push(`${year}: ${e.subject}: dzień spoza planu (${e.event})`);
          break;
        }
        const cell = { ...base };
        for (const g of sg.members(e.type, e.nr)) place(plan, g, cell, ci, g);
        // Jak w FET: w planie prowadzącego bez prowadzącego, w planie sali bez sali.
        for (const p of persons) place(teach, p.name, { ...cell, teacher: '' }, ci, p.name, p.url);
        if (cell.room) place(rooms, cell.room, { ...cell, room: '' }, ci, cell.room, e.room_url);
      }
    }
  }
  return { tables: { plan, teach, rooms }, warnings };
}
