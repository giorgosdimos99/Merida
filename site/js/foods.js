// Βάση τροφίμων: πρώτες ύλες (USDA + ελληνικές ετικέτες), προϊόντα της ελληνικής αγοράς (Open Food Facts),
// δικά μου τρόφιμα / συνταγές, αναζήτηση και barcode.
import { canon, num } from './util.js';
import { S, saveCustom } from './store.js';

export const SRC = { g: 'Πρώτη ύλη', p: 'Προϊόν', off: 'Από barcode', u: 'Δικό μου', r: 'Συνταγή' };
let generic = [], products = [], cats = {};
const byId = new Map();
const byCode = new Map();
let ready = false;
const waiters = [];

function indexFood(f) {
  f.key = canon(`${f.n} ${f.b || ''} ${f.a || ''}`);
  f.nk = canon(f.n);
  f.ak = f.a ? canon(f.a).split(' ')[0] : ''; // κύριο συνώνυμο (π.χ. gin για το Τζιν)
  byId.set(f.id, f);
  if (f.code) byCode.set(f.code, f);
  return f;
}

export async function loadFoods(onProgress) {
  const [g, p] = await Promise.all([
    fetch('data/generic.json').then((r) => r.json()),
    fetchWithProgress('data/products.json', onProgress).then((t) => JSON.parse(t)),
  ]);
  cats = g.cats;
  generic = g.foods.map((x) => indexFood({ id: x.id, n: x.n, a: x.a, b: '', cat: x.cat, src: 'g', v: [...x.v, null, null], por: x.por, ml: x.ml, note: x.usda, from: x.src }));
  products = p.items.map((r) => {
    const [code, n, b, k, pr, c, f, fib, sug, salt, servG, servLabel, pkgG, ml, scans] = r;
    const por = [];
    if (servG) por.push([servLabel && /\d/.test(servLabel) && servLabel.length < 26 ? `Μερίδα (${servLabel})` : 'Μερίδα ετικέτας', servG]);
    if (pkgG && pkgG !== servG) por.push(['Συσκευασία', pkgG]);
    return indexFood({ id: code, code, n, b, src: 'p', v: [k, pr, c, f, fib ?? 0, sug, salt], por, ml: !!ml, scans });
  });
  ready = true;
  waiters.splice(0).forEach((w) => w());
}

async function fetchWithProgress(url, onProgress) {
  const r = await fetch(url);
  if (!r.body || !onProgress) return r.text();
  const reader = r.body.getReader(); const chunks = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length; onProgress(got);
  }
  return new TextDecoder().decode(await new Blob(chunks).arrayBuffer());
}

export const whenReady = () => (ready ? Promise.resolve() : new Promise((r) => waiters.push(r)));
export const isReady = () => ready;
export const categories = () => cats;
export const genericFoods = () => generic;
export const counts = () => ({ generic: generic.length, products: products.length, custom: Object.keys(S().custom).length });

export function customFoods() {
  return Object.values(S().custom).map((f) => (f.key ? f : indexFood(f))).sort((a, b) => (b.ts || 0) - (a.ts || 0));
}
export function getFood(id) {
  const c = S().custom[id];
  if (c) { if (!c.key) indexFood(c); return c; }
  return byId.get(id) || null;
}
export function findByCode(code) {
  for (const v of codeVariants(code)) {
    const c = Object.values(S().custom).find((f) => f.code === v);
    if (c) return c;
    if (byCode.has(v)) return byCode.get(v);
  }
  return null;
}
function codeVariants(code) {
  const c = String(code).replace(/\D/g, '');
  const set = new Set([c, c.replace(/^0+/, ''), c.padStart(13, '0')]);
  return [...set].filter(Boolean);
}

// Αναζήτηση: όλες οι λέξεις πρέπει να υπάρχουν· προτεραιότητα σε δικά μου, αγαπημένα, πρόσφατα, πρώτες ύλες, δημοφιλή
export function search(q, { limit = 60, only } = {}) {
  const qc = canon(q);
  if (!qc) return [];
  const toks = qc.split(' ').filter(Boolean);
  const st = S(); const fav = new Set(st.fav); const rec = new Map(st.recent.map((id, i) => [id, i]));
  const pool = only === 'g' ? generic : only === 'p' ? products : only === 'mine' ? customFoods() : [...customFoods(), ...generic, ...products];
  const out = [];
  for (const f of pool) {
    let ok = true;
    for (const t of toks) { if (!f.key.includes(t)) { ok = false; break; } }
    if (!ok) continue;
    let s = 0;
    if (f.nk === qc) s += 300;
    else if (f.nk.startsWith(qc)) s += 160;
    else if ((' ' + f.nk).includes(' ' + toks[0])) s += 90;
    if (f.ak && f.ak === qc && s < 300) s += 200;
    if (f.src === 'g') s += 70;
    if (f.src === 'u' || f.src === 'r' || f.src === 'off') s += 110;
    if (fav.has(f.id)) s += 120;
    if (rec.has(f.id)) s += 80 - Math.min(60, rec.get(f.id));
    if (f.scans) s += Math.min(60, Math.log2(f.scans + 1) * 8);
    s -= f.n.length * 0.35;
    out.push([s, f]);
  }
  out.sort((a, b) => b[0] - a[0]);
  return out.slice(0, limit).map((x) => x[1]);
}

// Προεπιλεγμένη ποσότητα: ό,τι έβαλες την τελευταία φορά, αλλιώς η πρώτη μερίδα, αλλιώς 100 g
export function defaultAmount(f) {
  const last = S().last[f.id];
  if (last) {
    const ui = last.u ? units(f).findIndex((u) => u.label === last.u) : 0;
    if (ui > 0) { const u = units(f)[ui]; return { unit: ui, qty: Math.round((last.g / u.g) * 100) / 100 }; }
    return { unit: 0, qty: last.g };
  }
  if (f.por && f.por.length) return { unit: 1, qty: 1 };
  return { unit: 0, qty: 100 };
}
export function units(f) {
  return [{ label: f.ml ? 'ml' : 'γρ.', g: 1 }, ...(f.por || []).map(([label, g]) => ({ label, g }))];
}

// --- Open Food Facts (online) ---
const OFF_FIELDS = 'code,product_name,product_name_el,product_name_en,generic_name_el,generic_name,brands,quantity,serving_size,serving_quantity,product_quantity,nutriments,categories_tags';

export function offToFood(p, code) {
  const n = p.nutriments || {};
  let kcal = num(n['energy-kcal_100g']);
  if (!Number.isFinite(kcal) && Number.isFinite(num(n.energy_100g))) kcal = num(n.energy_100g) / 4.184;
  const pr = num(n.proteins_100g), c = num(n.carbohydrates_100g), f = num(n.fat_100g);
  const name = (p.product_name_el || p.product_name || p.product_name_en || p.generic_name_el || p.generic_name || '').trim();
  const brand = (p.brands || '').split(',')[0].trim();
  const complete = [kcal, pr, c, f].every(Number.isFinite);
  const q = String(p.quantity || '').toLowerCase();
  const ml = /\d\s*(ml|cl|l|lt|λ)\b/.test(q);
  const por = [];
  const sq = num(p.serving_quantity); const pq = num(p.product_quantity);
  if (sq >= 1 && sq <= 2000) por.push(['Μερίδα ετικέτας', Math.round(sq * 10) / 10]);
  if (pq >= 1 && pq <= 10000 && pq !== sq) por.push(['Συσκευασία', Math.round(pq)]);
  const opt = (x) => (Number.isFinite(num(x)) ? Math.round(num(x) * 10) / 10 : null);
  return {
    complete, name, brand,
    food: { id: String(p.code || code), code: String(p.code || code), n: name || `Προϊόν ${code}`, b: brand, src: 'off',
      v: complete ? [Math.round(kcal), opt(pr), opt(c), opt(f), opt(n.fiber_100g) ?? 0, opt(n.sugars_100g), opt(n.salt_100g)] : null,
      por, ml, ts: Date.now() },
  };
}

export async function lookupBarcodeOnline(code) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`, { signal: ctrl.signal });
    if (r.status === 404) return null;
    const d = await r.json();
    if (!d || d.status !== 1 || !d.product) return null;
    return offToFood(d.product, code);
  } finally { clearTimeout(t); }
}

export async function searchOnline(q) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const u = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=30&sort_by=unique_scans_n&fields=${OFF_FIELDS}`;
    const r = await fetch(u, { signal: ctrl.signal });
    if (!r.ok) throw new Error('http ' + r.status);
    const d = await r.json();
    return (d.products || []).map((p) => offToFood(p, p.code)).filter((x) => x.complete && x.name).map((x) => x.food);
  } finally { clearTimeout(t); }
}

// Τρόφιμο από online αναζήτηση/σάρωση: το κρατάμε στη βάση της συσκευής για να το ξαναβρίσκεις αμέσως
export function rememberOnline(food) {
  const existing = S().custom[food.id];
  if (existing) return existing;
  return indexFood(saveCustom({ ...food, ts: Date.now() }));
}
export function storeCustom(food) {
  const f = saveCustom({ ...food, ts: food.ts || Date.now() });
  delete f.key;
  return indexFood(f);
}
