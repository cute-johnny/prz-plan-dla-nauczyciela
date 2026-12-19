import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHtml, ParseError } from '../src/domain/fet-parser.js';
import { splitPeople } from '../src/domain/timetable.js';
import { loadBundle } from '../src/server/store.js';
import { route } from '../src/server/routes.js';

const COLS = ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek'].flatMap((d) => [`${d} A`, `${d} B`]);
const td = '<td class="empty"><span class="empty">---</span></td>';
const table = ({ cols = COLS, cells = 10 } = {}) => `<table id="table_1"><caption><span class="name">G&amp;1</span></caption>
<thead><tr><td></td>${cols.map((c) => `<th class="xAxis">${c}</th>`).join('')}</tr></thead>
<tbody><tr><th class="yAxis">7:00-7:45</th>${td.repeat(cells)}</tr></tbody></table>`;

test('parser czyta kolumny z <thead> i encje', () => {
  const t = parseHtml(table(), 'p.html', 'https://x/');
  assert.deepEqual([...t.keys()], ['G&1']);
  assert.deepEqual(t.get('G&1').cols, COLS);
  assert.equal(t.get('G&1').url, 'https://x/p.html#table_1');
});

test('parser odrzuca zmieniony układ tabeli', () => {
  assert.throws(() => parseHtml(table({ cols: COLS.slice(0, 9) }), 'p', ''), ParseError);
  assert.throws(() => parseHtml(table({ cols: [...COLS.slice(0, 9), 'Sobota B'] }), 'p', ''), ParseError);
  assert.throws(() => parseHtml(table({ cols: [COLS[1], COLS[0], ...COLS.slice(2)] }), 'p', ''), ParseError);
  assert.throws(() => parseHtml(table({ cells: 9 }), 'p', ''), ParseError);
  assert.throws(() => parseHtml('<html>bez tabel</html>', 'p', ''), ParseError);
});

test('splitPeople dzieli po przecinku poza nawiasami', () => {
  assert.deepEqual(splitPeople('Rysz Joanna (ES), Nowy Nauczyciel1 (ES)'), ['Rysz Joanna (ES)', 'Nowy Nauczyciel1 (ES)']);
  assert.deepEqual(splitPeople('A (X, Y), B'), ['A (X, Y)', 'B']);
  assert.deepEqual(splitPeople(''), []);
});

const snap = loadBundle();
const get = (p, q = '') => route(snap, p, new URLSearchParams(q));

test('znany wynik 1FSI-L5 (dane z 2026-11-23)', () => {
  const g = get('/api/groups/1FSI-L5/gaps').body;
  assert.equal(g.total, 4);
  assert.deepEqual(g.detail.map((d) => [d.day, d.empty_slots]), [
    ['Poniedziałek A', ['14:45-15:30']], ['Poniedziałek B', ['14:45-15:30']], ['Czwartek A', ['8:45-9:30', '9:30-10:15']]]);
  const s = get('/api/scan', 'group=1FSI-L5&subject=Algebra&tag=Lab&day=Czwartek+A&any_room=1').body;
  assert.equal(s.activity.room, 'L.109');
  const best = s.candidates[0];
  assert.deepEqual([best.day, best.from_, s.gaps_before, best.gaps_after], ['Wtorek A', '7:00', 4, 2]);
  for (const rm of ['L.100A', 'L.109', 'L.110']) assert.ok(best.free_rooms.includes(rm), rm);
  const fiz = get('/api/teachers/Inglot%20Micha%C5%82%20(FF)/timetable').body;
  assert.equal(fiz.unavailable.filter((u) => u.day === 'Czwartek A').length, 16);
});

test('all_rooms=1 sprawdza wszystkie sale, nie tylko ten sam prefiks', () => {
  const q = 'group=1FSI-L5&subject=metrologii&tag=Wyk';
  const prefixOnly = get('/api/scan', q + '&any_room=1').body;
  assert.equal(prefixOnly.options.rooms_checked, 1); // S.* to tylko S.2
  assert.equal(prefixOnly.candidates.length, 0);
  const all = get('/api/scan', q + '&all_rooms=1').body;
  assert.equal(all.options.all_rooms, true);
  assert.equal(all.options.rooms_checked, snap.rooms.size);
  const best = all.candidates[0];
  assert.deepEqual([best.day, best.from_], ['Piątek B', '14:00']);
  assert.ok(!best.free_rooms.includes('S.2') && best.free_rooms.length > 1);
});

test('shared=0 przy wykładzie: termin z kolizją innych grup ma ostrzeżenie', () => {
  const q = 'group=1FSI-L1&subject=metrologii&tag=Wyk&all_rooms=1';
  const off = get('/api/scan', q + '&shared=0').body;
  const fri = off.candidates.find((c) => c.day === 'Piątek A' && c.from_ === '10:30');
  assert.ok(fri, 'bez grup wspólnych termin wychodzi jako wolny');
  assert.ok(fri.warnings.includes('nie sprawdzono 9 grup wspólnych'));
  const on = get('/api/scan', q).body;
  assert.ok(!on.candidates.some((c) => c.day === 'Piątek A' && c.from_ === '10:30'));
  assert.ok(on.candidates.every((c) => !c.warnings.some((w) => w.includes('grup wspólnych'))));
});

test('grupy ćwiczeniowe: lista, plan z podgrup i okienka podgrup', () => {
  const list = get('/api/exercise-groups').body;
  assert.ok(list.every((x) => /-C\d+$/.test(x.name) && x.subgroups.length));
  assert.deepEqual(list.find((x) => x.name === '1FSI-C3').subgroups, ['1FSI-L5', '1FSI-L6']);
  assert.deepEqual(list.find((x) => x.name === '2FSI-C5').subgroups, ['2FSI-C5 Automatic Subgroup']);
  const tt = get('/api/exercise-groups/1FSI-C3/timetable').body;
  const l5 = get('/api/groups/1FSI-L5/timetable').body;
  const l6 = get('/api/groups/1FSI-L6/timetable').body;
  // każde zajęcia podgrupy są w planie grupy, wspólne tylko raz
  const id = (a) => [a.day, a.slot, a.subject, a.tag, a.teacher, a.room].join('|');
  assert.equal(tt.length, new Set([...l5, ...l6].map(id)).size);
  const fiz = tt.find((a) => a.subject.startsWith('Fizyka') && a.tag.startsWith('Ćw') && a.day === 'Piątek A');
  assert.deepEqual(fiz.groups, ['1FSI-L5', '1FSI-L6']);
  const alg = tt.find((a) => a.subject.startsWith('Algebra') && a.tag.startsWith('Lab') && a.day === 'Czwartek A');
  assert.deepEqual(alg.groups, ['1FSI-L5']);
  const g = get('/api/exercise-groups/1FSI-C3/gaps').body;
  assert.deepEqual(g.subgroups.map((x) => x.group), ['1FSI-L5', '1FSI-L6']);
  assert.equal(g.subgroups[0].total, 4);
  assert.equal(get('/api/exercise-groups/1FSI-L5/timetable').status, 404);
});

test('walidacja parametrów i nieznane nazwy', () => {
  assert.equal(get('/api/scan', 'slot=99').status, 400);
  assert.equal(get('/api/scan', 'slot=abc').status, 400);
  assert.equal(get('/api/scan', 'day=Sobota').status, 400);
  assert.equal(get('/api/scan', 'subject=Algebra&' + 'ignore=x&'.repeat(21)).status, 400);
  assert.equal(get('/api/groups/NIE-MA/timetable').status, 404);
  assert.equal(get('/api/teachers/Rysz%20Joanna%20(ES),%20Nowy%20Nauczyciel1%20(ES)/timetable').status, 404);
  assert.equal(get('/api/rooms/L.109/inne').status, 404);
  assert.equal(get('/api/reports').status, 404);
  assert.equal(get('/api/calls').status, 404);
  assert.equal(get('/api/groups/%E0%A4%A').status, 400);
  assert.equal(get('/api/scan', 'group=1FSI-L5&subject=Algebra').body.matches, 5); // 2× ćw., 2× wykład, lab
});
