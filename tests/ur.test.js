// Plany pielęgniarstwa UR: czytnik XLSX, parser arkuszy, linki ze strony UR, logika strony i API (bez sieci).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

process.env.PRZ_OFFLINE = '1';
const { readXlsx, cellRef } = await import('../src/domain/xlsx.js');
const { parseUrPlan, textDate, eventKind } = await import('../src/domain/ur-parser.js');
const { classify, planLinks } = await import('../src/server/ur-store.js');
const { pickWeek, layoutLanes, timeRange, eventsFor } = await import('../public/js/pages/ur/logic.js');
const { createHandler } = await import('../src/server/http.js');

const IDS = ['i-1', 'i-2', 'i-3', 'ii-st-1', 'ii-st-2', 'ii-nst-1', 'ii-nst-2'];
const plans = Object.fromEntries(
  IDS.map((id) => [id, parseUrPlan(readXlsx(readFileSync(new URL(`../data/ur/${id}.xlsx`, import.meta.url))))]),
);
const toMin = (s) => s.split(':').reduce((h, m) => h * 60 + Number(m));

test('xlsx: adres komórki', () => {
  assert.deepEqual(cellRef('A1'), [1, 1]);
  assert.deepEqual(cellRef('AB12'), [12, 28]);
});

test('parser: każdy plan z kopii ma tygodnie, grupy i poprawne zajęcia', () => {
  for (const [id, plan] of Object.entries(plans)) {
    assert.ok(plan.weeks.length >= 10, `${id}: tygodnie`);
    assert.ok(plan.groups.length >= 2, `${id}: grupy`);
    assert.deepEqual(plan.warnings, [], `${id}: ostrzeżenia`);
    for (const week of plan.weeks) {
      for (const day of week.days) assert.match(day.date, /^\d{4}-\d{2}-\d{2}$/, `${id} ${week.label}: data`);
      for (const e of week.events) {
        assert.ok(toMin(e.to) - toMin(e.from) >= 30, `${id} ${week.label}: ${e.from}–${e.to}`);
        assert.ok(e.groups.length && e.groups.every((g) => g >= 0 && g < plan.groups.length), `${id}: grupy zajęć`);
        assert.ok(week.days.some((d) => d.day === e.day), `${id}: dzień zajęć`);
      }
    }
  }
});

test('parser: stacjonarne to tygodnie pon–pt, niestacjonarne to zjazdy pt–nd z numerem z arkusza', () => {
  for (const id of ['i-1', 'ii-st-1']) {
    assert.equal(plans[id].weeks[0].kind, 'week');
    assert.deepEqual(plans[id].weeks[1].days.map((d) => d.name), ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek']);
  }
  for (const id of ['ii-nst-1', 'ii-nst-2']) {
    const weeks = plans[id].weeks;
    assert.ok(weeks.every((w) => w.kind === 'zjazd'));
    assert.deepEqual(weeks.map((w) => w.label), weeks.map((_, i) => `Zjazd ${i + 1}`));
    assert.deepEqual(weeks[0].days.map((d) => d.name), ['Piątek', 'Sobota', 'Niedziela']);
    assert.deepEqual(weeks[0].days.map((d) => d.date), ['2026-10-02', '2026-10-03', '2026-10-04']);
  }
});

test('parser: grupa poza scaleniem nagłówka dnia (VIII) i dzień odrabiany z własną datą', () => {
  assert.equal(plans['ii-nst-1'].groups.length, 8);
  const monday = plans['ii-st-1'].weeks[0].days[0];
  assert.equal(monday.date, '2026-12-21');
  assert.match(monday.note, /odrabianie/);
});

test('parser: zajęcia z pól tekstowych i podział 1/A (I–IV) / 2/B (V–VIII) w zjeździe 11', () => {
  const plan = plans['ii-nst-1'];
  const saturday = plan.weeks.find((w) => w.label === 'Zjazd 11').events.filter((e) => e.day === 5);
  const at = (from, group) =>
    saturday.filter((e) => e.from === from && e.groups.includes(plan.groups.indexOf(group))).map((e) => e.text.split('\n')[0]);
  assert.deepEqual(at('8:00', 'VIII'), ['Sztuczna inteligencja w pielęgniarstwie opartym na faktach']);
  assert.deepEqual(at('8:00', 'IV'), ['Praktyka zawodowa pielęgniarki oparta na dowodach naukowych']);
  assert.deepEqual(at('12:00', 'VIII'), ['Praktyka zawodowa pielęgniarki oparta na dowodach naukowych']);
  assert.deepEqual(at('12:00', 'I').length, 1); // komórka pod polem tekstowym nie dubluje zajęć
});

test('xlsx: znaki _xHHHH_ z Excela (nowa linia _x000B_, literalne _x005F_)', async () => {
  const { decode } = await import('../src/domain/xlsx.js');
  assert.equal(decode('interprofesjonalnym_x000B_gr 1'), 'interprofesjonalnym\ngr 1');
  assert.equal(decode('a_x005F_x000B_b &amp; c'), 'a_x000B_b & c');
  const all = Object.values(plans).flatMap((p) => p.weeks.flatMap((w) => w.events));
  assert.ok(all.every((e) => !/_x[0-9a-f]{4}_/i.test(e.text)));
});

test('parser: daty i rodzaje zajęć z tekstu', () => {
  assert.equal(textDate('CZWARTEK  1.10.2026'), '2026-10-01');
  assert.equal(textDate('PONIEDZIAŁEK'), null);
  assert.equal(eventKind('Anatomia (wykład)\nA2.46'), 'W');
  assert.equal(eventKind('Pediatria (W)'), 'W');
  assert.equal(eventKind('Opieka i edukacja, w tym: rany\nkonwersatoria'), 'C');
  assert.equal(eventKind('Fizjologia ćw gr 2'), 'C');
  assert.equal(eventKind('Badanie fizykalne lab. CSM'), 'L');
  assert.equal(eventKind('Język angielski'), 'O');
});

test('linki: rozpoznanie planu z nazwy pliku i wybór najnowszego', () => {
  assert.equal(classify('3 rok pielęgniarstwo I stopnia studia stacjonarne 30.11.2026.xlsx').id, 'i-3');
  assert.equal(classify('I rok STAC 03.12.xlsx').id, 'ii-st-1');
  assert.equal(classify('II rok NST 04.12.xlsx').id, 'ii-nst-2');
  assert.equal(classify('Organizacja roku akademickiego 2026-2027.xlsx'), null);
  const html = `
    <a href="files/a/1%20rok%20piel%C4%99gniarstwo%20I%20stopnia%20studia%20stacjonarne%2017.11.2025..xlsx">x</a>
    <a href="/files/a/1%20rok%20piele%CC%A8gniarstwo%20I%20stopnia%20studia%20stacjonarne%2008.12.2026.xlsx">x</a>
    <a href="https://example.com/II%20rok%20NST%2004.12.xlsx">obca domena</a>`;
  const links = planLinks(html);
  assert.deepEqual([...links.keys()], ['i-1']);
  assert.match(links.get('i-1').url, /^https:\/\/www\.ur\.edu\.pl\/files\/a\/.*08\.12\.2026\.xlsx$/);
});

test('strona: wybór tygodnia (bieżący, następny zjazd, po semestrze ostatni)', () => {
  const weeks = plans['ii-nst-1'].weeks;
  assert.equal(pickWeek(weeks, '2026-10-03'), 0); // sobota zjazdu 1
  assert.equal(pickWeek(weeks, '2026-10-06'), 1); // wtorek między zjazdami → zjazd 2
  assert.equal(pickWeek(weeks, '2026-12-28'), 12); // przerwa świąteczna → zjazd 13
  assert.equal(pickWeek(weeks, '2027-06-01'), weeks.length - 1);
});

test('strona: pasy nakładających się zajęć i zakres osi godzin', () => {
  const lanes = layoutLanes([{ start: 480, end: 600 }, { start: 540, end: 660 }, { start: 700, end: 760 }]);
  assert.deepEqual(lanes.map((x) => [x.lane, x.n]), [[0, 2], [1, 2], [0, 1]]);
  const plan = plans['i-1'];
  const [from, to] = timeRange(plan, 0);
  assert.ok(from % 60 === 0 && to % 60 === 0 && from < to);
  assert.ok(plan.weeks.some((w) => eventsFor(w, 0).length));
});

let server;
let base;
before(async () => {
  server = createServer(createHandler({ serveStatic: true }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('API /api/ur: lista planów z kopii, plan, 404 i strona zakładki', async () => {
  const list = await (await fetch(`${base}/api/ur/plans`)).json();
  assert.deepEqual(list.plans.map((p) => p.id), IDS);
  assert.ok(list.plans.every((p) => p.source === 'copy' && p.url.startsWith('https://www.ur.edu.pl/')));
  const r = await fetch(`${base}/api/ur/plans/ii-nst-1`);
  assert.equal(r.status, 200);
  const plan = await r.json();
  assert.equal(plan.title, 'II stopień niestacjonarne · 1 rok');
  assert.equal(plan.weeks[0].kind, 'zjazd');
  assert.equal((await fetch(`${base}/api/ur/plans/nie-ma`)).status, 404);
  assert.equal((await fetch(`${base}/api/ur/inne`)).status, 404);
  const page = await fetch(`${base}/pielegniarstwo`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Pielęgniarstwo UR/);
});
