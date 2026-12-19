// Raporty zapisywane tylko w tej przeglądarce (localStorage). Serwer ich nie widzi.
// Walidacja i link #r= są w shared/report-codec.js (wspólne z tools/report_link.js).
import { now } from '../shared/text.js';
import { validate } from '../shared/report-codec.js';

const KEY = 'prz.reports.v1';
export const MAX = 200;

function read() {
  try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return null; }
}
function write(a) {
  try { localStorage.setItem(KEY, JSON.stringify(a)); return true; } catch { return false; }
}

/** Czy da się zapisywać (w trybie prywatnym albo przy wyłączonym storage nie). */
export function available() {
  try { localStorage.setItem(KEY + '.t', '1'); localStorage.removeItem(KEY + '.t'); return true; } catch { return false; }
}

/** Raporty od najnowszego. */
export const list = () => (read() || []).slice().reverse();
export const get = (id) => (read() || []).find((r) => r.id === id) || null;

/** @returns {{error}|{rep, saved: boolean, dropped: number}} dropped: ile najstarszych usunięto ponad limit */
export function add(body) {
  const { rep, error } = validate(body);
  if (error) return { error };
  const a = read();
  if (a === null) return { rep, saved: false, dropped: 0 };
  const all = a.filter((r) => r.id !== rep.id).concat(rep);
  const dropped = Math.max(0, all.length - MAX);
  return write(all.slice(dropped)) ? { rep, saved: true, dropped } : { rep, saved: false, dropped: 0 };
}

export function remove(id) {
  const a = read();
  return a !== null && write(a.filter((r) => r.id !== id));
}

export function exportAll() {
  const blob = new Blob([JSON.stringify(read() || [], null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'raporty-prz-' + now().slice(0, 10) + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Scala raporty z pliku po id (istniejące zostają). @returns {{added, skipped, dropped, saved}} */
export async function importFile(file) {
  let data = JSON.parse(await file.text());
  if (!Array.isArray(data)) data = [data];
  const a = read();
  if (a === null) return { added: 0, skipped: data.length, dropped: 0, saved: false };
  const ids = new Set(a.map((r) => r.id));
  let added = 0, skipped = 0;
  for (const body of data) {
    const { rep } = validate(body);
    if (!rep || ids.has(rep.id)) { skipped++; continue; }
    ids.add(rep.id); a.push(rep); added++;
  }
  a.sort((x, y) => String(x.created).localeCompare(String(y.created)));
  const dropped = Math.max(0, a.length - MAX);
  return { added, skipped, dropped, saved: write(a.slice(dropped)) };
}
