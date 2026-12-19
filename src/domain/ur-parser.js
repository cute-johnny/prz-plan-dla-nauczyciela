// Plany pielęgniarstwa UR (arkusze XLSX) → tygodnie z zajęciami. Czyste funkcje, bez I/O.
//
// Arkusze mają kilka układów (I stopień, II stopień stacjonarny i niestacjonarny), ale wspólny szkielet:
// - nagłówek dnia („PONIEDZIAŁEK 5.10.2026”, scalony nad kolumnami grup) zaczyna pasmo kolumn dnia;
// - pod nim wiersz grup z cyframi rzymskimi (I, II, …); scalona etykieta obejmuje kilka kolumn;
// - po lewej od pasma kolumna godzin: „7:15 - 7:30” w każdym wierszu, „7:00 - 8:00” scalone na 4 wiersze
//   albo sama godzina początku „07:15:00”;
// - zajęcia to komórki pasma; scalenie w pionie to czas trwania, w poziomie to grupy.
// Wiersz z nagłówkami dni zaczyna tydzień (zjazd), który trwa do następnego takiego wiersza.

const DAY_NAMES = ['PONIEDZIAŁEK', 'WTOREK', 'ŚRODA', 'CZWARTEK', 'PIĄTEK', 'SOBOTA', 'NIEDZIELA'];
const DAY_LABEL = ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota', 'Niedziela'];
const DAY_RE = new RegExp(`^\\s*(${DAY_NAMES.join('|')})`, 'i');
// etykieta grupy: cyfra rzymska, czasem z dopiskiem rodzaju zajęć („I\nPP”)
const ROMAN_RE = /^\s*(X{0,3})(IX|IV|V?I{0,3})(?:\s+[A-ZŁ]{1,4})?\s*$/;
const TIME_RE = /^\s*(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(?:[-–]\s*(\d{1,2})[:.](\d{2}))?/;
const DATE_RE = /(\d{1,2})\.(\d{1,2})\.(\d{4})/;
// Komórki krótsze niż 30 min to nie zajęcia, tylko legenda arkusza wpisana w kolumny dnia
// („OPIEKUN ROKU”, „GRUPY:”, adresy budynków) albo dopiski w jednym wierszu (np. adres e-mail).
const MIN_EVENT = 30;
const MAX_HEADER_GAP = 8; // ile wierszy pod nagłówkiem dnia szukać wiersza grup

const pad = (n) => String(n).padStart(2, '0');
const hhmm = (min) => `${Math.floor(min / 60)}:${pad(min % 60)}`;
const isRoman = (s) => ROMAN_RE.test(s) && /^\s*[IVX]/.test(s);

/** Cyfra rzymska dla 1..39. */
export function roman(n) {
  const tens = ['', 'X', 'XX', 'XXX'][Math.floor(n / 10)];
  return tens + ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'][n % 10];
}

/** Data „d.m.yyyy” z tekstu jako „yyyy-mm-dd” albo null. */
export function textDate(s) {
  const m = DATE_RE.exec(s || '');
  return m ? `${m[3]}-${pad(m[2])}-${pad(m[1])}` : null;
}

/** Data przesunięta o `days` dni („yyyy-mm-dd”). */
function shiftDate(iso, days) {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Pomocnik arkusza: tekst komórki i scalenie, w którym leży. */
function sheetView(sheet) {
  const mergeAt = new Map(); // „r,c” lewego górnego rogu → scalenie
  const inside = new Map(); // „r,c” dowolnej komórki scalenia → scalenie (tylko małe scalenia: nagłówki, godziny)
  for (const m of sheet.merges) {
    mergeAt.set(`${m.r1},${m.c1}`, m);
    if ((m.r2 - m.r1 + 1) * (m.c2 - m.c1 + 1) <= 400)
      for (let r = m.r1; r <= m.r2; r++) for (let c = m.c1; c <= m.c2; c++) inside.set(`${r},${c}`, m);
  }
  const text = (r, c) => sheet.cells.get(r)?.get(c) ?? '';
  const span = (r, c) => mergeAt.get(`${r},${c}`) ?? { r1: r, c1: c, r2: r, c2: c };
  /** Tekst komórki albo scalenia, które ją obejmuje. */
  const valueAt = (r, c) => {
    const m = inside.get(`${r},${c}`);
    return m ? text(m.r1, m.c1) : text(r, c);
  };
  const rows = [...sheet.cells.keys()].sort((a, b) => a - b);
  return { text, span, valueAt, rows };
}

/** Nagłówki dni: [{row, c1, c2, day, text}] posortowane po wierszu i kolumnie. */
function dayHeaders(view, sheet) {
  const out = [];
  for (const r of view.rows) {
    for (const [c, t] of sheet.cells.get(r)) {
      const m = DAY_RE.exec(t);
      if (!m || c < 2) continue;
      const s = view.span(r, c);
      out.push({ row: r, rowEnd: s.r2, c1: c, c2: s.c2, day: DAY_NAMES.indexOf(m[1].toUpperCase()), text: t });
    }
  }
  // limit: pasmo kończy się najpóźniej przed następnym nagłówkiem w tym samym wierszu;
  // nagłówek bez scalenia sięga do tego limitu
  for (const h of out) {
    const next = out.find((o) => o.row === h.row && o.c1 > h.c1);
    h.limit = next ? next.c1 - 1 : Infinity;
    if (h.c2 === h.c1 && next) h.c2 = h.limit;
  }
  return out;
}

/** Wiersz grup pod nagłówkiem: etykiety I, II, … z zakresami kolumn. */
function groupRow(view, h) {
  for (let r = h.rowEnd + 1; r <= h.rowEnd + MAX_HEADER_GAP; r++) {
    const labels = [];
    for (let c = h.c1; c <= h.c2; c++) {
      const t = view.text(r, c);
      if (!t) continue;
      if (!isRoman(t)) { labels.length = 0; break; }
      const s = view.span(r, c);
      labels.push({ c1: c, c2: Math.min(s.c2, h.c2) });
      c = s.c2;
    }
    if (labels.length >= 2) {
      // etykiety grup za scaleniem nagłówka (nagłówek nad I–VII, grupa VIII obok) poszerzają pasmo dnia
      for (let c = h.c2 + 1; c <= h.limit && isRoman(view.text(r, c)); c = view.span(r, c).c2 + 1) {
        h.c2 = view.span(r, c).c2;
        labels.push({ c1: c, c2: h.c2 });
      }
      // kolumny bez etykiety (np. scalenie nie objęło ostatniej kolumny) dołączamy do grupy po lewej
      labels.forEach((l, i) => { l.c2 = i + 1 < labels.length ? labels[i + 1].c1 - 1 : h.c2; });
      return { row: r, groups: labels };
    }
  }
  return null;
}

/** Godziny wierszy z kolumny `col` w wierszach [from, to]: Map wiersz → {start, end} w minutach. */
function rowTimes(view, col, from, to) {
  const times = new Map();
  for (let r = from; r <= to; r++) {
    const range = cellTime(view.text(r, col));
    if (!range) continue;
    const s = view.span(r, col);
    const { start, end } = range;
    const n = s.r2 - s.r1 + 1;
    const step = end != null && end > start ? (end - start) / n : 15;
    for (let i = 0; i < n; i++) times.set(r + i, { start: Math.round(start + i * step), end: Math.round(start + (i + 1) * step) });
    r = s.r2;
  }
  // Same godziny początku („07:15:00”): koniec wiersza to początek następnego.
  const keys = [...times.keys()].sort((a, b) => a - b);
  keys.forEach((r, i) => {
    const next = times.get(keys[i + 1]);
    const cur = times.get(r);
    if (next && keys[i + 1] === r + 1 && next.start > cur.start && cur.end - cur.start === 15 && next.start - cur.start !== 15) cur.end = next.start;
  });
  return times;
}

/** Godzina z komórki: „7:15 - 7:30”, „07:15:00” albo ułamek doby Excela („0.302083…”). */
function cellTime(t) {
  if (/^\s*(0?\.\d+|0)\s*$/.test(t)) return { start: Math.round(Number(t) * 1440), end: null };
  const m = TIME_RE.exec(t);
  if (!m) return null;
  return { start: Number(m[1]) * 60 + Number(m[2]), end: m[3] != null ? Number(m[3]) * 60 + Number(m[4]) : null };
}

/** Kolumna godzin dla pasma: najbliższa po lewej z co najmniej 3 godzinami w wierszach tygodnia. */
function timeColumn(view, c1, from, to) {
  for (let c = c1 - 1; c >= 1; c--) {
    let hits = 0;
    for (let r = from; r <= to && hits < 3; r++) if (cellTime(view.text(r, c))) hits++;
    if (hits >= 3) return c;
  }
  return null;
}

/**
 * Numer zjazdu („ZJAZD NR 2”) w kilku wierszach nad nagłówkiem dni albo obok niego; null, gdy to nie zjazd.
 * Zjazd to weekend zajęć studiów niestacjonarnych (piątek–niedziela). Zjazdy nie są co tydzień (np. przerwa
 * świąteczna), więc liczy się numer z arkusza, a nie kolejny tydzień kalendarza.
 */
function zjazdNumber(view, row, firstCol) {
  for (let r = row + 2; r >= row - 4; r--) {
    for (let c = 1; c <= firstCol; c++) {
      const m = /ZJAZD\s*(?:NR\.?\s*)?(\d+)?/i.exec(view.text(r, c));
      if (m) return m[1] ? Number(m[1]) : 0;
    }
  }
  return null;
}

/** Rodzaj zajęć z tekstu komórki: W wykład, C ćwiczenia/seminarium, L laboratorium/CSM, O inne. */
export function eventKind(text) {
  const t = text.toLowerCase();
  if (/wykł|\(\s*w\s*\)/.test(t)) return 'W';
  if (/lab|csm|cms|symulac/.test(t)) return 'L';
  if (/ćw|sem|konw|kon\.|zp\b|pp\b|praktyk|zaj\.?\s*prakt/.test(t)) return 'C';
  return 'O';
}

const subjectKey = (text) => text.split('\n')[0].toLowerCase().replace(/[^\p{L}\d]/gu, '');
const overlaps = (a, b) => a.start < b.end && b.start < a.end;

/**
 * Zajęcia jednego dnia z komórek i pól tekstowych → bez duplikatów i bez wspólnych grup w tym samym czasie.
 * - Ten sam przedmiot w nakładających się godzinach (komórka pod polem tekstowym, godzina różna o kwadrans)
 *   to jedne zajęcia: suma grup, czas i opis z wersji o dłuższym tekście.
 * - Różne zajęcia w tym samym czasie nie mają wspólnej grupy: grupę dostają te o większej sile przypisania
 *   (pole tekstowe przed komórką pod nim, potem większa zakryta część kolumny).
 * - Po scaleniu grupa z komórki pod polem tekstowym tego samego przedmiotu odpada, jeśli pole jej nie zakrywa
 *   (komórka ma stary podział).
 */
function resolveDay(events) {
  const merged = [];
  for (const e of events) {
    const same = merged.find((m) => m.subject === e.subject && overlaps(m, e));
    if (!same) { merged.push(e); continue; }
    const top = Math.max(...same.cover.values(), ...e.cover.values()) > 1;
    const cover = new Map();
    for (const [g, part] of [...same.cover, ...e.cover]) cover.set(g, Math.max(part, cover.get(g) ?? 0));
    if (top) for (const [g, part] of cover) if (part <= 1) cover.delete(g);
    same.cover = cover;
    if (e.text.length > same.text.length) Object.assign(same, { text: e.text, start: e.start, end: e.end });
  }
  for (const a of merged) {
    for (const b of merged) {
      if (a === b || !overlaps(a, b)) continue;
      for (const g of [...a.cover.keys()]) {
        if (!b.cover.has(g)) continue;
        if (a.cover.get(g) < b.cover.get(g)) a.cover.delete(g);
        else if (b.cover.get(g) < a.cover.get(g)) b.cover.delete(g);
      }
    }
  }
  return merged;
}

/**
 * Plan z arkuszy XLSX (wynik readXlsx).
 * @returns {{groups: string[], weeks: {label: string, days: {day: number, name: string, date: string|null, note: string}[],
 *   events: {day: number, from: string, to: string, groups: number[], text: string, kind: string}[]}[], warnings: string[]}}
 */
export function parseUrPlan(sheets) {
  const warnings = [];
  let groupCount = 0;
  const weeks = [];
  for (const sheet of sheets) {
    const view = sheetView(sheet);
    const headers = dayHeaders(view, sheet);
    const headerRows = [...new Set(headers.map((h) => h.row))].sort((a, b) => a - b);
    const lastRow = view.rows.at(-1) ?? 0;
    for (const [wi, row] of headerRows.entries()) {
      const blockEnd = (headerRows[wi + 1] ?? lastRow + 1) - 1;
      const bands = headers.filter((h) => h.row === row);
      // Tydzień: numer z kolejności, bo w arkuszach bywa „TYDZIEN 1” skopiowany do każdego tygodnia.
      // Zjazd: numer z arkusza (zjazdy mają własną numerację).
      const zjazd = zjazdNumber(view, row, bands[0].c1 - 1);
      const label = zjazd != null ? `Zjazd ${zjazd || weeks.length + 1}` : `Tydzień ${weeks.length + 1}`;
      const week = { label, kind: zjazd != null ? 'zjazd' : 'week', days: [], events: [] };
      for (const h of bands) {
        const gr = groupRow(view, h);
        if (!gr) { warnings.push(`${sheet.name}: brak wiersza grup pod „${h.text.trim()}” (wiersz ${h.row})`); continue; }
        groupCount = Math.max(groupCount, gr.groups.length);
        // data: w nagłówku albo w wierszach między nagłówkiem a wierszem grup
        let note = '';
        let date = textDate(h.text);
        for (let r = h.rowEnd + 1; r < gr.row && !date; r++) {
          const t = view.valueAt(r, h.c1);
          date = textDate(t);
          if (date && /odrab/i.test(t)) note = t.replace(/^[*\s]+/, '').replace(/\s+/g, ' ').trim();
        }
        const col = timeColumn(view, h.c1, gr.row + 1, blockEnd);
        if (col == null) { warnings.push(`${sheet.name}: brak kolumny godzin dla „${h.text.trim()}” (wiersz ${h.row})`); continue; }
        const times = rowTimes(view, col, gr.row + 1, blockEnd);
        week.days.push({ day: h.day, name: DAY_LABEL[h.day], date, note });
        // zajęcia: komórki pasma i pola tekstowe narysowane na siatce (część zajęć w arkuszach II stopnia)
        const items = [];
        for (const r of view.rows) {
          if (r <= gr.row || r > blockEnd) continue;
          for (const [c, t] of sheet.cells.get(r)) if (c >= h.c1 && c <= h.c2) items.push({ ...view.span(r, c), text: t });
        }
        for (const shape of sheet.shapes ?? []) {
          if (shape.r1 > gr.row && shape.r1 <= blockEnd && shape.c1 >= h.c1 && shape.c1 <= h.c2) items.push(shape);
        }
        const dayEvents = [];
        for (const s of items) {
          const t1 = times.get(s.r1);
          const t2 = times.get(Math.min(s.r2, blockEnd)) ?? [...times].filter(([k]) => k <= s.r2).at(-1)?.[1];
          if (!t1 || !t2 || t2.end - t1.start < MIN_EVENT) continue;
          const text = s.text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
          if (!text || /^[-–—.]+$/.test(text)) continue;
          // Siła przypisania grupy: część jej kolumn zakryta przez zajęcia (pole tekstowe zakrywa skrajne kolumny
          // częściowo), a pole tekstowe +1, bo leży na wierzchu: pod nim bywają stare komórki z innym podziałem.
          const share = (c) => (c === s.c1 ? s.cf1 ?? 1 : c === s.c2 ? s.cf2 ?? 1 : 1);
          const cover = new Map();
          gr.groups.forEach((g, i) => {
            let sum = 0;
            for (let c = Math.max(g.c1, s.c1); c <= Math.min(g.c2, s.c2, h.c2); c++) sum += share(c);
            if (sum > 0) cover.set(i, sum / (g.c2 - g.c1 + 1) + (s.cf1 != null ? 1 : 0));
          });
          dayEvents.push({ start: t1.start, end: t2.end, cover, text, subject: subjectKey(text) });
        }
        week.events.push(...resolveDay(dayEvents).map((e) => ({
          day: h.day, from: hhmm(e.start), to: hhmm(e.end), groups: [...e.cover.keys()].sort((a, b) => a - b),
          text: e.text, kind: eventKind(e.text),
        })).filter((e) => e.groups.length));
      }
      if (!week.days.length) continue;
      // brakujące daty z dni o znanej dacie w tym samym tygodniu
      const known = week.days.find((d) => d.date && !d.note);
      if (known) for (const d of week.days) if (!d.date) d.date = shiftDate(known.date, d.day - known.day);
      week.days.sort((a, b) => a.day - b.day);
      week.events.sort((a, b) => a.day - b.day || toMin(a.from) - toMin(b.from));
      weeks.push(week);
    }
  }
  return { groups: Array.from({ length: groupCount }, (_, i) => roman(i + 1)), weeks, warnings };
}

const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
