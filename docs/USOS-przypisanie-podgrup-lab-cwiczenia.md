# Jak z numerów grup USOS powstają podgrupy (1FSI-L5, 1FSI-C3)

USOS podaje przy zajęciach tylko rodzaj i numer grupy, np. „LAB, gr. 5”, „ĆW, gr. 3”. Nie mówi, które grupy
laboratoryjne chodzą na które ćwiczenia. Aplikacja liczy okienka i konflikty dla podgrup (np. `1FSI-L5`),
więc potrzebuje tego przypisania.

## Reguła

Grupy ćwiczeniowe składają się z kolejnych par grup laboratoryjnych tego samego rocznika:

| Zajęcia w USOS | Kto na nie chodzi | Przykład (rocznik 1FSI) |
|---|---|---|
| WYK (wykład), dowolny numer | cały rocznik | wszystkie `1FSI-L*` |
| ĆW gr. n, SEM gr. n | laby 2n−1 i 2n | ĆW gr. 3 → `1FSI-L5`, `1FSI-L6` |
| LAB gr. n, PRO gr. n | lab n | LAB gr. 5 → `1FSI-L5` |

Czyli: lab 1 i 2 → ćwiczenia 1, lab 3 i 4 → ćwiczenia 2, lab 5 i 6 → ćwiczenia 3 itd.
Grupa ćwiczeniowa n to `{rocznik}-C{n}`, np. `1FSI-C3`.

### Grupy ćwiczeniowe bez laboratoriów

Gdy rocznik ma więcej grup ćwiczeniowych niż par labów (np. 2FSI: laby 1–8, ćwiczenia 1–6), ćwiczenia 5 i 6
nie mają żadnego labu. Są wtedy osobną podgrupą. FET nazywa ją `2FSI-C5 Automatic Subgroup`. Tak samo
rocznik bez labów (4FSI: tylko seminaria 1–3) ma podgrupy `4FSI-C1`…`4FSI-C3`.

Wtedy LAB/PRO gr. n albo SEM gr. n trafia do tej podgrupy (`{rocznik}-C{n}`), bo nie ma labu n.

## Sprawdzenie

Na planie FET z pbednarz (zima 2026, kopia z 2026-11-24) reguła daje te same podgrupy co FET dla
**400 z 400** zajęć: wykłady 63, ćwiczenia 77, laboratoria 175, projekty 78, seminaria 7.

Jeśli w nowym semestrze wydział podzieli grupy inaczej (np. ćwiczenia z trzech labów), reguła przestanie
działać. Wtedy trzeba ją sprawdzić ponownie na planie FET albo zapytać dziekanat.

## Kody roczników w USOS

| Rocznik w aplikacji | Kod grupy przedmiotów w USOS (zima 2026/27) |
|---|---|
| 1FSI, 2FSI, 3FSI, 4FSI | `FS0-DI-01`, `-03`, `-05`, `-07` |
| 1FSU | `FS0-DU-02` |
| 1FKL, 2FKL, 3FKL | `FK/E-DL-01`, `-03`, `-05` |
| 1FKU, 2FKU | `FK/E-DU-01`, `-03` |

Kody oznaczają semestr studiów, więc w semestrze letnim będą parzyste. Lista jest w `USOS_GROUPS`
w `src/config.js`.

## Stan w kodzie (2026-12-02)

Reguła jest w `subgroups()` w `src/domain/usos-build.js`. Test `tests/usos.test.js` sprawdza, że daje te same
nazwy podgrup co plan FET. Z pbednarz nie są już potrzebne podgrupy, tylko „-x-” i rezerwacje prowadzących i sal.
