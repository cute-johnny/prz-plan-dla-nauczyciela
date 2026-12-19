// Okienka jako ciągłe przerwy w slotach.
import { state } from './state.js';
import { activeCandidate } from './candidates.js';
import { slotRuns } from './logic.js';

/** Okienka dnia jako ciągłe przerwy w slotach state.slots: [{i: pierwszy slot, n: liczba slotów}]. */
export const gapRuns = (slots) => slotRuns(slots, state.slots);

/** Najdłuższe okienko w całym tygodniu ({i, n, day}) albo null. */
export const longestGap = (detail) => {
  let best = null;
  for (const dayDetail of detail)
    for (const run of gapRuns(dayDetail.empty_slots))
      if (!best || run.n > best.n) best = { ...run, day: dayDetail.day };
  return best;
};

/** Okienka dnia: w trybie podglądu na żywo pochodzą bezpośrednio z gaps_detail wybranego kandydata. */
export function gapsOf(name) {
  const candidate = activeCandidate();
  if (state.moving && state.scan && candidate && state.groupKind === 'L') {
    const dayGaps = candidate.gaps_detail.find((dayDetail) => dayDetail.day === name);
    return dayGaps ? gapRuns(dayGaps.empty_slots) : [];
  }
  const dayGaps = state.gaps.detail.find((dayDetail) => dayDetail.day === name);
  return dayGaps ? gapRuns(dayGaps.empty_slots) : [];
}

/** Okienka dnia w obecnym planie (bez podglądu kandydata). */
export function originalGapsOf(name) {
  const dayGaps = state.gaps.detail.find((dayDetail) => dayDetail.day === name);
  return dayGaps ? gapRuns(dayGaps.empty_slots) : [];
}
