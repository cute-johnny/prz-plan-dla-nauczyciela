// Stan strony planu: jeden obiekt zamiast zmiennych globalnych modułu. Moduły czytają i zmieniają pola state.
export const state = {
  // nazwy slotów godzinowych („od-do”); indeks w tej tablicy to „slot” w pozostałych modułach
  slots: [],
  // zajęcia aktualnej grupy
  timetable: [],
  // odpowiedź API z okienkami (detail, sources)
  gaps: null,
  // widok tygodnia: 'AB', 'A' lub 'B'
  view: 'AB',
  // aktywny dzień tygodnia w mobilnych zakładkach (osobno dla tygodnia A i B)
  mobileDay: { A: null, B: null },
  // nazwa wybranej grupy
  group: '',
  // zajęcia przenoszone (tryb skanu) albo null
  moving: null,
  // zajęcia oznaczone jako odwołane: eventKey -> zajęcia
  ignored: new Map(),
  // ostatnia odpowiedź /api/scan
  scan: null,
  // kandydat wybrany kliknięciem oraz kandydat pod kursorem
  selected: null,
  hovered: null,
  // groupKind: 'L' podgrupa (plan z PRZ), 'C' grupa ćwiczeniowa (plan złożony z podgrup state.subgroups);
  // scanGroup: podgrupa ostatniego skanu
  groupKind: 'L',
  subgroups: [],
  scanGroup: null,
  // firstSlot..lastSlot: zakres slotów pokazywany w siatce
  firstSlot: 0,
  lastSlot: 0,
  // Stan zwijanych warstw oraz trybu naprawiania okienka (opcje skanu są zawsze rozwinięte)
  showOptions: true,
  showConflictMap: false,
  showWorse: false,
  // rozwinięta pełna lista wolnych sal w linii szczegółów
  roomsOpen: false,
  // rozwinięte wyjaśnienie „?” przy grupach wspólnych (zostaje przy podglądzie innych terminów)
  sharedHelpOpen: false,
  gapFix: null,
  // Spis wszystkich grup do szybkiego wyszukiwania w selektorze oraz status źródła PRZ
  allGroups: [],
  dataStatus: null,
  // Dowody do raportu: wywołania API potrzebne do skanu.
  apiCalls: {},
  // element, który otworzył okno szczegółów (powrót fokusu)
  detailOpener: null,
  // liczniki żądań: odpowiedź starszego żądania jest ignorowana
  detailRequestId: 0,
  scanRequestId: 0,
  // --- opcjonalna mapa konfliktów („Kto blokuje?” — warstwa dla dociekliwych) ---
  highlightedReason: null,
  focusedCandidateKey: null,
};
