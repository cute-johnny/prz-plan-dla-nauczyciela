# Najczęstsze pytania

Krótkie odpowiedzi na pytania, które padają najczęściej. Każda odpowiedź prowadzi do strony ze szczegółami.

## Korzystanie z aplikacji

### Czy to oficjalny plan uczelni?

Nie. Oficjalny plan jest w USOSweb PRZ. Ta aplikacja czyta publiczne plany USOS i planu FET na stronie PRZ, a potem dodaje liczenie okienek i szukanie terminów. Różnice opisuje strona [Porównanie z innymi planami](#porownanie).

### Czy mogę tu zmienić plan zajęć?

Nie. Aplikacja tylko pokazuje plan i proponuje terminy. Zapisaną propozycję (raport) trzeba samemu przekazać dziekanatowi albo prowadzącemu, np. jako plik z przycisku **Eksportuj** na stronie **Raporty**.

### Jak aktualne są dane?

Zajęcia z USOS są odświeżane raz dziennie o 17:00, a niedostępność i rezerwacje z planu FET co 10 minut, gdy ktoś korzysta z aplikacji. Pod planem widać, skąd są dane i z kiedy. Szczegóły: rozdział [Źródła danych i odświeżanie](#3-źródła-danych-i-odświeżanie).

### Co oznaczają tygodnie A i B?

Tydzień A to tygodnie nieparzyste w USOS, a tydzień B to tygodnie parzyste. Przełącznik **Oba tygodnie / A / B** nad planem pokazuje jeden z nich albo oba naraz.

### Czym jest okienko?

To przerwa między zajęciami w ciągu jednego dnia. Aplikacja zaznacza okienka na planie i podaje, o ile zmieni się ich liczba po przeniesieniu zajęć. Sposób liczenia opisuje rozdział [Algorytmy](#6-algorytmy).

### Dlaczego nie ma mojego kierunku?

Aplikacja obsługuje roczniki ustawione w `USOS_GROUPS` w pliku `src/config.js` (kierunki WMiFS) oraz Pielęgniarstwo UR w osobnej zakładce. Inny kierunek można dodać kodem jego grupy przedmiotów z USOS.

### Gdzie są moje raporty i czy ktoś je widzi?

Tylko w Twojej przeglądarce (`localStorage`). Serwer ich nie dostaje. Po wyczyszczeniu danych przeglądarki raporty znikają, więc ważne raporty wyeksportuj do pliku.

### Czy aplikacja zbiera dane o użytkownikach?

Nie. Nie ma logowania, ciasteczek ani narzędzi analitycznych, a API przyjmuje tylko zapytania do odczytu. Ustawienia (wybrana grupa, motyw) zostają w przeglądarce.

## Uruchomienie i hosting

### Czego potrzebuję, żeby uruchomić ją u siebie?

Tylko Node.js 24. Nie ma `npm install`, kroku build ani bazy danych. Najszybsza droga jest na początku strony [Własny serwer](#wlasny-serwer).

### Czy potrzebuję bazy danych?

Nie. Na własnym serwerze dane (ok. 0,5 MB) trafiają do plików w katalogu `.cache/`. Upstash Redis jest potrzebny tylko na Vercelu, który nie ma trwałego dysku. Szczegóły: [Czy potrzebna jest baza danych?](#czy-potrzebna-jest-baza-danych)

### Czy działa bez internetu?

Tak, z `PRZ_OFFLINE=1`. Używa wtedy kopii planów zapisanej w repozytorium (`data/`), która może być starsza niż bieżący plan.

### Jak sprawdzić, czy wszystko działa?

Otwórz `/api/data-status`. Pole `source` mówi, skąd są dane (`usos` to normalna praca), a pole `errors` pokazuje problemy ze źródłami. Testy uruchomisz poleceniem `node --test`.

### Co zrobić, gdy coś nie działa?

Zacznij od tabeli [Rozwiązywanie problemów](#rozwiązywanie-problemów) na stronie „Własny serwer”. Najczęstsze przyczyny to za stara wersja Node.js, zajęty port i brak połączenia z USOS.
