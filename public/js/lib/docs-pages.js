// Podział dokumentacji na strony /docs i grupy panelu bocznego. Bez DOM: testowane w Node (tests/docs.test.js).
import { toTree } from './markdown.js';

// Grupy w lewym panelu: slugi rozdziałów API.md (id nagłówka bez numeru, np. „## 5. Endpointy” → endpointy)
// oraz id stron dodatkowych. Numery rozdziałów mogą się zmieniać; rozdział bez grupy trafia do „Inne”.
// Podział według rodzaju treści (Diátaxis): nauka, zadania do wykonania, zrozumienie, opis techniczny.
export const GROUPS = [
  ['Pierwsze kroki', ['wprowadzenie', 'samouczek', 'porownanie', 'uruchomienie']],
  ['Poradniki', ['wlasny-serwer', 'przykłady']],
  ['Wyjaśnienia', ['jak-to-dziala', 'źródła-danych-i-odświeżanie', 'algorytmy', 'ograniczenia-i-znane-problemy']],
  [
    'Opis techniczny',
    [
      'struktura-projektu',
      'endpointy',
      'model-danych-parsowanie-html',
      'raporty-lokalne-i-linki',
      'strony-www',
      'http-cache-i-bezpieczeństwo',
    ],
  ],
  ['Pomoc', ['faq']],
  ['Dla AI', ['drogi-ai']],
];

// Sam tekst węzła drzewa (rekurencyjnie).
export const nodeText = (node) => (typeof node === 'string' ? node : node.children.map(nodeText).join(''));
// Wszystkie atrybuty id w poddrzewie (kotwice nagłówków).
const collectIds = (nodes, out = []) => {
  for (const node of nodes)
    if (typeof node !== 'string') {
      if (node.attrs.id) out.push(node.attrs.id);
      collectIds(node.children, out);
    }
  return out;
};

/** API.md → strony: wstęp (wszystko przed „## 1.”) i po jednej na rozdział; potem strony dodatkowe i AI.md.
 *  `extra`: [{id, markdown}] z /api/docs (pliki z EXTRA_DOCS w src/server/content.js). */
export function pages(apiMd, aiMd, extra = []) {
  const tree = toTree(apiMd),
    out = [{ id: 'wprowadzenie', title: 'Wprowadzenie', nodes: [], shift: 0 }];
  for (const node of tree) {
    if (node.tag === 'hr') continue;
    if (node.tag === 'h2' && /^\d/.test(node.attrs.id)) {
      const title = nodeText(node),
        match = /^(\d+)\.\s*(.*)$/.exec(title);
      out.push({
        id: node.attrs.id,
        num: match ? match[1] : '',
        title: match ? match[2] : title,
        nodes: [node],
        shift: 1,
      });
    } else out[out.length - 1].nodes.push(node);
  }
  for (const { id, markdown } of extra) {
    const tree = toTree(markdown);
    out.push({ id, title: nodeText(tree[0]), nodes: tree, shift: 0 });
  }
  const aiTree = toTree(aiMd);
  out.push({ id: 'drogi-ai', title: nodeText(aiTree[0]), nodes: aiTree, shift: 0 });
  // kotwice strony (do routingu) i tekst do wyszukiwania
  for (const page of out) {
    page.anchors = new Set(collectIds(page.nodes));
    page.text = page.nodes.map(nodeText).join(' ').toLowerCase();
  }
  return out;
}

// Klucz strony w GROUPS: slug rozdziału (id bez numeru) albo id strony dodatkowej.
export const pageKey = (page) => (page.num ? page.id.replace(/^\d+-/, '') : page.id);
