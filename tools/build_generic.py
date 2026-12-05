"""Φτιάχνει τη λίστα πρώτων υλών (site/data/generic.json) από το generic_foods.txt.
Τιμές ανά 100 g (ή 100 ml για υγρά). Πηγή: USDA SR Legacy, ή χειροκίνητες τιμές από ελληνικές ετικέτες.
Χρήση: python tools/build_generic.py <usda_sr.json> <έξοδος.json>"""
import json, sys, re
from pathlib import Path

usda = json.load(open(sys.argv[1]))
descs = list(usda.values())
CATS = {'veg':'Λαχανικά','fruit':'Φρούτα','leg':'Όσπρια','grain':'Δημητριακά & ζυμαρικά','bread':'Ψωμί & αρτοσκευάσματα',
        'meat':'Κρέας & πουλερικά','deli':'Αλλαντικά','fish':'Ψάρια & θαλασσινά','dairy':'Γάλα & γιαούρτι','cheese':'Τυριά',
        'egg':'Αυγά','fat':'Λάδια & λίπη','nuts':'Ξηροί καρποί & σπόροι','sweet':'Γλυκά & σνακ','drink':'Ροφήματα & αναψυκτικά','alc':'Αλκοολούχα ποτά',
        'sauce':'Σάλτσες & αλείμματα','misc':'Διάφορα'}

def resolve(q):
    ql = q.lower()
    exact = [f for f in descs if f['desc'].lower() == ql]
    if exact: return exact[0]
    terms = [t.strip() for t in re.split(r',\s*|\?\s*', ql) if t.strip()]
    hits = [f for f in descs if all(t in f['desc'].lower() for t in terms)]
    hits.sort(key=lambda f: len(f['desc']))
    return hits[0] if hits else None

def stable_id(name):
    h = 0
    for ch in name: h = (h * 31 + ord(ch)) & 0xFFFFFFFF
    return 'g' + format(h, 'x')

out, missing, seen = [], [], set()
for line in Path(sys.argv[2]).read_text(encoding='utf-8').splitlines():
    if not line.strip() or line.startswith('#'): continue
    parts = line.split('|')
    cat, name, alias, src, portions = parts[:5]
    ml = len(parts) > 5 and parts[5].strip() == 'ml'
    if src.startswith('u:'):
        f = resolve(src[2:])
        if not f: missing.append((name, src)); continue
        v = [f.get('kcal'), f.get('p'), f.get('c'), f.get('f'), f.get('fib') or 0]
        source = 'USDA'
        note = f['desc']
    else:
        v = [float(x) for x in src[2:].split(',')]
        source = 'ετικέτες'
        note = ''
    por = []
    for p in portions.split(';'):
        if '=' in p:
            k, g = p.rsplit('=', 1); por.append([k.strip(), float(g)])
    fid = stable_id(name)
    assert fid not in seen, name; seen.add(fid)
    out.append({'id': fid, 'n': name, 'a': alias, 'cat': cat,
                'v': [round(x, 1) for x in v], 'por': por, 'ml': ml, 'src': source, 'usda': note})
if missing:
    print('ΔΕΝ ΒΡΕΘΗΚΑΝ:'); [print('  ', m) for m in missing]
json.dump({'cats': CATS, 'foods': out}, open(sys.argv[3], 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'τρόφιμα')
