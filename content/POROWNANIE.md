# Porównanie z innymi planami

Plan zajęć PRZ nie zastępuje oficjalnych planów uczelni. Korzysta z ich danych i dodaje to, czego tam nie ma: liczenie okienek i szukanie lepszych terminów. Ta strona pomaga zdecydować, kiedy użyć której strony.

> Uwaga: oficjalnym źródłem planu jest USOSweb PRZ. Ta aplikacja odświeża dane raz dziennie, więc w razie wątpliwości sprawdź oryginał (link „Oryginał na PRZ” pod planem).

## W skrócie

| | USOSweb PRZ | Plan FET na stronie PRZ | Plan zajęć PRZ (ta aplikacja) |
| --- | --- | --- | --- |
| Rola | oficjalny system uczelni | opublikowane tabele planu wydziału | nakładka na oba źródła |
| Plan grupy | tak | tak (podgrupy) | tak, tygodnie A i B w jednej siatce |
| Plan prowadzącego | tak (strona osoby) | tak | tak |
| Plan sali | nie sprawdzano | tak | tak |
| Niedostępność prowadzących i sal (`-x-`) | — | tak | tak, jako blokada w szukaniu terminów |
| Liczenie okienek | — | — | tak, także dla każdej podgrupy |
| Szukanie wolnego terminu | — | — | tak, z powodem każdej blokady |
| Raport z propozycją zmiany | — | — | tak, zapisany w przeglądarce, z linkiem |
| Plany Pielęgniarstwa UR | — | — | tak, w osobnej zakładce |
| API dla programów i agentów AI | — | — | tak, JSON tylko do odczytu |
| Aktualność | na bieżąco | na bieżąco | USOS raz dziennie (17:00), plan FET co 10 minut |

Kreska oznacza, że tej funkcji nie ma w publicznych stronach, z których korzysta aplikacja (w USOSweb to plany grup przedmiotów i strony osób). Zalogowani użytkownicy USOSweb mogą widzieć więcej.

## Kiedy użyć której strony

- **Chcesz mieć pewność, gdzie i kiedy są zajęcia:** USOSweb PRZ.
- **Sprawdzasz, czy prowadzący albo sala są w danym czasie niedostępni:** plan FET albo ta aplikacja (blokada `X` w mapie „Kto blokuje?”).
- **Szukasz terminu na przeniesienie zajęć albo chcesz mniej okienek:** ta aplikacja. Wynik to propozycja do uzgodnienia z dziekanatem albo prowadzącym.
- **Potrzebujesz danych planu w programie:** API tej aplikacji (rozdział [Endpointy](#5-endpointy)).

## Czego ta aplikacja nie robi

- Nie zmienia planu w USOS i nie wysyła nigdzie propozycji. Raport trzeba przekazać samemu.
- Nie zna pojemności ani wyposażenia sal.
- Nie widzi zajęć, których nie ma w opublikowanych planach (np. konsultacji ani rezerwacji spoza planu FET).
- Obsługuje roczniki WMiFS z ustawień (`USOS_GROUPS` w `src/config.js`) oraz kierunek Pielęgniarstwo UR.

Pełna lista ograniczeń: rozdział [Ograniczenia i znane problemy](#10-ograniczenia-i-znane-problemy).
