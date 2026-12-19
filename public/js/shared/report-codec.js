// Raport: walidacja, źródła z dowodów i link /raport#r=<base64url(deflate-raw(JSON))>.
// Fragment po # nie trafia do serwera. Plik izomorficzny (przeglądarka i Node: tools/report_link.js):
// zero DOM, zero localStorage, zero node:*.
import { now } from './text.js';

const MAX_DECODED = 10 * 1024 * 1024; // limit rozpakowanego linku (ochrona przed „bombą” deflate)

const str = (v) => typeof v === 'string';
const obj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const FIELDS = {
  title: str, group: str, question: str, verdict: str, conclusion: str, created: str, proposal: obj,
  checks: Array.isArray, not_checked: Array.isArray, calls: Array.isArray, sources: Array.isArray,
  gaps_before: Number.isInteger, gaps_after: Number.isInteger,
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const opt = (v) => (v == null ? undefined : String(v));

/** Sprawdza typy pól (jak REPORT_FIELDS w starym API) i zwraca czystą kopię. @returns {{rep}|{error}} */
export function validate(body) {
  if (!obj(body)) return { error: 'raport musi być obiektem JSON' };
  const rep = {};
  for (const [k, ok] of Object.entries(FIELDS)) {
    if (body[k] == null) continue;
    if (!ok(body[k])) return { error: `pole ${k} ma zły typ` };
    rep[k] = body[k];
  }
  if (!rep.conclusion) return { error: 'brak pola conclusion' };
  if (rep.proposal) rep.proposal = Object.fromEntries(Object.entries(rep.proposal).map(([k, v]) => [k, String(v)]));
  if (rep.checks) rep.checks = rep.checks.filter((c) => str(c) || obj(c)).map((c) => (str(c) ? { label: c }
    : { label: String(c.label ?? ''), ok: c.ok === true ? true : c.ok === false ? false : null, detail: opt(c.detail) }));
  if (rep.not_checked) rep.not_checked = rep.not_checked.map(String);
  if (rep.calls) rep.calls = rep.calls.filter(obj).map((c) => ({ time: String(c.time ?? ''), path: String(c.path ?? ''), query: String(c.query ?? ''), response: String(c.response ?? '') }));
  if (rep.sources) rep.sources = rep.sources.filter((s) => obj(s) && str(s.kind) && str(s.name)).map((s) => ({ kind: s.kind, name: s.name, url: str(s.url) ? s.url : null }));
  rep.id = str(body.id) && UUID.test(body.id) ? body.id : crypto.randomUUID();
  rep.created = rep.created || now();
  return { rep };
}

/** Źródła z dowodów (jak add_report w starym API): pole `sources` odpowiedzi albo odpowiedź /api/sources. */
export function sourcesFrom(calls) {
  const seen = new Set(), out = [];
  for (const c of calls) {
    const r = c.parsed;
    const srcs = obj(r) && Array.isArray(r.sources) ? r.sources : c.path === '/api/sources' && Array.isArray(r) ? r : [];
    for (const s of srcs) { const k = s.kind + '\u0000' + s.name; if (!seen.has(k)) { seen.add(k); out.push(s); } }
  }
  return out;
}

// --- link #r= ---
const toB64u = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function encodeLink(rep, base = '') {
  const z = new Response(new Blob([JSON.stringify(rep)]).stream().pipeThrough(new CompressionStream('deflate-raw')));
  return base + '/raport#r=' + toB64u(new Uint8Array(await z.arrayBuffer()));
}

/** Fragment po `#r=` -> obiekt JSON (bez walidacji pól). Rzuca błąd przy złym albo zbyt dużym linku. */
export async function decodeLink(s) {
  const reader = new Blob([fromB64u(s)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > MAX_DECODED) { reader.cancel(); throw new Error('raport w linku jest za duży'); }
    parts.push(value);
  }
  return JSON.parse(await new Blob(parts).text());
}
