// Okno szczegółów zajęć.
import { $, J as fetchJson, el } from '../../lib/dom.js';
import { isLectureGroup, splitPeople } from '../../shared/text.js';
import { state } from './state.js';
import { eventKey } from './format.js';
import { animateDetailClose, animateDetailOpen, scrollMobileToScanTop, smoothScrollToY } from './motion.js';
import { onIgnoredChanged } from './move-panel.js';
import { sourceLabel, sourceLink } from './sources.js';

/** Panel okna szczegółów zajęć (#det). */
export const detailPanel = $('#det');

/** Zamyka okno szczegółów, unieważnia trwające żądanie i oddaje fokus elementowi, który je otworzył. */
export function hideDetail() {
  state.detailRequestId++;
  animateDetailClose(detailPanel);
  if (state.detailOpener && state.detailOpener.isConnected) state.detailOpener.focus();
  state.detailOpener = null;
}

/** Przewija płynnie do panelu skanu (#scan) na górze strony (zawsze na smartfonie lub gdy panel jest poza widokiem). */
export function ensureScanVisible() {
  const box = $('#scan');
  if (!box || box.hidden) return;
  if (window.innerWidth <= 640) {
    scrollMobileToScanTop(600);
    return;
  }
  const rect = box.getBoundingClientRect();
  if (rect.top < 0 || rect.top > window.innerHeight * 0.6) {
    smoothScrollToY(Math.max(0, window.scrollY + rect.top - 16), 520);
  }
}

/** Rozpoczyna przenoszenie zajęć: ustawia state.moving, czyści wybór kandydata i odwołanie, odświeża widok. */
export function startMove(event) {
  state.moving = event;
  state.selected = null;
  state.hovered = null;
  state.roomsOpen = false;
  state.gapFix = null;
  state.ignored.delete(eventKey(event));
  animateDetailClose(detailPanel);
  state.showConflictMap = false;
  onIgnoredChanged();
  ensureScanVisible();
  $('#sh').focus({ preventScroll: true });
}

/** Otwiera okno szczegółów zajęć z akcjami (przenieś / odwołaj) i dociąga linki do źródeł PRZ. */
export function showDetail(event, opener) {
  const requestId = ++state.detailRequestId;
  state.detailOpener = opener || null;
  const content = $('#dc'),
    list = el('dl'),
    heading = el('h3', null, event.subject);
  heading.id = 'dt';
  for (const [label, value] of [
    ['Termin', event.day + ', ' + event.from_ + '–' + event.to],
    ['Typ', event.tag],
    ['Prowadzący', event.teacher],
    ['Sala', event.room],
    ['Studenci', event.students],
    ...(event.groups ? [['Podgrupy', event.groups.join(', ')]] : []),
  ])
    list.append(el('dt', null, label), el('dd', null, value || '—'));
  content.replaceChildren(heading, list);
  if (splitPeople(event.students).length > 1 || splitPeople(event.students).some(isLectureGroup))
    content.append(el('p', 'note', 'Zajęcia mogą być wspólne z innymi grupami.'));
  const sourcesBox = el('div', 'det-src');
  sourcesBox.hidden = true;
  content.append(sourcesBox);
  const actions = el('div', 'act'),
    moveButton = el('button', 'btn pri', 'Przenieś na planie'),
    ignoreButton = el(
      'button',
      'btn',
      state.ignored.has(eventKey(event)) ? 'Cofnij odwołanie' : 'Oznacz jako odwołane',
    );
  moveButton.type = ignoreButton.type = 'button';
  moveButton.onclick = () => startMove(event);
  ignoreButton.onclick = () => {
    // przełącz odwołanie; odwołanych zajęć nie da się dalej przenosić
    state.ignored.has(eventKey(event))
      ? state.ignored.delete(eventKey(event))
      : state.ignored.set(eventKey(event), event);
    if (state.moving && eventKey(state.moving) === eventKey(event)) state.moving = null;
    animateDetailClose(detailPanel);
    onIgnoredChanged();
  };
  actions.append(moveButton, ignoreButton);
  content.append(actions);
  const wasHidden = detailPanel.hidden;
  animateDetailOpen(detailPanel, opener, wasHidden);
  moveButton.focus({ preventScroll: true });

  // Dociągnij bezpośrednie linki do oficjalnych tabel PRZ dla grupy, prowadzącego i sali
  const params = new URLSearchParams();
  params.append('group', event.groups ? event.groups[0] : state.group);
  for (const teacher of splitPeople(event.teacher)) params.append('teacher', teacher);
  if (event.room) params.append('room', event.room);
  fetchJson('/api/sources?' + params)
    .then((sources) => {
      // odpowiedź nieaktualna, jeśli w międzyczasie otwarto inne szczegóły lub zamknięto okno
      if (requestId !== state.detailRequestId || !Array.isArray(sources)) return;
      const valid = sources.filter((source) => source && source.url);
      if (!valid.length) return;
      sourcesBox.replaceChildren(el('span', null, 'Sprawdź na PRZ:'));
      for (const source of valid) {
        const link = sourceLink(
          source.url,
          sourceLabel(source),
          'Otwórz oficjalny plan (' + source.name + ') na stronie PRZ',
        );
        if (link) sourcesBox.append(link);
      }
      sourcesBox.hidden = false;
    })
    .catch(() => {});
}
