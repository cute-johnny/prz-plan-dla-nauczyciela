// Endpointy API (tylko odczyt). route() -> {status, body, cache} gdzie cache to s-maxage w sekundach albo 0.

import { timetable, gaps, source, pbSource, exerciseGroups, mergedTimetable } from '../domain/timetable.js';
import { scan } from '../domain/scanner.js';
import { dataStatus } from './store.js';
import { docsBody } from './content.js';
import { DEFAULT_GROUP, MAX_IGNORE, SEMESTER_LABEL, SRC_BASE } from '../config.js';

const CACHE = 600;
const ok = (body, cache = CACHE) => ({ status: 200, body, cache });
const err = (status, error) => ({ status, body: { error }, cache: 0 });
const NOT_FOUND = err(404, 'not found');

export const ENDPOINTS = [
  '/api/bootstrap?group=&kind=',
  '/api/groups', '/api/groups/{g}/timetable', '/api/groups/{g}/gaps',
  '/api/exercise-groups', '/api/exercise-groups/{c}/timetable', '/api/exercise-groups/{c}/gaps',
  '/api/teachers', '/api/teachers/{t}/timetable', '/api/rooms', '/api/rooms/{r}/timetable', '/api/slots',
  '/api/move-candidates?group=&subject=&teacher=&tag=&room=&day=&slot=&any_room=1&all_rooms=1&both_weeks=1&avoid_early=1&shared=0&ignore=&explain=1',
  '/api/scan (jak move-candidates, domyślnie explain=1)',
  '/api/sources?group=&teacher=&room=', '/api/data-status', '/api/config', '/api/docs',
];

const FILTERS = ['subject', 'teacher', 'tag', 'room', 'day', 'slot'];

/** Parametry jak parse_qs w Pythonie: puste wartości pomijane. */
function params(search) {
  const q = new Map();
  for (const [k, v] of search) if (v !== '') q.set(k, [...(q.get(k) || []), v]);
  return q;
}

function scanRoute(snap, q, explainDefault) {
  const first = (k) => q.get(k)?.[0];
  const flag = (k, d = false) => (q.has(k) ? !['0', 'false', 'no'].includes(first(k).toLowerCase()) : d);
  const f = {};
  for (const k of FILTERS) if (q.has(k)) f[k] = first(k);
  if ('slot' in f && !(/^\d+$/.test(f.slot) && Number(f.slot) < snap.slots.length)) {
    return err(400, `slot must be an integer 0..${snap.slots.length - 1}`);
  }
  if ('day' in f && !snap.cols.some((c) => c.toLowerCase().includes(f.day.toLowerCase()))) {
    return err(400, `unknown day; use one of: ${snap.cols.join(', ')}`);
  }
  const ignore = q.get('ignore') || [];
  if (ignore.length > MAX_IGNORE) return err(400, `too many ignore values (max ${MAX_IGNORE})`);
  const r = scan(snap, first('group') ?? DEFAULT_GROUP, f, {
    anyRoom: flag('any_room'), allRooms: flag('all_rooms'), both: flag('both_weeks'), ignore, avoidEarly: flag('avoid_early'),
    shared: flag('shared', true), explain: flag('explain', explainDefault),
  });
  return r.error ? err(r.status, r.error) : ok(r);
}

function lessonsRoute(snap, kind, tb, name) {
  const unavailable = [];
  // W planie z USOS „-x-” pochodzi z kopii pbednarz: podajemy źródło przy każdej pozycji i link do tabeli.
  const extra = snap.pbednarz ? { source: 'pbednarz' } : {};
  tb.slots.forEach((slot, r) => tb.cols.forEach((day, c) => { if (tb.grid[r][c] === 'x') unavailable.push({ day, slot, ...extra }); }));
  const sources = [source(snap, kind, name), pbSource(snap, kind, name)].filter(Boolean);
  return ok({ unavailable, lessons: timetable(tb), sources });
}

const CONFIG_BODY = { semester_label: SEMESTER_LABEL, default_group: DEFAULT_GROUP, src_base: SRC_BASE };

/** Endpointy, które nie potrzebują snapshotu (brak odczytu z Redisa/dysku). */
export function fastRoute(path) {
  if (path === '/api/config') return ok(CONFIG_BODY);
  if (path === '/api/docs') return ok(docsBody());
  return null;
}

function bootstrapRoute(snap, q) {
  const groups = [...snap.plan.keys()].sort();
  const exMap = exerciseGroups(snap);
  const exercise_groups = [...exMap].map(([name, subgroups]) => ({ name, subgroups }));
  const reqGroup = q.get('group')?.[0];
  const reqKind = q.get('kind')?.[0] === 'C' ? 'C' : 'L';
  let kind = 'L';
  let group = snap.plan.has(DEFAULT_GROUP) ? DEFAULT_GROUP : groups[0];
  if (reqGroup) {
    if (reqKind === 'C' && exMap.has(reqGroup)) { kind = 'C'; group = reqGroup; }
    else if (snap.plan.has(reqGroup)) { kind = 'L'; group = reqGroup; }
  }
  let tt = [], g = { total: 0, detail: [], sources: [] };
  if (group) {
    if (kind === 'C') {
      const subs = exMap.get(group);
      tt = mergedTimetable(snap, subs);
      g = {
        subgroups: subs.map((sg) => { const [total, detail] = gaps(snap.plan.get(sg)); return { group: sg, total, detail }; }),
        sources: subs.map((sg) => source(snap, 'group', sg)),
      };
    } else {
      const tb = snap.plan.get(group);
      tt = timetable(tb);
      const [total, detail] = gaps(tb);
      g = { total, detail, sources: [source(snap, 'group', group)] };
    }
  }
  return ok({ slots: snap.slots, config: CONFIG_BODY, groups, exercise_groups, group, kind, timetable: tt, gaps: g });
}

/**
 * @param snap snapshot danych
 * @param path ścieżka URL (zakodowana), np. /api/groups/1FSI-L5/gaps
 * @param search URLSearchParams
 */
export function route(snap, path, search) {
  let p;
  try { p = path.replace(/^\/+|\/+$/g, '').split('/').map(decodeURIComponent); } catch { return err(400, 'bad path encoding'); }
  if (p[0] !== 'api') return NOT_FOUND;
  const q = params(search);
  if (p.length === 1) return ok({ endpoints: ENDPOINTS });
  const [, res, name, sub] = p;
  if (p.length === 2) {
    if (res === 'bootstrap') return bootstrapRoute(snap, q);
    if (res === 'groups') return ok([...snap.plan.keys()].sort());
    if (res === 'exercise-groups') return ok([...exerciseGroups(snap)].map(([name, subgroups]) => ({ name, subgroups })));
    if (res === 'teachers') return ok([...snap.teach.keys()].sort());
    if (res === 'rooms') return ok([...snap.rooms.keys()].sort());
    if (res === 'slots') return ok(snap.slots);
    if (res === 'data-status') return ok(dataStatus(snap), 60);
    if (res === 'docs') return ok(docsBody());
    if (res === 'config') return ok(CONFIG_BODY);
    if (res === 'sources') return ok(['group', 'teacher', 'room'].flatMap((k) => (q.get(k) || []).map((v) => source(snap, k, v))));
    if (res === 'scan' || res === 'move-candidates') return scanRoute(snap, q, res === 'scan');
    return NOT_FOUND;
  }
  if (p.length !== 4) return NOT_FOUND;
  if (res === 'groups') {
    const tb = snap.plan.get(name);
    if (!tb) return err(404, 'group not found');
    if (sub === 'timetable') return ok(timetable(tb));
    if (sub === 'gaps') { const [total, detail] = gaps(tb); return ok({ total, detail, sources: [source(snap, 'group', name)] }); }
    return NOT_FOUND;
  }
  if (res === 'exercise-groups') {
    const subs = exerciseGroups(snap).get(name);
    if (!subs) return err(404, 'exercise group not found');
    if (sub === 'timetable') return ok(mergedTimetable(snap, subs));
    if (sub === 'gaps') {
      // Okienka liczone osobno dla każdej podgrupy: różne laboratoria dają różne okienka.
      return ok({
        subgroups: subs.map((g) => { const [total, detail] = gaps(snap.plan.get(g)); return { group: g, total, detail }; }),
        sources: subs.map((g) => source(snap, 'group', g)),
      });
    }
    return NOT_FOUND;
  }
  if ((res === 'teachers' || res === 'rooms') && sub === 'timetable') {
    const D = res === 'teachers' ? snap.teach : snap.rooms;
    if (!D.has(name)) return err(404, `${res.slice(0, -1)} not found`);
    return lessonsRoute(snap, res.slice(0, -1), D.get(name), name);
  }
  return NOT_FOUND;
}
