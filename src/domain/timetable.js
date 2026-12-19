// Operacje na tabelach planu. Każda tabela ma własne `slots` i `cols` (z parsera).

import { splitPeople, shortSubject, slotStart as from, slotEnd as to } from '../../public/js/shared/text.js';

export { splitPeople, shortSubject };

export const isAct = (c) => c !== null && typeof c === 'object';

/** Zajęcia tabeli w kolejności: kolumna, potem slot startowy. */
export function timetable(tb) {
  const res = [];
  tb.cols.forEach((col, ci) => {
    tb.slots.forEach((_, ri) => {
      const c = tb.grid[ri][ci];
      if (isAct(c) && c.start === ri) {
        res.push({
          day: col, from_: from(tb.slots[ri]), to: to(tb.slots[ri + c.len - 1]), slot: ri,
          subject: c.subject, tag: c.tag, students: c.students, teacher: c.teacher, room: c.room, len: c.len,
          ...(c.source && { source: c.source }), // 'pbednarz': rezerwacja z kopii FET, może być nieaktualna
        });
      }
    });
  });
  return res;
}

/** Okienka: puste sloty między zajęciami w danym dniu i tygodniu. @returns [liczba, szczegóły] */
export function gaps(tb) {
  let n = 0;
  const det = [];
  tb.cols.forEach((col, ci) => {
    const occ = tb.slots.map((_, ri) => ri).filter((ri) => isAct(tb.grid[ri][ci]));
    if (!occ.length) return;
    const miss = [];
    for (let ri = occ[0]; ri <= occ[occ.length - 1]; ri++) if (!occ.includes(ri)) miss.push(ri);
    if (miss.length) {
      n += miss.length;
      det.push({ day: col, empty_slots: miss.map((i) => tb.slots[i]) });
    }
  });
  return [n, det];
}

export function cellDesc(c, slots) {
  if (c === 'x') return '-x- (niedostępne)';
  const extra = [c.students, c.room].filter(Boolean).join(', ');
  return `${shortSubject(c.subject)}${extra ? ` [${extra}]` : ''} ${from(slots[c.start])}–${to(slots[c.start + c.len - 1])}`;
}

const KIND_TABLES = { group: 'plan', teacher: 'teach', room: 'rooms' };

/** Link do tabeli na stronie PRZ, z której pochodzą dane (kind: group/teacher/room). */
export function source(snap, kind, name) {
  const tb = snap[KIND_TABLES[kind]].get(name);
  return { kind, name, url: tb ? tb.url : null };
}

/** Link do tabeli w kopii pbednarz, z której pochodzą „-x-” i rezerwacje (plan z USOS) albo null. */
export function pbSource(snap, kind, name) {
  const tb = snap[KIND_TABLES[kind]].get(name);
  return tb?.pbednarz_url ? { kind: 'pbednarz', name, url: tb.pbednarz_url, fetched_at: snap.pbednarz?.fetched_at } : null;
}

const EXERCISE = /-C\d+$/;
const exerciseCache = new WeakMap();

/**
 * Grupy ćwiczeniowe (np. 1FSI-C3) i ich podgrupy z planu (np. 1FSI-L5, 1FSI-L6).
 * PRZ nie ma ich w planie podgrup, więc członkostwo wynika z pola `students`:
 * podgrupa należy do grupy, jeśli ma w planie zajęcia tej grupy.
 * @returns {Map<string, string[]>} posortowane nazwy grup -> posortowane podgrupy
 */
export function exerciseGroups(snap) {
  if (exerciseCache.has(snap)) return exerciseCache.get(snap);
  const m = new Map();
  for (const [g, tb] of snap.plan) {
    for (const a of timetable(tb)) {
      for (const s of splitPeople(a.students)) {
        if (!EXERCISE.test(s)) continue;
        if (!m.has(s)) m.set(s, new Set());
        m.get(s).add(g);
      }
    }
  }
  const out = new Map([...m.keys()].sort().map((k) => [k, [...m.get(k)].sort()]));
  exerciseCache.set(snap, out);
  return out;
}

/** Plan grupy ćwiczeniowej: zajęcia wszystkich podgrup, wspólne raz, z polem `groups` (które podgrupy). */
export function mergedTimetable(snap, subgroups) {
  const byKey = new Map();
  for (const g of subgroups) {
    for (const a of timetable(snap.plan.get(g))) {
      const k = [a.day, a.slot, a.subject, a.tag, a.teacher, a.room].join('\u0000');
      if (byKey.has(k)) byKey.get(k).groups.push(g);
      else byKey.set(k, { ...a, groups: [g] });
    }
  }
  const cols = snap.cols;
  return [...byKey.values()].sort((x, y) => cols.indexOf(x.day) - cols.indexOf(y.day) || x.slot - y.slot);
}

/** Kopia tabeli bez zajęć o podanych kluczach [kolumna, przedmiot, slot startowy]. */
export function strip(tb, keys) {
  if (!tb) return null;
  const grid = tb.grid.map((row) => row.slice());
  for (const [ci, subj, st] of keys) {
    for (const row of grid) {
      const c = row[ci];
      if (isAct(c) && c.subject === subj && c.start === st) row[ci] = null;
    }
  }
  return { ...tb, grid };
}
