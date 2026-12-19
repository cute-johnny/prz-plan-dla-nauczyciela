// Plany pielęgniarstwa UR: pliki XLSX ze strony „Rozkłady zajęć” Uniwersytetu Rzeszowskiego.
//
// - Zapytania zawsze czytają plany z naszej bazy (ten sam magazyn co indeks USOS: Upstash Redis, lokalnie
//   pliki w .cache/). Nie czekają na UR.
// - Bazę wypełnia rebuildUr(): codzienny cron (/api/cron/usos), zegar w server.js albo pierwsze uruchomienie
//   lokalnie. Sprawdza stronę UR i pobiera tylko pliki o nowym adresie (UR dopisuje datę do nazwy pliku przy
//   każdej aktualizacji). Plik o tym samym adresie co kopia w data/ur/ bierze z kopii.
// - Kopia data/ur/<id>.xlsx i data/ur/meta.json tylko wtedy, gdy w bazie nie ma planu (jeszcze pusta, błąd
//   odczytu, starsza wersja parsera) i w trybie PRZ_OFFLINE=1.

import { readFileSync } from 'node:fs';
import { readXlsx } from '../domain/xlsx.js';
import { parseUrPlan } from '../domain/ur-parser.js';
import { OFFLINE, FETCH_TIMEOUT, UR_PAGE } from '../config.js';
import { dbStorage } from './usos-index.js';

const DATA = new URL('../../data/ur/', import.meta.url);
const FETCH_LIMIT = 30_000; // limit pobierania z UR i zapisu do bazy (strona UR ma ok. 800 KB i odpowiada w kilka sekund)
const MAX_FILE = 20 * 1024 * 1024;
const ORIGIN = new URL(UR_PAGE).origin;

/**
 * Plany z linków na stronie UR: id → {id, title, url, date}. Z kilku plików tego samego planu wybiera najnowszy
 * (data w nazwie pliku). Rozpoznaje „1 rok … I stopnia … stacjonarne”, „I rok STAC 03.12”, „II rok NST 04.12”.
 */
export function planLinks(html) {
  const plans = new Map();
  for (const m of html.matchAll(/href="([^"]+?\.xlsx)"/gi)) {
    let url;
    try { url = new URL(m[1].replace(/&amp;/g, '&'), ORIGIN + '/'); } catch { continue; }
    if (url.origin !== ORIGIN) continue;
    const name = decodeURIComponent(url.pathname.split('/').pop()).normalize('NFC');
    const plan = classify(name);
    if (!plan) continue;
    const prev = plans.get(plan.id);
    if (!prev || plan.date > prev.date) plans.set(plan.id, { ...plan, url: url.href });
  }
  return plans;
}

const ROMAN_YEAR = { I: 1, II: 2, III: 3 };

/** Plan z nazwy pliku XLSX albo null. */
export function classify(name) {
  const second = /\b(STAC|NST)\b/.test(name);
  const year = second ? ROMAN_YEAR[/\b(I{1,3})\s+rok/i.exec(name)?.[1]?.toUpperCase()] : Number(/(\d)\s*rok/i.exec(name)?.[1]);
  if (!year || (!second && !/I\s+stopnia/i.test(name))) return null;
  const part = /\bNST\b|niestacjonarn/i.test(name) ? 'nst' : 'st';
  const d = /(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?/.exec(name);
  const date = d ? `${d[3] ?? '0000'}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}` : '';
  if (!second) return { id: `i-${year}`, title: `I stopień · ${year} rok`, date };
  return {
    id: `ii-${part}-${year}`,
    title: `II stopień ${part === 'nst' ? 'niestacjonarne' : 'stacjonarne'} · ${year} rok`,
    date,
  };
}

const ORDER = ['i-1', 'i-2', 'i-3', 'ii-st-1', 'ii-st-2', 'ii-nst-1', 'ii-nst-2'];

// --- kopia z data/ur/ ---
let bundleMeta = null;
const bundleParsed = new Map();

function bundle() {
  if (!bundleMeta) {
    try { bundleMeta = JSON.parse(readFileSync(new URL('meta.json', DATA), 'utf8')); } catch { bundleMeta = {}; }
  }
  return bundleMeta;
}

function bundlePlan(id) {
  const meta = bundle()[id];
  if (!meta) return null;
  if (!bundleParsed.has(id)) {
    const plan = parseUrPlan(readXlsx(readFileSync(new URL(`${id}.xlsx`, DATA))));
    bundleParsed.set(id, { ...meta, id, plan, source: 'copy' });
  }
  return bundleParsed.get(id);
}

// --- baza ---
const VERSION = 2; // wersja wyniku parsera: zwiększ, gdy zmienia się parser (starsze wpisy w bazie są pomijane)
const LIST_KEY = 'ur_plans';
const planKey = (id) => `ur_plan_${id}`;
const VALID_ID = /^[a-z0-9-]{1,20}$/;
const MEM_TTL = 5 * 60 * 1000;
const memCache = new Map();

/** Wpis z bazy o bieżącej wersji albo null. Błąd odczytu też daje null (wtedy kopia), z opisem w `reason`. */
async function readDb(key, { fresh = false } = {}) {
  if (OFFLINE) return { value: null, reason: 'tryb offline' };
  const hit = !fresh && memCache.get(key);
  if (hit && Date.now() - hit.at < MEM_TTL) return { value: hit.value };
  try {
    const v = await dbStorage(key, FETCH_TIMEOUT).read();
    if (v == null) return { value: null, reason: 'baza bez planów UR' };
    if (v.version !== VERSION) return { value: null, reason: 'plany w bazie ze starszej wersji parsera' };
    memCache.set(key, { value: v, at: Date.now() });
    return { value: v };
  } catch (e) {
    return { value: null, reason: `odczyt bazy: ${e.message}` };
  }
}

const summary = (e, source) => ({ id: e.id, title: e.title, url: e.url, source, fetched_at: e.fetched_at });
const byOrder = (a, b) => (ORDER.indexOf(a.id) + 1 || 99) - (ORDER.indexOf(b.id) + 1 || 99) || a.id.localeCompare(b.id);

/** Lista planów: z bazy, a gdy jej brak, z kopii. */
export async function urPlans() {
  const { value: list, reason } = await readDb(LIST_KEY);
  if (list) return { page: UR_PAGE, checked_at: list.checked_at, error: list.error, plans: list.plans.map((e) => summary(e, 'db')) };
  const plans = Object.keys(bundle()).map((id) => summary({ id, ...bundle()[id] }, 'copy')).sort(byOrder);
  return { page: UR_PAGE, checked_at: null, error: reason, plans };
}

/** Plan o danym id (z bazy, a gdy jej brak, z kopii) albo null. */
export async function urPlan(id) {
  if (!VALID_ID.test(id)) return null;
  const { value } = await readDb(planKey(id));
  if (value) return { ...summary(value, 'db'), ...value.plan };
  const copy = bundlePlan(id);
  return copy && { ...summary(copy, 'copy'), ...copy.plan };
}

async function download(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_LIMIT), redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_FILE) throw new Error(`plik za duży: ${url}`);
  return buf;
}

let rebuilding = null;

/**
 * Sprawdza stronę UR i zapisuje do bazy plany o nowych adresach plików (jedno budowanie naraz).
 * Plan, którego nie da się pobrać albo odczytać, zostaje w bazie w poprzedniej wersji; błąd jest w `error` listy.
 * @returns lista zapisana w bazie: {version, checked_at, error, plans}
 */
export function rebuildUr() {
  rebuilding ??= (async () => {
    const db = (key) => dbStorage(key, FETCH_LIMIT);
    const writeDb = async (key, val) => { await db(key).write(val); memCache.set(key, { value: val, at: Date.now() }); };
    const { value: prev } = await readDb(LIST_KEY, { fresh: true });
    const old = new Map((prev?.plans ?? []).map((e) => [e.id, e]));
    let found;
    try {
      found = planLinks((await download(UR_PAGE)).toString('utf8'));
      if (!found.size) throw new Error('brak planów na stronie UR');
    } catch (e) {
      if (prev) await writeDb(LIST_KEY, { ...prev, error: `strona UR: ${e.message}` });
      throw e;
    }
    const now = new Date().toISOString();
    const errors = [];
    const plans = (await Promise.all([...found.values()].map(async (link) => {
      if (old.get(link.id)?.url === link.url) return old.get(link.id); // ten sam plik: już jest w bazie
      try {
        const copy = bundle()[link.id]?.url === link.url; // ten sam plik co kopia: bez pobierania
        const buf = copy ? readFileSync(new URL(`${link.id}.xlsx`, DATA)) : await download(link.url);
        const plan = parseUrPlan(readXlsx(buf));
        if (!plan.weeks.length) throw new Error('arkusz bez tygodni');
        const entry = { ...link, fetched_at: copy ? bundle()[link.id].fetched_at : now };
        await writeDb(planKey(link.id), { version: VERSION, ...entry, plan });
        return entry;
      } catch (e) {
        errors.push(`${link.id}: ${e.message}`);
        return old.get(link.id) ?? null;
      }
    }))).filter(Boolean).sort(byOrder);
    const list = { version: VERSION, checked_at: now, error: errors.length ? errors.join('; ') : null, plans };
    await writeDb(LIST_KEY, list);
    return list;
  })().finally(() => { rebuilding = null; });
  return rebuilding;
}

/** Czy w bazie są już plany UR (bieżącej wersji)? */
export async function urStored() {
  return Boolean((await readDb(LIST_KEY)).value);
}

/** Endpointy /api/ur. @returns {{status, body, cache}} albo null dla innej ścieżki. */
export async function urRoute(parts) {
  if (parts[1] !== 'ur') return null;
  if (parts.length === 3 && parts[2] === 'plans') return { status: 200, body: await urPlans(), cache: 300 };
  if (parts.length === 4 && parts[2] === 'plans') {
    const plan = await urPlan(parts[3]);
    return plan ? { status: 200, body: plan, cache: 300 } : { status: 404, body: { error: 'plan not found' }, cache: 0 };
  }
  return { status: 404, body: { error: 'not found' }, cache: 0 };
}
