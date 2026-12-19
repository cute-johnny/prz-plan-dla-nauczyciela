// Strona raportu: raporty z localStorage tej przeglądarki albo raport z linku #r= (od agenta AI).
// Treść raportu jest niezaufana: tylko textContent, linki źródeł tylko z białej listy SAFE_LINKS.
import { $, el } from './lib/dom.js';
import { loadConfig, showSemester } from './lib/config.js';
import * as reports from './lib/report-storage.js';
import { validate, decodeLink } from './shared/report-codec.js';

// werdykt raportu → [etykieta, klasa pigułki]
const VERDICTS = { ok: ['Da się', 'ok'], no: ['Nie da się', 'no'], partial: ['Częściowo', 'part'] };
// Linki źródeł tylko na serwer PRZ z /api/config (src_base); bez konfiguracji żaden link nie jest klikalny.
const config = await loadConfig();
showSemester();
const sourceOrigin = (() => {
  try {
    const baseUrl = new URL(config.src_base);
    return baseUrl.protocol === 'https:' ? baseUrl.origin + '/' : null;
  } catch {
    return null;
  }
})();
const SAFE_LINKS = { test: (url) => !!sourceOrigin && typeof url === 'string' && url.startsWith(sourceOrigin) };
const KIND_LABELS = { group: 'Grupa', teacher: 'Prowadzący', room: 'Sala' };
const shortId = (id) => String(id).slice(0, 8);

// Karta z opcjonalnym nagłówkiem h2.
function card(title) {
  const cardEl = el('div', 'card');
  if (title) cardEl.append(el('h2', null, title));
  return cardEl;
}
// Przycisk z obsługą kliknięcia (domyślna klasa 'btn').
function button(text, cls, onClick) {
  const buttonEl = el('button', cls || 'btn', text);
  buttonEl.onclick = onClick;
  return buttonEl;
}

// Rysuje raport w #rep; `bar` to pasek akcji dla raportu z linku (wtedy bez przycisku „Usuń”).
function render(report, bar) {
  const root = $('#rep');
  root.replaceChildren();
  if (bar) root.append(bar);
  const verdict = VERDICTS[report.verdict] || ['Brak oceny', ''];
  const headCard = card();
  const top = el('div', 'rtop');
  top.append(
    el('h2', null, report.title || 'Raport #' + shortId(report.id)),
    el('span', 'pill ' + verdict[1], verdict[0]),
  );
  if (!bar)
    top.append(
      button('Usuń', 'btn sm', () => {
        if (confirm('Usunąć raport z tej przeglądarki?')) {
          reports.remove(report.id);
          history.replaceState(null, '', '/raport');
          renderList();
          show(null);
        }
      }),
    );
  headCard.append(
    top,
    el(
      'div',
      'meta',
      ['#' + shortId(report.id), report.created, report.group && 'grupa ' + report.group].filter(Boolean).join(' · '),
    ),
  );
  if (report.question) headCard.append(el('p', 'q', 'Pytanie: ' + report.question));
  headCard.append(el('p', 'concl', report.conclusion));
  root.append(headCard);

  const row = el('div', 'pair');
  if (report.proposal && Object.keys(report.proposal).length) {
    const proposalCard = card('Proponowany termin');
    proposalCard.classList.add('prop');
    const list = el('dl');
    const labels = {
      subject: 'Przedmiot',
      from: 'Obecnie',
      day: 'Dzień',
      time: 'Godziny',
      room: 'Sala',
      teacher: 'Prowadzący',
    };
    for (const [key, value] of Object.entries(report.proposal)) {
      list.append(el('dt', null, labels[key] || key), el('dd', null, String(value)));
    }
    proposalCard.append(list);
    row.append(proposalCard);
  }
  if (report.gaps_before != null && report.gaps_after != null) {
    const gapsCard = card('Okienka grupy (sloty 45 min)');
    const gapsEl = el('div', 'gaps');
    const beforeEl = el('div', null, report.gaps_before ?? '?');
    beforeEl.append(el('span', null, 'przed'));
    // klasa 'worse', gdy po zmianie okienek jest więcej niż przed
    const afterEl = el(
      'div',
      (report.gaps_after ?? 0) <= (report.gaps_before ?? 0) ? 'after' : 'worse',
      report.gaps_after ?? '?',
    );
    afterEl.append(el('span', null, 'po zmianie'));
    gapsEl.append(beforeEl, el('div', 'arrow', '→'), afterEl);
    gapsCard.append(gapsEl);
    row.append(gapsCard);
  }
  if (row.children.length) root.append(row);

  if (report.checks?.length) {
    const checksCard = card('Co sprawdzono');
    const list = el('ul', 'checks');
    for (const check of report.checks) {
      // sprawdzenie może być samym tekstem albo obiektem {label, ok, detail}
      const item = typeof check === 'string' ? { label: check } : check;
      const listItem = el('li');
      const status =
        item.ok === true ? ['Spełnione', 'ok'] : item.ok === false ? ['Konflikt', 'no'] : ['Nie wiadomo', ''];
      const textEl = el('div', null, item.label || '');
      if (item.detail) textEl.append(el('small', null, item.detail));
      const pillWrap = el('span');
      pillWrap.append(el('span', 'pill ' + status[1], status[0]));
      listItem.append(pillWrap, textEl);
      list.append(listItem);
    }
    checksCard.append(list);
    root.append(checksCard);
  }

  if (report.not_checked?.length) {
    const notCheckedCard = card('Nie sprawdzono');
    const list = el('ul', 'plain');
    report.not_checked.forEach((entry) => list.append(el('li', null, String(entry))));
    notCheckedCard.append(list);
    root.append(notCheckedCard);
  }

  const sourcesCard = card('Źródła (strona PRZ)');
  sourcesCard.classList.add('src');
  if (report.sources?.length) {
    const list = el('ul', 'plain');
    for (const source of report.sources) {
      const listItem = el('li');
      listItem.append(el('span', 'kind', KIND_LABELS[source.kind] || source.kind), el('b', null, source.name + ' '));
      if (source.url && SAFE_LINKS.test(source.url)) {
        const link = el('a', null, source.url);
        link.href = source.url;
        link.target = '_blank';
        link.rel = 'noopener';
        listItem.append(link);
      } else listItem.append(el('span', 'meta', 'brak w danych'));
      list.append(listItem);
    }
    sourcesCard.append(list);
  } else sourcesCard.append(el('p', 'meta', 'Brak – raport nie zawiera wywołań API zwracających źródła.'));
  root.append(sourcesCard);

  const callsCard = card('Wywołania API (' + (report.calls?.length || 0) + ')');
  if (!report.calls?.length) callsCard.append(el('p', 'meta', 'Brak zapisanych wywołań.'));
  for (const call of report.calls || []) {
    const details = el('details', 'call');
    const summary = el('summary');
    let label = call.path + (call.query ? '?' + call.query.replace(/\+/g, ' ') : '');
    try {
      label = decodeURIComponent(label);
    } catch (error) {}
    summary.append(el('span', 't', call.time.slice(11)), el('code', null, label));
    // odpowiedź, która nie jest poprawnym JSON-em, została ucięta przy zapisie
    let body = call.response;
    try {
      body = JSON.stringify(JSON.parse(call.response), null, 1);
    } catch (error) {
      body += '\n… (ucięte)';
    }
    details.append(summary, el('pre', null, body));
    callsCard.append(details);
  }
  root.append(callsCard);
}

// Pusta karta z komunikatem zamiast raportu.
function empty(text) {
  $('#rep').replaceChildren(el('div', 'card empty', text));
}

// Lewy panel: eksport/import i lista raportów zapisanych w tej przeglądarce.
function renderList(activeId) {
  const nav = $('#list');
  nav.replaceChildren(el('h2', null, 'Zapisane'));
  const tools = el('div', 'tools'),
    fileInput = el('input');
  fileInput.type = 'file';
  fileInput.accept = '.json,application/json';
  fileInput.hidden = true;
  fileInput.onchange = async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    try {
      const result = await reports.importFile(file);
      message.textContent = result.saved
        ? 'Zaimportowano: ' +
          result.added +
          ', pominięto: ' +
          result.skipped +
          (result.dropped ? ', usunięto najstarsze ponad limit: ' + result.dropped : '')
        : 'Nie da się zapisać w tej przeglądarce.';
      renderList(activeId);
      show(activeId || null);
    } catch (error) {
      message.textContent = 'Błąd importu: ' + error.message;
    }
  };
  tools.append(
    button('Eksportuj', 'btn sm', () => reports.exportAll()),
    button('Importuj', 'btn sm', () => fileInput.click()),
    fileInput,
  );
  const message = el('p', 'meta');
  nav.append(tools, message);
  if (!reports.available())
    nav.append(el('p', 'meta', 'Ta przeglądarka nie pozwala zapisywać raportów (np. tryb prywatny).'));
  const savedReports = reports.list();
  if (!savedReports.length) nav.append(el('p', 'meta', 'Brak raportów w tej przeglądarce.'));
  for (const report of savedReports) {
    const link = el('a');
    link.href = '/raport?id=' + report.id;
    link.dataset.id = report.id;
    link.classList.toggle('on', report.id === activeId);
    link.append(
      el('span', null, report.title || 'Raport #' + shortId(report.id)),
      el('small', null, '#' + shortId(report.id) + ' · ' + report.created + (report.group ? ' · ' + report.group : '')),
    );
    link.onclick = (event) => {
      event.preventDefault();
      show(report.id);
    };
    nav.append(link);
  }
}

// Pokazuje raport o danym id (bez id: najnowszy) i zaznacza go na liście.
function show(id) {
  const report = id ? reports.get(id) : reports.list()[0];
  document
    .querySelectorAll('#list a')
    .forEach((link) => link.classList.toggle('on', !!report && link.dataset.id === report.id));
  if (!report)
    return empty(
      id
        ? 'Brak raportu w tej przeglądarce. Raporty są zapisywane tylko lokalnie.'
        : 'Brak raportów. Zapisz raport na stronie planu („Zapisz propozycję”) albo otwórz link z raportem od agenta AI.',
    );
  render(report);
  history.replaceState(null, '', '/raport?id=' + report.id);
}

// Raport z linku #r=: dekoduje, sprawdza i pokazuje z paskiem „Zapisz u mnie” / „Odrzuć”.
async function fromLink(fragment) {
  try {
    const { rep: report, error } = validate(await decodeLink(fragment));
    if (error) throw new Error(error);
    const bar = el('div', 'card linkbar'),
      info = el('span', null, 'Raport z linku. Nie jest jeszcze zapisany w tej przeglądarce.');
    bar.append(
      info,
      button('Zapisz u mnie', 'btn pri', () => {
        const result = reports.add(report);
        if (!result.saved) {
          info.textContent =
            'Nie da się zapisać w tej przeglądarce (np. tryb prywatny). Raport jest widoczny tylko teraz.';
          return;
        }
        renderList(report.id);
        show(report.id);
      }),
      button('Odrzuć', 'btn', () => {
        renderList();
        show(null);
      }),
    );
    render(report, bar);
  } catch (failure) {
    empty('Nie udało się odczytać raportu z linku: ' + failure.message);
  }
}

const params = new URLSearchParams(location.search);
if (location.hash.startsWith('#r=')) {
  const fragment = location.hash.slice(3);
  history.replaceState(null, '', '/raport');
  renderList();
  fromLink(fragment);
} else {
  renderList(params.get('id'));
  show(params.get('id'));
}
