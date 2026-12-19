// Skan terminów: dla zajęć grupy sprawdza każdy możliwy termin i podaje powody odrzucenia.
// Port scan() ze starego app/prz_api.py. Świadome zmiany (plan migracji, sekcja 6;
// `git show ad87bda:docs/PLAN-vercel.md`):
// każdy prowadzący z listy jest sprawdzany, zajęcia bez sali nie sprawdzają sal, pole `matches`.

import { timetable, gaps, isAct, cellDesc, source, pbSource, strip, splitPeople } from './timetable.js';

/** repr() z Pythona dla tekstu w notach (zgodność komunikatów ze starą wersją). */
const repr = (s) => (s.includes("'") && !s.includes('"') ? `"${s}"` : `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`);

import { slotStart as from, slotEnd as to } from '../../public/js/shared/text.js';

/** Zajęcia grupy pasujące do filtrów (podciąg bez wielkości liter; `slot` dokładnie). */
function findActivities(tt, q) {
  return tt.filter((a) => Object.entries(q).every(([k, v]) => (k === 'slot'
    ? String(a.slot) === v
    : String(a[k] ?? '').toLowerCase().includes(v.toLowerCase()))));
}

/** Zajęcia do potraktowania jako odwołane: `dzień|przedmiot`, `dzień|slot` albo sam `przedmiot`. */
function matchIgnore(tt, spec) {
  const i = spec.indexOf('|');
  const d = i >= 0 ? spec.slice(0, i).trim() : '';
  const rest = (i >= 0 ? spec.slice(i + 1) : spec).trim();
  return tt.filter((a) => {
    if (d && !a.day.toLowerCase().startsWith(d.toLowerCase())) return false;
    return /^\d+$/.test(rest) ? a.slot === parseInt(rest, 10) : a.subject.toLowerCase().includes(rest.toLowerCase());
  });
}

/**
 * @param snap Snapshot ze store.js
 * @param q filtry zajęć: subject, teacher, tag, room, day, slot
 * @returns odpowiedź API albo {error, status}
 */
export function scan(snap, group, q, { anyRoom = false, allRooms = false, both = false, ignore = [], avoidEarly = false, shared = true, explain = false } = {}) {
  const PLAN = snap.plan;
  if (!PLAN.has(group)) return { error: 'group not found', status: 404 };
  const gtb = PLAN.get(group);
  const { cols: COLS, slots: SLOTS } = gtb;
  const tt = timetable(gtb);
  const found = findActivities(tt, q);
  if (!found.length) return { error: 'activity not found', status: 404 };
  const act = found[0];
  const L = act.len;
  const ci0 = COLS.indexOf(act.day);
  const notes = [];
  const actKey = (a) => [COLS.indexOf(a.day), a.subject, a.slot];
  const keyStr = (a) => JSON.stringify(actKey(a));

  const occ = [act];
  if (both) {
    const twin = tt.find((a) => a.day === COLS[ci0 ^ 1] && a.slot === act.slot && a.subject === act.subject && a.tag === act.tag);
    if (twin) occ.push(twin);
    else { both = false; notes.push(`Brak tych samych zajęć w drugim tygodniu: przenoszę tylko ${act.day}.`); }
  }
  const seen = new Set(occ.map(keyStr));
  const ign = [];
  for (const spec of ignore) {
    const m = matchIgnore(tt, spec);
    for (const a of m) if (!seen.has(keyStr(a))) { seen.add(keyStr(a)); ign.push(a); }
    if (!m.length) notes.push(`ignore=${repr(spec)} nie pasuje do żadnych zajęć grupy.`);
  }
  const keys = [...occ.map(actKey), ...ign.map(actKey)];

  // grupy, które mają te same zajęcia (zajęcia wspólne)
  const sharedGroups = [...PLAN].filter(([g2, tb]) => g2 !== group && occ.some((o) => {
    const c = tb.grid[o.slot][COLS.indexOf(o.day)];
    return isAct(c) && c.subject === o.subject && c.start === o.slot;
  })).map(([g2]) => g2).sort();
  const G = strip(gtb, keys);
  const S = new Map(shared ? sharedGroups.map((g2) => [g2, strip(PLAN.get(g2), keys)]) : []);

  // Zmiana: każdy prowadzący z listy osobno (stara wersja szukała całej listy i nic nie sprawdzała).
  const teachers = splitPeople(act.teacher);
  const T = new Map();
  for (const t of teachers) {
    if (snap.teach.has(t)) T.set(t, strip(snap.teach.get(t), keys));
    else notes.push(`Brak planu prowadzącego ${repr(t)}: jego dostępność nie jest sprawdzana.`);
  }
  if (!teachers.length) notes.push('Zajęcia nie mają prowadzącego w planie: dostępność prowadzącego nie jest sprawdzana.');

  // Zmiana: zajęcia bez sali nie sprawdzają sal (stara wersja liczyła prefiks '.').
  const prefix = act.room ? act.room.split('.')[0] + '.' : null;
  const R = new Map();
  if (!act.room) {
    notes.push('Zajęcia nie mają sali w planie: dostępność sal nie jest sprawdzana.');
    if (anyRoom) notes.push('Opcja any_room=1 nic nie zmienia: bez sali nie da się ustalić prefiksu.');
    if (allRooms) notes.push('Opcja all_rooms=1 nic nie zmienia: zajęcia bez sali nie sprawdzają sal.');
  } else {
    // all_rooms: każda sala z planu sal, bez względu na prefiks; any_room: tylko ten sam prefiks.
    const rooms = allRooms
      ? [...snap.rooms.keys()]
      : anyRoom ? [...snap.rooms.keys()].filter((r) => r.startsWith(prefix)) : [act.room];
    for (const rm of rooms) if (snap.rooms.has(rm)) R.set(rm, strip(snap.rooms.get(rm), keys));
    if (!R.size) notes.push(`Brak planu sali ${repr(act.room)}: dostępność sal nie jest sprawdzana.`);
  }

  // Plan z USOS: „-x-” i rezerwacje pochodzą z kopii pbednarz i mogą być nieaktualne. Blokują termin,
  // ale jako osobny powód „pbednarz” (na stronie: X) z datą kopii. W planie z samego FET wszystko jest z jednego źródła.
  const pb = snap.pbednarz;
  const fromPb = pb ? (c) => c === 'x' || (isAct(c) && c.source === 'pbednarz') : () => false;
  const pbNote = pb ? ` · źródło: kopia pbednarz z ${pb.fetched_at.slice(0, 10)}, może być nieaktualne` : '';

  const [gapsPub] = gaps(gtb);
  const [gapsBefore] = gaps(strip(gtb, ign.map(actKey)));
  // okienka grup wspólnych przed zmianą (bez odwołanych zajęć, przenoszone zostają na miejscu)
  const sharedBefore = new Map([...S.keys()].map((g2) => [g2, gaps(strip(PLAN.get(g2), ign.map(actKey)))]));
  const slotsByDay = (det) => new Map(det.map((d) => [d.day, d.empty_slots.length]));
  const targets = both
    ? [0, 1, 2, 3, 4].map((i) => [COLS[2 * i].slice(0, -2) + ' A+B', [2 * i, 2 * i + 1]])
    : COLS.map((c, i) => [c, [i]]);

  const cells = [];
  for (const [label, cs] of targets) {
    for (let ri = 0; ri <= SLOTS.length - L; ri++) {
      const rng = Array.from({ length: L }, (_, k) => ri + k);
      const cell = { day: label, cols: cs.map((c) => COLS[c]), slot: ri, from_: from(SLOTS[ri]), to: to(SLOTS[ri + L - 1]) };
      if (ri === act.slot && cs.includes(ci0)) {
        Object.assign(cell, { status: 'current', reasons: [] });
        cells.push(cell);
        continue;
      }
      const reasons = [];
      const add = (kind, text) => { if (!reasons.some((x) => x.kind === kind && x.text === text)) reasons.push({ kind, text }); };
      for (const c of cs) {
        for (const r of rng) {
          if (G.grid[r][c] !== null) add('group', `${COLS[c]}: ${cellDesc(G.grid[r][c], SLOTS)}`);
          for (const [g2, tb] of S) if (tb.grid[r][c] !== null) add('shared', `${g2}, ${COLS[c]}: ${cellDesc(tb.grid[r][c], SLOTS)}`);
          for (const [t, tb] of T) {
            const v = tb.grid[r][c];
            if (v === null) continue;
            if (fromPb(v)) add('pbednarz', `${t}, ${COLS[c]}: ${cellDesc(v, SLOTS)}${pbNote}`);
            else add('teacher', `${t}, ${COLS[c]}: ${cellDesc(v, SLOTS)}`);
          }
        }
      }
      // free: sale wolne według wszystkich danych; freshFree: wolne według USOS (bez blokad z kopii pbednarz)
      const isFree = (tb, skip = () => false) => cs.every((c) => rng.every((r) => tb.grid[r][c] === null || skip(tb.grid[r][c])));
      const free = [...R].filter(([, tb]) => isFree(tb)).map(([rm]) => rm);
      const freshFree = free.length ? free : [...R].filter(([, tb]) => isFree(tb, fromPb)).map(([rm]) => rm);
      if (R.size && !free.length) {
        // tylko pbednarz blokuje → powód „pbednarz”; zajęte też w USOS → zwykły powód „room”
        const kind = freshFree.length ? 'pbednarz' : 'room';
        const busyIn = (tb, ok) => {
          for (const c2 of cs) for (const r of rng) if (tb.grid[r][c2] !== null && ok(tb.grid[r][c2])) return tb.grid[r][c2];
          return null;
        };
        if (R.size === 1) {
          const [rm, tb] = R.entries().next().value;
          add(kind, `${rm} zajęta: ${cellDesc(busyIn(tb, () => true), SLOTS)}${kind === 'pbednarz' ? pbNote : ''}`);
        } else if (kind === 'pbednarz') {
          add(kind, `sale wolne w USOS (${freshFree.join(', ')}), ale zajęte według kopii pbednarz${pbNote}`);
        } else add('room', `brak wolnej sali${allRooms ? '' : ` ${prefix}*`} (sprawdzono ${R.size})`);
      }
      if (avoidEarly && ri === 0) add('early', 'start o 7:00 (opcja „unikaj 7:00”)');
      Object.assign(cell, { status: reasons.length ? 'blocked' : 'ok', reasons });
      if (!reasons.length) {
        const g = G.grid.map((row) => row.slice());
        const warnings = cs.filter((c) => !g.some((row) => isAct(row[c]))).map((c) => `jedyne zajęcia w dniu ${COLS[c]}`);
        if (ri === 0) warnings.push('start o 7:00');
        if (!shared && sharedGroups.length) warnings.push(`nie sprawdzono ${sharedGroups.length} grup wspólnych`);
        for (const c of cs) for (const r of rng) g[r][c] = { subject: 'NEW' };
        const [n, det] = gaps({ ...G, grid: g });
        Object.assign(cell, {
          free_rooms: free, gaps_after: n, gaps_detail: det, warnings,
          same_week_parity: both || COLS[cs[0]].slice(-1) === act.day.slice(-1),
        });
        if (S.size) {
          // okienka grup wspólnych po zmianie: tylko grupy, w których liczba się zmienia
          const changes = [];
          let delta = 0;
          for (const [g2, tb] of S) {
            const g2grid = tb.grid.map((row) => row.slice());
            for (const c of cs) for (const r of rng) g2grid[r][c] = { subject: 'NEW' };
            const [after, det2] = gaps({ ...tb, grid: g2grid });
            const [before, det1] = sharedBefore.get(g2);
            if (after === before) continue;
            const b = slotsByDay(det1), a = slotsByDay(det2);
            const days = COLS.filter((d) => (b.get(d) || 0) !== (a.get(d) || 0));
            changes.push({ group: g2, before, after, days });
            delta += after - before;
          }
          cell.shared_gaps = { delta, changes };
        }
      }
      cells.push(cell);
    }
  }
  // przy równej liczbie okienek grupy wygrywa termin, który mniej szkodzi grupom wspólnym
  const sharedDelta = (c) => c.shared_gaps?.delta ?? 0;
  const cand = cells.filter((c) => c.status === 'ok').sort((a, b) => (a.gaps_after - b.gaps_after)
    || (sharedDelta(a) - sharedDelta(b))
    || (!a.same_week_parity - !b.same_week_parity) || (a.warnings.length - b.warnings.length));
  const candRooms = [...new Set(cand.flatMap((c) => c.free_rooms))].filter((rm) => rm !== act.room).sort();
  const sources = [
    source(snap, 'group', group),
    ...teachers.map((t) => source(snap, 'teacher', t)),
    ...(act.room ? [source(snap, 'room', act.room)] : []),
    ...[...S.keys()].map((g2) => source(snap, 'group', g2)),
    ...candRooms.map((rm) => source(snap, 'room', rm)),
    // skąd są „-x-” i rezerwacje (tylko plan z USOS)
    ...(pb ? [...T.keys()].map((t) => pbSource(snap, 'teacher', t)) : []),
    ...(pb && act.room ? [pbSource(snap, 'room', act.room)] : []),
  ].filter(Boolean);
  const res = {
    activity: act, matches: found.length, occurrences: occ, ignored: ign, shared_groups: sharedGroups, shared_checked: Boolean(shared),
    options: { any_room: anyRoom, all_rooms: allRooms, both_weeks: both, avoid_early: avoidEarly, shared: Boolean(shared), rooms_checked: R.size },
    gaps_published: gapsPub, gaps_before: gapsBefore, candidates: cand, notes, sources,
  };
  if (S.size) res.shared_gaps_before = Object.fromEntries([...sharedBefore].map(([g2, [n]]) => [g2, n]));
  if (explain) res.cells = cells;
  return res;
}
