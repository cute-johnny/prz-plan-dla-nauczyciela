// Źródła danych PRZ: pasek aktualności i linki do tabel.
import { $, el } from '../../lib/dom.js';
import { state } from './state.js';
import { roomLabel, shortGroup } from './format.js';

// --- źródła danych PRZ (bezpośrednia weryfikacja) ---
/** Link do oficjalnej tabeli PRZ otwierany w nowej karcie; null dla adresu innego niż https. */
export function sourceLink(url, text, title) {
  if (!url || !/^https:\/\//.test(url)) return null;
  const link = el('a', 'src-link', text);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  if (title) link.title = title;
  return link;
}

// Czas pobrania danych: sama godzina dla dzisiejszej daty, w innym razie także dzień i miesiąc.
function formatCheckTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (isNaN(date)) return '';
  const pad = (n) => String(n).padStart(2, '0'),
    today = new Date();
  const sameDay =
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate();
  return sameDay
    ? pad(date.getHours()) + ':' + pad(date.getMinutes())
    : date.getDate() + '.' + (date.getMonth() + 1) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

/** Czytelna etykieta źródła (grupa, prowadzący, sala). */
export function sourceLabel(source) {
  if (source.kind === 'group') return 'Grupa ' + source.name.replace(/ Automatic Subgroup$/, '');
  if (source.kind === 'teacher') return source.name.replace(/\s*\([^)]*\)$/, '');
  if (source.kind === 'room') return 'Sala ' + roomLabel(source.name);
  if (source.kind === 'pbednarz')
    return 'pbednarz: ' + source.name.replace(/\s*\([^)]*\)$/, '') + ' (kopia, może być nieaktualna)';
  return source.name;
}

/** Rysuje pasek aktualności danych (#srcbar): status źródła, czas pobrania i linki do tabel PRZ. */
export function renderTrustBar() {
  const bar = $('#srcbar');
  if (!bar) return;
  const sources = ((state.gaps && state.gaps.sources) || []).filter((source) => source && source.url);
  if (!state.dataStatus && !sources.length) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  bar.replaceChildren();
  const usos = /^usos/.test(state.dataStatus?.source || '');
  const live = state.dataStatus?.source === 'prz' || usos;
  bar.classList.toggle('stale', Boolean(state.dataStatus && !live));
  bar.append(el('span', 'trust-dot'));
  const checkTime = formatCheckTime(state.dataStatus?.fetched_at);
  const statusEl = el(
    'span',
    null,
    state.dataStatus
      ? live
        ? (usos ? 'Dane z USOS' : 'Dane z PRZ') + (checkTime ? ' · ' + checkTime : '')
        : 'Kopia PRZ' + (checkTime ? ' (' + checkTime + ')' : '')
      : 'Dane z PRZ',
  );
  if (usos) {
    // Zajęcia z USOS, a „-x-” i rezerwacje z kopii pbednarz (znak X na mapie konfliktów).
    const copy = formatCheckTime(state.dataStatus.pbednarz?.fetched_at);
    statusEl.title =
      'Zajęcia: USOS (plan budowany raz dziennie o 17:00)' +
      (copy ? ' · niedostępność prowadzących i rezerwacje (X): kopia pbednarz z ' + copy + ', może być nieaktualna' : '');
  } else if (state.dataStatus?.files) {
    const modifiedDates = [
      ...new Set(
        Object.values(state.dataStatus.files)
          .map((file) => file.last_modified)
          .filter(Boolean),
      ),
    ];
    if (modifiedDates.length)
      statusEl.title =
        'Ostatnia zmiana pliku na serwerze PRZ: ' +
        modifiedDates[0] +
        (live ? ' · połączenie na żywo z prz.edu.pl' : ' · tryb kopii zapasowej');
  }
  bar.append(statusEl);
  if (sources.length === 1) {
    const link = sourceLink(
      sources[0].url,
      'Oryginał na PRZ',
      'Otwórz oficjalną tabelę grupy ' + sources[0].name + ' na stronie PRZ',
    );
    if (link) bar.append(document.createTextNode('·'), link);
  } else if (sources.length > 1) {
    bar.append(document.createTextNode('· PRZ:'));
    for (const source of sources) {
      const link = sourceLink(
        source.url,
        shortGroup(source.name),
        'Otwórz oficjalną tabelę ' + source.name + ' na stronie PRZ',
      );
      if (link) bar.append(link);
    }
  }
}

/** Rysuje linki „Sprawdź na PRZ” (#msources) dla skanu: sale kandydata, podgrupa skanu i do 3 grup. */
export function renderScanSources(candidate) {
  const box = $('#msources');
  if (!box) return;
  if (!state.moving || !state.scan || !state.scan.sources || !state.scan.sources.length) {
    box.hidden = true;
    return;
  }
  // sale do pokazania: dwie pierwsze wolne sale kandydata, a bez kandydata sala przenoszonych zajęć
  const wantRooms = new Set(
    candidate && candidate.status === 'ok' && candidate.free_rooms?.length
      ? candidate.free_rooms.slice(0, 2)
      : state.moving.room
        ? [state.moving.room]
        : [],
  );
  const picked = [],
    seen = new Set();
  for (const source of state.scan.sources) {
    if (!source || !source.url || seen.has(source.url)) continue;
    if (source.kind === 'room' && !wantRooms.has(source.name)) continue;
    if (
      source.kind === 'group' &&
      source.name !== state.scanGroup &&
      picked.filter((pickedSource) => pickedSource.kind === 'group').length >= 3
    )
      continue;
    seen.add(source.url);
    picked.push(source);
  }
  if (!picked.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.replaceChildren(el('span', null, 'Sprawdź na PRZ:'));
  for (const source of picked) {
    const link = sourceLink(
      source.url,
      sourceLabel(source),
      'Otwórz oficjalny plan (' + source.name + ') na stronie PRZ',
    );
    if (link) box.append(link);
  }
}
