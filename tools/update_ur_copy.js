// Odświeża kopię planów pielęgniarstwa UR w data/ur/ (pliki <id>.xlsx i meta.json).
// Użycie: node tools/update_ur_copy.js
import { writeFileSync } from 'node:fs';
import { planLinks } from '../src/server/ur-store.js';
import { readXlsx } from '../src/domain/xlsx.js';
import { parseUrPlan } from '../src/domain/ur-parser.js';
import { UR_PAGE } from '../src/config.js';

const DATA = new URL('../data/ur/', import.meta.url);
const get = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
  return Buffer.from(await res.arrayBuffer());
};

const links = planLinks((await get(UR_PAGE)).toString('utf8'));
const meta = {};
for (const link of links.values()) {
  const buf = await get(link.url);
  const plan = parseUrPlan(readXlsx(buf)); // nie zapisujemy pliku, którego parser nie czyta
  if (!plan.weeks.length) throw new Error(`${link.id}: arkusz bez tygodni`);
  writeFileSync(new URL(`${link.id}.xlsx`, DATA), buf);
  meta[link.id] = { title: link.title, url: link.url, fetched_at: new Date().toISOString() };
  console.log(`${link.id}: ${plan.weeks.length} tyg., ${plan.groups.length} grup${plan.warnings.length ? `, ostrzeżenia: ${plan.warnings.length}` : ''}`);
}
writeFileSync(new URL('meta.json', DATA), JSON.stringify(meta, null, 1) + '\n');
