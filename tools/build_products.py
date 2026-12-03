"""Φτιάχνει τη βάση προϊόντων (site/data/products.json) από τα προϊόντα της Ελλάδας στο Open Food Facts.
Είσοδος: TSV με τις γραμμές του en.openfoodfacts.org.products.csv όπου countries_tags περιέχει en:greece.
Πηγή δεδομένων: Open Food Facts (ODbL). Χρήση: python tools/build_products.py <greece.tsv> <έξοδος.json>"""
import csv, json, re, sys
csv.field_size_limit(10**9)

EXCLUDE = ('en:meals', 'en:prepared-meals', 'en:frozen-ready-meals', 'en:pizzas', 'en:pizzas-pies-and-quiches',
           'en:sandwiches', 'en:soups', 'en:baby-foods', 'en:pet-food', 'en:non-food-products', 'en:cat-food', 'en:dog-food')
LIQUID_CATS = ('en:beverages', 'en:milks', 'en:waters', 'en:juices', 'en:wines', 'en:beers', 'en:sodas')

def num(x):
    try:
        v = float(x)
        return v if v == v else None
    except (TypeError, ValueError):
        return None

def clean(s):
    s = re.sub(r'\s+', ' ', (s or '')).strip(' -,.')
    return s

def is_liquid(qty, cats):
    q = (qty or '').lower()
    if re.search(r'\d\s*(ml|cl|lt|l|λ|λτ|λίτρ)\b', q): return True
    return any(c in cats for c in LIQUID_CATS) and not re.search(r'\d\s*(g|gr|kg|γρ)\b', q)

rows = csv.DictReader(open(sys.argv[1], encoding='utf-8', errors='replace'), delimiter='\t', quoting=csv.QUOTE_NONE)
out, seen, stats = [], set(), {'σύνολο': 0, 'χωρίς όνομα': 0, 'ελλιπή στοιχεία': 0, 'έτοιμα γεύματα/άλλα': 0, 'ασυνεπή': 0}
for r in rows:
    stats['σύνολο'] += 1
    code = (r.get('code') or '').strip()
    if not code.isdigit() or code in seen: continue
    name = clean(r.get('product_name')) or clean(r.get('abbreviated_product_name')) or clean(r.get('generic_name'))
    if len(name) < 2: stats['χωρίς όνομα'] += 1; continue
    cats = r.get('categories_tags') or ''
    if any(e in cats.split(',') for e in EXCLUDE) or re.search(r'pizza|πίτσα|πιτσα|sandwich|σάντουιτς', name, re.I):
        stats['έτοιμα γεύματα/άλλα'] += 1; continue
    kcal = num(r.get('energy-kcal_100g'))
    if kcal is None and num(r.get('energy_100g')) is not None: kcal = num(r.get('energy_100g')) / 4.184
    p, c, f = num(r.get('proteins_100g')), num(r.get('carbohydrates_100g')), num(r.get('fat_100g'))
    if None in (kcal, p, c, f): stats['ελλιπή στοιχεία'] += 1; continue
    fib, sug, salt, alc = num(r.get('fiber_100g')), num(r.get('sugars_100g')), num(r.get('salt_100g')), num(r.get('alcohol_100g')) or 0
    if not (0 <= kcal <= 950 and 0 <= p <= 100 and 0 <= c <= 100 and 0 <= f <= 100 and p + c + f <= 105):
        stats['ασυνεπή'] += 1; continue
    calc = 4 * p + 4 * c + 9 * f + 7 * alc
    if alc == 0 and abs(calc - kcal) > max(45, 0.35 * kcal):
        stats['ασυνεπή'] += 1; continue
    if kcal == 0 and calc > 10: stats['ασυνεπή'] += 1; continue
    if kcal == 0 and calc == 0 and not is_liquid(r.get('quantity'), cats): stats['ασυνεπή'] += 1; continue
    seen.add(code)
    brand = clean((r.get('brands') or '').split(',')[0])
    sq = num(r.get('serving_quantity'))
    ss = clean(r.get('serving_size'))[:40]
    pq = num(r.get('product_quantity'))
    ml = is_liquid(r.get('quantity'), cats)
    scans = int(num(r.get('unique_scans_n')) or 0)
    out.append([code, name[:90], brand[:40], round(kcal), round(p, 1), round(c, 1), round(f, 1),
                round(fib, 1) if fib is not None else None, round(sug, 1) if sug is not None else None,
                round(salt, 2) if salt is not None else None,
                round(sq, 1) if sq and 1 <= sq <= 2000 else None, ss or None,
                round(pq) if pq and 0 < pq <= 10000 else None, 1 if ml else 0, scans])
out.sort(key=lambda x: -x[-1])
json.dump({'fields': ['code', 'name', 'brand', 'kcal', 'p', 'c', 'f', 'fib', 'sug', 'salt', 'servG', 'servLabel', 'pkgG', 'ml', 'scans'],
           'source': 'Open Food Facts (ODbL), προϊόντα που πωλούνται στην Ελλάδα', 'items': out},
          open(sys.argv[2], 'w'), ensure_ascii=False, separators=(',', ':'))
print(stats, '→ κρατήθηκαν', len(out))
