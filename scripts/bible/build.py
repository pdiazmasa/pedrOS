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

groups, books, readings, texts = [], [], [], {}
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
        words = sum(len(r[2].split()) for r in rows)
        assert words <= 1800, (book, ref, words)
        rid = f'{book}-{ref.replace(":", ".")}'
        readings.append({'id': rid, 'book': book, 'ref': re.sub(r':', ',', ref), 'title': title,
                         'minutes': max(1, round(words / 190)), **({'note': note[0]} if note else {})})
        texts.setdefault(book, {})[rid] = rows

# Orden de lectura: tres hilos entrelazados en proporción, para alternar sin perder la continuidad.
threads = [
    ['LUK', 'ACT', 'JHN', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL', '1TH', 'MAT', '1TI', '2TI', 'PHM', 'HEB', 'JAS', '1PE', '1JN', 'MRK', 'REV'],
    [b['id'] for b in books if b['group'] in ('Pentateuco', 'Libros históricos', 'Profetas')],
    [b['id'] for b in books if b['group'] == 'Sabiduría y salmos'],
]
assert sorted(sum(threads, [])) == sorted(b['id'] for b in books)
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
for book, data in texts.items():
    (out / f'{book}.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(order[:12])
for g in groups:
    print(g, sum(1 for r in readings if next(b for b in books if b['id'] == r['book'])['group'] == g))
