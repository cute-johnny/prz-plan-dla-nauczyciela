// Czytnik XLSX bez zależności: zip (node:zlib) i proste XML arkusza. Czyta tylko tekst komórek i scalenia,
// bez formuł, stylów i dat Excela (plany UR mają daty i godziny jako tekst).

import { inflateRawSync } from 'node:zlib';

/** Pliki archiwum zip: nazwa → Buffer. */
export function unzip(buf) {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('xlsx: to nie jest plik zip');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('xlsx: uszkodzony katalog zip');
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    files.set(name, method === 0 ? raw : inflateRawSync(raw));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENT[e] ?? m))
    // Znaki zapisane przez Excel jako _xHHHH_ (np. _x000B_ = nowa linia w komórce, _x005F_ = „_”).
    .replace(/_x([0-9a-f]{4})_/gi, (m, h) => (h.toUpperCase() === '000B' ? '\n' : String.fromCharCode(parseInt(h, 16))));
/** Tekst wszystkich <t> w kawałku XML (zwykły i sformatowany tekst). */
const texts = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join('');
const attr = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

/** „AB12” → [wiersz 12, kolumna 28] (od 1). */
export function cellRef(ref) {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  let col = 0;
  for (const ch of m[1]) col = col * 26 + ch.charCodeAt(0) - 64;
  return [Number(m[2]), col];
}

/**
 * Arkusze skoroszytu.
 * @returns {{name: string, cells: Map<number, Map<number, string>>, merges: {r1, c1, r2, c2}[]}[]}
 *   cells: wiersz → kolumna → tekst (niepuste, bez komórek w środku scaleń)
 */
export function readXlsx(buf) {
  const files = unzip(buf);
  const str = (name) => files.get(name)?.toString('utf8') ?? '';
  const shared = [...str('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
  const rels = new Map(
    [...str('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s[^>]*>/g)].map((m) => [attr(m[0], 'Id'), attr(m[0], 'Target')]),
  );
  return [...str('xl/workbook.xml').matchAll(/<sheet\s[^>]*>/g)].map((m) => {
    const target = rels.get(attr(m[0], 'r:id')) ?? '';
    const sheetPath = target.startsWith('/') ? target.slice(1) : 'xl/' + target;
    const xml = str(sheetPath);
    const cells = new Map();
    for (const c of xml.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const body = c[2] ?? '';
      const type = attr(' ' + c[1], 't');
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      const text = type === 's' ? shared[Number(v)] : type === 'inlineStr' ? texts(body) : v != null ? decode(v) : '';
      if (!text || !text.trim()) continue;
      const [r, col] = cellRef(attr(' ' + c[1], 'r'));
      if (!cells.has(r)) cells.set(r, new Map());
      cells.get(r).set(col, text);
    }
    const merges = [...xml.matchAll(/<mergeCell\s+ref="([A-Z]+\d+):([A-Z]+\d+)"/g)].map((mc) => {
      const [r1, c1] = cellRef(mc[1]);
      const [r2, c2] = cellRef(mc[2]);
      return { r1, c1, r2, c2 };
    });
    return { name: decode(attr(m[0], 'name') ?? ''), cells, merges, shapes: sheetShapes(str, sheetPath, xml) };
  });
}

/**
 * Rozmiary kolumn i wierszy arkusza w EMU (1 px = 9525 EMU, 1 pt = 12700 EMU), potrzebne do położenia kształtów.
 * Szerokość kolumny w znakach przeliczana jak w Excelu dla czcionki Calibri 11 (cyfra 7 px).
 */
function sheetGeometry(xml) {
  const format = /<sheetFormatPr\s[^>]*>/.exec(xml)?.[0] ?? '';
  const defaultWidth = Number(attr(format, 'defaultColWidth') ?? (Number(attr(format, 'baseColWidth') ?? 8) + 0.43));
  const defaultHeight = Number(attr(format, 'defaultRowHeight') ?? 15);
  const widthEmu = (w) => Math.trunc(((256 * w + Math.trunc(128 / 7)) / 256) * 7) * 9525;
  const cols = new Map();
  for (const m of xml.matchAll(/<col\s[^>]*>/g)) {
    const w = attr(m[0], 'hidden') === '1' ? 0 : widthEmu(Number(attr(m[0], 'width') ?? defaultWidth));
    for (let c = Number(attr(m[0], 'min')); c <= Number(attr(m[0], 'max')); c++) cols.set(c, w);
  }
  const rows = new Map();
  for (const m of xml.matchAll(/<row\s[^>]*>/g)) {
    const ht = attr(m[0], 'ht');
    if (attr(m[0], 'hidden') === '1') rows.set(Number(attr(m[0], 'r')), 0);
    else if (ht != null) rows.set(Number(attr(m[0], 'r')), Number(ht) * 12700);
  }
  const colSize = (c) => cols.get(c) ?? widthEmu(defaultWidth);
  const rowSize = (r) => rows.get(r) ?? defaultHeight * 12700;
  return { colSize, rowSize };
}

/**
 * Komórki (od 1) zakryte odcinkiem [from, to] na osi: komórka należy do kształtu, gdy ten zakrywa co najmniej
 * połowę jej rozmiaru. Kotwice w planach UR zaczynają się i kończą w środku komórek, więc sama kotwica myli się
 * o jedną kolumnę. Bez takiej komórki: komórka ze środkiem kształtu.
 */
function covered(from, to, size) {
  let pos = 0;
  for (let i = 1; i <= from.cell; i++) pos += size(i);
  const x1 = pos + from.off;
  pos = 0;
  for (let i = 1; i <= to.cell; i++) pos += size(i);
  const x2 = pos + to.off;
  const out = [];
  const share = new Map(); // komórka → zakryta część (0..1)
  let start = 0;
  for (let i = 1; start < x2; i++) {
    const end = start + size(i);
    const part = end > start ? Math.max(0, Math.min(end, x2) - Math.max(start, x1)) / (end - start) : 0;
    if (part > 0) share.set(i, part);
    if (part >= 0.5) out.push(i);
    if (!out.length && start <= (x1 + x2) / 2 && (x1 + x2) / 2 < end && end >= x2) out.push(i);
    start = end;
  }
  const [a, b] = out.length ? [out[0], out.at(-1)] : [from.cell + 1, from.cell + 1];
  return [a, b, share.get(a) ?? 1, share.get(b) ?? 1];
}

/**
 * Pola tekstowe narysowane na arkuszu (xl/drawings/, kotwica twoCellAnchor) z zakresem komórek, który zakrywają.
 * Plany UR mają w nich część zajęć i etykiety grup („1 / A”).
 * @returns {{r1, c1, r2, c2, cf1, cf2, text: string}[]} komórki od 1, tekst z akapitami rozdzielonymi „\n”;
 *   cf1, cf2: jaką część pierwszej i ostatniej kolumny kształt zakrywa (0.5..1)
 */
function sheetShapes(str, sheetPath, sheetXml) {
  const dir = sheetPath.slice(0, sheetPath.lastIndexOf('/') + 1);
  const rels = str(`${dir}_rels/${sheetPath.slice(dir.length)}.rels`);
  const target = [...rels.matchAll(/<Relationship\s[^>]*>/g)].map((m) => m[0]).find((r) => /\/drawing"/.test(r));
  if (!target) return [];
  const path = new URL(attr(target, 'Target'), `file:///${dir}`).pathname.slice(1);
  const { colSize, rowSize } = sheetGeometry(sheetXml);
  const pos = (xml, tag) => {
    const part = new RegExp(`<xdr:${tag}>([\\s\\S]*?)</xdr:${tag}>`).exec(xml)?.[1] ?? '';
    const num = (name) => Number(new RegExp(`<xdr:${name}>(-?\\d+)</xdr:${name}>`).exec(part)?.[1] ?? 0);
    return { col: { cell: num('col'), off: num('colOff') }, row: { cell: num('row'), off: num('rowOff') } };
  };
  const shapes = [];
  for (const m of str(path).matchAll(/<xdr:twoCellAnchor[\s\S]*?<\/xdr:twoCellAnchor>/g)) {
    const body = /<xdr:txBody>([\s\S]*?)<\/xdr:txBody>/.exec(m[0])?.[1];
    if (!body) continue;
    const text = [...body.matchAll(/<a:p>([\s\S]*?)<\/a:p>|<a:p\s[^>]*>([\s\S]*?)<\/a:p>/g)]
      .map((p) => [...(p[1] ?? p[2]).matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((t) => decode(t[1])).join(''))
      .join('\n');
    if (!text.trim()) continue;
    const from = pos(m[0], 'from');
    const to = pos(m[0], 'to');
    const [c1, c2, cf1, cf2] = covered(from.col, to.col, colSize);
    const [r1, r2] = covered(from.row, to.row, rowSize);
    shapes.push({ r1, c1, r2, c2, cf1, cf2, text });
  }
  return shapes;
}
