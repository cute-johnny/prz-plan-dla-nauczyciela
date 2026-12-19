// Strona /docs: dokumentacja z content/API.md, content/AI.md i stron dodatkowych z content/ (przez /api/docs), składana przez DOM bez innerHTML.
// Układ jak w dokumentacji Vue: strony w lewym panelu (z wyszukiwaniem), spis „Na tej stronie” po prawej,
// poprzednia i następna strona na dole. Strona = rozdział „## N.” z API.md; adres to kotwica (#5-endpointy),
// więc stare linki do rozdziałów i podrozdziałów dalej działają.
import { $, el, J } from './lib/dom.js';
import { showSemester } from './lib/config.js';
import { GROUPS, pageKey, pages } from './lib/docs-pages.js';

showSemester();

/** Węzeł drzewa → element DOM; `shift` obniża poziom nagłówków (## rozdziału staje się h1 strony). */
function build(node, shift = 0) {
  if (typeof node === 'string') return document.createTextNode(node);
  const headingMatch = /^h([1-6])$/.exec(node.tag);
  const element = document.createElement(headingMatch ? 'h' + Math.max(1, headingMatch[1] - shift) : node.tag);
  for (const [name, value] of Object.entries(node.attrs)) element.setAttribute(name, value);
  for (const child of node.children) element.append(build(child, shift));
  if (node.tag === 'pre') {
    // blok kodu dostaje przycisk „Kopiuj”
    const copyButton = el('button', 'btn sm copy', 'Kopiuj'),
      wrapper = el('div', 'code');
    copyButton.type = 'button';
    copyButton.onclick = () =>
      navigator.clipboard.writeText(element.textContent).then(() => {
        copyButton.textContent = 'Skopiowane';
        setTimeout(() => {
          copyButton.textContent = 'Kopiuj';
        }, 1500);
      });
    wrapper.append(element, copyButton);
    return wrapper;
  }
  return element;
}

(async () => {
  const article = $('#doc'),
    side = $('#dside'),
    toc = $('#dtoc'),
    pager = $('#dpager'),
    searchInput = $('#dq'),
    dnav = $('#dnav');
  let allPages;
  try {
    const docs = await J('/api/docs');
    allPages = pages(docs.markdown, docs.ai, docs.extra);
  } catch (error) {
    article.replaceChildren(el('p', 'empty', 'Nie udało się wczytać dokumentacji: ' + error.message));
    return;
  }
  // kolejność stron = kolejność w panelu
  const order = [],
    links = new Map();
  const sidebarGroups = GROUPS.map(([name, keys]) => [
    name,
    keys.map((groupKey) => allPages.find((page) => pageKey(page) === groupKey)).filter(Boolean),
  ]);
  const rest = allPages.filter((page) => !sidebarGroups.some(([, groupPages]) => groupPages.includes(page)));
  if (rest.length) sidebarGroups.push(['Inne', rest]);
  for (const [name, groupPages] of sidebarGroups) {
    const section = el('section'),
      list = el('ul');
    section.append(el('h3', null, name), list);
    for (const page of groupPages) {
      const item = el('li'),
        link = el('a');
      link.href = '#' + page.id;
      if (page.num) link.append(el('span', 'n', page.num));
      link.append(page.title);
      item.append(link);
      list.append(item);
      links.set(page, item);
      order.push(page);
    }
    side.append(section);
  }
  const noResults = el('p', 'empty', 'Brak wyników.');
  noResults.hidden = true;
  side.append(noResults);

  // wyszukiwanie: pokazuje tylko strony, które zawierają wszystkie słowa
  searchInput.oninput = () => {
    const words = searchInput.value.toLowerCase().split(/\s+/).filter(Boolean);
    let anyVisible = false;
    for (const [page, item] of links) {
      item.hidden = !words.every((word) => page.text.includes(word) || page.title.toLowerCase().includes(word));
      anyVisible ||= !item.hidden;
    }
    for (const section of side.querySelectorAll('section'))
      section.hidden = ![...section.querySelectorAll('li')].some((item) => !item.hidden);
    noResults.hidden = anyVisible;
  };

  let currentPage = null,
    headings = [];
  // Renderuje stronę: treść, zaznaczenie w panelu, spis „Na tej stronie” i linki poprzednia/następna.
  function show(page) {
    currentPage = page;
    article.replaceChildren(...page.nodes.map((node) => build(node, page.shift)));
    document.title = page.title + ' – Dokumentacja – plan PRZ';
    for (const [other, item] of links) {
      const link = item.firstChild;
      if (other === page) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    // na tej stronie: nagłówki h2 (po przesunięciu poziomów)
    headings = [...article.querySelectorAll('h2[id]')];
    toc.replaceChildren();
    if (headings.length) {
      toc.append(el('p', null, 'Na tej stronie'));
      for (const heading of headings) {
        const link = el('a', null, heading.textContent);
        link.href = '#' + heading.id;
        toc.append(link);
      }
    }
    // poprzednia i następna
    const index = order.indexOf(page);
    pager.replaceChildren();
    for (const [neighbour, cls, label] of [
      [order[index - 1], 'prev', 'Poprzednia strona'],
      [order[index + 1], 'next', 'Następna strona'],
    ]) {
      if (!neighbour) continue;
      const link = el('a', cls);
      link.href = '#' + neighbour.id;
      link.append(el('small', null, label), el('b', null, neighbour.title));
      pager.append(link);
    }
    spy();
  }

  // Kotwica z adresu → strona (id strony albo kotwica podrozdziału na niej), potem przewinięcie do celu.
  function route() {
    const id = decodeURIComponent(location.hash.slice(1));
    const page =
      allPages.find((entry) => entry.id === id) || allPages.find((entry) => entry.anchors.has(id)) || allPages[0];
    if (page !== currentPage) show(page);
    const target = id && id !== page.id ? document.getElementById(id) : null;
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
    if (matchMedia('(max-width:760px)').matches) dnav.open = false;
  }

  // podświetlenie bieżącego podrozdziału w spisie „Na tej stronie”
  function spy() {
    let current = headings[0];
    for (const heading of headings) if (heading.getBoundingClientRect().top < 120) current = heading;
    for (const link of toc.querySelectorAll('a'))
      link.classList.toggle('on', current != null && link.getAttribute('href') === '#' + current.id);
  }
  // spy() najwyżej raz na klatkę animacji
  let frameId = 0;
  addEventListener(
    'scroll',
    () => {
      if (!frameId)
        frameId = requestAnimationFrame(() => {
          frameId = 0;
          spy();
        });
    },
    { passive: true },
  );

  if (matchMedia('(max-width:760px)').matches) dnav.open = false;
  addEventListener('hashchange', route);
  route();
})();
