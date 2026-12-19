// Mały renderer Markdown dla content/API.md, bez zależności. Zwraca drzewo węzłów:
// tekst albo {tag, attrs, children}. Obsługuje tylko to, czego używa dokumentacja:
// nagłówki, akapity, listy (zagnieżdżone, numerowane), tabele, bloki kodu, cytaty, linie,
// a w tekście `kod`, **pogrubienie** i [linki](...). Bez HTML z treści.

const node = (tag, attrs = {}, children = []) => ({ tag, attrs, children });

/** Identyfikator nagłówka jak na GitHubie (kotwice z spisu treści). */
export const slug = (s) => s.trim().toLowerCase().replace(/[`*]/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');

/** Bezpieczny cel linku: kotwica na stronie albo https. Inne (np. ../README.md) zostają tekstem. */
const safeHref = (h) => h.startsWith('#') || /^https:\/\//.test(h);

export function inline(s) {
  const out = [];
  const re = /`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let i = 0, m;
  while ((m = re.exec(s))) {
    if (m.index > i) out.push(s.slice(i, m.index));
    if (m[1] != null) out.push(node('code', {}, [m[1]]));
    else if (m[2] != null) out.push(node('strong', {}, inline(m[2])));
    else if (safeHref(m[4])) out.push(node('a', m[4].startsWith('#') ? { href: m[4] } : { href: m[4], target: '_blank', rel: 'noopener' }, inline(m[3])));
    else out.push(...inline(m[3]));
    i = re.lastIndex;
  }
  if (i < s.length) out.push(s.slice(i));
  return out;
}

// Ramki („callouts”): etykieta na początku cytatu -> klasa CSS.
const CALLOUTS = [['Wskazówka', 'tip'], ['Uwaga', 'note'], ['Ważne', 'danger']];
// W ramce etykieta stoi w osobnej linii, więc tekst zaczyna się wielką literą („Uwaga: oficjalnym…” → „Oficjalnym…”).
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const LIST = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
const indentOf = (l) => l.length - l.trimStart().length;
const cells = (row) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
const special = (t) => /^(#{1,6}\s|```|\||>|---+$)/.test(t) || LIST.test(t);

export function toTree(md) {
  const L = md.replace(/\r/g, '').split('\n');
  const root = [];
  let lists = []; // stos otwartych list: {indent, el, li}
  const target = () => (lists.length ? lists[lists.length - 1].li.children : root);
  let i = 0;
  while (i < L.length) {
    const line = L[i], t = line.trim(), ind = indentOf(line);
    if (!t) { i++; continue; }
    const m = line.match(LIST);
    if (m) {
      while (lists.length && lists[lists.length - 1].indent > ind) lists.pop();
      let top = lists[lists.length - 1];
      if (!top || top.indent < ind) {
        const ordered = /\d/.test(m[2]);
        const lst = node(ordered ? 'ol' : 'ul', ordered ? { start: m[2].slice(0, -1) } : {});
        target().push(lst);
        top = { indent: ind, el: lst, li: null };
        lists.push(top);
      }
      top.li = node('li', {}, inline(m[3]));
      top.el.children.push(top.li);
      i++;
      continue;
    }
    if (ind > 0 && lists.length) {
      // treść wcięta pod punktem listy: należy do punktu o mniejszym wcięciu
      while (lists.length > 1 && lists[lists.length - 1].indent >= ind) lists.pop();
    } else lists = [];
    const into = target();
    if (t.startsWith('```')) {
      const code = [];
      for (i++; i < L.length && !L[i].trim().startsWith('```'); i++) code.push(L[i].slice(Math.min(ind, indentOf(L[i]))));
      i++;
      into.push(node('pre', {}, [node('code', {}, [code.join('\n')])]));
      continue;
    }
    const h = t.match(/^(#{1,6})\s+(.*)$/);
    if (h) { into.push(node('h' + h[1].length, { id: slug(h[2]) }, inline(h[2]))); i++; continue; }
    if (/^---+$/.test(t)) { into.push(node('hr')); i++; continue; }
    if (t.startsWith('>')) {
      const q = [];
      for (; i < L.length && L[i].trim().startsWith('>'); i++) q.push(L[i].trim().replace(/^>\s?/, ''));
      // ramka z rodzajem: „> Wskazówka: …”, „> Uwaga: …”, „> Ważne: …” (etykieta pogrubiona, klasa do stylu)
      const text = q.join(' '), kind = CALLOUTS.find(([label]) => text.startsWith(label + ':'));
      into.push(kind
        ? node('blockquote', { class: 'callout ' + kind[1] }, [node('p', {}, [node('strong', {}, [kind[0]]), ...inline(capitalize(text.slice(kind[0].length + 1).trimStart()))])])
        : node('blockquote', {}, [node('p', {}, inline(text))]));
      continue;
    }
    if (t.startsWith('|') && i + 1 < L.length && /^\|?\s*:?-{3,}/.test(L[i + 1].trim())) {
      const head = node('tr', {}, cells(t).map((c) => node('th', {}, inline(c))));
      const body = [];
      for (i += 2; i < L.length && L[i].trim().startsWith('|'); i++) body.push(node('tr', {}, cells(L[i]).map((c) => node('td', {}, inline(c)))));
      into.push(node('table', {}, [node('thead', {}, [head]), node('tbody', {}, body)]));
      continue;
    }
    const para = [t];
    for (i++; i < L.length && L[i].trim() && !special(L[i].trim()) && indentOf(L[i]) === ind; i++) para.push(L[i].trim());
    into.push(node('p', {}, inline(para.join(' '))));
  }
  return root;
}
