<h1 align="center">Plan zajęć PRZ</h1>

<p align="center">
  Przeglądarka planu zajęć Politechniki Rzeszowskiej, która liczy okienka i szuka lepszych terminów zajęć.<br/>
  Node.js 24, zero zależności, bez kroku build. Działa na laptopie, w Dockerze, na własnym serwerze i na Vercelu.
</p>

<p align="center">
  <a href="https://prz-plan-usos.vercel.app"><strong>Aplikacja</strong></a> ·
  <a href="#szybki-start"><strong>Szybki start</strong></a> ·
  <a href="#dokumentacja"><strong>Dokumentacja</strong></a> ·
  <a href="content/SAMOUCZEK.md"><strong>Samouczek</strong></a> ·
  <a href="content/WLASNY-SERWER.md"><strong>Własny serwer</strong></a> ·
  <a href="content/ARCHITEKTURA.md"><strong>Jak to działa</strong></a> ·
  <a href="content/API.md"><strong>API</strong></a>
</p>
<br/>

## Szybki start

Potrzebujesz tylko [Node.js 24](https://nodejs.org/). Nie ma `npm install`, bazy danych ani zmiennych do ustawienia.

```bash
node server.js 8000      # albo: npm start
```

Otwórz [localhost:8000](http://localhost:8000). Pierwsze uruchomienie pobiera aktualne plany z USOS (kilka sekund).

```bash
PRZ_OFFLINE=1 node server.js 8000   # bez internetu: kopia planów z katalogu data/
node --test                         # testy (albo npm test), bez internetu
docker build -t prz-plan . && docker run -p 8000:8000 prz-plan   # to samo w Dockerze
```

Stała instalacja, HTTPS, systemd, Docker z wolumenem, zmienne środowiskowe i rozwiązywanie problemów: [`content/WLASNY-SERWER.md`](content/WLASNY-SERWER.md).

## Co potrafi

| Strona | Adres | Co robi |
| --- | --- | --- |
| Plan zajęć | `/` | siatka tygodnia A i B dla podgrup laboratoryjnych (np. `1FSI-L5`) i grup ćwiczeniowych (np. `1FSI-C3`), zaznaczone okienka |
| Szukanie terminów | `/` (przenoszenie zajęć) | sprawdza każdy możliwy termin i podaje, co go blokuje: grupa, grupa wspólna, prowadzący, sala albo niedostępność; mapa konfliktów i ranking najlepszych terminów |
| Pielęgniarstwo UR | `/pielegniarstwo` | plany kierunku Pielęgniarstwo Uniwersytetu Rzeszowskiego (I i II stopień, stacjonarne i niestacjonarne), tylko podgląd |
| Raporty | `/raport` | zapisane propozycje zmian; tylko w przeglądarce (`localStorage`), eksport do `.json` i link `/raport#r=...` |
| Dokumentacja | `/docs` | cała dokumentacja z wyszukiwarką (treść z katalogu `content/`) |
| Wersja | `/wersja` | numer wydania i lista zmian |
| API | `/api/*` | JSON tylko do odczytu: grupy, prowadzący, sale, plany, okienka, skan terminów, stan danych |

Do tego 7 motywów graficznych (3 kierunki WMiFS i 4 tryby „INSANE”) z opcjonalnymi teksturami i dźwiękami interfejsu.

## Skąd są dane

| Źródło | Co daje | Odświeżanie |
| --- | --- | --- |
| [USOSweb PRZ](https://usos.prz.edu.pl/) | zajęcia 10 roczników (tygodnie A i B) | raz dziennie o 17:00 |
| [Plan FET PRZ](https://pbednarz.strony.prz.edu.pl/rozklad/zima2026/) | niedostępność (`-x-`), rezerwacje, nazwy prowadzących i sal | co 10 minut, gdy ktoś korzysta |
| [Uniwersytet Rzeszowski](https://www.ur.edu.pl/pl/collegium-medicum/wydzial-nauk-o-zdrowiu-i-psychologii/student-kopia/kierunki-studiow-programy-rozklady-sylabusy/pielegniarstwo-2/rozklady-zajec-2) | arkusze XLSX planów pielęgniarstwa | raz dziennie o 17:00 |
| katalog `data/` | kopia wszystkich źródeł | gdy źródło nie odpowiada albo przy `PRZ_OFFLINE=1` |

Na własnym serwerze dane trzymane są w plikach w `.cache/`, a na Vercelu w Upstash Redis. Baza danych nie jest potrzebna: szczegóły w [`content/WLASNY-SERWER.md`](content/WLASNY-SERWER.md#czy-potrzebna-jest-baza-danych).

## Dokumentacja

Cała dokumentacja jest po polsku. Najwygodniej czytać ją w aplikacji pod `/docs` (panel boczny, wyszukiwarka, spis treści), ale te same pliki otworzysz też tutaj. Pierwszy raz? Zacznij od samouczka.

| Plik | Strona w `/docs` | Dla kogo |
| --- | --- | --- |
| [`content/SAMOUCZEK.md`](content/SAMOUCZEK.md) | Samouczek | pierwsze 10 minut z aplikacją: plan, okienka, przenoszenie zajęć, raport |
| [`content/POROWNANIE.md`](content/POROWNANIE.md) | Porównanie z innymi planami | czym aplikacja różni się od USOSweb i planu FET, kiedy której użyć |
| [`content/FAQ.md`](content/FAQ.md) | Najczęstsze pytania | krótkie odpowiedzi o danych, prywatności i hostingu |
| [`content/WLASNY-SERWER.md`](content/WLASNY-SERWER.md) | Własny serwer | uruchomienie na laptopie, w Dockerze, na serwerze Linux i na własnym Vercelu |
| [`content/ARCHITEKTURA.md`](content/ARCHITEKTURA.md) | Jak to działa | przegląd aplikacji ze schematem, źródła danych, droga zapytania, warstwy kodu |
| [`content/API.md`](content/API.md) | rozdziały 1–11 | pełny opis: struktura projektu, dane, endpointy, algorytmy, raporty, strony, cache i bezpieczeństwo |
| [`content/AI.md`](content/AI.md) | Drogi AI | jak agent AI ma korzystać z API i gdzie szukać w kodzie |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | — | wdrożenie na Vercelu: konfiguracja, limity, lista kontrolna |
| [`docs/USOS-przypisanie-podgrup-lab-cwiczenia.md`](docs/USOS-przypisanie-podgrup-lab-cwiczenia.md) | — | jak zajęcia z USOS są przypisywane do podgrup |

Notatki robocze agentów AI są w [`docs/internal/`](docs/internal/). Nie są potrzebne do uruchomienia ani zrozumienia projektu.

## Struktura projektu

```
server.js        serwer lokalny (port 8000) z codziennym odświeżaniem danych o 17:00
api/             wejścia funkcji Vercela (/api/* i codzienny cron)
src/config.js    wszystkie ustawienia; każde nadpiszesz zmienną PRZ_*
src/domain/      czysta logika bez I/O: parsery USOS, FET i XLSX, plan, okienka, skan terminów
src/server/      HTTP, routing API, pobieranie danych i magazyn (.cache/ albo Redis)
public/          strony, style, fonty i moduły ES przeglądarki
content/         treść dokumentacji /docs
data/            kopia planów (tryb offline i testy)
tests/           testy node:test
tools/           skrypty pomocnicze (link do raportu, tekstury motywów, kopia planów UR)
design/          pliki źródłowe grafik motywów
docs/            dokumentacja wdrożenia na Vercelu i notatki
Dockerfile       obraz do własnego hostingu
```

Opis każdego pliku: rozdział „Struktura projektu” w [`content/API.md`](content/API.md#2-struktura-projektu).

## Licencja

Licencja kodu nie została jeszcze wybrana. Fonty Nunito i Public Sans są na licencji SIL Open Font License ([`public/fonts/OFL.txt`](public/fonts/OFL.txt)).
