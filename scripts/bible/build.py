"""Genera src/bible/plan.json y public/bible/*.json a partir de readings.txt.

Uso: python3 build.py vref.txt spa-spablm.txt
Texto: «Santa Biblia libre para el mundo» (ebible.org/spablm), de dominio público,
obtenido de github.com/BibleNLP/ebible. El texto no se modifica.
"""
import json, re, sys
from pathlib import Path

here = Path(__file__).parent
root = here.parents[1]
refs = open(sys.argv[1], encoding='utf-8').read().splitlines()
text = open(sys.argv[2], encoding='utf-8').read().splitlines()
verses = {}
for ref, line in zip(refs, text):
    if line.strip() and line.strip() != '<range>':
        book, cv = ref.split()
        verses.setdefault(book, {})[tuple(map(int, cv.split(':')))] = line.strip()

groups, books, parts = [], [], {}
for raw in open(here / 'readings.txt', encoding='utf-8'):
    line = raw.strip()
    if not line:
        continue
    if line[0] == '@':
        groups.append(line[1:])
    elif line[0] == '#':
        code, name, intro = line[1:].split('|')
        books.append({'id': code, 'name': name, 'intro': intro, 'group': groups[-1]})
    else:
        ref, title, *note = line.split('|')
        c1, v1, c2, v2 = re.fullmatch(r'(\d+):(\d+)-(?:(\d+):)?(\d+)', ref).groups()
        start, end = (int(c1), int(v1)), (int(c2 or c1), int(v2))
        book = books[-1]['id']
        rows = [[c, v, t] for (c, v), t in sorted(verses[book].items()) if start <= (c, v) <= end]
        assert rows and (rows[0][0], rows[0][1]) == start and (rows[-1][0], rows[-1][1]) == end, (book, ref, rows[:1], rows[-1:])
        parts.setdefault(book, []).append({'ref': ref, 'start': start, 'end': end, 'title': title, 'note': note[0] if note else None,
                                           'verses': rows, 'words': sum(len(r[2].split()) for r in rows)})

# Capítulos que se leen enteros, además de los pasajes de readings.txt. Se deja fuera lo árido:
# censos, genealogías, medidas, leyes repetidas y lo que un libro copia de otro.
CHAPTERS = {
    'GEN': '1-4 6-9 11-13 15-19 21-22 24-25 27-33 35 37 39-50', 'EXO': '1-17 19-20 24 32-34', 'LEV': '19', 'NUM': '11-14 20-24', 'DEU': '4-8 29-32 34',
    'JOS': '1-8 23-24', 'JDG': '2-4 6-8 11 13-16', 'RUT': '*', '1SA': '1-20 24 26 28 31', '2SA': '1-2 5-7 9 11-19', '1KI': '1-3 5 8-13 17-22',
    '2KI': '1-7 9 11 17-20 22-25', '1CH': '17 28-29', '2CH': '7 20 36', 'EZR': '1 3 6-7', 'NEH': '1-2 4-6 8', 'TOB': '*', 'JDT': '8-13 16', 'EST': '*',
    '1MA': '1-4', '2MA': '6-8 12 15', 'JOB': '1-14 19 23 28-31 38-42', 'PSA': '1-52 54-69 71-107 109-150', 'PRO': '1-4 8-9 15-16 25 30-31', 'ECC': '*', 'SNG': '*',
    'WIS': '1-13 16 18', 'SIR': '1-7 17 24 28 34 39 42-44 51', 'ISA': '1-12 25-26 30 35 38 40-66', 'JER': '1-9 11-20 23 29-33 36-38', 'LAM': '*', 'BAR': '3-5',
    'EZK': '1-3 11 16 18 33-37 43 47', 'DAN': '*', 'HOS': '*', 'JOL': '*', 'AMO': '*', 'OBA': '*', 'JON': '*', 'MIC': '*', 'NAM': '*', 'HAB': '*',
    'ZEP': '*', 'HAG': '*', 'ZEC': '1-4 7-14', 'MAL': '*',
}  # el Nuevo Testamento, entero
WPM, MAX, DAYS = 190, 10, 365
PIECE = 3.5  # minutos de cada trozo en que se parte un capítulo largo, para poder repartirlo


def chapters_of(book):
    everything = sorted({c for c, _ in verses[book]})
    spec = CHAPTERS.get(book, '*')
    if spec == '*':
        return everything
    chosen = set()
    for item in spec.split():
        a, _, b = item.partition('-')
        chosen |= set(range(int(a), int(b or a) + 1))
    return [c for c in everything if c in chosen]


def passage(rows, title=None, note=None):
    return {'start': (rows[0][0], rows[0][1]), 'end': (rows[-1][0], rows[-1][1]), 'title': title, 'note': note, 'verses': rows, 'words': sum(len(r[2].split()) for r in rows)}


def complete(book):
    """Pasajes con título más el resto de los capítulos elegidos, en orden."""
    titled = [passage(p['verses'], p['title'], p['note']) for p in parts.get(book, [])]
    used = {(c, v) for p in titled for c, v, _ in p['verses']}
    out = list(titled)
    for chapter in chapters_of(book):
        runs, previous = [], None
        for (c, v), text in sorted(verses[book].items()):
            if c != chapter:
                continue
            if (c, v) not in used:
                if previous is None:
                    runs.append([])
                runs[-1].append([c, v, text])
                previous = v
            else:
                previous = None
        for run in runs:
            words = sum(len(r[2].split()) for r in run)
            count = max(1, round(words / (PIECE * WPM)))
            piece, done, total = [], 0, 0
            for row in run:
                piece.append(row)
                total += len(row[2].split())
                if total >= words * (done + 1) / count - 1e-6:
                    out.append(passage(piece))
                    piece, done = [], done + 1
            if piece:
                out.append(passage(piece))
    return sorted(out, key=lambda p: p['start'])


def grouped(items, ideal):
    """Reparte los pasajes de un libro buscando que todas las lecturas duren parecido."""
    best = [(0, [])] + [None] * len(items)
    for end in range(1, len(items) + 1):
        for begin in range(end - 1, -1, -1):
            minutes = sum(p['words'] for p in items[begin:end]) / WPM
            if minutes > MAX and end - begin > 1:
                break
            # Mejor no empezar una lectura a mitad de capítulo.
            split = 0 if items[begin]['title'] or items[begin]['start'][1] == 1 else 2
            cost = best[begin][0] + (minutes - ideal) ** 2 + split
            if best[end] is None or cost < best[end][0]:
                best[end] = (cost, best[begin][1] + [items[begin:end]])
    return best[-1][1]


def joined(group):
    """Une los trozos seguidos sin título en uno solo."""
    out = []
    for p in group:
        last = out[-1] if out else None
        follows = last and last['book'] == p['book'] and (
            (p['start'][0], p['start'][1] - 1) == last['end'] or (p['start'][1] == 1 and p['start'][0] == last['end'][0] + 1))
        if last and follows and not last['title'] and not p['title']:
            out[-1] = {**last, 'end': p['end'], 'verses': last['verses'] + p['verses'], 'words': last['words'] + p['words']}
        else:
            out.append(p)
    return out


# Los libros muy breves se leen juntos: solos darían para uno o dos minutos.
BUNDLES = [
    ('1 y 2 Crónicas', ['1CH', '2CH']),
    ('Abdías y Jonás', ['OBA', 'JON']),
    ('Tito y Filemón', ['TIT', 'PHM']),
    ('Cartas de Juan y Judas', ['1JN', '2JN', '3JN', 'JUD']),
]
names = {b['id']: b['name'] for b in books}
parts = {b['id']: complete(b['id']) for b in books}
for b in books:
    parts[b['id']][0]['intro'] = b.pop('intro')
    for part in parts[b['id']]:
        part['book'] = b['id']
for name, (first, *rest) in BUNDLES:
    next(b for b in books if b['id'] == first)['name'] = name
    books = [b for b in books if b['id'] not in rest]
    for other in rest:
        parts[first] += parts.pop(other)

if '--stats' in __import__('sys').argv:
    print({k: round(sum(p['words'] for p in v) / WPM) for k, v in parts.items()}, sum(p['words'] for v in parts.values() for p in v) / WPM)
# Se ajusta la duración ideal hasta que salgan justo 365 lecturas.
low, high = 3.0, 10.0
for _ in range(60):
    ideal = (low + high) / 2
    plan = {b['id']: grouped(parts[b['id']], ideal) for b in books}
    total = sum(len(g) for g in plan.values())
    if total == DAYS:
        break
    low, high = (ideal, high) if total > DAYS else (low, ideal)
print('ideal', round(ideal, 2), 'min →', total)
assert total == DAYS


def verse_ref(p):
    (c1, v1), (c2, v2) = p['start'], p['end']
    return f'{c1},{v1}-{v2}' if c1 == c2 else f'{c1},{v1}-{c2},{v2}'


def place(group):
    """«Lucas 1», «Isaías 11-12, 25-26» o «Abdías 1 · Jonás 1-4»."""
    out = []
    for code in dict.fromkeys(p['book'] for p in group):
        runs = []
        for c in sorted({v[0] for p in group if p['book'] == code for v in p['verses']}):
            if runs and runs[-1][1] == c - 1:
                runs[-1][1] = c
            else:
                runs.append([c, c])
        out.append(names[code] + ' ' + ', '.join(f'{a}-{b}' if b != a else str(a) for a, b in runs))
    return ' · '.join(out)


readings, texts = [], {}
for book in (b['id'] for b in books):
    several = len({p['book'] for p in parts[book]}) > 1
    for group in map(joined, plan[book]):
        (c, v), last = group[0]['start'], group[-1]
        rid = f"{group[0]['book']}-{c}.{v}-{'' if last['book'] == group[0]['book'] else last['book'] + '-'}{last['end'][0]}.{last['end'][1]}"
        titles = [p['title'] for p in group if p['title']]
        readings.append({'id': rid, 'book': book, 'place': place(group), **({'title': ' · '.join(titles)} if titles else {}),
                         'minutes': max(1, round(sum(p['words'] for p in group) / WPM))})
        texts.setdefault(book, {})[rid] = [
            {**({'title': p['title']} if p['title'] else {}), 'ref': f"{names[p['book']]} {verse_ref(p)}",
             **({'intro': p['intro']} if p.get('intro') else {}), **({'note': p['note']} if p['note'] else {}), 'verses': p['verses']} for p in group]

# Orden de lectura: tres hilos entrelazados en proporción, para alternar sin perder la continuidad.
threads = [
    ['LUK', 'ACT', 'JHN', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL', '1TH', '2TH', 'MAT', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAS', '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'MRK', 'REV'],
    [b['id'] for b in books if b['group'] in ('Pentateuco', 'Libros históricos', 'Profetas')],
    [b['id'] for b in books if b['group'] == 'Sabiduría y salmos'],
]
known = {b['id'] for b in books}
assert known <= set(sum(threads, []))
threads = [[b for b in thread if b in known] for thread in threads]
keyed = []
for n, thread in enumerate(threads):
    ids = [r['id'] for b in thread for r in readings if r['book'] == b]
    keyed += [((i + 0.5) / len(ids), n, x) for i, x in enumerate(ids)]
order = [x for _, _, x in sorted(keyed)]

assert len({r['id'] for r in readings}) == len(readings)
print(len(readings), 'lecturas;', sum(r['minutes'] for r in readings) // len(readings), 'min de media; máximo', max(r['minutes'] for r in readings))
(root / 'src/bible/plan.json').write_text(json.dumps({'groups': groups, 'books': books, 'readings': readings, 'order': order}, ensure_ascii=False), encoding='utf-8')
out = root / 'public/bible'
out.mkdir(parents=True, exist_ok=True)
for old in out.glob('*.json'):
    old.unlink()
for book, data in texts.items():
    (out / f'{book}.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(order[:12])
for g in groups:
    print(g, sum(1 for r in readings if next(b for b in books if b['id'] == r['book'])['group'] == g))
print('cortas:', [(r['id'], r['minutes']) for r in readings if r['minutes'] < 4])
