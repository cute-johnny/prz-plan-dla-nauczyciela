// Zgodność z wynikami starego app/prz_api.py (tests/golden/, generuje make_golden.py).
// Różnice są tylko tam, gdzie wymaga ich plan migracji (sekcja 6, `git show ad87bda:docs/PLAN-vercel.md`); każda ma komentarz.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadBundle } from '../src/server/store.js';
import { route } from '../src/server/routes.js';
import { splitPeople } from '../src/domain/timetable.js';

const golden = (f) => JSON.parse(readFileSync(new URL(`golden/${f}`, import.meta.url), 'utf8'));
const snap = loadBundle();
const call = (path, query = '') => route(snap, path, new URLSearchParams(query));
const enc = encodeURIComponent;

test('listy, sloty i sources', () => {
  for (const c of Object.values(golden('lists.json'))) {
    const r = call(c.path, c.query);
    assert.equal(r.status, 200, c.path);
    assert.deepEqual(r.body, c.response, c.path);
  }
});

test('plany i okienka wszystkich grup', () => {
  const g = golden('groups.json');
  assert.equal(Object.keys(g).length, 40);
  for (const [name, exp] of Object.entries(g)) {
    assert.deepEqual(call(`/api/groups/${enc(name)}/timetable`).body, exp.timetable, name);
    assert.deepEqual(call(`/api/groups/${enc(name)}/gaps`).body, exp.gaps, name);
  }
});

test('plany wszystkich prowadzących i sal', () => {
  for (const [file, kind, n] of [['teachers.json', 'teachers', 91], ['rooms.json', 'rooms', 72]]) {
    const g = golden(file);
    assert.equal(Object.keys(g).length, n);
    for (const [name, exp] of Object.entries(g)) {
      assert.deepEqual(call(`/api/${kind}/${enc(name)}/timetable`).body, exp, name);
    }
  }
});

/** Sprowadza nową odpowiedź skanu do formatu starej wersji tam, gdzie zmiana jest zamierzona. */
function toOld(body) {
  const b = structuredClone(body);
  // Zmiana 6.3: nowe pole `matches` (liczba pasujących zajęć).
  assert.ok(b.matches >= 1);
  delete b.matches;
  // Zmiana 8: nowa opcja `all_rooms` (wszystkie sale z planu); stara wersja jej nie znała.
  assert.equal(b.options.all_rooms, false);
  delete b.options.all_rooms;
  // Zmiana 9: przy shared=0 każdy kandydat ostrzega o pominiętych grupach wspólnych.
  const skipped = `nie sprawdzono ${b.shared_groups.length} grup wspólnych`;
  for (const c of new Set([...b.candidates, ...(b.cells || [])])) {
    if (!c.warnings) continue;
    assert.equal(c.warnings.includes(skipped), !b.shared_checked && b.shared_groups.length > 0);
    c.warnings = c.warnings.filter((w) => w !== skipped);
  }
  // Zmiana 10: okienka grup wspólnych (shared_gaps_before i candidates[].shared_gaps), gdy grupy wspólne sprawdzono.
  const sharedCounted = b.shared_checked && b.shared_groups.length > 0;
  assert.equal('shared_gaps_before' in b, sharedCounted);
  delete b.shared_gaps_before;
  for (const c of new Set([...b.candidates, ...(b.cells || [])])) {
    if (c.status !== 'ok') continue;
    assert.equal('shared_gaps' in c, sharedCounted);
    delete c.shared_gaps;
  }
  // Zmiana 6.2: konflikt prowadzącego zaczyna się od nazwiska („<nazwisko>, Czwartek A: ...”).
  const [t] = splitPeople(b.activity.teacher);
  for (const c of b.cells || []) {
    for (const x of c.reasons) if (x.kind === 'teacher') x.text = x.text.replace(`${t}, `, '');
  }
  return b;
}

const SCANS = golden('scans.json');

for (const [name, c] of Object.entries(SCANS)) {
  if (name.startsWith('rysz_two_teachers')) continue; // osobny test niżej
  test(`skan ${name}`, () => {
    const r = call(c.path, c.query);
    if (c.response.error) {
      // Zmiana 7: błąd ma status 404 (stara wersja dawała 200 z polem error).
      assert.equal(r.status, 404);
      assert.deepEqual(r.body, c.response);
      return;
    }
    assert.equal(r.status, 200);
    const got = toOld(r.body);
    const exp = structuredClone(c.response);
    if (name.startsWith('rysz_no_room')) {
      // Zmiana 6.2: zajęcia bez sali. Stara wersja: nota „Brak planu sali ''” i źródło sali '' z url null.
      assert.deepEqual(got.notes, [
        'Zajęcia nie mają sali w planie: dostępność sal nie jest sprawdzana.',
        'Opcja any_room=1 nic nie zmienia: bez sali nie da się ustalić prefiksu.',
      ]);
      assert.deepEqual(exp.notes, ["Brak planu sali '': dostępność sal nie jest sprawdzana."]);
      exp.notes = got.notes;
      exp.sources = exp.sources.filter((s) => !(s.kind === 'room' && s.name === ''));
    }
    assert.deepEqual(got, exp);
  });
}

test('skan zajęć z dwoma prowadzącymi sprawdza obu', () => {
  for (const suffix of ['', '__move_candidates']) {
    const c = SCANS[`rysz_two_teachers${suffix}`];
    const r = call(c.path, c.query).body;
    const old = c.response;
    assert.equal(r.activity.teacher, 'Rysz Joanna (ES), Nowy Nauczyciel1 (ES)');
    // Stara wersja szukała całej listy w planach prowadzących i nie sprawdzała nikogo.
    assert.match(old.notes[0], /^Brak planu prowadzącego 'Rysz Joanna \(ES\), Nowy Nauczyciel1 \(ES\)'/);
    assert.deepEqual(r.notes, []);
    assert.deepEqual(r.sources.filter((s) => s.kind === 'teacher').map((s) => [s.name, Boolean(s.url)]),
      [['Rysz Joanna (ES)', true], ['Nowy Nauczyciel1 (ES)', true]]);
    // Więcej ograniczeń: nowi kandydaci to podzbiór starych.
    const key = (x) => `${x.day}|${x.slot}`;
    const oldKeys = new Set(old.candidates.map(key));
    assert.ok(r.candidates.every((x) => oldKeys.has(key(x))));
    assert.ok(r.candidates.length < old.candidates.length);
    for (const k of ['activity', 'occurrences', 'ignored', 'shared_groups', 'gaps_published', 'gaps_before']) {
      assert.deepEqual(r[k], old[k], k);
    }
    if (r.cells) {
      const texts = r.cells.flatMap((x) => x.reasons).filter((x) => x.kind === 'teacher').map((x) => x.text);
      assert.ok(texts.some((t) => t.startsWith('Rysz Joanna (ES), ')));
      assert.ok(texts.some((t) => t.startsWith('Nowy Nauczyciel1 (ES), ')));
    }
  }
});
