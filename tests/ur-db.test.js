// Plany UR w bazie: budowanie (atrapa strony UR, magazyn plikowy w katalogu tymczasowym) i odczyt w zapytaniach.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ur-db-'));
process.env.PRZ_CACHE_DIR = dir;
delete process.env.PRZ_OFFLINE;
for (const k of ['UPSTASH_REDIS_REST_URL', 'KV_REST_API_URL', 'VERCEL']) delete process.env[k];
after(() => rmSync(dir, { recursive: true, force: true }));

const { UR_PAGE } = await import('../src/config.js');
const { rebuildUr, urPlans, urPlan, urStored } = await import('../src/server/ur-store.js');
const meta = JSON.parse(readFileSync(new URL('../data/ur/meta.json', import.meta.url), 'utf8'));

// Strona UR z linkami: domyślnie te same pliki co kopia; `changed` podmienia adres jednego planu.
let page = null;
const downloads = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  url = String(url);
  if (url === UR_PAGE) {
    if (!page) return new Response('błąd', { status: 503 });
    return new Response(page);
  }
  downloads.push(url);
  return new Response(readFileSync(new URL('../data/ur/i-3.xlsx', import.meta.url)));
};
after(() => { globalThis.fetch = realFetch; });
const html = (urls) => urls.map((u) => `<a href="${u}">plan</a>`).join('\n');

test('baza UR: pusta daje kopię, budowanie zapisuje wszystkie plany bez pobierania plików kopii', async () => {
  assert.equal(await urStored(), false);
  const before = await urPlans();
  assert.ok(before.plans.every((p) => p.source === 'copy'));
  assert.match(before.error, /baza bez planów/);

  page = html(Object.values(meta).map((m) => m.url));
  const list = await rebuildUr();
  assert.equal(list.error, null);
  assert.equal(list.plans.length, 7);
  assert.deepEqual(downloads, []);

  const plans = await urPlans();
  assert.ok(plans.plans.every((p) => p.source === 'db'));
  const plan = await urPlan('ii-nst-1');
  assert.equal(plan.source, 'db');
  assert.ok(plan.weeks.length >= 10);
  assert.equal(await urPlan('../etc'), null);
  assert.equal(await urPlan('nie-ma'), null);
});

test('baza UR: nowy adres pliku pobiera tylko ten plan; awaria strony UR zostawia stare plany z błędem', async () => {
  const changed = meta['i-3'].url.replace(/\.xlsx$/, '-nowy.xlsx');
  page = html(Object.values(meta).map((m) => (m.url === meta['i-3'].url ? changed : m.url)));
  await rebuildUr();
  assert.deepEqual(downloads, [changed]);
  assert.equal((await urPlan('i-3')).url, changed);

  page = null;
  await assert.rejects(rebuildUr(), /HTTP 503/);
  const plans = await urPlans();
  assert.equal(plans.plans.length, 7);
  assert.match(plans.error, /strona UR: HTTP 503/);
  assert.equal((await urPlan('i-3')).source, 'db');
});
