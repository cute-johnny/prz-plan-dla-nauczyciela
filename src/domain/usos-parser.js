// Parser planu grupy przedmiotów z USOSweb (katalog2, pokazPlanGrupyPrzedmiotow). Czyste funkcje, bez I/O.

import { txt, ParseError } from './fet-parser.js';

const DAYS = {
  poniedziałek: 'Poniedziałek', wtorek: 'Wtorek', środa: 'Środa', środę: 'Środa', czwartek: 'Czwartek', piątek: 'Piątek',
  sobota: 'Sobota', niedziela: 'Niedziela',
};
const WEEKS = { nieparzyste: 'odd', parzyste: 'even' };

// „każdy poniedziałek, 7:00 - 8:30”, „co drugi piątek (parzyste), 13:00 - 14:30”,
// „wielokrotnie, poniedziałek (niestandardowa częstotliwość), 8:45 - 10:15”
const EVENT_RE = /^(?:(każdy|każda|co drugi|co druga) (\S+)(?: \((parzyste|nieparzyste)\))?|(wielokrotnie|jednokrotnie), (\S+)(?: \([^)]*\))?), (\d{1,2}:\d{2}) - (\d{1,2}:\d{2})/;
// Widok tygodniowy (plan_division=week): „7:00 — 8:30” (dzień jest w <h4> nad <timetable-day>).
const WEEK_EVENT_RE = /^(\d{1,2}:\d{2})\s*[—–-]\s*(\d{1,2}:\d{2})$/;
const DAY_BLOCK_RE = /<div><h4>([^<]+)<\/h4><\/div>\s*<timetable-day>(.*?)<\/timetable-day>/gs;
const SELECTED_WEEK_RE = /class=['"][^'"]*\bselected_week\b[^'"]*['"][^>]*>\s*<b>(\d{4}-\d{2}-\d{2})\s*-\s*\d{4}-\d{2}-\d{2}<\/b>/;
const WARSAW_DATE = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw', dateStyle: 'short' });

/** Adres z atrybutu href (tylko https do USOS; inne odrzucamy, bo strona robi z nich klikalne linki). */
function href(attrs) {
  const m = attrs.match(/href=(['"])(.*?)\1/);
  const url = m ? m[2].replace(/&amp;/g, '&') : '';
  return /^https:\/\/usos\.prz\.edu\.pl\//.test(url) ? url : null;
}

/** Minuty od północy z „7:45”. */
export const minutes = (hm) => {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
};

/** Numer tygodnia ISO 8601 dla daty UTC albo napisu YYYY-MM-DD. */
export function isoWeek(input) {
  const d = typeof input === 'string'
    ? new Date(`${input}T00:00:00Z`)
    : new Date(Date.UTC(input.getUTCFullYear(), input.getUTCMonth(), input.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  return Math.ceil(((d - new Date(Date.UTC(d.getUTCFullYear(), 0, 1))) / 86400000 + 1) / 7);
}

const fmtUtc = (d) => d.toISOString().slice(0, 10);

/**
 * Poniedziałki dla tygodnia A (nieparzysty ISO) i B (parzysty ISO) wokół `now` (czas polski).
 * W weekend przesuwa się na najbliższy poniedziałek (tak jak kalendarz na stronie planu).
 * @returns {{odd: string, even: string}}
 */
export function weekDates(now = new Date()) {
  const m0 = new Date(`${WARSAW_DATE.format(now)}T00:00:00Z`);
  const dow = m0.getUTCDay();
  const offset = dow === 6 ? 2 : dow === 0 ? 1 : 1 - dow;
  m0.setUTCDate(m0.getUTCDate() + offset);
  const m1 = new Date(m0);
  m1.setUTCDate(m1.getUTCDate() + 7);
  const p0 = isoWeek(m0) % 2 === 1 ? 'odd' : 'even';
  if ((isoWeek(m1) % 2 === 1 ? 'odd' : 'even') === p0) m1.setUTCDate(m1.getUTCDate() + 7);
  return p0 === 'odd' ? { odd: fmtUtc(m0), even: fmtUtc(m1) } : { odd: fmtUtc(m1), even: fmtUtc(m0) };
}

/**
 * Zajęcia z jednej strony planu USOS (obsługuje widok tygodniowy `plan_division=week` i semestralny).
 * @param {'odd'|'even'|null} week parzystość tygodnia dla widoku tygodniowego (domyślnie wyliczana z daty na stronie)
 * @returns {{subject: string, type: string, nr: number|null, day: string, weeks: 'all'|'odd'|'even'|'irregular',
 *   from: number, to: number, people: string[], people_urls: (string|null)[], room: string, room_url: string|null,
 *   event: string}[]}
 */
export function parseUsos(html, page = 'USOS', week = null) {
  const out = [];
  const pageWeek = week || (() => {
    const m = html.match(SELECTED_WEEK_RE);
    return m ? (isoWeek(m[1]) % 2 === 1 ? 'odd' : 'even') : null;
  })();
  const blocks = html.includes('<timetable-day>')
    ? [...html.matchAll(DAY_BLOCK_RE)].map((dm) => ({ dayHeading: txt(dm[1]), body: dm[2] }))
    : [{ dayHeading: null, body: html }];

  for (const { dayHeading, body: dayBody } of blocks) {
    for (const m of dayBody.matchAll(/<timetable-entry\b([^>]*)>(.*?)<\/timetable-entry>/gs)) {
      const subject = txt(m[1].match(/\bname="([^"]*)"/)?.[1] || '');
      const body = m[2];
      const event = txt(body.match(/slot="dialog-event">(.*?)<\/span>/s)?.[1] || '');
      let day, weeks, from, to, eventText = event;
      const e = event.match(EVENT_RE);
      if (subject && e) {
        day = DAYS[e[2] || e[5]];
        if (!day) throw new ParseError(`${page}: nieznany dzień w „${event}”`);
        weeks = e[4] ? 'irregular' : WEEKS[e[3]] || 'all';
        from = minutes(e[6]);
        to = minutes(e[7]);
      } else {
        const w = event.match(WEEK_EVENT_RE);
        if (!subject || !w || !dayHeading) throw new ParseError(`${page}: nie rozumiem zajęć „${subject}” / „${event}”`);
        day = DAYS[dayHeading.toLowerCase()];
        if (!day) throw new ParseError(`${page}: nieznany dzień „${dayHeading}”`);
        weeks = pageWeek || 'all';
        from = minutes(w[1]);
        to = minutes(w[2]);
        eventText = `${day}, ${w[1]} - ${w[2]}`;
      }
      const info = txt(body.match(/slot="info">(.*?)<\/div>/s)?.[1] || '');
      const im = info.match(/^(\S+?),\s*gr\.\s*(\d+)/);
      const links = [...(body.match(/slot="dialog-person">(.*?)<\/div>/s)?.[1] || '').matchAll(/<a\b([^>]*)>(.*?)<\/a>/gs)]
        .map((x) => ({ name: txt(x[2]), url: href(x[1]) }))
        .filter((p) => p.name);
      const place = body.match(/slot="dialog-place">\s*<a\b([^>]*)>(.*?)<\/a>/s);
      const room = place ? txt(place[2]).replace(/^Sala\s+/, '').replace(/,$/, '') : '';
      out.push({
        subject,
        type: im ? im[1] : info.split(',')[0],
        nr: im ? Number(im[2]) : null,
        day,
        weeks,
        from,
        to,
        people: links.map((p) => p.name),
        people_urls: links.map((p) => p.url), // strony osób w USOS (publiczne), źródło planu prowadzącego
        room,
        room_url: place ? href(place[1]) : null, // strona sali w USOS (publiczna, z planem sali)
        event: eventText,
      });
    }
  }
  const total = [...html.matchAll(/<timetable-entry\b/g)].length;
  if (out.length !== total) throw new ParseError(`${page}: sparsowano ${out.length} z ${total} zajęć`);
  return out;
}

/** Łączy zajęcia z tygodnia nieparzystego (A) i parzystego (B); identyczne dostają weeks: 'all'. */
export function mergeUsosWeeks(odd, even) {
  const key = (e) => [e.day, e.from, e.to, e.subject, e.type, e.nr, e.room, e.people.join('|')].join('\0');
  const map = new Map();
  for (const e of odd) map.set(key(e), { ...e, weeks: 'odd' });
  for (const e of even) {
    const k = key(e);
    if (map.has(k)) map.get(k).weeks = 'all';
    else map.set(k, { ...e, weeks: 'even' });
  }
  return [...map.values()];
}
