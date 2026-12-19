// Czyste funkcje tekstowe wspólne dla przeglądarki, serwera (src/) i narzędzi (tools/).
// Zasada katalogu shared/: zero DOM, zero localStorage, zero node:*. Plik musi działać w obu środowiskach.

/** Lista osób lub grup z pola `teacher` / `students` (przecinki w nawiasach nie dzielą). */
export const splitPeople = (s) => (s ? s.split(/,(?![^()]*\))/).map((x) => x.trim()).filter(Boolean) : []);

/** Nazwa przedmiotu bez dopisku „(…) - kod” z FET. */
export const shortSubject = (s) => s.replace(/\s*\([^)]*\)\s*-\s*\S+$/, '') || s;

/** Początek i koniec slotu '7:00-7:45'. */
export const slotStart = (slot) => slot.split('-')[0];
export const slotEnd = (slot) => slot.split('-')[1];

/** Rodzaj zajęć z pola `tag`: W wykład, C ćwiczenia, L laboratorium, O inne. */
export const tagKind = (t) => (/^Wyk/i.test(t) ? 'W' : /^Ćw/i.test(t) ? 'C' : /^Lab/i.test(t) ? 'L' : 'O');

/** Grupa wykładowa całego rocznika, np. 1FSI-W1, 2FKU-W1. */
export const isLectureGroup = (g) => /-W\d*$/.test(g);

/** Czas lokalny w formacie 'YYYY-MM-DD HH:MM:SS' (jak w starych raportach). */
export const now = () => {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
