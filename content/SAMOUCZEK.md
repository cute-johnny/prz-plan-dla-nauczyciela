# Samouczek: pierwsze 10 minut

Ten samouczek prowadzi krok po kroku przez najważniejsze funkcje aplikacji na przykładzie grupy `1FSI-L5`. Na końcu będziesz mieć zapisaną propozycję przeniesienia zajęć, która zmniejsza liczbę okienek w planie.

Potrzebujesz działającej aplikacji: wersji online albo lokalnego serwera (`node server.js 8000`, potem `http://localhost:8000`). Uruchomienie opisuje strona [Własny serwer](#wlasny-serwer).

## Krok 1: otwórz plan grupy

1. Otwórz stronę główną aplikacji. Na start widać plan grupy domyślnej `1FSI-L5` (1. rok, kierunek FSI, podgrupa laboratoryjna 5).
2. Kliknij przycisk z nazwą grupy nad planem. Grupę znajdziesz wyszukiwarką (skrót klawiszowy `/`) albo listami **Rok**, **Kierunek** i **Grupa**.
3. Wybierz z powrotem `1FSI-L5`. Aplikacja zapamięta wybór w tej przeglądarce.

Plan to siatka tygodnia. Przełącznik **Oba tygodnie / A / B** pokazuje tydzień nieparzysty (A), parzysty (B) albo oba naraz. Na telefonie zamiast siatki jest lista zajęć z bieżącego dnia.

## Krok 2: znajdź okienka

Okienko to przerwa między zajęciami w ciągu jednego dnia. Aplikacja zaznacza je na planie i liczy dla całego tygodnia.

1. Spójrz na zaznaczone przerwy między zajęciami. Każda to jedno okienko.
2. Kliknij dowolne zajęcia, żeby otworzyć okno szczegółów: przedmiot, rodzaj zajęć, prowadzący, sala, termin i linki do oryginalnych tabel planu na stronie PRZ.

Dla grupy ćwiczeniowej (np. `1FSI-C3`) aplikacja liczy okienka każdej podgrupy osobno.

## Krok 3: przenieś zajęcia na lepszy termin

1. Kliknij zajęcia, które chcesz przenieść, np. laboratorium z algebry.
2. W oknie szczegółów kliknij **Przenieś na planie**. Aplikacja sprawdza wtedy każdy możliwy termin w tygodniu.
3. Nad planem pojawia się pasek przenoszenia z propozycjami. Najpierw są terminy, które zmniejszają liczbę okienek, potem terminy bez zmian. Te same terminy widać na siatce jako podgląd.
4. Najedź na propozycję, żeby zobaczyć szczegóły, i kliknij ją, żeby ją wybrać. Pasek pokaże zmianę liczby okienek i listę wolnych sal pogrupowaną po budynkach.

Termin może być zablokowany przez inne zajęcia grupy, grupę wspólną (np. wykład całego roku), prowadzącego, salę albo niedostępność wpisaną w planie PRZ.

## Krok 4: sprawdź, kto blokuje termin

1. Kliknij **Kto blokuje?**. Otworzy się mapa wszystkich terminów: wiersze to godziny, kolumny to dni.
2. Liczba w polu mówi, o ile zmieni się liczba okienek po przeniesieniu zajęć na ten termin.
3. Włącz **Pokaż, kto blokuje**. Zajęte pola dostaną litery z powodem blokady:

| Litera | Powód |
| --- | --- |
| G | zajęcia tej samej grupy |
| W | grupa wspólna, np. wykład |
| P | prowadzący ma wtedy inne zajęcia |
| S | sala jest zajęta |
| X | niedostępność albo rezerwacja z planu PRZ |
| 7 | zajęcia zaczynałyby się o 7:00 |

## Krok 5: zmień opcje wyszukiwania

W pasku przenoszenia kliknij **Opcje**. Każda zmiana od razu liczy propozycje od nowa:

- **Szukaj też w innych salach**: sale z tym samym oznaczeniem budynku.
- **Szukaj we wszystkich salach**: każda sala z planu.
- **Ten sam termin w tygodniu A i B**: zajęcia odbywają się co tydzień.
- **Bez zajęć o 7:00**: pomija najwcześniejsze terminy.
- **Sprawdź grupy wspólne**: uwzględnia okienka innych grup, które mają te same zajęcia. Po wyłączeniu aplikacja pokazuje ostrzeżenie.

Jeśli jakieś zajęcia się nie odbędą (np. odwołany wykład), otwórz je i kliknij **Oznacz jako odwołane**. Aplikacja pominie je w wyszukiwaniu, a krzyżyk przy ich nazwie nad planem przywraca je z powrotem.

## Krok 6: zapisz propozycję

1. Wybierz najlepszy termin i kliknij **Zapisz propozycję**.
2. Przejdź na stronę **Raporty** (`/raport`). Zobaczysz raport: wybrany termin, zmianę liczby okienek i dowody, czyli zapisane odpowiedzi API.
3. Raport możesz wyeksportować do pliku (**Eksportuj**) albo wczytać plik od kogoś innego (**Importuj**).

> Uwaga: raporty są zapisane tylko w tej przeglądarce i nie trafiają na serwer. Po wyczyszczeniu danych przeglądarki znikną, więc ważne raporty wyeksportuj.

## Krok 7: zajrzyj do planów pielęgniarstwa

1. Kliknij w nagłówku **Pielęgniarstwo UR**.
2. Wybierz plan (np. I stopień, 1 rok) i grupę.
3. Strzałkami przełączaj tygodnie, a na studiach niestacjonarnych zjazdy (piątek–niedziela).

Ta zakładka tylko pokazuje plany Uniwersytetu Rzeszowskiego. Nie liczy okienek i nie szuka terminów.

## Co dalej po samouczku

- **Jak to działa:** skąd są dane i jak aplikacja liczy propozycje. Strona [Jak to działa](#jak-to-dziala).
- **Pytania:** [Najczęstsze pytania](#faq) i [Porównanie z innymi planami](#porownanie).
- **Uruchomienie u siebie:** laptop, Docker albo serwer. Strona [Własny serwer](#wlasny-serwer).
- **To samo przez API:** każdy krok samouczka ma odpowiednik w API, np. `GET /api/groups/1FSI-L5/gaps` (okienka) i `GET /api/scan` (propozycje terminów). Rozdział [Endpointy](#5-endpointy) i gotowe polecenia w rozdziale [Przykłady](#11-przykłady).
