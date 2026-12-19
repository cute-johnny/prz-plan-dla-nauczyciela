// Lokalny serwer: node server.js [port] [--host 127.0.0.1]
import { createServer } from 'node:http';
import { createHandler } from './src/server/http.js';
import { getSnapshot, dataStatus, rebuildIndex } from './src/server/store.js';
import { rebuildUr, urStored } from './src/server/ur-store.js';

const args = process.argv.slice(2);
const hi = args.indexOf('--host');
const host = hi >= 0 ? args.splice(hi, 2)[1] : '127.0.0.1';
const port = Number(args[0] || 8000);

const snap = await getSnapshot(); // pierwsze odświeżenie; bez zapisanego indeksu USOS buduje go od razu
const { errors, source } = dataStatus(snap);
createServer(createHandler({ serveStatic: true })).listen(port, host, () => {
  console.log(`API on http://${host}:${port}/api (dane: ${source}${Object.keys(errors).length ? `, błędy: ${JSON.stringify(errors)}` : ''})`);
});

const buildUr = () => rebuildUr()
  .then((l) => console.log(`ur: ${l.plans.length} planów w bazie${l.error ? `, błędy: ${l.error}` : ''}`))
  .catch((e) => console.error(`ur: budowanie planów: ${e.message}`));
if (!(await urStored())) buildUr(); // pusta baza: wypełnij w tle, do tego czasu zapytania dostają kopię

// Codziennie o 17:00 czasu polskiego (zmiana czasu przez strefę Europe/Warsaw) nowy indeks USOS i plany UR.
// Na Vercelu robi to cron z vercel.json.
const warsaw = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw', dateStyle: 'short', timeStyle: 'short' });
let lastRun = null;
setInterval(() => {
  const [day, time] = warsaw.format(new Date()).split(' '); // „2026-12-02 17:00”
  if (time < '17:00' || lastRun === day) return;
  lastRun = day; // raz dziennie: o 17:00 albo przy pierwszym sprawdzeniu po 17:00 (serwer włączony później)
  rebuildIndex()
    .then(({ index, saved }) => console.log(`usos: indeks ${index.built_at}${saved ? '' : ' (nie zapisany)'}`))
    .catch((e) => console.error(`usos: budowanie indeksu: ${e.message}`));
  buildUr();
}, 60_000);
