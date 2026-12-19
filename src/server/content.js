// Treść content/*.md dla strony /docs (jedno źródło: pliki w repozytorium).
import { readFileSync } from 'node:fs';

const cache = {};
const read = (f) => (cache[f] ??= readFileSync(new URL('../../content/' + f, import.meta.url), 'utf8'));
export const apiDocs = () => read('API.md');
export const aiDocs = () => read('AI.md');

// Strony dodatkowe /docs: id strony (kotwica i klucz w GROUPS z public/js/lib/docs-pages.js) -> plik w content/.
export const EXTRA_DOCS = {
  samouczek: 'SAMOUCZEK.md',
  porownanie: 'POROWNANIE.md',
  'jak-to-dziala': 'ARCHITEKTURA.md',
  'wlasny-serwer': 'WLASNY-SERWER.md',
  faq: 'FAQ.md',
};
export const extraDocs = () => Object.entries(EXTRA_DOCS).map(([id, f]) => ({ id, markdown: read(f) }));
/** Treść odpowiedzi /api/docs. */
export const docsBody = () => ({ markdown: apiDocs(), ai: aiDocs(), extra: extraDocs() });
