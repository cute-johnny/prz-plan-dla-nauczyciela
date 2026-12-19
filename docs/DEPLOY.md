# Wdrożenie na Vercelu

> Własny serwer, laptop albo Docker zamiast Vercela: [`content/WLASNY-SERWER.md`](../content/WLASNY-SERWER.md).

Aplikacja to strona statyczna z `public/` i dwie funkcje Node.js (`api/index.js` dla `/api/*` oraz `api/cron/usos.js` dla codziennego crona USOS i planów UR), tylko do odczytu. Nie ma zależności npm ani kroku build, więc wystarczy plan Hobby.

## Pierwsze wdrożenie

1. Załóż konto na [vercel.com](https://vercel.com) przez **Continue with GitHub**.
2. Otwórz **Add New → Project** i zaimportuj repozytorium projektu (produkcja: `prz-plan-usos`). Jeśli repozytorium nie jest widoczne, kliknij **Adjust GitHub App Permissions** i daj dostęp do tego repozytorium.
3. Ustaw:
   - **Framework Preset**: `Other`
   - **Root Directory**: `./`
   - **Build Command** i **Output Directory**: puste (Vercel weźmie `public/`)
4. Kliknij **Deploy**.
5. Sprawdź wdrożenie listą z sekcji [Sprawdzenie po wdrożeniu](#sprawdzenie-po-wdrożeniu).

Adres produkcyjny: [prz-plan-usos.vercel.app](https://prz-plan-usos.vercel.app).

Każdy push na `main` wdraża produkcję, a push na inną gałąź tworzy wdrożenie podglądowe.

> Uwaga: Standard Protection chroni tylko wdrożenia podglądowe. Żeby ukryć też produkcję, włącz **Settings → Deployment Protection → Vercel Authentication → All Deployments**.

Stara wersja w Pythonie jest w release `v1.0.0` i nie działa na Vercelu.

## Zmienne środowiskowe

Aplikacja uruchamia się bez zmiennych, ale na produkcji zalecane są Upstash Redis (trwały indeks USOS) oraz `CRON_SECRET`:

- **Upstash Redis (REST, bez paczek npm):** `UPSTASH_REDIS_REST_URL` i `UPSTASH_REDIS_REST_TOKEN` (albo `KV_REST_API_URL` i `KV_REST_API_TOKEN`, gdy baza jest podłączona przez Vercel Marketplace). Indeks USOS trafia pod klucz `usos_index` (~95 KB). Bez Redisa na Vercelu indeks zostaje tylko w pamięci kopii funkcji.
- **Cron:** `CRON_SECRET` — Vercel wysyła go automatycznie jako `Authorization: Bearer <CRON_SECRET>` przy wywołaniu `/api/cron/usos`. Bez `CRON_SECRET` endpoint crona na Vercelu zwraca `401`.
- **USOS i semestr (`PRZ_*` z [`src/config.js`](../src/config.js)):** `PRZ_USOS_BASE`, `PRZ_USOS_CYCLE`, `PRZ_SRC_BASE`, `PRZ_TTL`, `PRZ_FETCH_TIMEOUT`, `PRZ_DEFAULT_GROUP`, `PRZ_SEMESTER_LABEL`. Ustawisz je w **Settings → Environment Variables**. Frontend czyta semestr i domyślną grupę z `/api/config`, więc nie trzeba zmieniać plików w `public/`. Pełna tabela zmiennych: [`content/WLASNY-SERWER.md`](../content/WLASNY-SERWER.md#zmienne-środowiskowe).

## Jak działa na Vercelu

- **Routing**: `vercel.json` przepisuje `/api/*` na `/api/index?__path=*`, a `src/server/http.js` (`apiPath`) odtwarza z tego oryginalną ścieżkę. Działa na produkcji (test z 2026-11-24). Cron ma osobny plik `api/cron/usos.js` (`maxDuration: 60`), niezależny od rewrite.
- **Strony**: `cleanUrls` w `vercel.json`. `/raport` i `/docs` podają `raport.html` i `docs.html`, a `/index.html` przekierowuje (308) na `/`.
- **Cache**: odpowiedzi API mają `Cache-Control: public, max-age=60, s-maxage=600, stale-while-revalidate=3600`, a `/api/data-status` `public, max-age=0, s-maxage=60`. Błędy i `/api/cron/usos` mają `no-store`. Vercel zużywa `s-maxage`, więc klient widzi np. `public, max-age=60`. Większość zapytań obsługuje CDN, bez funkcji i bez PRZ.
- **Nagłówki**: CSP, `X-Content-Type-Options: nosniff` i `Referrer-Policy: no-referrer` są w `vercel.json` (strony) i w `SECURITY_HEADERS` w `src/server/http.js` (API). Obie wersje CSP muszą być takie same.
- **Dane i cron USOS**:
  - **Zajęcia z USOS**: `vercel.json` uruchamia cron `0 16 * * *` (UTC: 17:00 zimą, 18:00 latem, na planie Hobby z dokładnością do godziny) na `/api/cron/usos`. Indeks jest zapisywany w Upstash Redis, a kopie funkcji czytają go najwyżej raz na godzinę. Jeśli indeksu jeszcze nigdy nie było, pierwsze zapytanie buduje go na bieżąco. `usos.prz.edu.pl` nie wysyła certyfikatu pośredniego — jest dołączony w `src/server/usos-fetch.js`.
  - **Plany pielęgniarstwa UR**: ten sam cron sprawdza stronę UR i zapisuje sparsowane plany w Upstash Redis (klucze `ur_plans` i `ur_plan_<id>`). Zapytania `/api/ur/*` czytają je zawsze z Redisa i nie łączą się z UR. Dopóki cron ich nie zapisze (albo gdy Redis nie odpowiada), zapytania dostają kopię z `data/ur/`. Plany odświeżają się więc raz dziennie.
  - **Niedostępność i rezerwacje z FET (pbednarz)**: funkcja startuje z kopii w `data/` (dołączonej przez `includeFiles`). Gdy dane są starsze niż `PRZ_TTL` (domyślnie 10 minut), zapytanie pyta pbednarz o zmiany (limit `PRZ_FETCH_TIMEOUT`, domyślnie 5 s; po awarii kolejna próba po godzinie). Gdy pbednarz nie odpowiada, zostają stare dane, a `/api/data-status` pokazuje błąd w `errors`. Gdy nie ma indeksu USOS i nie da się go zbudować, działa sam plan FET.
- **Pliki**: dane użytkowników nigdy nie trafiają na serwer (raporty są tylko w `localStorage`). Na Vercelu funkcja nic nie zapisuje na dysk (lokalnie indeks USOS jest w `.cache/usos-index.json`).

Żeby zaktualizować kopię w `data/` i `data/usos/`, pobierz nowe pliki z PRZ/USOS, zrób commit i push. Każdy push to nowe wdrożenie.

## Sprawdzenie po wdrożeniu

```bash
B=https://prz-plan-usos.vercel.app
curl -s -D - -o /dev/null $B/api/slots | grep -i x-vercel-cache     # GET, drugie wywołanie: HIT (HEAD zawsze daje MISS)
curl -s $B/api/groups/1FSI-L5/gaps | head -3                        # JSON z "total" (rewrite działa)
curl -s $B/api/config                                               # semester_label, default_group, src_base
curl -s $B/api/data-status | head -5                                # "source": "usos" (albo "prz")
curl -s -o /dev/null -w '%{http_code}\n' $B/api/cron/usos           # 401 bez CRON_SECRET
curl -s -o /dev/null -w '%{http_code}\n' -X POST $B/api/x           # 405
curl -s -o /dev/null -w '%{http_code}\n' $B/api/nie-ma              # 404
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' $B/data/plan.html   # 308 na /data/plan (cleanUrls)
curl -s -o /dev/null -w '%{http_code}\n' $B/data/plan               # 404
curl -s -o /dev/null -w '%{http_code}\n' $B/src/config.js           # 404
```

Potem otwórz `/`, `/raport` i `/docs` w przeglądarce i sprawdź konsolę.

## Wynik testu produkcji (2026-11-24)

Adres: https://prz-plan-usos.vercel.app, commit `2b89408`. Sprawdzone przez `curl` i w prawdziwej przeglądarce (Brave przez Playwright).

Wynik: wszystko działa. Jedyny błąd w konsoli to `/favicon.ico` 404 (wtedy w `public/` nie było favicony; teraz strony wskazują `public/favicon.svg`).

- **Routing**: rewrite `/api/:path*` → `/api/index?__path=:path*` działa.
  - `/api/groups/1FSI-L5/gaps`: `total` 4.
  - `/api/scan?group=1FSI-L5&subject=Algebra&tag=Lab&day=Czwartek+A&any_room=1`: sala L.109, okienka 4 → 2, najlepszy termin Wtorek A 7:00, 7 kandydatów.
  - `/api/config`, `/api/slots`, `/api/exercise-groups`, `/api/teachers/{t}/timetable`, `/api/docs`, `/api`: 200, JSON.
- **Dane**: `/api/data-status` daje `source: "prz"`, `offline: false`, `errors: {}`.
- **Błędy**: `POST /api/x` → 405, `/api/nie-ma` → 404, `/api/groups/NIE-MA/gaps` → 404, `/api/scan?slot=x` → 400.
- **Pliki niepubliczne**: `/src/config.js`, `/content/API.md`, `/docs/DEPLOY.md`, `/AGENT_HANDOFF.md`, `/package.json` → 404. `/data/plan.html` → 308 na `/data/plan` (cleanUrls) → 404.
- **Pliki statyczne**: `/`, `/raport`, `/docs` → 200 `text/html`. `/index.html` → 308 na `/`. Moduły JS jako `application/javascript`. CSS i `woff2` działają.
- **Nagłówki** (strony i API): `Content-Security-Policy` taki sam jak `SECURITY_HEADERS`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`.
- **Cache**: klient widzi `Cache-Control: public, max-age=60`. Powtórzony GET daje `x-vercel-cache: HIT` (`age` ok. 124 s). HEAD (`curl -I`) za każdym razem dawał `MISS`, dlatego lista kontrolna używa GET.
- **Przeglądarka** (desktop 1400 px i telefon 390 px):
  - strona planu startuje z semestrem i grupą `1FSI-L5` z `/api/config`, 27 zajęć, pasek źródła „Dane z PRZ · 24.11 18:56”,
  - działają szczegóły zajęć, „Przenieś na planie”, chipy kandydatów z podglądem na siatce i mapa konfliktów „Kto blokuje?”,
  - zapis raportu otwiera `/raport?id=...`, raport ma 4 linki do źródeł PRZ, link `#r=` otwiera raport,
  - `/docs`: 5 grup w menu, 13 stron, sekcja 5.11 `/api/config`,
  - na telefonie działa widok agendy,
  - brak błędów JS.

Nie sprawdzone:

- ustawienia Vercel Authentication i Deployment Protection,
- zachowanie produkcji, gdy PRZ nie działa,
- czas zimnego startu funkcji.

## Ustalenia z dokumentacji Vercela

Stan na 2026-11-24.

- **Ścieżka po rewrite**: dokumentacja nie mówi, czy `req.url` w funkcji to ścieżka oryginalna, czy cel rewrite. Podaje tylko, że parametry nazwane trafiają do query stringa ([rewrites](https://vercel.com/docs/routing/rewrites)). Dlatego ścieżka idzie w `__path`, a handler obsługuje oba warianty. Potwierdzone na produkcji 2026-11-24.
- **Pliki statyczne**: preset `Other` używa `public/`, jeśli istnieje, i podaje tylko jego zawartość ([build](https://vercel.com/docs/builds/configure-a-build#output-directory)). `data/`, `src/`, `content/`, `docs/` i `tests/` nie są publiczne (na produkcji potwierdzone 404 dla `data/`, `src/`, `content/`, `docs/`, `AGENT_HANDOFF.md` i `package.json`; `tests/` nie sprawdzano).
- **Limity Hobby** ([hobby](https://vercel.com/docs/plans/hobby), [limitations](https://vercel.com/docs/functions/limitations)):
  - funkcja do 300 s (tu `api/index.js`: `maxDuration: 30`, `api/cron/usos.js`: `maxDuration: 60`), paczka do 250 MB,
  - cron: wywołania najwyżej raz dziennie, z dokładnością do godziny (stąd `0 16 * * *`),
  - miesięcznie 100 GB transferu, 1 000 000 wywołań funkcji, 1 000 000 zapytań CDN i 4 h aktywnego CPU,
  - po przekroczeniu projekt jest wstrzymywany.
- **Node.js** ([wersje](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)):
  - Vercel obsługuje 22.x, 24.x i 26.x,
  - `engines.node` w `package.json` (tu `24.x`) ma pierwszeństwo przed ustawieniem projektu,
  - handler ESM `export default function (req, res)` jest obsługiwany ([node-js](https://vercel.com/docs/functions/runtimes/node-js)).
- **Cache CDN** ([cdn-cache](https://vercel.com/docs/caching/cdn-cache)):
  - działa według `s-maxage` i `stale-while-revalidate`, dla GET i HEAD, bez `Authorization` i `Set-Cookie`, dla odpowiedzi do 10 MB (na produkcji HEAD dawał zawsze `MISS`, GET dawał `HIT`),
  - klucz zawiera query string ([purge](https://vercel.com/docs/caching/cdn-cache/purge)),
  - status pokazuje nagłówek `x-vercel-cache`.
- **Nagłówki i pliki**:
  - `headers` z `vercel.json` obejmują też funkcję, ale `Cache-Control` ustawiony przez funkcję ma pierwszeństwo,
  - importy ESM są dołączane automatycznie,
  - `data/**` i `content/**` (treść `/api/docs`) są dołączone jawnie przez `includeFiles`; `docs/` nie trafia do funkcji.
- **Ochrona wdrożeń** ([deployment-protection](https://vercel.com/docs/deployment-protection)): na Hobby jest Vercel Authentication, a ochrony hasłem nie ma.
