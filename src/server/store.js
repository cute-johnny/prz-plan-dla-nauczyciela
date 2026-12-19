// Dane planu: niezmienny snapshot z dwóch źródeł.
// - Zajęcia: indeks z USOS (usos-index.js), budowany raz dziennie i przechowywany (Upstash Redis / plik).
//   Zapytania tylko go czytają. Jeśli indeksu jeszcze nigdy nie było, pierwsze zapytanie go buduje.
// - „-x-” i rezerwacje: plan FET z pbednarz. Zimny start z data/, potem odświeżanie, gdy dane są starsze niż TTL.
// Gdy nie ma indeksu USOS i nie da się go zbudować, snapshot to sam plan FET (jak przed USOS).

import { readFileSync, statSync } from 'node:fs';
import { parseHtml, ParseError } from '../domain/fet-parser.js';
import { buildFromUsos } from '../domain/usos-build.js';
import { fetchIndex, indexFromPages, indexMatches, indexStorage, saveIndex } from './usos-index.js';
import { SRC_BASE, PAGES, TTL, FETCH_TIMEOUT, OFFLINE, USOS_GROUPS, usosUrl } from '../config.js';

const DATA = new URL('../../data/', import.meta.url);
const INDEX_TTL = 3600 * 1000; // jak często kopia funkcji sprawdza, czy w magazynie jest nowszy indeks
const PB_RETRY = 3600 * 1000; // po awarii pbednarz nie pytamy go przez godzinę (żeby nie czekać na timeout)
const USOS_URLS = new Map(Object.entries(USOS_GROUPS).map(([y, code]) => [y, usosUrl(code)]));

/** Sprawdza, że wszystkie strony mają te same kolumny i godziny, i składa snapshot. */
function makeSnapshot(tables, meta, extra) {
  const pick = (m) => m.values().next().value;
  const { cols, slots } = pick(tables.plan);
  for (const k of Object.keys(PAGES)) {
    const t = pick(tables[k]);
    if (t.cols.join('|') !== cols.join('|') || t.slots.join('|') !== slots.join('|')) {
      throw new ParseError(`${PAGES[k][1]}: inne kolumny albo godziny niż w planie grup`);
    }
  }
  return Object.freeze({ ...tables, cols, slots, meta, ...extra });
}

/** Plan FET z plików w data/ (bez sieci). */
export function loadBundle() {
  let bundleMeta = {};
  try { bundleMeta = JSON.parse(readFileSync(new URL('meta.json', DATA), 'utf8')); } catch { /* brak meta.json */ }
  const tables = {};
  const meta = {};
  let fetched = 0;
  for (const [k, [file, page]] of Object.entries(PAGES)) {
    const url = new URL(file, DATA);
    tables[k] = parseHtml(readFileSync(url, 'utf8'), page, SRC_BASE);
    const m = bundleMeta[file] || {};
    meta[k] = { etag: m.etag || null, last_modified: m.last_modified || null };
    fetched = Math.max(fetched, Date.parse(m.fetched) || statSync(url).mtimeMs);
  }
  const at = new Date(fetched).toISOString();
  return makeSnapshot(tables, meta, { source: 'bundle', fetched_at: at, last_change: at });
}

/** Indeks USOS z kopii stron w data/usos/ (bez sieci; testy i PRZ_OFFLINE=1). */
export function loadUsosBundleIndex() {
  const pages = {};
  let fetched = 0;
  for (const y of Object.keys(USOS_GROUPS)) {
    const url = new URL(`usos/${y}.html`, DATA);
    pages[y] = readFileSync(url, 'utf8');
    fetched = Math.max(fetched, statSync(url).mtimeMs);
  }
  return indexFromPages(pages, new Date(fetched).toISOString());
}

/** Snapshot: zajęcia z indeksu USOS na planie FET (tylko „-x-”, rezerwacje i nazwy). */
export function usosSnapshot(index, fet, source = 'usos') {
  const usos = new Map(Object.entries(index.years));
  const { tables, warnings } = buildFromUsos(usos, fet, USOS_URLS);
  return makeSnapshot(tables, fet.meta, {
    source, fetched_at: index.built_at, last_change: index.changed_at, usos_warnings: warnings,
    ...(index.weeks && { usos_weeks: index.weeks }),
    pbednarz: { source: fet.source, fetched_at: fet.fetched_at },
  });
}

const storage = indexStorage(FETCH_TIMEOUT);
let fet = null; // ostatni plan FET (pbednarz)
let index = null; // ostatni indeks USOS
let snap = null;
let snapKey = null;
let fetCheckedAt = 0;
let fetFailed = false;
let indexCheckedAt = 0;
let lastCheck = null;
let errors = {};
let fetRefreshing = null;
let building = null;

/** Warunkowe GET jednej strony FET. @returns null (304) albo {tables, etag, last_modified} */
async function fetchPage(page, m) {
  const headers = {};
  if (m.etag) headers['If-None-Match'] = m.etag;
  if (m.last_modified) headers['If-Modified-Since'] = m.last_modified;
  const r = await fetch(SRC_BASE + page, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT), redirect: 'follow' });
  if (r.status === 304) return null;
  if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
  const tables = parseHtml(await r.text(), page, SRC_BASE);
  return { tables, etag: r.headers.get('etag'), last_modified: r.headers.get('last-modified') };
}

/** Odświeża plan FET z pbednarz. Błędy trafiają do `errors` (klucz: nazwa strony). */
async function refreshFet() {
  const old = fet;
  const results = await Promise.allSettled(Object.entries(PAGES).map(([k, [, page]]) => fetchPage(page, old.meta[k])));
  const now = new Date().toISOString();
  const errs = {};
  const tables = {};
  const meta = {};
  let changed = false;
  Object.entries(PAGES).forEach(([k, [, page]], i) => {
    const r = results[i];
    if (r.status === 'rejected') {
      errs[page] = `${r.reason?.name || 'Error'}: ${r.reason?.message || r.reason}`;
      tables[k] = old[k]; meta[k] = old.meta[k];
    } else if (r.value === null) {
      tables[k] = old[k]; meta[k] = old.meta[k];
    } else {
      tables[k] = r.value.tables; meta[k] = { etag: r.value.etag, last_modified: r.value.last_modified };
      changed = true;
    }
  });
  const ok = !Object.keys(errs).length;
  if (changed || ok) {
    try {
      fet = makeSnapshot(tables, meta, {
        source: ok ? 'prz' : old.source,
        fetched_at: ok ? now : old.fetched_at,
        last_change: changed ? now : old.last_change,
      });
    } catch (e) {
      errs.validation = `${e.name}: ${e.message}`;
    }
  }
  fetFailed = Object.keys(errs).length > 0;
  setErrors('fet', errs);
  lastCheck = now;
}

/** Błędy jednej części (fet / index) bez kasowania błędów drugiej. */
const errorParts = { fet: {}, index: {} };
function setErrors(part, errs) {
  errorParts[part] = errs;
  errors = { ...errorParts.fet, ...errorParts.index };
  for (const [k, v] of Object.entries(errs)) console.error(`prz: ${k}: ${v}`);
}

/**
 * Buduje indeks z USOS i zapisuje go (cron, zegar lokalny, pierwsze uruchomienie). Jedno budowanie naraz.
 * Gdy zapis się nie uda, nowy indeks i tak jest używany w tej kopii, a błąd widać w /api/data-status.
 * @returns {{index, bytes, saved: boolean}}
 */
export function rebuildIndex() {
  building ??= (async () => {
    try {
      const next = await fetchIndex(FETCH_TIMEOUT, index);
      index = next;
      indexCheckedAt = Date.now();
      try {
        const bytes = await saveIndex(storage, next);
        setErrors('index', {});
        return { index: next, bytes, saved: true };
      } catch (e) {
        setErrors('index', { index_save: `${e.name}: ${e.message}` });
        return { index: next, bytes: 0, saved: false };
      }
    } catch (e) {
      setErrors('index', { index_build: `${e.name}: ${e.message}` });
      throw e;
    }
  })().finally(() => { building = null; });
  return building;
}

/** Aktualny indeks: z pamięci, z magazynu (co INDEX_TTL), a gdy nigdy go nie było, budowany od razu. */
async function ensureIndex() {
  if (Date.now() - indexCheckedAt < INDEX_TTL) return;
  indexCheckedAt = Date.now();
  try {
    const stored = await storage.read();
    if (indexMatches(stored) && (!index || stored.built_at > index.built_at)) index = stored;
  } catch (e) {
    setErrors('index', { index_read: `${e.name}: ${e.message}` });
  }
  if (!indexMatches(index)) await rebuildIndex().catch(() => {}); // błąd jest już w errors
}

function currentSnapshot() {
  const key = `${index?.built_at}|${fet.fetched_at}|${fet.last_change}`;
  if (snap && snapKey === key) return snap;
  let next = fet; // bez indeksu USOS: sam plan FET
  if (indexMatches(index)) {
    try {
      next = usosSnapshot(index, fet, OFFLINE ? 'usos-bundle' : 'usos');
    } catch (e) {
      setErrors('index', { index_use: `${e.name}: ${e.message}` });
    }
  }
  snap = next;
  snapKey = key;
  return snap;
}

/**
 * Aktualny snapshot. Indeks USOS czytany z magazynu (Redis) co INDEX_TTL; plan FET z pbednarz
 * pobierany wyłącznie jako failsafe w tle, gdy nie ma poprawnego indeksu z USOS/Redisa.
 */
export async function getSnapshot() {
  if (!fet) {
    fet = loadBundle();
    if (OFFLINE) index = loadUsosBundleIndex();
  }
  if (!OFFLINE) {
    await ensureIndex();
    if (!indexMatches(index)) {
      const fetDue = Date.now() - fetCheckedAt >= (fetFailed ? PB_RETRY : TTL);
      if (fetDue && !fetRefreshing) {
        fetCheckedAt = Date.now();
        fetRefreshing = refreshFet().catch((e) => setErrors('fet', { refresh: `${e.name}: ${e.message}` }))
          .finally(() => { fetRefreshing = null; });
      }
    }
  }
  return currentSnapshot();
}

export function dataStatus(s) {
  return {
    source: s.source,
    fetched_at: s.fetched_at,
    last_change: s.last_change,
    last_check: lastCheck,
    errors,
    offline: OFFLINE,
    files: Object.fromEntries(Object.entries(PAGES).map(([k, [, page]]) => [page, { url: SRC_BASE + page, ...s.meta[k] }])),
    ...(s.pbednarz && {
      pbednarz: s.pbednarz,
      usos: {
        storage: storage.kind, built_at: s.fetched_at, changed_at: s.last_change,
        ...(s.usos_weeks && { weeks: s.usos_weeks }),
        pages: Object.fromEntries(USOS_URLS), warnings: s.usos_warnings,
      },
    }),
  };
}
