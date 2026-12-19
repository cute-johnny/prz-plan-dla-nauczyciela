// Parser tabel HTML generowanych przez FET. Czyste funkcje, bez I/O.
// Regexy są przeniesione 1:1 ze starego app/prz_api.py (parse_html).

export class ParseError extends Error {}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', mdash: '—', ndash: '–' };

function unescapeHtml(s) {
  return s.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, e) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }
    return ENT[e] ?? m;
  });
}

/** Tekst bez znaczników i encji, przycięty. */
export const txt = (s) => unescapeHtml(s.replace(/<[^>]+>/g, '')).trim();

/** Treść pierwszego `<div class="{cls}...">...</div>` w komórce albo ''. */
function divText(cell, cls) {
  const m = cell.match(new RegExp(`class="${cls}[^"]*">(.*?)</div>`, 's'));
  return m ? txt(m[1]) : '';
}

function spanText(cell, cls) {
  const m = cell.match(new RegExp(`<span class="${cls}">(.*?)</span>`));
  return m ? txt(m[1]) : '';
}

const COL_RE = /^(\S+) ([AB])$/;

/** Kolumny muszą mieć postać „Dzień A”, „Dzień B” na przemian (scan łączy kolumny 2i i 2i+1). */
function checkCols(cols, name) {
  if (cols.length !== 10) throw new ParseError(`${name}: ${cols.length} kolumn zamiast 10`);
  cols.forEach((c, i) => {
    const m = c.match(COL_RE);
    if (!m || m[2] !== 'AB'[i % 2] || (i % 2 && m[1] !== cols[i - 1].match(COL_RE)[1])) {
      throw new ParseError(`${name}: nieoczekiwana kolumna „${c}”`);
    }
  });
}

/**
 * Tabele ze strony FET.
 * @returns {Map<string, {slots: string[], cols: string[], grid: (null|'x'|object)[][], url: string}>}
 */
export function parseHtml(text, page, baseUrl) {
  const out = new Map();
  for (const m of text.matchAll(/<table id="(table_\d+)".*?<\/table>/gs)) {
    const t = m[0];
    const nm = t.match(/<span class="name">(.*?)<\/span>/);
    if (!nm || !t.includes('<tbody>')) throw new ParseError(`${m[1]}: brak nazwy albo <tbody>`);
    const name = txt(nm[1]);
    const head = t.split('<tbody>')[0];
    const cols = [...head.matchAll(/<th class="xAxis">(.*?)<\/th>/gs)].map((x) => txt(x[1]));
    checkCols(cols, name);
    const rows = [...t.split('<tbody>')[1].matchAll(/<tr>(.*?)<\/tr>/gs)].map((x) => x[1]);
    const slots = rows.map((r) => {
      const y = r.match(/<th class="yAxis">(.*?)<\/th>/);
      if (!y) throw new ParseError(`${name}: wiersz bez godziny`);
      return txt(y[1]);
    });
    const grid = rows.map(() => new Array(10).fill(null));
    rows.forEach((r, ri) => {
      const body = r.slice(r.indexOf('</th>') + 5);
      const toks = [...body.matchAll(/<td[^>]*?(?:\/>|>.*?<\/td>)|<!-- span -->/gs)].map((x) => x[0]);
      if (toks.length !== 10) throw new ParseError(`${name}, ${slots[ri]}: ${toks.length} komórek zamiast 10`);
      toks.forEach((tk, ci) => {
        if (tk.startsWith('<!--')) return;
        let v;
        if (tk.includes('notAvailable')) v = 'x';
        else if (tk.includes('class="empty"')) return;
        else {
          const rs = tk.match(/rowspan="(\d+)"/);
          v = {
            subject: spanText(tk, 'subject'),
            tag: spanText(tk, 'activitytag'),
            students: divText(tk, 'studentsset'),
            teacher: divText(tk, 'teacher'),
            room: divText(tk, 'room'),
            len: rs ? parseInt(rs[1], 10) : 1,
            start: ri,
          };
        }
        const span = v === 'x' ? 1 : v.len;
        for (let k = 0; k < span && ri + k < grid.length; k++) grid[ri + k][ci] = v;
      });
    });
    out.set(name, { slots, cols, grid, url: `${baseUrl}${page}#${m[1]}` });
  }
  if (!out.size) throw new ParseError(`${page}: brak tabel`);
  const first = out.values().next().value;
  for (const [name, tb] of out) {
    if (tb.cols.join('|') !== first.cols.join('|') || tb.slots.join('|') !== first.slots.join('|')) {
      throw new ParseError(`${page}: tabela ${name} ma inne kolumny albo godziny niż pozostałe`);
    }
  }
  return out;
}
