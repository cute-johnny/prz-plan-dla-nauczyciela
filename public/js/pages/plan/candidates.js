// Kandydaci skanu: ranking i podgląd na żywo.
import { state } from './state.js';
import { eventKey } from './format.js';
import { rankCandidates } from './logic.js';

/** Aktywny kandydat podglądany na żywo na planie (najazd na chip lub wybrany). */
export const activeCandidate = () =>
  state.hovered || (state.selected && state.selected.status === 'ok' ? state.selected : null);

/** Czy zajęcia to przenoszone zajęcia (state.moving) lub inne ich wystąpienie objęte skanem. */
export const isMovingOccurrence = (event) => {
  if (!state.moving) return false;
  if (eventKey(state.moving) === eventKey(event)) return true;
  if (state.scan && state.scan.occurrences && state.scan.occurrences.length > 1)
    return state.scan.occurrences.some(
      (occurrence) =>
        occurrence.day === event.day && occurrence.slot === event.slot && occurrence.subject === event.subject,
    );
  return false;
};

/** Widoczne „duchy” na siatce (domyślnie tylko lepsze i bez zmian, chyba że brak takich lub włączono opcję). */
export function visibleGhosts() {
  if (!state.moving || !state.scan || !state.scan.candidates.length) return [];
  const ranked = rankCandidates(state.scan);
  if (state.showWorse || (!ranked.imp.length && !ranked.same.length)) return state.scan.candidates;
  return [...ranked.imp, ...ranked.same];
}
