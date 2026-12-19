// Czyste funkcje zakładki „Pielęgniarstwo UR” (bez DOM): wybór tygodnia, zajęcia grupy, zakres godzin.

/** „8:15” → 495. */
export const toMinutes = (time) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

/** Dzisiejsza data lokalna jako „yyyy-mm-dd”. */
export function todayIso(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** „2026-12-07” → „7.12”. */
export const shortDate = (iso) => (iso ? Number(iso.slice(8, 10)) + '.' + Number(iso.slice(5, 7)) : '');

/** Pierwsza i ostatnia data dni tygodnia (zjazdu); dni bez daty pomijane. */
function weekSpan(week) {
  const dates = week.days.map((day) => day.date).filter(Boolean).sort();
  return dates.length ? [dates[0], dates.at(-1)] : null;
}

/**
 * Indeks tygodnia do pokazania dla daty `today`: tydzień, który ją obejmuje, a poza nimi najbliższy następny
 * (w weekend albo między zjazdami: kolejny). Po końcu semestru ostatni.
 */
export function pickWeek(weeks, today) {
  let next = -1;
  weeks.forEach((week, index) => {
    const span = weekSpan(week);
    if (!span) return;
    if (span[1] >= today && (next < 0 || span[0] < weekSpan(weeks[next])[0])) next = index;
  });
  return next >= 0 ? next : Math.max(0, weeks.length - 1);
}

/** Czy tydzień (zjazd) obejmuje datę `today`. */
export const isCurrentWeek = (week, today) => {
  const span = weekSpan(week);
  return Boolean(span && span[0] <= today && today <= span[1]);
};

/** Zajęcia grupy (indeks w plan.groups) w tygodniu. */
export const eventsFor = (week, group) => week.events.filter((event) => event.groups.includes(group));

/** Zakres osi godzin dla grupy w całym planie, zaokrąglony do pełnych godzin: [od, do] w minutach. */
export function timeRange(plan, group) {
  let from = Infinity,
    to = -Infinity;
  for (const week of plan.weeks)
    for (const event of eventsFor(week, group)) {
      from = Math.min(from, toMinutes(event.from));
      to = Math.max(to, toMinutes(event.to));
    }
  if (from === Infinity) return [8 * 60, 16 * 60];
  return [Math.floor(from / 60) * 60, Math.ceil(to / 60) * 60];
}

/** Tytuł kafelka (pierwsza linia komórki) i reszta opisu. */
export function splitText(text) {
  const [title, ...rest] = text.split('\n');
  return { title, rest };
}

/** Rozkłada nakładające się zajęcia na pasy: dopisuje `lane` i `n` (liczba pasów w grupie nakładających się). */
export function layoutLanes(items) {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const placed = [];
  let cluster = [],
    clusterEnd = -Infinity;
  const flush = () => {
    const lanes = Math.max(0, ...cluster.map((item) => item.lane + 1));
    for (const item of cluster) placed.push({ ...item, n: lanes });
    cluster = [];
  };
  for (const item of sorted) {
    if (item.start >= clusterEnd && cluster.length) flush();
    const used = new Set(cluster.filter((other) => other.end > item.start).map((other) => other.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    cluster.push({ ...item, lane });
    clusterEnd = Math.max(cluster.length === 1 ? -Infinity : clusterEnd, item.end);
  }
  if (cluster.length) flush();
  return placed;
}
