# Własny serwer

Jak uruchomić aplikację na własnym komputerze albo serwerze: od podglądu na laptopie po stałą instalację z HTTPS. Projekt nie ma zależności ani kroku build, więc w najprostszym wariancie wystarczy Node.js i jedno polecenie.

## Najszybsza droga

Bez wybierania czegokolwiek: aplikacja na Twoim komputerze w trzech krokach. Inne warianty są niżej.

1. Zainstaluj [Node.js 24](https://nodejs.org/).
2. W katalogu projektu uruchom `node server.js 8000`.
3. Otwórz `http://localhost:8000`.

> Wskazówka: bez internetu dodaj `PRZ_OFFLINE=1` przed poleceniem (szczegóły w sekcji [Tryb offline](#tryb-offline)). Aplikacja pokaże wtedy kopię planów z repozytorium.

## Wybierz wariant

| Wariant | Dla kogo | Czego trzeba | Czas |
| --- | --- | --- | --- |
| **A. Laptop** | obejrzenie i sprawdzenie aplikacji | Node.js 24 | ok. 5 minut |
| **B. Docker** | serwer z Dockerem, łatwe aktualizacje | Docker | ok. 10 minut |
| **C. Serwer Linux (systemd)** | stała instalacja bez Dockera | Node.js 24, dostęp `sudo` | ok. 20 minut |
| **D. Własne konto Vercel** | hosting w chmurze bez własnego serwera | konto Vercel i GitHub, opcjonalnie Upstash | ok. 15 minut |

Wszystkie warianty uruchamiają ten sam kod i pokazują te same strony: plan (`/`), Pielęgniarstwo UR (`/pielegniarstwo`), raporty (`/raport`), dokumentację (`/docs`) i wersję (`/wersja`).

## Wymagania

- **Node.js 24** (warianty A i C). Tej wersji wymaga `package.json`, starszych nie testowano. Instalator: [nodejs.org](https://nodejs.org/). Sprawdzisz ją poleceniem `node --version`.
- **Kod aplikacji:** katalog z repozytorium (klon git albo rozpakowane archiwum ZIP).
- **Internet (opcjonalnie):** serwer łączy się tylko z trzema publicznymi stronami: `usos.prz.edu.pl`, `pbednarz.strony.prz.edu.pl` i `www.ur.edu.pl`. Bez internetu działa na kopii planów z katalogu `data/` (tryb offline).
- **Baza danych:** nie jest potrzebna. Patrz [Czy potrzebna jest baza danych?](#czy-potrzebna-jest-baza-danych).
- **Zasoby:** małe. Proces Node zajmuje ok. 250 MB pamięci RAM, a lokalne dane w `.cache/` mają ok. 0,5 MB. Wystarczy najmniejszy serwer VPS.

## Wariant A: laptop

1. Zainstaluj Node.js 24 z [nodejs.org](https://nodejs.org/).
2. Otwórz terminal w katalogu projektu (tam, gdzie leży `server.js`).
3. Uruchom serwer:

```bash
node server.js 8000      # albo: npm start
```

4. Otwórz w przeglądarce adres `http://localhost:8000`.

Po starcie w terminalu pojawi się np. `API on http://127.0.0.1:8000/api (dane: usos)`. Słowo po `dane:` mówi, skąd są plany (wartości opisuje [Sprawdzenie, czy działa](#sprawdzenie-czy-działa)). Serwer zatrzymasz klawiszami `Ctrl+C`.

### Tryb offline

Bez internetu, albo żeby nie łączyć się z serwerami uczelni, ustaw `PRZ_OFFLINE=1`. Aplikacja użyje wtedy tylko kopii z `data/`, `data/usos/` i `data/ur/` (stan z dnia zrobienia kopii).

```bash
PRZ_OFFLINE=1 node server.js 8000              # Linux i macOS
$env:PRZ_OFFLINE=1; node server.js 8000        # Windows PowerShell
set PRZ_OFFLINE=1 && node server.js 8000       # Windows cmd
```

### Testy

```bash
node --test      # albo: npm test; ok. 100 testów, kilka sekund, bez internetu
```

## Co serwer robi sam

- **Przy starcie:** wczytuje plan. Jeśli w `.cache/` nie ma jeszcze indeksu USOS, buduje go od razu (zwykle kilka sekund). Plany pielęgniarstwa UR pobiera w tle, a do tego czasu podaje kopię z `data/ur/`.
- **Codziennie o 17:00 czasu polskiego:** buduje nowy indeks USOS i sprawdza nowe plany UR. Działa to tylko wtedy, gdy serwer jest włączony. Jeśli wystartuje po 17:00, odświeży dane przy pierwszym sprawdzeniu.
- **Co 10 minut (tylko gdy ktoś korzysta):** sprawdza zmiany niedostępności i rezerwacji na stronie planu PRZ.
- **Gdy źródło nie odpowiada:** zostawia poprzednie dane, a błąd pokazuje w `/api/data-status`.

Serwer niczego nie przyjmuje od użytkowników. Jedyne pliki, które zapisuje, to lokalna baza w `.cache/`.

## Czy potrzebna jest baza danych?

**Nie.** Na własnym serwerze aplikacja trzyma dane w zwykłych plikach JSON w katalogu `.cache/`:

| Plik | Co zawiera | Rozmiar |
| --- | --- | --- |
| `.cache/usos-index.json` | indeks zajęć z USOS (wszystkie roczniki) | ok. 130 KB |
| `.cache/ur_plans.json` | lista planów pielęgniarstwa UR | ok. 2 KB |
| `.cache/ur_plan_<id>.json` | jeden plan UR (7 plików) | 20–110 KB |

> Wskazówka: katalog `.cache/` możesz w każdej chwili usunąć. Przy następnym starcie serwer zbuduje go od nowa, więc nie trzeba robić jego kopii zapasowych.

### Skąd w projekcie Redis

Wersja produkcyjna działa na Vercelu, a funkcje Vercela nie mają trwałego dysku. Dlatego tam te same dane trafiają do **Upstash Redis** (darmowy plan, połączenie przez REST, bez paczek npm). Kod sam wybiera magazyn:

| Gdzie działa | Magazyn |
| --- | --- |
| własny serwer (warianty A, B, C) | pliki w `.cache/` (domyślnie) |
| własny serwer z ustawionym Upstash Redis | Upstash Redis |
| Vercel z Upstash Redis (wariant D) | Upstash Redis |
| Vercel bez Redisa | tylko pamięć funkcji, a po restarcie kopia z `data/` |

### Rekomendacja

- **Własny serwer:** zostań przy plikach w `.cache/`. Dane to kilkaset KB, zapisuje je jeden proces raz dziennie, a w razie utraty można je odbudować. Baza danych nie dałaby tu nic poza dodatkową usługą do utrzymania.
- **Vercel:** Upstash Redis (darmowy plan wystarczy) albo baza Redis z Vercel Marketplace, która daje te same zmienne.
- **Zwykły Redis (np. `redis-server`) nie zadziała bez zmian w kodzie,** bo aplikacja rozmawia z Redisem przez REST API Upstash, a nie protokołem Redis. SQLite albo PostgreSQL też nie są potrzebne: wymagałyby dopisania magazynu w `src/server/usos-index.js` (funkcja `dbStorage`), a nie poprawiłyby niczego przy tej ilości danych.

## Wariant B: Docker

W katalogu projektu jest gotowy `Dockerfile` (obraz `node:24-alpine`, ok. 180 MB, proces działa jako zwykły użytkownik `node`).

```bash
docker build -t prz-plan .
docker run -d --name prz-plan --restart unless-stopped \
  -p 8000:8000 \
  -v prz-plan-cache:/app/.cache \
  prz-plan
```

- Aplikacja działa pod `http://localhost:8000` (albo pod adresem serwera).
- Wolumen `prz-plan-cache` przechowuje `.cache/`, więc dane przetrwają restart i aktualizację obrazu.
- Zmienne ustawisz flagą `-e`, np. `-e PRZ_OFFLINE=1` albo `-e CRON_SECRET=...`.
- Logi: `docker logs -f prz-plan`. Kontener ma wbudowany healthcheck (`/api/config`).
- Aktualizacja: pobierz nowy kod, a potem `docker build -t prz-plan .`, `docker rm -f prz-plan` i ponownie `docker run` jak wyżej.

Strefa czasowa obrazu to `Europe/Warsaw`, ale zegar 17:00 i tak liczy czas polski niezależnie od strefy systemu.

## Wariant C: serwer Linux (systemd)

1. Zainstaluj Node.js 24 (np. z [nodejs.org](https://nodejs.org/) albo repozytorium NodeSource).
2. Skopiuj projekt, np. do `/opt/prz-plan`, i załóż dla niego użytkownika bez uprawnień:

```bash
sudo useradd --system --home /opt/prz-plan prz-plan
sudo chown -R prz-plan:prz-plan /opt/prz-plan
```

3. Utwórz plik `/etc/systemd/system/prz-plan.service`:

```ini
[Unit]
Description=Plan zajęć PRZ
After=network-online.target
Wants=network-online.target

[Service]
User=prz-plan
WorkingDirectory=/opt/prz-plan
ExecStart=/usr/bin/node server.js 8000 --host 127.0.0.1
Environment=CRON_SECRET=zmien-na-dlugi-losowy-ciag
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

4. Włącz usługę i sprawdź logi:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now prz-plan
journalctl -u prz-plan -f
```

Ścieżkę do `node` sprawdzisz poleceniem `which node`. Serwer nasłuchuje tylko na `127.0.0.1`, a z zewnątrz ruch przyjmuje reverse proxy (następna sekcja).

## Dostęp z sieci i HTTPS

Domyślnie serwer przyjmuje połączenia tylko z tego samego komputera (`127.0.0.1`).

- **Sieć lokalna (np. pokaz w sali):** uruchom `node server.js 8000 --host 0.0.0.0` i otwórz `http://<adres-IP-komputera>:8000`. Może być potrzebne zezwolenie w zaporze systemu.
- **Internet:** postaw przed aplikacją reverse proxy z HTTPS, a sam serwer zostaw na `127.0.0.1`.

Caddy sam pobiera certyfikat HTTPS. Plik `Caddyfile`:

```
plan.example.pl {
    reverse_proxy 127.0.0.1:8000
}
```

nginx (certyfikat np. z certbota):

```nginx
server {
    listen 443 ssl;
    server_name plan.example.pl;
    ssl_certificate     /etc/letsencrypt/live/plan.example.pl/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/plan.example.pl/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
    }
}
```

### Bezpieczeństwo

> Ważne: na serwerze dostępnym z sieci ustaw `CRON_SECRET`. Poza Vercelem endpoint `/api/cron/usos` bez tej zmiennej jest otwarty, więc każdy mógłby wymuszać przebudowę danych, a tym samym zapytania do USOS i UR. Własny serwer i tak odświeża dane sam o 17:00, więc ten endpoint nie jest mu potrzebny.

- Serwer dodaje nagłówki bezpieczeństwa (CSP, `nosniff`, `no-referrer`) do stron i API, przyjmuje tylko `GET` i `HEAD`, nie podaje plików spoza `public/` i ogranicza długość zapytania.
- Aplikacja nie ma logowania ani danych osobowych. Raporty zostają w przeglądarce użytkownika.

## Wariant D: własne konto Vercel

1. Wgraj kod do własnego repozytorium na GitHubie.
2. Na [vercel.com](https://vercel.com/) wybierz **Add New → Project**, zaimportuj repozytorium i ustaw Framework Preset **Other**. Polecenie build i katalog wyjściowy zostaw puste.
3. (Zalecane) Załóż darmową bazę na [upstash.com](https://upstash.com/) albo podłącz Redis z Vercel Marketplace i ustaw `UPSTASH_REDIS_REST_URL` oraz `UPSTASH_REDIS_REST_TOKEN`. Ustaw też `CRON_SECRET`.
4. Kliknij **Deploy**. Codzienny cron (`vercel.json`) sam odświeża dane.

Pełna instrukcja, limity planu Hobby i lista kontrolna po wdrożeniu są w pliku `docs/DEPLOY.md` w repozytorium.

## Zmienne środowiskowe

Żadna nie jest wymagana. Wartości domyślne są w `src/config.js`. Gotowy szablon z komentarzami to plik `.env.example`: skopiuj go do `.env` i uruchom `node --env-file=.env server.js 8000` (w Dockerze: `docker run --env-file .env ...`, w systemd: `EnvironmentFile=`).

| Zmienna | Domyślnie | Do czego |
| --- | --- | --- |
| `PRZ_OFFLINE` | puste | `1` = bez internetu, tylko kopie z `data/` |
| `CRON_SECRET` | puste | hasło do `/api/cron/usos` (nagłówek `Authorization: Bearer ...`); ustaw na serwerze publicznym |
| `PRZ_CACHE_DIR` | `.cache/` | katalog lokalnej bazy (plany UR) |
| `PRZ_INDEX_FILE` | `.cache/usos-index.json` | plik indeksu USOS |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | puste | Upstash Redis zamiast plików (zamiennie `KV_REST_API_URL`, `KV_REST_API_TOKEN`) |
| `PRZ_DEFAULT_GROUP` | `1FSI-L5` | grupa pokazywana na starcie |
| `PRZ_SEMESTER_LABEL` | wyliczana | nazwa semestru w nagłówku stron |
| `PRZ_USOS_BASE` | `https://usos.prz.edu.pl/kontroler.php` | adres USOSweb |
| `PRZ_USOS_CYCLE` | `2026/27-Z` | cykl dydaktyczny w USOS |
| `PRZ_SRC_BASE` | `https://pbednarz.strony.prz.edu.pl/rozklad/zima2026/` | katalog planu FET na stronie PRZ |
| `PRZ_PAGE_PLAN`, `PRZ_PAGE_TEACHERS`, `PRZ_PAGE_ROOMS` | strony `zima2026_*` | nazwy stron FET |
| `PRZ_TTL` | `600` | co ile sekund sprawdzać plan FET |
| `PRZ_FETCH_TIMEOUT` | `5` | limit czasu pobierania w sekundach |
| `PRZ_UR_PAGE` | strona „Rozkłady zajęć” UR | skąd brać linki do planów pielęgniarstwa |

Kody grup USOS dla roczników (`USOS_GROUPS`) nie mają zmiennej: zmienia się je w `src/config.js` przy zmianie semestru.

## Sprawdzenie, czy działa

```bash
curl -s localhost:8000/api/config        # nazwa semestru i grupa domyślna
curl -s localhost:8000/api/data-status   # skąd są dane i czy były błędy
```

Pole `source` w `/api/data-status`:

| Wartość | Znaczenie |
| --- | --- |
| `usos` | aktualny indeks z USOS (normalna praca) |
| `usos-bundle` | kopia stron USOS z `data/usos/` (tryb offline) |
| `prz` | sam plan FET ze strony PRZ (USOS niedostępny) |
| `bundle` | kopia planu FET z `data/` |

## Aktualizacja

- **Kod:** `git pull` (albo nowe archiwum), potem restart serwera (`Ctrl+C` i ponowne uruchomienie, `sudo systemctl restart prz-plan` albo przebudowa obrazu Dockera).
- **Dane:** odświeżają się same. Kopię awaryjną w `data/ur/` aktualizuje `node tools/update_ur_copy.js`.
- **Nowy semestr:** zmień `PRZ_USOS_CYCLE`, `PRZ_SRC_BASE` i nazwy stron `PRZ_PAGE_*` (albo ich wartości w `src/config.js`) oraz kody `USOS_GROUPS`, a potem usuń `.cache/usos-index.json`.

## Rozwiązywanie problemów

| Objaw | Przyczyna i rozwiązanie |
| --- | --- |
| `EADDRINUSE` przy starcie | port jest zajęty; podaj inny: `node server.js 8080` |
| `SyntaxError` albo inny błąd zaraz po starcie | za stara wersja Node.js; zainstaluj 24 i sprawdź `node --version` |
| w logu `dane: bundle` albo `dane: prz` | brak połączenia z USOS; sprawdź internet i zaporę albo świadomie użyj `PRZ_OFFLINE=1` |
| strona nie otwiera się z innego komputera | serwer słucha tylko na `127.0.0.1`; dodaj `--host 0.0.0.0` albo reverse proxy |
| dane z USOS się nie odświeżają | serwer musi działać o 17:00; ręcznie: usuń `.cache/usos-index.json` i uruchom serwer ponownie |
| plany UR są stare | `/api/ur/plans` pokazuje datę sprawdzenia; zmiana układu arkuszy na UR może wymagać poprawki `src/domain/ur-parser.js` |
| ręczny `curl` do USOS kończy się błędem 60 | `usos.prz.edu.pl` nie wysyła certyfikatu pośredniego; aplikacja ma go wbudowanego (`src/server/usos-fetch.js`), więc dotyczy to tylko ręcznych testów |

## Co dalej po uruchomieniu

- **Pierwsze kroki w aplikacji:** [Samouczek: pierwsze 10 minut](#samouczek).
- **Jak działa serwer i skąd ma dane:** [Jak to działa](#jak-to-dziala).
- **Pytania o hosting i dane:** [Najczęstsze pytania](#faq).
- **Wdrożenie na Vercelu krok po kroku:** plik `docs/DEPLOY.md` w repozytorium.
