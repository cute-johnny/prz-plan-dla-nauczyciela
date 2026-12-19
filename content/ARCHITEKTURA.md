# Jak to działa

Krótki przegląd całej aplikacji: z czego się składa, skąd bierze dane i co się dzieje, gdy ktoś otwiera stronę. Szczegóły każdej części są w kolejnych rozdziałach dokumentacji.

## Aplikacja w jednym zdaniu

Serwer w Node.js pobiera publiczne plany zajęć (USOS i strona planu PRZ, a dla zakładki pielęgniarstwa arkusze Uniwersytetu Rzeszowskiego), składa je w jeden model planu i udostępnia przez API tylko do odczytu. Strony w przeglądarce (plan, raporty, dokumentacja) czytają to API i całą resztę liczą u użytkownika.

## Najważniejsze cechy

- **Zero zależności:** sam Node.js 24. Nie ma `npm install`, `node_modules` ani kroku build. Czytnik XLSX, renderer Markdown i klient Redisa są napisane w projekcie.
- **Tylko odczyt:** API przyjmuje wyłącznie `GET` i `HEAD`. Serwer nie zapisuje niczego od użytkowników. Raporty są tylko w `localStorage` przeglądarki.
- **Zawsze coś pokaże:** gdy źródło nie odpowiada, aplikacja używa poprzednich danych albo kopii dołączonej do repozytorium (`data/`).
- **Dwa sposoby uruchomienia, jeden kod:** lokalny serwer (`node server.js`) i funkcje Vercela (`api/`) korzystają z tego samego handlera `src/server/http.js`.

## Schemat

```
USOSweb PRZ           plan FET (pbednarz)        Uniwersytet Rzeszowski
zajęcia roczników     -x-, rezerwacje, nazwy     arkusze XLSX pielęgniarstwa
    | raz dziennie, 17:00    | co 10 min, gdy ktoś pyta   | raz dziennie, 17:00
    v                        v                            v
+-----------------------------------------------------------------------+
| SERWER  src/server/  usos-index.js + FET -> store.js (snapshot planu) |
|                      ur-store.js (plany UR)                           |
|         src/domain/  parsery, plan, okienka, skan terminów (bez I/O)  |
|         routes.js + http.js -> GET /api/*  (JSON, cache, nagłówki)    |
+-------------------+-------------------------------+-------------------+
                    | zapis i odczyt                | JSON
                    v                               v
MAGAZYN  .cache/ (własny serwer)          PRZEGLĄDARKA  public/
         Upstash Redis (Vercel)           /  /pielegniarstwo  /raport  /docs
         kopia data/ (awaryjnie)          raporty tylko w localStorage
```

## Skąd są dane

| Źródło | Co daje | Jak często | Gdy nie działa |
| --- | --- | --- | --- |
| USOSweb PRZ (`usos.prz.edu.pl`) | zajęcia wszystkich 10 roczników, tygodnie A i B, prowadzący, sale | indeks budowany raz dziennie o 17:00 i przy pierwszym uruchomieniu | zostaje poprzedni indeks, a bez niego sam plan FET |
| Plan FET (`pbednarz.strony.prz.edu.pl`) | niedostępność (`-x-`), rezerwacje, nazwy prowadzących i sal | sprawdzany co 10 minut, ale tylko przy zapytaniu | zostają stare dane, kolejna próba za godzinę |
| Uniwersytet Rzeszowski (`ur.edu.pl`) | arkusze XLSX planów pielęgniarstwa | raz dziennie o 17:00 | kopia z `data/ur/` |
| Kopia w repozytorium (`data/`) | wszystko powyżej, stan z dnia zrobienia kopii | aktualizowana ręcznie | — (to jest ostatnia deska ratunku) |

Aktualne źródło pokazuje `GET /api/data-status` (pole `source`).

## Droga zapytania

Przykład: użytkownik otwiera plan grupy `1FSI-L5`.

1. Przeglądarka pobiera `index.html` i moduły z `public/js/pages/plan/`.
2. Strona wysyła jedno zapytanie startowe `GET /api/bootstrap` (ustawienia, listy grup i plan wybranej grupy).
3. `src/server/http.js` sprawdza metodę i długość adresu, a `routes.js` wybiera endpoint.
4. `store.js` podaje bieżący snapshot planu. Jeśli dane FET są starsze niż 10 minut, w tym samym zapytaniu sprawdza zmiany na stronie PRZ.
5. Funkcje z `src/domain/` liczą plan, okienka albo skan terminów. Nie robią żadnego I/O, więc łatwo je testować.
6. Odpowiedź JSON wraca z nagłówkami cache i bezpieczeństwa. Przeglądarka zapamiętuje ją lokalnie i przy kolejnym wejściu pokazuje od razu, a w tle sprawdza nowszą wersję.

## Warstwy kodu

| Warstwa | Katalog | Zasada |
| --- | --- | --- |
| Logika domeny | `src/domain/` | czyste funkcje: parsowanie HTML i XLSX, plan, okienka, skan terminów; bez sieci i dysku |
| Serwer | `src/server/` | sieć, magazyn, cache, HTTP i routing API |
| Ustawienia | `src/config.js` | wszystkie ustawienia w jednym miejscu, każde nadpisywane zmienną `PRZ_*` |
| Wejścia | `server.js`, `api/` | lokalny serwer z zegarem 17:00 albo funkcje Vercela; oba tylko wywołują `createHandler()` |
| Strony | `public/` | statyczny HTML, CSS i moduły ES; logika bez DOM w plikach `logic.js` (z testami) |
| Kod wspólny | `public/js/shared/` | bez DOM i bez `node:*`, używany przez przeglądarkę, serwer i `tools/` |

## Co dalej po przeglądzie

- **Każdy plik projektu:** rozdział [Struktura projektu](#2-struktura-projektu).
- **Szczegóły źródeł i odświeżania:** rozdział [Źródła danych i odświeżanie](#3-źródła-danych-i-odświeżanie).
- **Jak liczone są okienka i propozycje terminów:** rozdział [Algorytmy](#6-algorytmy).
- **Uruchomienie u siebie:** [Własny serwer](#wlasny-serwer).
