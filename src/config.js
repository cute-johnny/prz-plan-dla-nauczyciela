// Ustawienia. Każde da się nadpisać zmienną środowiskową PRZ_*.
const env = process.env;
const num = (v, d) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

export const SRC_BASE = env.PRZ_SRC_BASE || 'https://pbednarz.strony.prz.edu.pl/rozklad/zima2026/';

// klucz snapshotu -> [plik w data/, strona na serwerze PRZ]
export const PAGES = {
  plan: ['plan.html', env.PRZ_PAGE_PLAN || 'zima2026_subgroups_days_horizontal.html'],
  teach: ['teachers_days_horizontal.html', env.PRZ_PAGE_TEACHERS || 'zima2026_teachers_days_horizontal.html'],
  rooms: ['rooms_days_horizontal.html', env.PRZ_PAGE_ROOMS || 'zima2026_rooms_days_horizontal.html'],
};

// Źródło zajęć: USOSweb (katalog2, publiczne plany grup przedmiotów). Patrz src/server/usos-index.js.
export const USOS_BASE = env.PRZ_USOS_BASE || 'https://usos.prz.edu.pl/kontroler.php';
export const USOS_CYCLE = env.PRZ_USOS_CYCLE || '2026/27-Z';
// rocznik w planie FET -> kod grupy przedmiotów w USOS (plik w data/usos/ ma nazwę rocznika)
export const USOS_GROUPS = {
  '1FSI': 'FS0-DI-01', '2FSI': 'FS0-DI-03', '3FSI': 'FS0-DI-05', '4FSI': 'FS0-DI-07', '1FSU': 'FS0-DU-02',
  '1FKL': 'FK/E-DL-01', '2FKL': 'FK/E-DL-03', '3FKL': 'FK/E-DL-05', '1FKU': 'FK/E-DU-01', '2FKU': 'FK/E-DU-03',
};
export const usosUrl = (code, week) =>
  `${USOS_BASE}?_action=katalog2/przedmioty/pokazPlanGrupyPrzedmiotow&grupa_kod=${encodeURIComponent(code)}&cdyd_kod=${encodeURIComponent(USOS_CYCLE)}&plan_division=week${week ? `&plan_week_sel_week=${encodeURIComponent(week)}` : ''}`;

export const TTL =num(env.PRZ_TTL, 600) * 1000; // jak długo dane są świeże (ms)
export const FETCH_TIMEOUT = num(env.PRZ_FETCH_TIMEOUT, 5) * 1000; // limit czasu zapytania do PRZ (ms)
export const OFFLINE = env.PRZ_OFFLINE === '1'; // 1 = nie pytaj PRZ, tylko dane z data/ (testy)
export const DEFAULT_GROUP = env.PRZ_DEFAULT_GROUP || '1FSI-L5';

/** Nazwa semestru z adresu źródła (…/zima2026/ → 'semestr zimowy 2026/27', …/lato2027/ → 'semestr letni 2026/27'). */
export function semesterLabel(base) {
  const m = /(zima|lato)(\d{4})/i.exec(base);
  if (!m) return '';
  const y = Number(m[2]), from = m[1].toLowerCase() === 'zima' ? y : y - 1;
  return `semestr ${m[1].toLowerCase() === 'zima' ? 'zimowy' : 'letni'} ${from}/${String(from + 1).slice(-2)}`;
}
export const SEMESTER_LABEL = env.PRZ_SEMESTER_LABEL || semesterLabel(SRC_BASE);

// Plany pielęgniarstwa UR (zakładka „Pielęgniarstwo UR”). Patrz src/server/ur-store.js.
export const UR_PAGE = env.PRZ_UR_PAGE ||
  'https://www.ur.edu.pl/pl/collegium-medicum/wydzial-nauk-o-zdrowiu-i-psychologii/student-kopia/kierunki-studiow-programy-rozklady-sylabusy/pielegniarstwo-2/rozklady-zajec-2';

export const MAX_QUERY = 4096; // bajtów w query string
export const MAX_IGNORE = 20;
