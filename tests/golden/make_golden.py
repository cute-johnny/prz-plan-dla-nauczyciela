"""Zapisuje wyniki starego app/prz_api.py (commit 80679bf) na danych z data/, bez sieci.

Katalog app/ został usunięty. Żeby wygenerować wzorce od nowa, przywróć go na chwilę:
  git checkout 80679bf -- app && python3 -I -X utf8 tests/golden/make_golden.py && git rm -rq --cached app && rm -rf app
Wynik (tests/golden/*.json) jest wzorcem dla testów nowej implementacji w JS.
"""
import json, os, sys
from urllib.parse import parse_qs, quote, urlencode

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import prz_api as P  # noqa: E402  (import tylko parsuje data/*.html, refresh_data() nie jest wołane)

OUT = os.path.dirname(os.path.abspath(__file__))

def call(path, query=()):
    """Wynik route() dla ścieżki i listy par (klucz, wartość), tak jak dla zapytania HTTP."""
    qs = urlencode(list(query))
    return dict(path=path, query=qs, response=P.route(path, parse_qs(qs)))

def dump(name, obj):
    with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=0, sort_keys=True)
        f.write('\n')

SCANS = [
    ('algebra_lab_any_room', [('group', '1FSI-L5'), ('subject', 'Algebra'), ('tag', 'Lab'), ('day', 'Czwartek A'), ('any_room', '1')]),
    ('algebra_lab_same_room', [('group', '1FSI-L5'), ('subject', 'Algebra'), ('tag', 'Lab'), ('day', 'Czwartek A')]),
    ('fizyka_cw_both_weeks', [('group', '1FSI-L5'), ('subject', 'Fizyka'), ('tag', 'Ćwiczenia'), ('day', 'Piątek A'), ('both_weeks', '1')]),
    ('algebra_lab_ignore', [('group', '1FSI-L5'), ('subject', 'Algebra'), ('tag', 'Lab'), ('day', 'Czwartek A'), ('any_room', '1'),
                            ('ignore', 'Czwartek A|Elementy metrologii'), ('ignore', 'Wtorek|Wstęp'), ('ignore', 'nie ma takich zajęć')]),
    ('fizyka_wyklad_shared', [('group', '1FSI-L5'), ('subject', 'Fizyka'), ('tag', 'Wykład'), ('day', 'Poniedziałek A'), ('avoid_early', '1')]),
    ('fizyka_wyklad_shared_off', [('group', '1FSI-L5'), ('subject', 'Fizyka'), ('tag', 'Wykład'), ('day', 'Poniedziałek A'), ('shared', '0')]),
    ('rysz_two_teachers', [('group', '1FSU-L1'), ('subject', 'Wybrane zagadnienia'), ('tag', 'Ćwiczenia'), ('day', 'Wtorek B'), ('any_room', '1')]),
    ('rysz_no_room', [('group', '1FSU-L1'), ('subject', 'Wyzwania'), ('tag', 'Projekt'), ('day', 'Poniedziałek A'), ('any_room', '1')]),
    ('slot_exact', [('group', '1FSI-L5'), ('day', 'Piątek B'), ('slot', '6')]),
    ('activity_not_found', [('group', '1FSI-L5'), ('subject', 'Nie ma takiego przedmiotu')]),
    ('group_not_found', [('group', 'XYZ')]),
]

def main():
    dump('lists.json', dict(
        api_groups=call('/api/groups'), api_teachers=call('/api/teachers'), api_rooms=call('/api/rooms'),
        api_slots=call('/api/slots'),
        api_sources=call('/api/sources', [('group', '1FSI-L5'), ('teacher', 'Król Karolina (FD)'), ('room', 'L.109'), ('room', 'brak')])))
    dump('groups.json', {g: dict(timetable=call('/api/groups/%s/timetable' % quote(g))['response'],
                                 gaps=call('/api/groups/%s/gaps' % quote(g))['response']) for g in sorted(P.PLAN)})
    dump('teachers.json', {t: call('/api/teachers/%s/timetable' % quote(t))['response'] for t in sorted(P.TEACH)})
    dump('rooms.json', {r: call('/api/rooms/%s/timetable' % quote(r))['response'] for r in sorted(P.ROOMS)})
    scans = {}
    for name, q in SCANS:
        scans[name] = call('/api/scan', q)
        scans[name + '__move_candidates'] = call('/api/move-candidates', q)
    dump('scans.json', scans)

if __name__ == '__main__':
    main()
