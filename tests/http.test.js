// Test integracyjny: prawdziwy serwer HTTP na wolnym porcie, bez sieci (PRZ_OFFLINE=1).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

process.env.PRZ_OFFLINE = '1';
const { createHandler } = await import('../src/server/http.js');

let server;
let base;
before(async () => {
  server = createServer(createHandler({ serveStatic: true }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const { SECURITY_HEADERS } = await import('../src/server/http.js');
const CSP = SECURITY_HEADERS['Content-Security-Policy'];

test('vercel.json: te same nagłówki bezpieczeństwa co src/server/http.js (CDN i funkcja)', async () => {
  const { readFileSync } = await import('node:fs');
  const v = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const all = Object.fromEntries(v.headers.find((h) => h.source === '/(.*)').headers.map((h) => [h.key, h.value]));
  assert.deepEqual(all, SECURITY_HEADERS);
});

test('/api/config: ustawienia dla stron', async () => {
  const r = await fetch(`${base}/api/config`);
  assert.equal(r.status, 200);
  const raw = await r.text();
  assert.ok(!raw.includes('\n'), 'kompaktowy JSON bez wcięć');
  assert.deepEqual(JSON.parse(raw), { semester_label: 'semestr zimowy 2026/27', default_group: '1FSI-L5',
    src_base: 'https://pbednarz.strony.prz.edu.pl/rozklad/zima2026/' });
});

test('/api/bootstrap: wszystkie dane startowe w jednym zapytaniu (L i C)', async () => {
  const r = await fetch(`${base}/api/bootstrap`);
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.equal(b.group, '1FSI-L5');
  assert.equal(b.kind, 'L');
  assert.ok(Array.isArray(b.slots) && b.slots.length > 0);
  assert.equal(b.groups.length, 40);
  assert.ok(b.exercise_groups.length > 0);
  assert.ok(Array.isArray(b.timetable) && b.timetable.length > 0);
  assert.equal(b.gaps.total, 2);

  const ex = b.exercise_groups[0].name;
  const rc = await fetch(`${base}/api/bootstrap?group=${encodeURIComponent(ex)}&kind=C`);
  assert.equal(rc.status, 200);
  const bc = await rc.json();
  assert.equal(bc.group, ex);
  assert.equal(bc.kind, 'C');
  assert.ok(Array.isArray(bc.gaps.subgroups) && bc.gaps.subgroups.length > 0);
});

test('API: JSON, nagłówki bezpieczeństwa i cache', async () => {
  const r = await fetch(`${base}/api/groups`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^application\/json/);
  assert.equal(r.headers.get('content-security-policy'), CSP);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(r.headers.get('cache-control'), 'public, max-age=60, s-maxage=600, stale-while-revalidate=3600');
  assert.equal((await r.json()).length, 40);
  // Zajęcia z USOS (kopia w data/usos/): Elementy metrologii w Czwartek A o 8:45, więc 2 okienka (w FET 4).
  const g = await (await fetch(`${base}/api/groups/1FSI-L5/gaps`)).json();
  assert.equal(g.total, 2);
  const ds = await fetch(`${base}/api/data-status`);
  assert.equal(ds.headers.get('cache-control'), 'public, max-age=0, s-maxage=60');
  const body = await ds.json();
  assert.equal(body.source, 'usos-bundle');
  assert.equal(body.pbednarz.source, 'bundle');
  assert.ok(!JSON.stringify(body).includes('data/'), 'bez ścieżek z dysku');
});

test('POST i inne metody: 405', async () => {
  for (const method of ['POST', 'PUT', 'DELETE']) {
    const r = await fetch(`${base}/api/reports`, { method, body: method === 'DELETE' ? undefined : '{}' });
    assert.equal(r.status, 405, method);
    assert.equal(r.headers.get('allow'), 'GET, HEAD');
    assert.equal(r.headers.get('cache-control'), 'no-store');
  }
});

test('404 i 400 bez cache', async () => {
  const r = await fetch(`${base}/api/groups/NIE-MA/gaps`);
  assert.equal(r.status, 404);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await r.json(), { error: 'group not found' });
  assert.equal((await fetch(`${base}/api/scan?slot=x`)).status, 400);
  assert.equal((await fetch(`${base}/api/groups?${'a'.repeat(5000)}`)).status, 414);
  assert.equal((await fetch(`${base}/../data/plan.html`)).status, 404);
  assert.equal((await fetch(`${base}/data/plan.html`)).status, 404);
  assert.equal((await fetch(`${base}/src/config.js`)).status, 404);
});

test('HEAD bez treści', async () => {
  const r = await fetch(`${base}/api/slots`, { method: 'HEAD' });
  assert.equal(r.status, 200);
  assert.equal(await r.text(), '');
});

test('ścieżka z rewrite Vercela (?__path=)', async () => {
  const r = await fetch(`${base}/api/index?__path=${encodeURIComponent('groups/1FSI-L5/gaps')}`);
  assert.equal((await r.json()).total, 2);
});

test('cron: z CRON_SECRET zły nagłówek daje 401', async () => {
  process.env.CRON_SECRET = 'test-secret-1234567890';
  try {
    const bad = await fetch(`${base}/api/cron/usos`, { headers: { authorization: 'Bearer zly' } });
    assert.equal(bad.status, 401);
    assert.equal(bad.headers.get('cache-control'), 'no-store');
  } finally {
    delete process.env.CRON_SECRET;
  }
});

test('pliki statyczne: każdy plik z public/ bez listy w kodzie, clean URLs', async () => {
  const { readdirSync } = await import('node:fs');
  const files = readdirSync(new URL('../public/', import.meta.url), { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile()).map((d) => `${d.parentPath ?? d.path}/${d.name}`.replaceAll('\\', '/').split('/public/')[1]);
  assert.ok(files.length >= 12);
  for (const f of files) {
    const r = await fetch(`${base}/${f}`);
    assert.equal(r.status, 200, f);
    assert.equal(r.headers.get('cache-control'), 'no-cache', f);
    assert.equal(r.headers.get('content-security-policy'), CSP, f);
  }
  const types = { '/': /^text\/html/, '/raport': /^text\/html/, '/docs': /^text\/html/, '/index.html': /^text\/html/,
    '/js/pages/plan/main.js': /^text\/javascript/, '/css/app.css': /^text\/css/, '/fonts/nunito-latin-wght-normal.woff2': /^font\/woff2/ };
  for (const [p, re] of Object.entries(types)) {
    const r = await fetch(base + p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('content-type'), re, p);
  }
  const head = await fetch(`${base}/js/pages/plan/main.js`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

/** GET z surową ścieżką (fetch normalizuje '..' i '%2e%2e' po stronie klienta). */
async function rawGet(path) {
  const { request } = await import('node:http');
  const { port } = server.address();
  return new Promise((ok, fail) => {
    request({ host: '127.0.0.1', port, path }, (res) => {
      res.resume();
      res.on('end', () => ok({ status: res.statusCode, type: res.headers['content-type'] }));
    }).on('error', fail).end();
  });
}

test('pliki statyczne: bez wyjścia poza public/ i bez nieznanych typów', async () => {
  const bad = ['/../package.json', '/js/../../src/config.js', '/../data/plan.html', '/%2e%2e/package.json',
    '/js/%2e%2e/%2e%2e/src/config.js', '/..%2fpackage.json', '/js%2f..%2f..%2fserver.js', '/%2e%2e%5cpackage.json',
    '/..\\package.json', '/js/pages/plan/main.js%00.css', '/%E0%A4%A', '/.git/config', '/.env', '/js/.hidden.js',
    '/js/', '/fonts', '/js', '/nie-ma', '/nie-ma.js', '/fonts/OFL', '/js/pages/plan/main.js/'];
  for (const p of bad) {
    const r = await rawGet(p);
    assert.equal(r.status, 404, p);
    assert.match(r.type, /^application\/json/, p);
  }
  assert.equal((await rawGet('/js/pages/plan/main.js')).status, 200);
});
