// Obsługa HTTP wspólna dla server.js (lokalnie) i api/index.js (Vercel).

import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSnapshot, rebuildIndex, dataStatus } from './store.js';
import { route, fastRoute } from './routes.js';
import { urRoute, rebuildUr } from './ur-store.js';
import { MAX_QUERY } from '../config.js';

export const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const PUBLIC_DIR = fileURLToPath(new URL('../../public/', import.meta.url));
// Typy plików podawanych lokalnie z public/ (na Vercelu podaje je CDN). Inne rozszerzenia: 404.
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
};

let publicReal; // public/ po rozwiązaniu dowiązań (ścieżka projektu może zawierać symlink)

/** Plik z public/ dla ścieżki URL albo null. Clean URLs jak na Vercelu: / → index.html, /raport → raport.html. */
async function staticFile(pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return null; }
  if (rel.includes('\0') || rel.includes('\\')) return null;
  const segs = rel.split('/').filter(Boolean);
  if (segs.some((s) => s.startsWith('.'))) return null; // ukryte pliki, '..' i '.'
  if (rel.endsWith('/')) segs.push('index.html');
  else if (segs.length && !extname(segs.at(-1))) segs[segs.length - 1] += '.html';
  const type = MIME[extname(segs.at(-1) ?? '').toLowerCase()];
  if (!type) return null;
  try {
    publicReal ??= (await realpath(PUBLIC_DIR)) + sep;
    const real = await realpath(resolve(PUBLIC_DIR, ...segs));
    if (!real.startsWith(publicReal) || !(await stat(real)).isFile()) return null;
    return { file: real, type };
  } catch { return null; } // brak pliku
}

function cacheControl(status, seconds) {
  if (status !== 200 || !seconds) return 'no-store';
  return seconds >= 600 ? `public, max-age=60, s-maxage=${seconds}, stale-while-revalidate=3600` : `public, max-age=0, s-maxage=${seconds}`;
}

function send(res, status, headers, body) {
  const buf = Buffer.from(body);
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers, 'Content-Length': buf.length });
  res.end(buf);
}

const sendJson = (res, status, obj, cache = 0, extra = {}) => send(res, status, {
  'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cacheControl(status, cache), ...extra,
}, JSON.stringify(obj));

/** Ścieżka API: oryginalna albo przekazana przez rewrite Vercela jako ?__path= */
function apiPath(url) {
  if (/^\/api\/index(\.js)?$/.test(url.pathname) && url.searchParams.has('__path')) {
    const p = url.searchParams.get('__path');
    url.searchParams.delete('__path');
    return '/api/' + p.split('/').map(encodeURIComponent).join('/');
  }
  return url.pathname;
}

export const CRON_PATH = '/api/cron/usos';

/**
 * Codzienne budowanie indeksu USOS i planów UR w bazie (Vercel Cron, vercel.json). Vercel wysyła
 * `Authorization: Bearer <CRON_SECRET>`. Bez CRON_SECRET endpoint działa tylko poza Vercelem (lokalnie).
 * Oba źródła budują się niezależnie: awaria jednego nie blokuje drugiego.
 * @returns [status, body]
 */
async function cron(req) {
  const secret = process.env.CRON_SECRET;
  if (secret ? req.headers.authorization !== `Bearer ${secret}` : process.env.VERCEL) return [401, { error: 'unauthorized' }];
  const [usos, ur] = await Promise.allSettled([rebuildIndex(), rebuildUr()]);
  const failed = (r) => ({ error: `${r.reason?.name || 'Error'}: ${r.reason?.message || r.reason}` });
  let usosBody = failed(usos);
  if (usos.status === 'fulfilled') {
    const { index, bytes, saved } = usos.value;
    const lessons = Object.fromEntries(Object.entries(index.years).map(([y, e]) => [y, e.length]));
    usosBody = { built_at: index.built_at, changed_at: index.changed_at, bytes, saved, lessons, errors: dataStatus(await getSnapshot()).errors };
  }
  const urBody = ur.status === 'fulfilled'
    ? { checked_at: ur.value.checked_at, error: ur.value.error, plans: ur.value.plans.map((e) => e.id) }
    : failed(ur);
  const ok = usos.status === 'fulfilled' && usos.value.saved && ur.status === 'fulfilled';
  return [ok ? 200 : 502, { usos: usosBody, ur: urBody }];
}

/** @param {{serveStatic?: boolean}} opts serveStatic: podawaj pliki z public/ (lokalnie) */
export function createHandler({ serveStatic = false } = {}) {
  return async function handler(req, res) {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return sendJson(res, 405, { error: 'method not allowed' }, 0, { Allow: 'GET, HEAD' });
      }
      const url = new URL(req.url, 'http://localhost');
      if (url.search.length > MAX_QUERY + 1) return sendJson(res, 414, { error: `query too long (max ${MAX_QUERY} bytes)` });
      const path = apiPath(url);
      if (path === CRON_PATH) return sendJson(res, ...(await cron(req)));
      if (path === '/api/ur' || path.startsWith('/api/ur/')) {
        let parts;
        try { parts = path.replace(/^\/+|\/+$/g, '').split('/').map(decodeURIComponent); } catch { return sendJson(res, 400, { error: 'bad path encoding' }); }
        const r = await urRoute(parts);
        return sendJson(res, r.status, r.body, r.cache);
      }
      if (path === '/api' || path.startsWith('/api/')) {
        const fast = fastRoute(path);
        const r = fast || route(await getSnapshot(), path, url.searchParams);
        return sendJson(res, r.status, r.body, r.cache);
      }
      const st = serveStatic && await staticFile(path);
      if (!st) return sendJson(res, 404, { error: 'not found' });
      return send(res, 200, { 'Content-Type': st.type, 'Cache-Control': 'no-cache' }, await readFile(st.file));
    } catch (e) {
      console.error(e);
      if (!res.headersSent) sendJson(res, 500, { error: 'internal' });
      else res.end();
    }
  };
}
