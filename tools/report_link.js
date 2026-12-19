#!/usr/bin/env node
// Dla agentów AI: raport (JSON) + dowody (odpowiedzi API) -> link /raport#r=... do otwarcia w przeglądarce.
// Raport nie trafia na serwer: jest zakodowany we fragmencie URL (po #).
//
// Użycie:
//   node tools/report_link.js report.json [--call '/api/scan?group=1FSI-L5&subject=Algebra=scan.json' ...] [--base URL]
// --call: <ścieżka?query>=<plik z odpowiedzią JSON>. Dzielone po ostatnim '='. Można podać wiele razy.
// --base: adres aplikacji, domyślnie http://127.0.0.1:8000

import { readFileSync } from 'node:fs';
import { validate, sourcesFrom, encodeLink } from '../public/js/shared/report-codec.js';
import { now } from '../public/js/shared/text.js';

const MAX_URL = 1.5 * 1024 * 1024;

function fail(msg) {
  console.error('report_link: ' + msg);
  process.exit(1);
}

const args = process.argv.slice(2);
let base = 'http://127.0.0.1:8000';
let file = null;
const calls = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--base') base = (args[++i] || fail('--base wymaga adresu')).replace(/\/+$/, '');
  else if (a === '--call') {
    const spec = args[++i] || fail('--call wymaga <ścieżka?query>=<plik>');
    const eq = spec.lastIndexOf('=');
    if (eq < 0) fail(`--call ${spec}: brak '=<plik>'`);
    const [target, path] = [spec.slice(0, eq), spec.slice(eq + 1)];
    let text;
    try { text = readFileSync(path, 'utf8'); } catch (e) { fail(`nie da się odczytać ${path}: ${e.message}`); }
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { /* zapisujemy jako tekst, bez źródeł */ }
    const q = target.indexOf('?');
    calls.push({ time: now(), path: q < 0 ? target : target.slice(0, q), query: q < 0 ? '' : target.slice(q + 1), response: text.slice(0, 20000), parsed });
  } else if (a === '-h' || a === '--help') {
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 8).join('\n'));
    process.exit(0);
  } else if (!file) file = a;
  else fail(`nieznany argument ${a}`);
}
if (!file) fail('podaj plik report.json (--help: pomoc)');

let body;
try { body = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { fail(`${file}: ${e.message}`); }
if (calls.length) {
  body.sources = sourcesFrom(calls);
  body.calls = calls.map(({ parsed, ...c }) => c);
}
const { rep, error } = validate(body);
if (error) fail(error);
const url = await encodeLink(rep, base);
if (url.length > MAX_URL) fail(`link ma ${(url.length / 1048576).toFixed(1)} MB (limit 1,5 MB): podaj mniej albo mniejsze odpowiedzi w --call`);
console.log(url);
