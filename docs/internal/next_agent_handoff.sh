#!/usr/bin/env bash
# =====================================================================================================
# NEXT AGENT HANDOFF — prz-plan-usos (stan na 2026-12-02, ok. 02:00; aktualizacja 2026-12-15)
# Uruchomienie: bash docs/internal/next_agent_handoff.sh  → sprawdza otwarte rzeczy w USOS (sekcja 5) i uruchamia testy.
# Pisz do właściciela po polsku, krótko, najpierw wynik. Szczegóły techniczne: docs/internal/AGENT_HANDOFF.md (sekcja USOS).
# =====================================================================================================
#
# 1. CEL I DECYZJE WŁAŚCICIELA
#    pbednarz (plany FET) może przestać działać, więc zajęcia mają pochodzić z publicznego USOS.
#    Decyzje (2026-12-02):
#    - zajęcia z USOS; z pbednarz tylko „-x-” (preferencje prowadzących) i rezerwacje „Zajęcia”;
#    - plan budowany raz dziennie o 17:00 i przy pierwszym uruchomieniu; strona tylko czyta gotowy plan;
#    - jeden cron 16:00 UTC (17:00 zimą, 18:00 latem);
#    - podgrupy z reguły: ćw./sem. n = laby 2n−1 i 2n, lab/projekt n = lab n
#      (docs/USOS-przypisanie-podgrup-lab-cwiczenia.md);
#    - „-x-” i rezerwacje z pbednarz blokują jako „X” i zawsze mają podane źródło;
#    - lokalnie plan zapisywany do pliku .cache/usos-index.json (wyjątek od zasady „nic na dysk”);
#    - hosting zostaje na Vercel Hobby, przechowywanie w Upstash Redis (free; Global Config odrzucony: 1 MB).
#      Odrzucone: GitHub Actions, VPS/Hetzner, Fly.io, Oracle, Vercel Blob (wymaga paczki npm).
#
# 2. ZROBIONE (2026-12-15: 97/97 testów, node --test)
#    - Parser USOS i budowanie planu z regułą podgrup: 40 tych samych podgrup co FET.
#    - Indeks USOS (src/server/usos-index.js):
#      - ~95 KB (wg docs/internal/AGENT_HANDOFF.md); odrzucany, gdy rocznik jest pusty albo ma < 50% zajęć poprzedniego;
#      - zapis do Upstash Redis albo do pliku;
#      - endpoint /api/cron/usos (CRON_SECRET) i zegar 17:00 Europe/Warsaw w server.js.
#    - Powód „pbednarz” (X) w skanie, z datą kopii. Źródła: linki do USOS (grupa, sala pokazSale,
#      osoba pokazOsobe) i do kopii pbednarz.
#    - Właściciel sprawdził stronę w przeglądarce: „działa git”.
#    - Dokumentacja: docs/internal/AGENT_HANDOFF.md, content/API.md, docs/USOS-przypisanie-podgrup-lab-cwiczenia.md.
#
# 3. GIT (aktualizacja 2026-12-15)
#    - Repo istnieje: github.com/cute-johnny/prz-plan-usos (prywatne, gałąź main), origin ustawiony.
#      Zmiany z 2026-12-02 są zacommitowane; późniejsze commity: zakładka „Pielęgniarstwo UR”
#      (plany Uniwersytetu Rzeszowskiego z Redis, odświeżane cronem), widok tygodniowy USOS (A/B),
#      wydajność (bootstrap API, cache SWR, leniwe moduły), strona /wersja i znaczek v1.0.0.
#    - Push na main wdraża produkcję: pytaj właściciela przed pushem.
#
# 4. DO ZROBIENIA NASTĘPNYM RAZEM (kolejność proponowana)
#    a) [ZROBIONE] Repo: github.com/cute-johnny/prz-plan-usos.
#    b) Vercel (właściciel robi w panelu; tokenów NIE wklejać do czatu):
#       - baza Upstash Redis (Frankfurt), zmienne UPSTASH_REDIS_REST_URL i UPSTASH_REDIS_REST_TOKEN;
#       - zmienne Production (Sensitive):
#         - CRON_SECRET: wygenerować w PowerShellu:
#           $b=[byte[]]::new(24); [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b | % { $_.ToString('x2') })
#       - najpierw deploy Preview, potem produkcja.
#    c) Po deployu sprawdzić:
#       - /api/data-status → usos.storage = "redis", brak errors;
#       - ręczne wywołanie crona z nagłówkiem Bearer CRON_SECRET → saved: true;
#       - po 16:00–16:59 UTC czy cron sam się uruchomił (Vercel → Cron Jobs → logi).
#    d) Znalezisko z uwb-sidepanel (sekcja 5): wygląda na publiczne (2026-12-15), pobierać plany naszych ~100 prowadzących
#       zamiast rezerwacji z pbednarz. Uwaga na limit 1 MB i obciążenie USOS: kilka stron naraz, z przerwami.
#    e) Plany sal z innych wydziałów: strona sali (katalog2/jednostki/pokazSale&sala_id=…) jest publiczna
#       i pokazuje zajęcia wszystkich wydziałów, ale wygląda na JEDEN tydzień. Sprawdzić, jak dostać A i B.
#    f) Drobne:
#       - README.md (linia ~45) i content/AI.md dalej opisują tylko pbednarz; dopisać USOS;
#       - sprawdzić, czy widoki planu prowadzącego i sali na stronie pokazują źródło X
#         (API daje source:"pbednarz" przy unavailable i rezerwacjach).
#
# 5. NIESPRAWDZONE / OTWARTE
#    - uwb-sidepanel na stronie osoby (np. pokazOsobe&os_id=52521): właściciel widzi tam plan prowadzącego.
#      2026-12-15 (curl bez logowania, ten skrypt): os_id=52521 → HTTP 200, uwb-sidepanel 3, timetable-entry 7;
#      os_id=105294 → HTTP 200, uwb-sidepanel 4, timetable-entry 26. Panel wygląda na PUBLICZNY.
#      Nie sprawdzono jeszcze, czy to pełny plan (oba tygodnie A/B, cały semestr) ani jak go parsować.
#      Osobna strona pokazPlanZajecPracownika bez logowania daje 403. USOS ma przerwę ok. 1:00–4:00.
#    - Ten skrypt: zwykły curl dawał HTTP 000 (błąd 60, brak certyfikatu pośredniego). Od 2026-12-15
#      używa --cacert z certyfikatami Node + GEANT TLS RSA 1 z src/server/usos-fetch.js.
#    - Vercel (z dokumentacji, nie przetestowane):
#      - czy cron przechodzi przez rewrite (dlatego jest osobny plik api/cron/usos.js);
#      - czy PATCH z kilkoma elementami to 1 zapis (Hobby: 100 zapisów/mies.; dokumentacja podaje raz 100, raz 250);
#      - czy teamId jest wymagany;
#      - co się dzieje po przekroczeniu 100 000 odczytów/mies.
#    - Przerwa USOS 1–4: start od zera w nocy → chwilowo sam plan FET, ponowna próba po godzinie.
#      Cron 16:00 UTC jest poza przerwą.
#
# 6. RYZYKA NA PRZYSZŁOŚĆ
#    - Certyfikat usos.prz.edu.pl ważny do 2027-05-31. Brakujący certyfikat pośredni GEANT TLS RSA 1
#      jest dołączony w src/server/usos-fetch.js. Po odnowieniu u innego wystawcy pobieranie może paść
#      (widać w errors.index_build w /api/data-status).
#    - Nowy semestr (luty 2027): nowe USOS_GROUPS (lato = semestry parzyste) i PRZ_USOS_CYCLE
#      w src/config.js. Stare kody dadzą puste roczniki → indeks odrzucony (stary zostaje).
#    - Reguła podgrup może przestać pasować, jeśli wydział podzieli grupy inaczej. Sprawdzić na nowym FET.
#
# 7. POMOCE
#    - Sesja Claude na Linuksie właściciela (Remote Control, nazwa zmienia się, np. „CLAUDE.md review”):
#      robiła research hostingu. Wiadomości mogą wymagać zatwierdzenia u właściciela.
#    - Kopie stron USOS z 2026-12-02 do testów offline: data/usos/*.html.
#    - Serwer lokalny: npm start (port 8000); offline: PRZ_OFFLINE=1 npm start.
# =====================================================================================================

set -u
cd "$(dirname "$0")/../.."   # katalog główny repozytorium

# usos.prz.edu.pl nie wysyła certyfikatu pośredniego (GEANT TLS RSA 1), więc zwykły curl kończy się
# błędem 60 (HTTP 000). Budujemy ten sam zestaw CA co aplikacja: tls.rootCertificates z Node + certyfikat
# pośredni z src/server/usos-fetch.js. Weryfikacja TLS zostaje włączona.
CA_FILE=$(mktemp)
trap 'rm -f "$CA_FILE"' EXIT
node -e "process.stdout.write(require('node:tls').rootCertificates.join('\n') + '\n')" > "$CA_FILE"
sed -n '/-----BEGIN CERTIFICATE-----/,/-----END CERTIFICATE-----/p' src/server/usos-fetch.js >> "$CA_FILE"

check_person() {
  local id=$1 f code
  f=$(mktemp)
  code=$(curl -s --cacert "$CA_FILE" --max-time 20 -o "$f" -w '%{http_code}' \
    "https://usos.prz.edu.pl/kontroler.php?_action=katalog2/osoby/pokazOsobe&os_id=$id")
  echo "osoba os_id=$id: HTTP $code, $(wc -c < "$f") B," \
    "uwb-sidepanel: $(grep -c 'uwb-sidepanel' "$f"), timetable-entry: $(grep -c '<timetable-entry' "$f")"
  rm -f "$f"
}

echo "== Strony osób w USOS (punkt 5; oczekiwane po 4:00: HTTP 200 i liczby > 0) =="
check_person 52521   # Stagraczyński Stefan
check_person 105294  # Inglot Michał

echo "== Testy =="
node --test 2>&1 | grep -E '^ℹ (tests|pass|fail)'

echo "== Git =="
git remote -v | head -1 | grep . || echo "brak remote (oczekiwany origin: github.com/cute-johnny/prz-plan-usos)"
git status --short | wc -l | xargs echo "zmienionych/nowych plików:"
