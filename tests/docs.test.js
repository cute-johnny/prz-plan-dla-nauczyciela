// Strona /docs: renderer Markdown na prawdziwym content/API.md, endpoint /api/docs i pliki strony.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { toTree, inline } from '../public/js/lib/markdown.js';
import { EXTRA_DOCS } from '../src/server/content.js';

const EXTRA = Object.entries(EXTRA_DOCS); // [id, plik w content/]

process.env.PRZ_OFFLINE = '1';
const { createHandler } = await import('../src/server/http.js');

const md = readFileSync(new URL('../content/API.md', import.meta.url), 'utf8');
const tree = toTree(md);
const walk = (nodes, fn) => { for (const n of nodes) { fn(n); if (typeof n !== 'string') walk(n.children, fn); } };
const all = (tag) => { const out = []; walk(tree, (n) => { if (n.tag === tag) out.push(n); }); return out; };
const text = (n) => (typeof n === 'string' ? n : n.children.map(text).join(''));

test('spis treści: każda kotwica ma nagłówek', () => {
  // nagłówki API.md oraz strony dodatkowe /docs (content.js: EXTRA_DOCS)
  const ids = new Set([...all('h2'), ...all('h3')].map((h) => h.attrs.id).concat(Object.keys(EXTRA_DOCS), ['drogi-ai']));
  const anchors = all('a').map((a) => a.attrs.href).filter((h) => h.startsWith('#'));
  assert.ok(anchors.length >= 11);
  for (const a of anchors) assert.ok(ids.has(decodeURIComponent(a.slice(1))), a);
});

test('struktura: nagłówki, tabele, kod, listy, cytat', () => {
  assert.equal(all('h1').length, 1);
  assert.equal(all('h2').length, (md.match(/^## /gm) || []).length);
  assert.equal(all('table').length, (md.match(/^\|[\s:-]*-{3,}/gm) || []).length);
  assert.equal(all('pre').length, (md.match(/^\s*```/gm) || []).length / 2);
  assert.equal(all('blockquote').length, 1);
  // zagnieżdżona lista w punkcie listy numerowanej (6.2, punkt 7)
  assert.ok(all('ol').some((ol) => ol.children.some((li) => li.children.some((c) => c.tag === 'ul'))));
});

test('poza blokami kodu nie zostaje surowy Markdown', () => {
  const visit = (nodes) => { for (const n of nodes) {
    if (typeof n === 'string') { assert.ok(!/\*\*|```|^#+ |\]\(/.test(n), n); continue; }
    if (n.tag === 'pre' || n.tag === 'code') continue;
    visit(n.children);
  } };
  visit(tree);
});

test('linki tylko do kotwic i https; inne zostają tekstem', () => {
  for (const a of all('a')) assert.match(a.attrs.href, /^(#|https:\/\/)/);
  assert.deepEqual(inline('[x](../README.md) i [y](javascript:alert)'), ['x', ' i ', 'y']);
  assert.deepEqual(inline('**a `b`**'), [{ tag: 'strong', attrs: {}, children: ['a ', { tag: 'code', attrs: {}, children: ['b'] }] }]);
  assert.ok(text({ children: tree }).includes('Grupy ćwiczeniowe'));
});

let server, base;
before(async () => {
  server = createServer(createHandler({ serveStatic: true }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('/api/docs i pliki strony', async () => {
  const r = await fetch(`${base}/api/docs`);
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.markdown, md);
  assert.equal(d.ai, readFileSync(new URL('../content/AI.md', import.meta.url), 'utf8'));
  assert.match(text({ children: toTree(d.ai) }), /Drogi AI/);
  // strony dodatkowe: treść 1:1 z content/, tytuł z nagłówka # pliku
  assert.deepEqual(d.extra.map((e) => e.id), Object.keys(EXTRA_DOCS));
  for (const [i, [, f]] of EXTRA.entries())
    assert.equal(d.extra[i].markdown, readFileSync(new URL('../content/' + f, import.meta.url), 'utf8'));
  for (const p of ['/docs', '/js/docs.js', '/js/lib/markdown.js']) assert.equal((await fetch(base + p)).status, 200, p);
  assert.match(await (await fetch(`${base}/`)).text(), /href="\/docs"/);
  assert.match(await (await fetch(`${base}/raport`)).text(), /href="\/docs"/);
});

test('/docs: każda strona dokumentacji ma grupę w panelu (slugi, nie numery rozdziałów)', async () => {
  const { GROUPS, pageKey, pages } = await import('../public/js/lib/docs-pages.js');
  const ai = readFileSync(new URL('../content/AI.md', import.meta.url), 'utf8');
  const extra = EXTRA
    .map(([id, f]) => ({ id, markdown: readFileSync(new URL('../content/' + f, import.meta.url), 'utf8') }));
  const all = pages(md, ai, extra);
  // tytuł strony dodatkowej = nagłówek # pliku
  for (const e of extra) assert.equal(all.find((p) => p.id === e.id).title, e.markdown.match(/^# (.+)$/m)[1]);
  const keys = GROUPS.flatMap(([, k]) => k);
  for (const p of all) assert.ok(keys.includes(pageKey(p)), `strona bez grupy: ${pageKey(p)}`);
  for (const k of keys) assert.ok(all.some((p) => pageKey(p) === k), `grupa wskazuje nieistniejącą stronę: ${k}`);
  // przenumerowanie rozdziałów nie zmienia kluczy
  const renumbered = pages(md.replace(/^## (\d+)\./gm, (_, n) => `## ${Number(n) + 1}.`), ai, extra).map(pageKey);
  assert.deepEqual(renumbered, all.map(pageKey));
});

test('/docs: strony dodatkowe renderują się bez surowego Markdown, a kotwice są unikalne między stronami', () => {
  const ids = (t) => { const out = []; walk(t, (n) => { if (n.attrs?.id) out.push(n.attrs.id); }); return out; };
  const apiIds = new Set(ids(tree));
  const pageIds = ['wprowadzenie', 'drogi-ai', ...Object.keys(EXTRA_DOCS)];
  const seen = new Map([...apiIds].map((id) => [id, 'API.md']));
  for (const [, f] of EXTRA) {
    const src = readFileSync(new URL('../content/' + f, import.meta.url), 'utf8');
    const t = toTree(src);
    const own = new Set(ids(t));
    for (const id of own) {
      assert.ok(!seen.has(id), `${f}: kotwica ${id} jest też w ${seen.get(id)}`);
      seen.set(id, f);
    }
    // linki wewnętrzne wskazują nagłówek tej strony, rozdział API.md albo inną stronę /docs (sprawdzane po pętli)
    walk(t, (n) => { if (n.tag === 'a' && n.attrs.href.startsWith('#')) (links[f] ??= []).push(decodeURIComponent(n.attrs.href.slice(1))); });
    const visit = (nodes) => { for (const n of nodes) {
      if (typeof n === 'string') { assert.ok(!/\*\*|```|^#+ |\]\(/.test(n), `${f}: ${n}`); continue; }
      if (n.tag === 'pre' || n.tag === 'code') continue;
      visit(n.children);
    } };
    visit(t);
    assert.equal(t.filter((n) => n.tag === 'pre').length, (src.match(/^\s*```/gm) || []).length / 2, f);
  }
  for (const [f, list] of Object.entries(links))
    for (const id of list) assert.ok(seen.has(id) || pageIds.includes(id), `${f}: link #${id} nie prowadzi do żadnej strony`);
});
const links = {};

test('markdown: ramki Wskazówka / Uwaga / Ważne dostają klasę i etykietę', () => {
  const [tip, note, danger, plain] = toTree('> Wskazówka: a\n\n> Uwaga: b\n\n> Ważne: `c`\n\n> zwykły cytat');
  assert.deepEqual([tip, note, danger].map((n) => n.attrs.class), ['callout tip', 'callout note', 'callout danger']);
  assert.deepEqual(danger.children[0].children, [{ tag: 'strong', attrs: {}, children: ['Ważne'] }, { tag: 'code', attrs: {}, children: ['c'] }]);
  assert.deepEqual(tip.children[0].children, [{ tag: 'strong', attrs: {}, children: ['Wskazówka'] }, 'A']);
  assert.deepEqual(plain.attrs, {});
});
