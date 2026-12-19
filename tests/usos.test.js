// Plan z USOS: parser, podgrupy z reguły, „-x-” i rezerwacje z pbednarz (powód X), indeks. Bez sieci.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseUsos, mergeUsosWeeks, weekDates } from '../src/domain/usos-parser.js';
import { buildFromUsos, subgroups } from '../src/domain/usos-build.js';
import { loadBundle, loadUsosBundleIndex, usosSnapshot } from '../src/server/store.js';
import { indexFromPages } from '../src/server/usos-index.js';
import { timetable, gaps, shortSubject } from '../src/domain/timetable.js';
import { scan } from '../src/domain/scanner.js';
import { route } from '../src/server/routes.js';
import { USOS_GROUPS, usosUrl } from '../src/config.js';

const page = (y) => readFileSync(new URL(`../data/usos/${y}.html`, import.meta.url), 'utf8');
const fet = loadBundle();
const usos = usosSnapshot(loadUsosBundleIndex(), fet, 'usos-bundle');

test('USOS: parser czyta zajęcia, tydzień, prowadzącego i salę', () => {
  const all = Object.keys(USOS_GROUPS).flatMap((y) => parseUsos(page(y), y));
  assert.equal(all.length, 436);
  const e = parseUsos(page('1FSI')).find((x) => x.subject === 'Wstęp do programowania' && x.type === 'LAB' && x.nr === 2);
  assert.deepEqual(
    { day: e.day, weeks: e.weeks, from: e.from, to: e.to, people: e.people, room: e.room },
    { day: 'Poniedziałek', weeks: 'all', from: 7 * 60, to: 8 * 60 + 30, people: ['Stefan Stagraczyński'], room: 'L-27.110' },
  );
  assert.equal(all.filter((x) => x.weeks === 'irregular').length, 6); // „wielokrotnie”, „jednokrotnie, … (konkretny dzień, …)”
  assert.ok(all.every((x) => x.from < x.to && x.nr > 0));
});

test('USOS: zły HTML daje ParseError, nie cichy pusty plan', () => {
  const bad = '<timetable-entry name="X"><span slot="dialog-event">kiedyś</span></timetable-entry>';
  assert.throws(() => parseUsos(bad, 'test'), { message: /test: nie rozumiem zajęć/ });
  assert.deepEqual(parseUsos('<html></html>'), []);
});

test('podgrupy z reguły (ćw. n = laby 2n−1, 2n) dają te same nazwy co FET', () => {
  assert.deepEqual([...usos.plan.keys()].sort(), [...fet.plan.keys()].sort());
  const sg = subgroups('1FSI', parseUsos(page('1FSI')));
  assert.deepEqual(sg.members('ĆW', 3), ['1FSI-L5', '1FSI-L6']);
  assert.deepEqual(sg.members('LAB', 5), ['1FSI-L5']);
  assert.equal(sg.members('WYK', 1).length, 10);
  // 2FSI: laby 1–8, ćwiczenia 1–6 → ćw. 5 i 6 bez labów to osobne podgrupy (jak w FET)
  assert.deepEqual(subgroups('2FSI', parseUsos(page('2FSI'))).members('ĆW', 5), ['2FSI-C5 Automatic Subgroup']);
});

test('plan z USOS zgadza się z FET w ponad 90% (termin, rodzaj, prowadzący, sala)', () => {
  assert.deepEqual(usos.cols, fet.cols);
  assert.deepEqual(usos.slots, fet.slots);
  const key = (a) => [a.day, a.from_, a.to, shortSubject(a.subject).toLowerCase(), a.tag, a.teacher, a.room].join('|');
  let same = 0, total = 0;
  for (const [g, tb] of fet.plan) {
    const u = new Set(timetable(usos.plan.get(g)).map(key));
    for (const a of timetable(tb)) { total++; if (u.has(key(a))) same++; }
  }
  assert.ok(same / total > 0.9, `zgodnych tylko ${same}/${total}`);
});

test('znane różnice z FET (dane z 2026-12-02)', () => {
  // Elementy metrologii 1FSI-L5: w USOS Czwartek A 8:45 (w FET 12:15), więc okienek 2 zamiast 4.
  const l5 = usos.plan.get('1FSI-L5');
  assert.equal(timetable(l5).find((a) => a.day === 'Czwartek A' && a.subject.startsWith('Elementy metrologii')).from_, '8:45');
  assert.equal(gaps(l5)[0], 2);
  assert.ok(usos.teach.has('Kuźniar Jakub')); // USOS: prawdziwe nazwisko, FET: „Nowy Nauczyciel2”
  // Nazwy jak w FET, żeby „-x-” z pbednarz trafiało do właściwej osoby i sali.
  const wdp = timetable(usos.plan.get('1FSI-L2')).find((a) => a.subject === 'Wstęp do programowania');
  assert.equal(wdp.teacher, 'Stagraczyński Stefan (FF)');
  assert.equal(wdp.room, 'L.110');
  assert.equal(wdp.tag, 'Laboratorium, U2');
});

test('-x- i rezerwacje z pbednarz zostają, ze źródłem; plan prowadzącego bez własnego pola', () => {
  const ci = fet.cols.indexOf('Czwartek A');
  assert.ok(usos.teach.get('Inglot Michał (FF)').grid.every((row) => row[ci] === 'x'));
  const t = timetable(usos.teach.get('Stagraczyński Stefan (FF)'));
  assert.ok(t.length && t.every((a) => a.teacher === ''));
  const res = [...usos.teach.values()].flatMap(timetable).filter((a) => a.subject === 'Zajęcia');
  assert.ok(res.length > 80 && res.every((a) => a.source === 'pbednarz'));
  assert.equal(usos.pbednarz.source, 'bundle');
});

test('skan: blokady z pbednarz to powód „pbednarz” (X) z datą kopii, w planie FET ich nie ma', () => {
  const r = scan(usos, '1FSI-L5', { subject: 'Fizyka', teacher: 'Inglot' }, { explain: true });
  const pb = r.cells.flatMap((c) => c.reasons).filter((x) => x.kind === 'pbednarz');
  assert.ok(pb.some((x) => x.text.startsWith('Inglot Michał (FF), Czwartek A: -x-')));
  assert.ok(pb.every((x) => /źródło: kopia pbednarz z \d{4}-\d{2}-\d{2}/.test(x.text)));
  assert.ok(r.sources.some((s) => s.kind === 'pbednarz' && s.url.startsWith('https://pbednarz.')));
  const f = scan(fet, '1FSI-L5', { subject: 'Fizyka', teacher: 'Inglot' }, { explain: true });
  assert.ok(!f.cells.some((c) => c.reasons.some((x) => x.kind === 'pbednarz')));
});

test('źródła: sala i prowadzący linkują do swoich stron w USOS, grupa do planu rocznika', () => {
  const src = (kind, name) => route(usos, '/api/sources', new URLSearchParams({ [kind]: name })).body[0];
  assert.match(src('room', 'L.110').url, /^https:\/\/usos\.prz\.edu\.pl\/kontroler\.php\?_action=katalog2\/jednostki\/pokazSale&sala_id=\d+$/);
  assert.match(src('teacher', 'Stagraczyński Stefan (FF)').url, /_action=katalog2\/osoby\/pokazOsobe&os_id=52521$/);
  assert.match(src('group', '1FSI-L5').url, /grupa_kod=FS0-DI-01.*&plan_division=week$/);
  // każda sala z zajęciami z USOS ma źródło (bez linku zostają tylko sale z samymi rezerwacjami z pbednarz)
  const noUrl = [...usos.rooms].filter(([, tb]) => !tb.url && timetable(tb).some((a) => !a.source)).map(([r]) => r);
  assert.deepEqual(noUrl, []);
});

test('API planu prowadzącego: niedostępność z pbednarz ma źródło i link', () => {
  const r = route(usos, `/api/teachers/${encodeURIComponent('Inglot Michał (FF)')}/timetable`, new URLSearchParams());
  assert.equal(r.status, 200);
  assert.ok(r.body.unavailable.length && r.body.unavailable.every((u) => u.source === 'pbednarz'));
  assert.ok(r.body.sources.some((s) => s.kind === 'pbednarz'));
});

test('zajęcia nieregularne pomijane, gdy są też regularne; inaczej w oba tygodnie', () => {
  const mk = (weeks) => ({ subject: 'Fizyka', type: 'ĆW', nr: 1, day: 'Wtorek', weeks, from: 420, to: 510, people: [], room: '', event: weeks });
  const n = (lessons) => [...buildFromUsos(new Map([['1FSI', lessons]]), fet).tables.plan.values()]
    .flatMap(timetable).length;
  assert.equal(n([mk('irregular')]), n([mk('all')]));
  assert.equal(n([mk('odd'), mk('irregular')]), n([mk('odd')]));
});

test('indeks: pusty rocznik albo duży spadek liczby zajęć → błąd zamiast złych danych', () => {
  const pages = Object.fromEntries(Object.keys(USOS_GROUPS).map((y) => [y, page(y)]));
  const ok = indexFromPages(pages, '2026-12-02T16:00:00.000Z');
  assert.equal(Object.values(ok.years).flat().length, 436);
  assert.throws(() => indexFromPages({ ...pages, '1FSI': '<html></html>' }, 'x'), /1FSI.*brak zajęć/);
  // tylko 2FSI prawdziwe, reszta po 5 zajęć: 157 zamiast 436
  const half = Object.fromEntries(Object.entries(pages).map(([y, h]) => [y, y === '2FSI' ? h : page('4FSI')]));
  assert.throws(() => indexFromPages(half, 'x', ok), /Odrzucam jako podejrzane/);
  // te same dane: changed_at zostaje z poprzedniego indeksu
  assert.equal(indexFromPages(pages, '2026-12-03T16:00:00.000Z', ok).changed_at, ok.changed_at);
});

test('indeks w Upstash Redis: SET treścią POST, GET z result', async () => {
  const { indexStorage } = await import('../src/server/usos-index.js');
  const saved = { UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN };
  const realFetch = globalThis.fetch;
  const calls = [];
  let stored = null;
  process.env.UPSTASH_REDIS_REST_URL = 'https://x.upstash.io/';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'tok';
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', auth: init.headers.Authorization });
    if (url.endsWith('/set/usos_index')) { stored = init.body; return Response.json({ result: 'OK' }); }
    return Response.json({ result: stored });
  };
  try {
    const s = indexStorage(1000);
    assert.equal(s.kind, 'redis');
    assert.equal(await s.read(), null);
    await s.write({ version: 2, years: { '1FSI': [] } });
    assert.deepEqual(await s.read(), { version: 2, years: { '1FSI': [] } });
    assert.deepEqual(calls.map((c) => `${c.method} ${c.url} ${c.auth}`), [
      'GET https://x.upstash.io/get/usos_index Bearer tok',
      'POST https://x.upstash.io/set/usos_index Bearer tok',
      'GET https://x.upstash.io/get/usos_index Bearer tok',
    ]);
    globalThis.fetch = async () => new Response('', { status: 401 });
    await assert.rejects(s.read(), /Redis: odczyt HTTP 401/);
  } finally {
    globalThis.fetch = realFetch;
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

test('USOS: usosUrl używa plan_division=week (z opcjonalnym plan_week_sel_week)', () => {
  const base = usosUrl('FS0-DI-01');
  assert.match(base, /grupa_kod=FS0-DI-01&cdyd_kod=2026%2F27-Z&plan_division=week$/);
  assert.doesNotMatch(base, /plan_division=semester/);
  const dated = usosUrl('FS0-DI-01', '2026-11-30');
  assert.match(dated, /&plan_division=week&plan_week_sel_week=2026-11-30$/);
});

test('USOS: weekDates wyznacza parę poniedziałków A (nieparzysty) i B (parzysty)', () => {
  assert.deepEqual(weekDates(new Date('2026-12-02T12:00:00Z')), { odd: '2026-11-30', even: '2026-12-07' });
  // Weekend: przesuwa się na najbliższy poniedziałek (2026-12-07 = tydzień 50, parzysty B)
  assert.deepEqual(weekDates(new Date('2026-12-05T12:00:00Z')), { odd: '2026-12-14', even: '2026-12-07' });
  // Przełom roku 53-tygodniowego (tydzień 53 i 1 są oba nieparzyste → parzysty to tydzień 2)
  assert.deepEqual(weekDates(new Date('2026-12-30T12:00:00Z')), { odd: '2026-12-28', even: '2027-01-11' });
});

test('USOS: widok tygodniowy (plan_division=week) parsuje dni z <h4>, godziny z &mdash; i łączy tygodnie A/B', () => {
  const mkWeekHtml = (range, day, entries) => `
    <div class='flex gap-s selected_week'><b>${range}</b></div>
    <usos-timetable><div><div><h4>${day}</h4></div><timetable-day>${entries}</timetable-day></div></usos-timetable>`;
  const entry = (name, info, time, person, room) => `
    <timetable-entry name="${name}">
      <div slot="info">${info}</div>
      <span slot="dialog-event">${time}</span>
      <div slot="dialog-person"><a href="https://usos.prz.edu.pl/kontroler.php?_action=katalog2/osoby/pokazOsobe&os_id=1">${person}</a></div>
      <span slot="dialog-place"><a href="https://usos.prz.edu.pl/kontroler.php?_action=katalog2/jednostki/pokazSale&sala_id=2">Sala ${room},</a></span>
    </timetable-entry>`;

  const oddHtml = mkWeekHtml(
    '2026-11-30 - 2026-12-06',
    'Poniedziałek',
    entry('Wstęp do programowania', 'LAB, gr.&nbsp;2', '7:00 &mdash; 8:30', 'Stefan Stagraczyński', 'L-27.110')
      + entry('Elementy metrologii', 'LAB, gr.&nbsp;4', '12:15 &mdash; 13:45', 'Mariusz Trybus', 'K.46'),
  );
  const evenHtml = mkWeekHtml(
    '2026-12-07 - 2026-12-13',
    'Poniedziałek',
    entry('Wstęp do programowania', 'LAB, gr.&nbsp;2', '7:00 &mdash; 8:30', 'Stefan Stagraczyński', 'L-27.110')
      + entry('Algebra liniowa', 'ĆW, gr.&nbsp;3', '8:45 &mdash; 10:15', 'Anna Kosiorowska', 'P.15'),
  );

  const odd = parseUsos(oddHtml, 'odd');
  const even = parseUsos(evenHtml, 'even');
  assert.equal(odd.length, 2);
  assert.equal(odd[0].day, 'Poniedziałek');
  assert.equal(odd[0].weeks, 'odd');
  assert.equal(odd[0].from, 7 * 60);
  assert.equal(odd[0].to, 8 * 60 + 30);
  assert.equal(even[0].weeks, 'even');

  const merged = mergeUsosWeeks(odd, even);
  assert.equal(merged.length, 3);
  assert.equal(merged.find((x) => x.subject === 'Wstęp do programowania').weeks, 'all');
  assert.equal(merged.find((x) => x.subject === 'Elementy metrologii').weeks, 'odd');
  assert.equal(merged.find((x) => x.subject === 'Algebra liniowa').weeks, 'even');

  // indexFromPages przyjmuje pary {odd, even}
  const pages = Object.fromEntries(Object.keys(USOS_GROUPS).map((y) => [y, { odd: oddHtml, even: evenHtml }]));
  const ix = indexFromPages(pages, '2026-12-02T16:00:00.000Z', null, { odd: '2026-11-30', even: '2026-12-07' });
  assert.equal(ix.version, 3);
  assert.deepEqual(ix.weeks, { odd: '2026-11-30', even: '2026-12-07' });
  assert.equal(ix.years['1FSI'].length, 3);
});
