// Czysta logika strony planu (public/js/pages/plan/logic.js): tory w siatce, okienka, ranking kandydatów, raport.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutLanes, slotRuns, rankCandidates, buildReport, findNextUp, pickInitialMobileDay, pickRoom, groupRoomsByBuilding, sharedGapSummary, sharedChips } from '../public/js/pages/plan/logic.js';
import { sharedGapText, sharedGapTag } from '../public/js/pages/plan/format.js';
import { validate } from '../public/js/shared/report-codec.js';
import { loadBundle } from '../src/server/store.js';
import { route } from '../src/server/routes.js';

const snap = loadBundle();
const get = (path, q = '') => route(snap, path, new URLSearchParams(q));

test('slotRuns: ciągłe przerwy w kolejności slotów, nieznane sloty pominięte', () => {
  const all = ['7:00-7:45', '7:45-8:30', '8:45-9:30', '9:30-10:15', '10:30-11:15'];
  assert.deepEqual(slotRuns(['9:30-10:15', '7:00-7:45', '8:45-9:30', 'x'], all), [{ i: 0, n: 1 }, { i: 2, n: 2 }]);
  assert.deepEqual(slotRuns([], all), []);
  assert.deepEqual(slotRuns(all, all), [{ i: 0, n: 5 }]);
});

test('layoutLanes: nachodzące zajęcia na osobnych torach, rozłączne grupy niezależnie', () => {
  const items = [{ id: 'c', slot: 4, len: 2 }, { id: 'a', slot: 0, len: 2 }, { id: 'b', slot: 1, len: 2 }, { id: 'd', slot: 8, len: 1 }];
  const out = layoutLanes(items).map(({ id, lane, n }) => [id, lane, n]);
  assert.deepEqual(out, [['a', 0, 2], ['b', 1, 2], ['c', 0, 1], ['d', 0, 1]]);
  // trzy nachodzące: trzeci wraca na zwolniony tor 0
  const three = layoutLanes([{ slot: 0, len: 3 }, { slot: 1, len: 1 }, { slot: 2, len: 2 }]).map((x) => [x.lane, x.n]);
  assert.deepEqual(three, [[0, 2], [1, 2], [1, 2]]);
  assert.deepEqual(layoutLanes([]), []);
});

test('rankCandidates: lepsze i równe osobno, bez ostrzeżeń najpierw, stabilnie', () => {
  const c = (id, gaps_after, warnings = []) => ({ id, gaps_after, warnings });
  const r = rankCandidates({ gaps_before: 3, candidates: [c('w1', 2, ['7:00']), c('a', 1), c('eq', 3), c('worse', 4), c('b', 2), c('eqw', 3, ['x'])] });
  assert.deepEqual(r.imp.map((x) => x.id), ['a', 'b', 'w1']);
  assert.deepEqual(r.same.map((x) => x.id), ['eq', 'eqw']);
});

test('buildReport: prawdziwy skan 1FSI-L5 (Algebra, lab) daje poprawny raport', () => {
  const scan = get('/api/scan', 'group=1FSI-L5&subject=Algebra&tag=Lab&day=Czwartek+A&any_room=1').body;
  const calls = { scan: { time: 't', path: '/api/scan', query: 'q', response: '{}', parsed: { sources: [{ kind: 'group', name: '1FSI-L5', url: null }] } } };
  const rep = buildReport(scan, { scanGroup: '1FSI-L5', apiCalls: calls });
  assert.equal(rep.verdict, 'ok');
  assert.equal(rep.gaps_before, 4);
  assert.equal(rep.gaps_after, 2);
  assert.equal(rep.proposal.day, 'Wtorek A');
  assert.match(rep.conclusion, /^Możliwy termin: Wtorek A 7:00–/);
  assert.match(rep.title, /^Skan: Algebra.* \(Lab.*\) z Czwartek A 7:00$/);
  assert.deepEqual(rep.sources, [{ kind: 'group', name: '1FSI-L5', url: null }]);
  assert.ok(!('parsed' in rep.calls[0]), 'dowody bez sparsowanych odpowiedzi');
  assert.ok(validate(rep).rep, 'raport przechodzi walidację linku');
  // wybrany kandydat ma pierwszeństwo przed rankingiem
  const other = scan.candidates.find((x) => x.day !== 'Wtorek A');
  assert.equal(buildReport(scan, { selected: { ...other, status: 'ok' }, scanGroup: '1FSI-L5' }).proposal.day, other.day);
});

test('buildReport: bez kandydatów werdykt „no” i konflikty wg rodzaju', () => {
  const scan = get('/api/scan', 'group=1FSI-L5&subject=Algebra&tag=Lab&day=Czwartek+A&any_room=1').body;
  const none = { ...scan, candidates: [], cells: [{ status: 'blocked', reasons: [{ kind: 'room' }, { kind: 'room' }, { kind: 'teacher' }] }, { status: 'blocked', reasons: [{ kind: 'room' }] }] };
  const rep = buildReport(none, { scanGroup: '1FSI-L5' });
  assert.equal(rep.verdict, 'no');
  assert.equal(rep.conclusion, 'Brak możliwego terminu. Odrzucone terminy wg powodu: sala 2, prowadzący 1.');
  assert.deepEqual(rep.checks.map((c) => [c.label, c.ok]), [['Konflikt: sala', false], ['Konflikt: prowadzący', false]]);
});

test('findNextUp: trwające, następne dziś, kolejny dzień, przejście A→B, weekend, pusty plan', () => {
  const ev = (day, from_, to) => ({ day, from_, to });
  const plan = [ev('Wtorek B', '8:45', '10:15'), ev('Wtorek B', '14:00', '15:30'), ev('Czwartek B', '10:30', '12:00'), ev('Poniedziałek A', '7:45', '9:15')];
  const at = (w, day, hhmm) => ({ w, day, min: +hhmm.split(':')[0] * 60 + +hhmm.split(':')[1] });
  assert.deepEqual(findNextUp(plan, at('B', 'Wtorek', '9:00')), { event: plan[0], current: true, workdays: 0 });
  assert.deepEqual(findNextUp(plan, at('B', 'Wtorek', '10:15')), { event: plan[1], current: false, workdays: 0 });
  assert.deepEqual(findNextUp(plan, at('B', 'Wtorek', '21:20')), { event: plan[2], current: false, workdays: 2 });
  assert.deepEqual(findNextUp(plan, at('B', 'Czwartek', '12:00')), { event: plan[3], current: false, workdays: 2 });
  assert.deepEqual(findNextUp(plan, at('A', null, 0 + ':00')), { event: plan[3], current: false, workdays: 0 });
  assert.equal(findNextUp([], at('A', 'Środa', '9:00')), null);
});

test('pickInitialMobileDay: dziś, pierwszy dzień z zajęciami w tygodniu, fallback na Poniedziałek', () => {
  const plan = [{ day: 'Środa A' }, { day: 'Piątek A' }, { day: 'Wtorek B' }];
  assert.equal(pickInitialMobileDay(plan, 'A', 'Czwartek'), 'Czwartek');
  assert.equal(pickInitialMobileDay(plan, 'A', null), 'Środa');
  assert.equal(pickInitialMobileDay(plan, 'B', null), 'Wtorek');
  assert.equal(pickInitialMobileDay([], 'A', null), 'Poniedziałek');
});

test('groupRoomsByBuilding: sale po budynku, sortowanie numeryczne', () => {
  assert.deepEqual(groupRoomsByBuilding(['V.13', 'A.300', 'V.5', 'L-29.253', 'Basen', 'F203', 'F.202']), [
    ['A', ['A.300']],
    ['Basen', ['Basen']],
    ['F', ['F.202', 'F203']],
    ['L', ['L-29.253']],
    ['V', ['V.5', 'V.13']],
  ]);
});

test('pickRoom: wybrana sala trafia na początek i do raportu', () => {
  const scan = get('/api/scan', 'group=1FSI-L1&subject=metrologii&tag=Wyk&all_rooms=1').body;
  const cand = scan.candidates[0];
  const room = cand.free_rooms[3];
  const before = new Set(cand.free_rooms);
  pickRoom(cand, room);
  assert.equal(cand.free_rooms[0], room);
  assert.deepEqual(new Set(cand.free_rooms), before);
  pickRoom(cand, 'nie-ma-takiej');
  assert.equal(cand.free_rooms[0], room);
  const report = buildReport(scan, { selected: cand, scanGroup: '1FSI-L1' });
  assert.equal(report.proposal.room, room);
  assert.ok(report.conclusion.includes('sala ' + room + '.'));
});

// --- okienka grup wspólnych (wykład dla wielu grup) ---
const FIZYKA = 'group=1FSI-L5&subject=Fizyka&tag=Wyk%C5%82ad&day=Poniedzia%C5%82ek+A';

test('skan: shared_gaps zgadza się z niezależnym przeliczeniem okienek grupy wspólnej', () => {
  const scan = get('/api/scan', FIZYKA).body;
  assert.equal(Object.keys(scan.shared_gaps_before).length, scan.shared_groups.length);
  for (const g2 of scan.shared_groups) assert.equal(scan.shared_gaps_before[g2], get(`/api/groups/${g2}/gaps`).body.total);
  const act = scan.activity, tb = (g2) => snap.plan.get(g2);
  for (const cand of scan.candidates.slice(0, 15)) {
    assert.equal(cand.shared_gaps.delta, cand.shared_gaps.changes.reduce((s, c) => s + c.after - c.before, 0));
    for (const g2 of scan.shared_groups) {
      // ręcznie: usuń wykład ze starego miejsca, wstaw w nowe, policz okienka
      const t = tb(g2), oc = t.cols.indexOf(act.day);
      const grid = t.grid.map((row) => row.map((c, ci) => (ci === oc && c && typeof c === 'object' && c.subject === act.subject && c.start === act.slot ? null : c)));
      for (const col of cand.cols) for (let r = cand.slot; r < cand.slot + act.len; r++) grid[r][t.cols.indexOf(col)] = { subject: 'NEW' };
      let n = 0;
      t.cols.forEach((_, ci) => {
        const busy = grid.map((row, ri) => (row[ci] && typeof row[ci] === 'object' ? ri : -1)).filter((ri) => ri >= 0);
        if (busy.length) n += busy[busy.length - 1] - busy[0] + 1 - busy.length;
      });
      const change = cand.shared_gaps.changes.find((c) => c.group === g2);
      assert.equal(change ? change.after : scan.shared_gaps_before[g2], n, `${g2} ${cand.day} ${cand.from_}`);
    }
  }
  // remis okienek grupy: mniejsza szkoda dla grup wspólnych wygrywa
  for (let i = 1; i < scan.candidates.length; i++) {
    const [a, b] = [scan.candidates[i - 1], scan.candidates[i]];
    if (a.gaps_after === b.gaps_after) assert.ok(a.shared_gaps.delta <= b.shared_gaps.delta, `${a.day} ${a.from_} przed ${b.day} ${b.from_}`);
  }
});

test('skan: bez grup wspólnych albo przy shared=0 nie ma pól shared_gaps', () => {
  const off = get('/api/scan', FIZYKA + '&shared=0').body;
  assert.ok(!('shared_gaps_before' in off) && off.candidates.every((c) => !('shared_gaps' in c)));
  const lab = get('/api/scan', 'group=1FSI-L5&subject=Algebra&tag=Lab&day=Czwartek+A').body;
  assert.ok(!('shared_gaps_before' in lab));
  assert.equal(sharedGapSummary(lab.candidates[0], lab), null);
});

test('sharedGapSummary i teksty: pogorszenie ma pierwszeństwo, reszta jako liczba', () => {
  const scan = { shared_gaps_before: { A: 2, B: 0, C: 4, D: 1 } };
  const cand = { shared_gaps: { delta: 2, changes: [
    { group: 'C', before: 4, after: 2, days: ['Wtorek A'] },
    { group: 'B', before: 0, after: 2, days: ['Poniedziałek A'] },
    { group: 'A', before: 2, after: 4, days: ['Poniedziałek A', 'Wtorek A'] },
  ] } };
  const s = sharedGapSummary(cand, scan);
  assert.deepEqual([s.total, s.unchanged, s.worseSum, s.betterSum], [4, 1, 4, 2]);
  assert.deepEqual(s.worse.map((c) => c.group), ['A', 'B']);
  assert.equal(sharedGapText(s), 'inne grupy: +4 okienka (2 z 4)');
  assert.equal(sharedGapTag(s), '+4');
  // różne dni i brak wspólnego prefiksu: pełne nazwy, dni na chipie
  assert.deepEqual(sharedChips(s), { prefix: '', days: null, chips: [
    { label: 'A', delta: 2, days: ['Poniedziałek A', 'Wtorek A'], level: 1 },
    { label: 'B', delta: 2, days: ['Poniedziałek A'], level: 1 },
    { label: 'C', delta: -2, days: ['Wtorek A'], level: 0 },
  ] });
  const onlyBetter = sharedGapSummary({ shared_gaps: { delta: -1, changes: [{ group: 'D', before: 1, after: 0, days: [] }] } }, scan);
  assert.equal(sharedGapText(onlyBetter), 'inne grupy: −1 okienko (1 z 4)');
  assert.equal(sharedGapTag(onlyBetter), '−1');
  const none = sharedGapSummary({ shared_gaps: { delta: 0, changes: [] } }, scan);
  assert.equal(sharedGapText(none), 'inne grupy bez zmian');
  assert.equal(sharedGapTag(none), '');
});

test('sharedChips: wspólny rocznik i dzień raz, chipy z poziomem pogorszenia', () => {
  const scan = { shared_gaps_before: { '1FSI-L1': 0, '1FSI-L2': 0, '1FSI-L3': 0, '1FSI-L4': 0 } };
  const ch = (group, delta) => ({ group, before: 0, after: delta, days: ['Piątek B'] });
  const s = sharedGapSummary({ shared_gaps: { delta: 11, changes: [ch('1FSI-L1', 2), ch('1FSI-L2', 6), ch('1FSI-L3', 3)] } }, scan);
  assert.deepEqual(sharedChips(s), { prefix: '1FSI', days: ['Piątek B'], chips: [
    { label: 'L2', delta: 6, days: [], level: 3 },
    { label: 'L3', delta: 3, days: [], level: 2 },
    { label: 'L1', delta: 2, days: [], level: 1 },
  ] });
  // inne roczniki: bez prefiksu
  const mixed = sharedGapSummary({ shared_gaps: { delta: 2, changes: [ch('1FSI-L1', 1), ch('2FSI-L1', 1)] } }, scan);
  assert.deepEqual(sharedChips(mixed).chips.map((c) => c.label), ['1FSI-L1', '2FSI-L1']);
});

test('buildReport: okienka grup wspólnych trafiają do sprawdzeń zamiast „nie sprawdzono”', () => {
  const scan = get('/api/scan', FIZYKA).body;
  const rep = buildReport(scan, { scanGroup: '1FSI-L5' });
  const check = rep.checks.find((c) => c.label === 'Okienka grup wspólnych bez pogorszenia');
  assert.ok(check);
  const s = sharedGapSummary(scan.candidates[0], scan);
  assert.equal(check.ok, !s.worse.length);
  assert.ok(!rep.not_checked.includes('Okienka grup wspólnych po zmianie'));
  assert.ok(validate(rep).rep);
  const off = buildReport(get('/api/scan', FIZYKA + '&shared=0').body, { scanGroup: '1FSI-L5' });
  assert.ok(off.not_checked.includes('Okienka grup wspólnych po zmianie'));
  assert.ok(!off.checks.some((c) => c.label === 'Okienka grup wspólnych bez pogorszenia'));
});
