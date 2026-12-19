// Plan z USOS: pobranie, sprawdzenie i przechowywanie („indeks”). Budowany raz dziennie (cron na Vercelu,
// zegar w server.js lokalnie) albo przy pierwszym zapytaniu, gdy jeszcze nigdy go nie było.
// Przechowywanie:
// - Upstash Redis (REST): UPSTASH_REDIS_REST_URL i UPSTASH_REDIS_REST_TOKEN
//   (albo KV_REST_API_URL i KV_REST_API_TOKEN, gdy baza jest podłączona przez Vercel Marketplace);
// - lokalnie: plik PRZ_INDEX_FILE (domyślnie .cache/usos-index.json);
// - Vercel bez Redisa: tylko pamięć kopii funkcji.

import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseUsos, mergeUsosWeeks, weekDates } from '../domain/usos-parser.js';
import { fetchText } from './usos-fetch.js';
import { USOS_GROUPS, USOS_CYCLE, usosUrl } from '../config.js';

const env = process.env;
const VERSION = 3; // 3: plan_division=week (para tygodni A/B; starszy indeks jest budowany od nowa)
const KEY = 'usos_index';

/** Indeks pasuje do obecnej konfiguracji (ten sam semestr i kody grup)? Inaczej traktujemy go jak brak. */
export const indexMatches = (ix) =>
  ix?.version === VERSION && ix.cycle === USOS_CYCLE && JSON.stringify(ix.groups) === JSON.stringify(USOS_GROUPS);

/**
 * Indeks z pobranych stron (rocznik → {odd, even} albo HTML). Rzuca błąd zamiast zwracać podejrzany wynik:
 * pusty rocznik (np. nowy semestr ze starymi kodami) albo dużo mniej zajęć niż poprzednio.
 */
export function indexFromPages(pages, builtAt, previous = null, weeks = null) {
  const years = {};
  for (const [y, html] of Object.entries(pages)) {
    years[y] = typeof html === 'string'
      ? parseUsos(html, `USOS ${USOS_GROUPS[y]}`)
      : mergeUsosWeeks(
        parseUsos(html.odd, `USOS ${USOS_GROUPS[y]} (A)`, 'odd'),
        parseUsos(html.even, `USOS ${USOS_GROUPS[y]} (B)`, 'even'),
      );
    if (!years[y].length) throw new Error(`USOS ${USOS_GROUPS[y]} (${y}): brak zajęć. Nowy semestr albo zmieniony kod grupy?`);
  }
  const count = (ix) => Object.values(ix.years).reduce((n, e) => n + e.length, 0);
  const prev = indexMatches(previous) ? previous : null;
  if (prev && count({ years }) < 0.5 * count(prev)) {
    throw new Error(`USOS: ${count({ years })} zajęć zamiast ok. ${count(prev)}. Odrzucam jako podejrzane.`);
  }
  const same = prev && JSON.stringify(prev.years) === JSON.stringify(years);
  return {
    version: VERSION, cycle: USOS_CYCLE, groups: USOS_GROUPS, ...(weeks && { weeks }),
    built_at: builtAt, changed_at: same ? prev.changed_at : builtAt, years,
  };
}

/** Pobiera wszystkie roczniki z USOS w widoku tygodniowym (tydzień A i B, po ~10 stron). */
export async function fetchIndex(timeout, previous, now = new Date()) {
  const years = Object.keys(USOS_GROUPS);
  const weeks = weekDates(now);
  const getWeek = (w) => Promise.all(years.map((y) => fetchText(usosUrl(USOS_GROUPS[y], w), timeout).catch((e) => {
    throw new Error(`USOS ${USOS_GROUPS[y]} (${w}): ${e.message}`);
  })));
  const oddPages = await getWeek(weeks.odd);
  const evenPages = await getWeek(weeks.even);
  const pages = Object.fromEntries(years.map((y, i) => [y, { odd: oddPages[i], even: evenPages[i] }]));
  return indexFromPages(pages, new Date().toISOString(), previous, weeks);
}

function redis(url, token, timeout, key) {
  const call = async (path, init, what) => {
    const r = await fetch(`${url.replace(/\/$/, '')}/${path}`, {
      ...init, headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(timeout),
    });
    // Tylko kod błędu: nie logujemy niczego, co mogłoby zawierać token.
    if (!r.ok) throw new Error(`Redis: ${what} HTTP ${r.status}`);
    return (await r.json()).result;
  };
  return {
    kind: 'redis',
    async read() {
      const v = await call(`get/${encodeURIComponent(key)}`, {}, 'odczyt');
      return v == null ? null : JSON.parse(v);
    },
    async write(ix) {
      await call(`set/${encodeURIComponent(key)}`, { method: 'POST', body: JSON.stringify(ix) }, 'zapis'); // wartość w treści
    },
  };
}

function file(path) {
  return {
    kind: 'file',
    async read() {
      try { return JSON.parse(await readFile(path, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
    },
    async write(ix) {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(`${path}.tmp`, JSON.stringify(ix));
      await rename(`${path}.tmp`, path); // podmiana w całości: nikt nie przeczyta połowy pliku
    },
  };
}

const memory = { kind: 'memory', read: async () => null, write: async () => {} };

/**
 * Magazyn jednej wartości JSON pod kluczem `key`: Redis, gdy jest skonfigurowany, lokalnie plik `filePath`,
 * na Vercelu bez Redisa tylko pamięć (odczyt zawsze null). Domyślny plik: PRZ_CACHE_DIR (albo .cache/)/<key>.json.
 */
export function dbStorage(key, timeout, filePath) {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  if (url && token) return redis(url, token, timeout, key);
  if (env.VERCEL) return memory; // na Vercelu nie ma trwałego dysku
  return file(filePath || join(env.PRZ_CACHE_DIR || fileURLToPath(new URL('../../.cache/', import.meta.url)), `${key}.json`));
}

/** Gdzie trzymać indeks w tym środowisku. */
export const indexStorage = (timeout) => dbStorage(KEY, timeout, env.PRZ_INDEX_FILE || fileURLToPath(new URL('../../.cache/usos-index.json', import.meta.url)));

/** Zapis; zwraca rozmiar indeksu w bajtach. */
export async function saveIndex(storage, ix) {
  const bytes = Buffer.byteLength(JSON.stringify(ix));
  await storage.write(ix);
  return bytes;
}
