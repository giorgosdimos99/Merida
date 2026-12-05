// Προτάσεις γευμάτων από ό,τι έχεις στο σπίτι, ώστε η μέρα να κλείσει κοντά στον στόχο θερμίδων και μακροθρεπτικών.
// Χωρίς AI: διαλέγει συνδυασμούς (πρωτεΐνη + υδατάνθρακας + λαχανικά + λάδι) και λύνει τα γραμμάρια ώστε να πετύχει τους αριθμούς.
import { esc, icon, n0, n1, ymd, debounce } from './util.js';
import { S, MEALS, day, dayTotals, dayTargets, addEntry, removeEntry, entryTotals, inPantry, togglePantry, addPantry } from './store.js';
import { getFood, genericFoods, whenReady, isReady, search, findByCode } from './foods.js';
import { openSheet, toast, changed } from './ui.js';
import { scanFlow, openFood } from './sheets.js';

const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const RX = {
  sweet: /σοκολ|μπισκοτ|γκοφρετ|κρουασ|κεικ|chips|πατατακ|γαριδακ|καραμελ|παγωτ|γλυκο|cookie|wafer|chocolate|ζαχαρ|μαρμελαδ|πραλιν|\bμελι\b|τσουρεκ|κουλουρακ|λουκουμ|ζελε|ντονατ|μπαρα/,
  sauce: /σαλτσα|κετσαπ|μαγιονεζ|μουσταρδ|ντρεσιν|sauce|ketchup|mayo|πεστο|dressing|ξυδι|βαλσαμ|σαλατα\b/,
  nuts: /αμυγδαλ|καρυδι|φουντουκ|φιστικ|φυστικ|κασιους|ταχινι|peanut|\bnuts?\b|ηλιοσπορ|κολοκυθοσπορ|chia/,
  oil: /ελαιολαδο|\bλαδι\b|olive oil|ηλιελαιο|σπορελαιο/,
  dairy: /γιαουρτ|yog|κεφιρ|skyr|cottage|κοτατζ|\bγαλα\b|milk|ρυζογαλ|πουτιγκ/,
  cheese: /τυρι|\bφετα\b|κασερι|γραβιερα|cheese|μοτσαρ|χαλουμι|ανθοτυρ|μυζηθρ|ενταμ|gouda|cheddar|μανουρι|κεφαλοτυρ/,
  deli: /γαλοπουλα|ζαμπον|μπεικον|σαλαμι|λουκανικ|turkey|\bham\b|προσουτ|παστουρμ|μορταδελ|λουντζα/,
  main: /κοτοπουλ|κιμα|μοσχ|χοιρ|μπιφτεκ|σολομ|τονο|tuna|σαρδελ|σκουμπρ|γαριδ|chicken|beef|salmon|μπακαλι|ψαρι|σουβλακ|φιλετο|γυρο|τσιπουρ|λαβρακ/,
  cereal: /βρωμη|νιφαδ|μουσλι|γκρανολα|granola|oat|κορν φλ|corn ?fl|δημητριακ|cereal|μπαρα δημητρ/,
  bcarb: /βρωμη|νιφαδ|μουσλι|γκρανολα|granola|oat|κορν φλ|corn ?fl|δημητριακ|cereal|ψωμ|bread|φρυγαν|παξιμαδ|κουλουρι|τοστ|κρακερ|cracker|ρυζογκοφρ|τορτιγ|\bπιτα\b|αραβικ|μπαγκετα|κριτσιν/,
  mcarb: /μακαρον|ζυμαρικ|ρυζι|σπαγγετι|πεννες|κριθαρακ|pasta|rice|κους|κινοα|noodle|χυλοπιτ|τραχαν|πλιγουρι|πατατ|φακες|φασολ|ρεβιθ|γιγαντ|φαβα|τορτελ|νιοκ|λιγκουιν|φιδε|γλυκοπατατ|κριθαρι|φαγοπυρ/,
};
const EXCL = /μπυρα|\bbeer|κρασι|\bwine|ουισκι|whisk|βοτκα|vodka|τζιν|\bgin\b|ουζο|τσιπουρο|λικερ|αλευρι|αμυλο|κορν φλαουρ|τριμμενη|φυλλο κρουστας|σφολιατα|σιμιγδαλι|κρεμα γαλακτος|εβαπορε|λεμον|\bλαιμ\b|καλαμποκαλευρο|σκορδο|καπαρη|μαιντανος|ανηθος|δυοσμος|βασιλικος|τζιντζερ|πελτες|ξυδι|μαγια|ζαχαρη|τηγανητ|κακαο|σκονη|μαργαριν|βουτυρο γκι|λαδι καρυδας|πιπερια καυτερη|ελιες|σουπα|κονσομε|ζωμος/;

function guessCat(nm) {
  for (const k of ['sweet', 'sauce', 'nuts', 'oil', 'dairy', 'cheese', 'deli', 'main', 'bcarb', 'mcarb']) if (RX[k].test(nm)) return { sweet: 'sweet', sauce: 'sauce', nuts: 'nuts', oil: 'fat', dairy: 'dairy', cheese: 'cheese', deli: 'deli', main: 'meat', bcarb: 'bread', mcarb: 'grain' }[k];
  return null;
}

// Ρόλος τροφίμου στο πιάτο και σε ποια γεύματα ταιριάζει ('b' πρωινό/σνακ, 'm' κυρίως γεύμα)
function profile(f) {
  if (!f || !f.v || !(f.v[0] > 5)) return null;
  const nm = plain(`${f.n} ${f.b || ''}`);
  if (EXCL.test(nm)) return null;
  const cat = f.cat || guessCat(nm);
  if (['sweet', 'drink', 'alc', 'sauce', 'misc'].includes(cat)) return null;
  const [k, p = 0, c = 0, fa = 0] = f.v;
  const pe = (p * 4) / k, ce = (c * 4) / k, fe = (fa * 9) / k;
  if (f.ml && !(cat === 'dairy' && pe >= 0.3)) return null; // ροφήματα/χυμοί εκτός
  let role, when;
  if (cat === 'fat') { if (!RX.oil.test(nm)) return null; role = 'oil'; when = 'm'; }
  else if (cat === 'nuts') { role = 'nuts'; when = 'b'; }
  else if (cat === 'fruit') { role = 'fruit'; when = 'b'; }
  else if (cat === 'veg' && k < 60) { role = 'veg'; when = 'm'; }
  else if (pe >= 0.3 && p >= 7) {
    role = 'prot';
    when = cat === 'dairy' || cat === 'cheese' ? 'b' : cat === 'egg' || cat === 'deli' ? 'bm' : cat ? 'm' : RX.dairy.test(nm) ? 'b' : 'bm';
  } else if (ce >= 0.5) {
    role = 'carb';
    when = RX.cereal.test(nm) ? 'b' : cat === 'bread' ? 'bm' : cat === 'grain' || cat === 'leg' || cat === 'veg' ? 'm' : 'bm';
  } else if (cat === 'cheese' || cat === 'deli' || (fe >= 0.5 && pe >= 0.15)) { role = 'side'; when = 'bm'; }
  else return null;
  return { f, role, when };
}

// Ορια γραμμαρίων ανά ρόλο
function bounds(f, role) {
  const k = f.v[0]; const byK = (kc) => (kc * 100) / k;
  switch (role) {
    case 'prot': return [Math.max(40, byK(60)), Math.min(f.ml ? 500 : 350, byK(650))];
    case 'carb': return [Math.max(20, byK(60)), Math.min(400, byK(650))];
    case 'veg': return [150, 250];
    case 'oil': return [0, 15];
    case 'nuts': return [10, 30];
    case 'fruit': return [Math.max(20, byK(40)), Math.min(300, byK(170))];
    default: return [0, Math.min(60, byK(150))];
  }
}
// Μονάδα για στρογγυλοποίηση (αυγό, φέτα, κεσεδάκι…)
function countUnit(f, hi) {
  for (const [label, g] of f.por || []) {
    const l = plain(label);
    if (g >= 8 && g <= Math.max(hi, 60) && /^1 /.test(l) && /αυγ|φετα|τεμ|κεσεδ|κουλουρι|μετρι|μεσαι|μεγαλ|ασπραδι|κονσερβα|φακελ|ποτηρι/.test(l)) return { label, g };
  }
  return null;
}

// Λύνει τα γραμμάρια ώστε το σύνολο να πλησιάσει τους στόχους [kcal, P, C, F]
const W = [5, 2.5, 1, 1];
function solve(items, T) {
  const A = items.map((it) => [it.f.v[0] / 100, (it.f.v[1] || 0) / 100, (it.f.v[2] || 0) / 100, (it.f.v[3] || 0) / 100]);
  const Sc = [Math.max(T[0], 150), Math.max(T[1], 12), Math.max(T[2], 15), Math.max(T[3], 6)];
  for (let it = 0; it < 60; it++) {
    for (let i = 0; i < items.length; i++) {
      const x = items[i]; if (x.fixed) continue;
      const tot = [0, 0, 0, 0];
      items.forEach((y, l) => { for (let j = 0; j < 4; j++) tot[j] += A[l][j] * y.g; });
      let nu = 0, de = 0;
      for (let j = 0; j < 4; j++) { const r = tot[j] - A[i][j] * x.g - T[j]; nu -= (W[j] * A[i][j] * r) / Sc[j] ** 2; de += (W[j] * A[i][j] ** 2) / Sc[j] ** 2; }
      x.g = Math.min(x.hi, Math.max(x.lo, de ? nu / de : x.g));
    }
  }
}
function totalsOf(items) {
  const t = [0, 0, 0, 0];
  for (const x of items) for (let j = 0; j < 4; j++) t[j] += ((x.f.v[j] || 0) * x.g) / 100;
  return t;
}
function errOf(t, T) {
  const Sc = [Math.max(T[0], 150), Math.max(T[1], 12), Math.max(T[2], 15), Math.max(T[3], 6)];
  return t.reduce((s, v, j) => s + W[j] * ((v - T[j]) / Sc[j]) ** 2, 0);
}
function evaluate(cands, T) {
  const items = cands.map((c) => {
    const [lo, hi] = bounds(c.f, c.role);
    const u = countUnit(c.f, hi);
    return { ...c, lo, hi, g: c.role === 'veg' ? 200 : (lo + hi) / 2, u, fixed: c.role === 'veg' };
  });
  solve(items, T);
  // στρογγυλοποίηση σε μονάδες (αυγά, φέτες) και ξανά λύση για τα υπόλοιπα
  for (const x of items) {
    if (!x.u) continue;
    const step = x.u.g <= 60 ? 1 : 0.5;
    x.q = Math.max(step, Math.round(x.g / x.u.g / step) * step);
    x.g = x.q * x.u.g; x.fixed = true;
  }
  solve(items, T);
  for (const x of items) {
    if (x.u) continue;
    x.g = x.role === 'oil' ? Math.round(x.g / 5) * 5 : x.g < 30 ? Math.round(x.g / 5) * 5 : Math.round(x.g / 10) * 10;
  }
  const kept = items.filter((x) => x.g >= 5);
  const t = totalsOf(kept);
  return { items: kept, t, score: errOf(t, T) };
}

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const TPL = {
  0: [{ r: ['prot'], w: 'b' }, { r: ['carb'], w: 'b', alt: ['fruit'] }, { r: ['fruit', 'nuts'], w: 'b', opt: 0.5 }],
  1: [{ r: ['prot'], w: 'm' }, { r: ['carb'], w: 'm' }, { r: ['veg'], w: 'm' }, { r: ['oil'], w: 'm', opt: 0.75 }, { r: ['side'], w: 'bm', opt: 0.2 }],
  2: [{ r: ['prot'], w: 'm' }, { r: ['carb'], w: 'm' }, { r: ['veg'], w: 'm' }, { r: ['oil'], w: 'm', opt: 0.75 }, { r: ['side'], w: 'bm', opt: 0.2 }],
  3: [{ r: ['prot'], w: 'b' }, { r: ['fruit', 'nuts', 'carb'], w: 'b', opt: 0.6 }],
};
const fits = (when, w) => w === 'bm' || when === 'bm' || when === w;

const isLeg = (x) => x.role === 'carb' && (x.f.cat === 'leg' || /φακες|φασολ|ρεβιθ|γιγαντ|φαβα|μαυρομάτ/.test(plain(x.f.n)));
const isMeat = (x) => x.role === 'prot' && (['meat', 'fish', 'deli'].includes(x.f.cat) || (!x.f.cat && RX.main.test(plain(x.f.n))));
function makeMeal(m, T, pool, used, rand) {
  const all = [];
  for (let tries = 0; tries < 90; tries++) {
    const pick = [];
    for (const slot of TPL[m]) {
      if (slot.opt && rand() > slot.opt) continue;
      let c = pool.filter((p) => slot.r.includes(p.role) && fits(p.when, slot.w) && !pick.some((x) => x.f.id === p.f.id));
      if (!c.length && slot.alt) c = pool.filter((p) => slot.alt.includes(p.role) && !pick.some((x) => x.f.id === p.f.id));
      if (!c.length && slot.r[0] === 'prot') c = pool.filter((p) => p.role === 'prot' && !pick.some((x) => x.f.id === p.f.id));
      if (!c.length) continue;
      pick.push(c[Math.floor(rand() * c.length)]);
    }
    if (!pick.length) continue;
    if (pick.some(isLeg) && pick.some(isMeat)) continue; // όσπρια με κρέας/ψάρι δεν ταιριάζουν
    const r = evaluate(pick, T);
    r.score += r.items.filter((x) => used.has(x.f.id) && !['oil', 'veg'].includes(x.role)).length * 0.3;
    r.key = r.items.map((x) => x.f.id).sort().join('|');
    all.push(r);
  }
  if (!all.length) return null;
  // ποικιλία: τυχαία επιλογή ανάμεσα στους συνδυασμούς που πιάνουν σχεδόν εξίσου καλά τον στόχο
  const best = Math.min(...all.map((r) => r.score));
  const ok = [...new Map(all.filter((r) => r.score <= best * 1.6 + 0.06).map((r) => [r.key, r])).values()];
  return ok[Math.floor(rand() * ok.length)];
}

const STAPLES = ['Στήθος κοτόπουλο (ωμό)', 'Αυγό', 'Γιαούρτι στραγγιστό 2%', 'Τόνος κονσέρβα σε νερό (στραγγισμένος)', 'Κιμάς μοσχαρίσιος 10%', 'Σολομός (ωμός)', 'Γαλοπούλα καπνιστή (φέτες)', 'Κότατζ light',
  'Ρύζι λευκό (άβραστο)', 'Ζυμαρικά / μακαρόνια (άβραστα)', 'Πατάτα (ωμή)', 'Ψωμί ολικής άλεσης', 'Βρώμη (νιφάδες)', 'Φακές (ξερές)',
  'Μπανάνα', 'Μήλο', 'Ελαιόλαδο', 'Ντομάτα', 'Αγγούρι', 'Μαρούλι', 'Αμύγδαλα', 'Καρύδια', 'Φέτα'];

export function buildPool() {
  const st = S();
  const uniq = (arr) => { const seen = new Set(); return arr.filter((f) => f && !seen.has(f.id) && seen.add(f.id)); };
  const prof = (arr) => arr.map(profile).filter(Boolean);
  const pantry = prof(uniq(st.pantry.map(getFood)));
  const has = (pp, role) => pp.filter((x) => x.role === role).length;
  if (pantry.length >= 4 && has(pantry, 'prot') >= 1 && has(pantry, 'carb') + has(pantry, 'fruit') >= 1) return { pool: pantry, src: 'pantry', n: st.pantry.length };
  const mixed = prof(uniq([...st.pantry, ...st.fav, ...st.recent].map(getFood)));
  if (has(mixed, 'prot') >= 2 && has(mixed, 'carb') >= 2) return { pool: mixed, src: 'mixed', n: st.pantry.length };
  const g = genericFoods();
  const staples = prof(STAPLES.map((n) => g.find((f) => f.n === n)));
  return { pool: prof(uniq([...mixed.map((x) => x.f), ...staples.map((x) => x.f)])), src: 'staples', n: st.pantry.length };
}

const SHARE = [0.25, 0.35, 0.3, 0.1];
export function planDay(date, seed = 1) {
  const t = dayTotals(date); const g = dayTargets(date);
  let rem = [g.kcal - t.k, g.protein - t.p, g.carbs - t.c, g.fat - t.f];
  const filled = new Set(day(date).e.map((e) => e.m));
  let meals = [0, 1, 2, 3].filter((m) => !filled.has(m));
  if (date === ymd()) {
    const h = new Date().getHours();
    meals = meals.filter((m) => !(m === 0 && h >= 12) && !(m === 1 && h >= 17));
  }
  if (rem[0] < 450) meals = meals.includes(3) ? [3] : meals.slice(-1);
  if (!meals.length && rem[0] > 120) meals = [3];
  const { pool, src, n } = buildPool();
  const rand = rng(seed * 7919 + 13);
  const used = new Set(); const out = [];
  for (let i = 0; i < meals.length; i++) {
    const m = meals[i];
    const left = meals.slice(i).reduce((s, x) => s + SHARE[x], 0);
    const f = SHARE[m] / left;
    const T = rem.map((x) => Math.max(0, x * f));
    if (T[0] < 60) break;
    const r = makeMeal(m, T, pool, used, rand);
    if (!r) continue;
    r.items.forEach((x) => used.add(x.f.id));
    out.push({ m, ...r, T });
    rem = rem.map((x, j) => x - r.t[j]);
  }
  return { meals: out, src, n, start: [g.kcal - t.k, g.protein - t.p, g.carbs - t.c, g.fat - t.f], end: rem, g, eaten: t };
}

function amountLabel(x) {
  const gu = x.f.ml ? 'ml' : 'γρ.';
  if (x.u) return `${esc(x.u.label)}${x.q !== 1 ? ' ×' + n1(x.q) : ''} · ${n0(x.g)} ${gu}`;
  return `${n0(x.g)} ${gu}`;
}

// ---------- Φύλλο «Πρόταση γευμάτων» ----------
export async function openSuggest({ date = ymd() } = {}) {
  const sh = openSheet({ title: 'Πρόταση γευμάτων', full: true, body: '<p class="empty">Φορτώνει η βάση τροφίμων…</p>', foot: `<div class="row plan-foot"><button class="btn ghost" data-again>${icon('refresh')}Άλλη πρόταση</button><button class="btn" data-all>Πρόσθεσε όλα</button></div>` });
  if (!isReady()) await whenReady();
  let seed = 1 + Math.floor(Math.random() * 1000);
  let plan = null; const added = new Set();
  const B = sh.body;
  function render() {
    plan = planDay(date, seed);
    const s0 = plan.start;
    const srcTxt = plan.src === 'pantry' ? `Από όσα έχεις στο σπίτι (${plan.n})` : plan.src === 'mixed' ? 'Από αγαπημένα και πρόσφατα· πρόσθεσε τι έχεις σπίτι για καλύτερες προτάσεις' : 'Από βασικά τρόφιμα· πρόσθεσε τι έχεις σπίτι για προτάσεις στα μέτρα σου';
    if (!plan.meals.length) {
      B.innerHTML = `<div class="empty"><b>${s0[0] <= 120 ? 'Έκλεισες τη μέρα' : 'Δεν βγήκε πρόταση'}</b>${s0[0] <= 120 ? `Μένουν ${n0(Math.max(0, s0[0]))} kcal. Αν πεινάσεις, κάτι με πολλή πρωτεΐνη και λίγες θερμίδες (π.χ. γιαούρτι 0%, ασπράδια, κότατζ light).` : 'Πρόσθεσε στο «Στο σπίτι» μερικά τρόφιμα με πρωτεΐνη και υδατάνθρακες.'}</div>
        <button class="btn ghost" data-pantry>${icon('home')}Τι έχω στο σπίτι</button>`;
      sh.foot.classList.add('hide');
      return;
    }
    sh.foot.classList.remove('hide');
    const e = plan.end; const g = plan.g;
    B.innerHTML = `
      <div class="plan-top"><b class="num">Μένουν ${n0(s0[0])} kcal</b><div class="m num">Π ${n0(Math.max(0, s0[1]))} · Υ ${n0(Math.max(0, s0[2]))} · Λ ${n0(Math.max(0, s0[3]))} γρ.</div>
        <div class="plan-src"><span>${esc(srcTxt)}</span><button class="chip" data-pantry>${icon('home')}Στο σπίτι</button></div></div>
      ${plan.meals.map((pm, i) => `<section class="pmeal ${added.has(i) ? 'added' : ''}">
        <header class="pmeal-h"><h3>${MEALS[pm.m]}</h3><span class="kc num">${n0(pm.t[0])} kcal</span></header>
        <ul>${pm.items.map((x) => `<li><span>${esc(x.f.n)}${x.f.b ? ` <em>${esc(x.f.b)}</em>` : ''}</span><em class="num">${amountLabel(x)}</em></li>`).join('')}</ul>
        <div class="mac num">Π ${n0(pm.t[1])} · Υ ${n0(pm.t[2])} · Λ ${n0(pm.t[3])} γρ.</div>
        <div class="acts2"><button class="btn ${added.has(i) ? 'ghost' : ''}" data-add="${i}" ${added.has(i) ? 'disabled' : ''}>${added.has(i) ? `${icon('check')}Προστέθηκε` : `Πρόσθεσε στο ${MEALS[pm.m]}`}</button></div>
      </section>`).join('')}
      <div class="section-title" style="margin-top:8px"><h2 style="font-size:16px">Με όλα αυτά η μέρα κλείνει</h2></div>
      <div class="plan-sum num">
        <div>kcal<b>${n0(g.kcal - e[0])} / ${n0(g.kcal)}</b></div>
        <div>Πρωτεΐνη<b>${n0(g.protein - e[1])} / ${n0(g.protein)}</b></div>
        <div>Υδατ.<b>${n0(g.carbs - e[2])} / ${n0(g.carbs)}</b></div>
        <div>Λιπαρά<b>${n0(g.fat - e[3])} / ${n0(g.fat)}</b></div>
      </div>
      <p class="explain">Οι ποσότητες είναι για ωμά/άβραστα όπου το λέει το όνομα. Πάτα «Άλλη πρόταση» για άλλους συνδυασμούς.</p>`;
  }
  const addMeal = (i) => {
    const pm = plan.meals[i]; if (!pm || added.has(i)) return [];
    added.add(i);
    return pm.items.map((x) => addEntry(date, x.f, x.g, pm.m, x.u ? x.u.label : null, x.u ? x.q : null));
  };
  B.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.pantry !== undefined) { openPantry({ onDone: () => { added.clear(); render(); } }); return; }
    if (b.dataset.add) {
      const i = +b.dataset.add; const ens = addMeal(i); if (!ens.length) return;
      changed();
      const k = ens.reduce((s, x) => s + entryTotals(x).k, 0);
      toast(`${MEALS[plan.meals[i].m]}: ${n0(k)} kcal`, 'Αναίρεση', () => { ens.forEach((x) => removeEntry(date, x.id)); added.delete(i); changed(); renderKeep(); });
      renderKeep();
    }
  });
  // ξαναζωγράφισμα χωρίς να αλλάξει η πρόταση για τα γεύματα που δεν προστέθηκαν
  function renderKeep() {
    const old = plan;
    B.querySelectorAll('.pmeal').forEach((el, i) => {
      el.classList.toggle('added', added.has(i));
      const btn = el.querySelector('[data-add]');
      btn.disabled = added.has(i); btn.classList.toggle('ghost', added.has(i));
      btn.innerHTML = added.has(i) ? `${icon('check')}Προστέθηκε` : `Πρόσθεσε στο ${MEALS[old.meals[i].m]}`;
    });
    if (old.meals.every((_, i) => added.has(i))) sh.foot.querySelector('[data-all]').disabled = true;
  }
  sh.foot.querySelector('[data-again]').onclick = () => { seed++; added.clear(); sh.foot.querySelector('[data-all]').disabled = false; render(); B.scrollTop = 0; };
  sh.foot.querySelector('[data-all]').onclick = () => {
    const ens = plan.meals.flatMap((_, i) => addMeal(i)); if (!ens.length) return;
    sh.close(true); changed();
    const k = ens.reduce((s, x) => s + entryTotals(x).k, 0);
    toast(`Προστέθηκαν ${ens.length} τρόφιμα · ${n0(k)} kcal`, 'Αναίρεση', () => { ens.forEach((x) => removeEntry(date, x.id)); changed(); }, 6000);
  };
  render();
}

// ---------- «Στο σπίτι» ----------
const homeRow = (f) => `<li class="res"><button class="main" data-open="${esc(f.id)}"><div class="n">${esc(f.n)}</div>
  <div class="d">${f.b ? esc(f.b) + ' · ' : ''}<b>${n0(f.v[0])}</b> kcal/100${f.ml ? 'ml' : 'γρ.'} · Π ${n1(f.v[1])} · Υ ${n1(f.v[2])} · Λ ${n1(f.v[3])}</div></button>
  <button class="plus ${inPantry(f.id) ? 'done' : ''}" data-ptoggle="${esc(f.id)}" aria-label="${inPantry(f.id) ? 'Αφαίρεση από το σπίτι' : 'Το έχω σπίτι'}: ${esc(f.n)}"><span>${icon(inPantry(f.id) ? 'check' : 'plus')}</span></button></li>`;

export function pantryScan(after) {
  const ctx = { pantry: (f) => {
    addPantry([f.id]); changed();
    toast(`Στο σπίτι: ${f.n}`, 'Σάρωσε κι άλλο', () => scanFlow(ctx), 6000);
    if (after) after();
  } };
  scanFlow(ctx);
}

export function openPantry({ onDone } = {}) {
  const sh = openSheet({
    title: 'Τι έχω στο σπίτι', full: true,
    onClose: onDone,
    body: `
      <p class="explain" style="margin-top:0">Από αυτά φτιάχνονται οι προτάσεις γευμάτων. Βάλε κυρίως ό,τι έχει πρωτεΐνη (κρέας, ψάρι, αυγά, γιαούρτι, τυρί), υδατάνθρακες (ψωμί, ρύζι, ζυμαρικά, πατάτες, βρώμη, φρούτα), λαχανικά και λάδι.</p>
      <div class="quick">
        <button data-pscan>${icon('scan')}Σάρωση<br>barcode</button>
        <button data-plist>${icon('paste')}Από λίστα<br>ή φωτογραφίες</button>
        <button data-pclear>${icon('trash')}Άδειασμα<br>λίστας</button>
      </div>
      <div class="search" style="margin-top:10px">${icon('search')}
        <input class="input" id="pa-q" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Πρόσθεσε τρόφιμο" aria-label="Αναζήτηση τροφίμου">
        <button class="clear hide" data-clear aria-label="Καθαρισμός">${icon('close')}</button>
      </div>
      <div class="section-title" data-ttl style="margin-top:16px"><h2 style="font-size:17px">Στο σπίτι</h2><span class="aside num" data-cnt></span></div>
      <ul class="results" data-res></ul>`,
    foot: '<button class="btn" data-done>Έτοιμο</button>',
  });
  const B = sh.body; const q = B.querySelector('#pa-q'); const res = B.querySelector('[data-res]');
  const render = () => {
    const text = q.value.trim();
    B.querySelector('[data-clear]').classList.toggle('hide', !text);
    B.querySelector('[data-ttl]').classList.toggle('hide', !!text);
    if (text) {
      const f = isReady() ? search(text, { limit: 40 }) : [];
      res.innerHTML = f.length ? f.map(homeRow).join('') : `<li class="empty"><b>Δεν βρέθηκε</b>Σάρωσε το barcode του.</li>`;
      return;
    }
    const list = S().pantry.map(getFood).filter(Boolean);
    B.querySelector('[data-cnt]').textContent = list.length ? `${list.length} τρόφιμα` : '';
    res.innerHTML = list.length ? list.map(homeRow).join('') : '<li class="empty"><b>Άδεια λίστα</b>Σάρωσε τα προϊόντα που έχεις ή γράψε τα παραπάνω.</li>';
  };
  q.addEventListener('input', debounce(render, 110));
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') q.blur(); });
  B.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.clear !== undefined) { q.value = ''; render(); q.focus(); return; }
    if (b.dataset.ptoggle) {
      const on = togglePantry(b.dataset.ptoggle);
      b.classList.toggle('done', on); b.querySelector('span').innerHTML = icon(on ? 'check' : 'plus');
      changed(); if (!q.value.trim()) render(); return;
    }
    if (b.dataset.open) { const f = getFood(b.dataset.open); if (f) openFood(f, { meal: 0 }); return; }
    if (b.dataset.pscan !== undefined) { pantryScan(render); return; }
    if (b.dataset.plist !== undefined) { openPantryImport({ after: render }); return; }
    if (b.dataset.pclear !== undefined) {
      const old = S().pantry.slice(); if (!old.length) return;
      S().pantry = []; changed(); render();
      toast('Η λίστα άδειασε', 'Αναίρεση', () => { S().pantry = old; changed(); render(); });
    }
  });
  sh.foot.querySelector('[data-done]').onclick = () => sh.close();
  if (!isReady()) whenReady().then(render);
  render();
}

// Λίστα κειμένου (μία γραμμή ανά τρόφιμο ή barcode), π.χ. από το Claude αφού του στείλεις φωτογραφίες
export function matchLines(text) {
  const out = [];
  for (const raw of String(text || '').split(/\n|,|;/)) {
    let line = raw.replace(/^[\s\-–•*·>\d.)]+(?=\D)/, '').replace(/\(.*?\)/g, ' ').replace(/[:–—-]\s*\d.*$/, '').replace(/\s+/g, ' ').trim();
    if (/^\d{8,14}$/.test(raw.trim())) line = raw.trim();
    if (!line || /^merida|^μερ[ιί]δα|^λ[ιί]στα|^στο σπ[ιί]τι/i.test(line) || line.length < 2) continue;
    let f = null;
    if (/^\d{8,14}$/.test(line)) f = findByCode(line);
    else {
      const words = line.split(' ');
      for (let n = words.length; n >= 1 && !f; n--) f = search(words.slice(0, n).join(' '), { limit: 1 })[0] || null;
    }
    out.push({ line, f });
  }
  return out;
}

export function openPantryImport({ after } = {}) {
  const sh = openSheet({
    title: 'Από λίστα', full: true,
    body: `
      <p class="explain" style="margin-top:0">Μία γραμμή για κάθε τρόφιμο: όνομα ή barcode. <b>Με φωτογραφίες:</b> στείλε στο Claude φωτογραφίες από ψυγείο και ντουλάπια και ζήτα «λίστα για τη Μερίδα». Αντέγραψε τη λίστα που θα σου δώσει και πάτα «Επικόλληση».</p>
      <button class="btn ghost" data-paste style="margin:10px 0">${icon('paste')}Επικόλληση</button>
      <textarea class="input" id="pl-t" placeholder="Γιαούρτι στραγγιστό 2%&#10;Στήθος κοτόπουλο&#10;Ρύζι&#10;5201004021118" autocapitalize="sentences"></textarea>
      <button class="btn ghost" data-find style="margin-top:10px">${icon('search')}Βρες τα τρόφιμα</button>
      <div data-out style="margin-top:12px"></div>`,
    foot: '<button class="btn" data-save disabled>Πρόσθεσε στο σπίτι</button>',
  });
  const B = sh.body; const ta = B.querySelector('#pl-t'); const out = B.querySelector('[data-out]'); const save = sh.foot.querySelector('[data-save]');
  let found = [];
  const count = () => { const n = [...out.querySelectorAll('input:checked')].length; save.disabled = !n; save.textContent = n ? `Πρόσθεσε ${n} στο σπίτι` : 'Πρόσθεσε στο σπίτι'; };
  const find = async () => {
    if (!isReady()) { out.innerHTML = '<p class="empty">Φορτώνει η βάση…</p>'; await whenReady(); }
    found = matchLines(ta.value);
    out.innerHTML = found.length ? found.map((x, i) => x.f
      ? `<label class="match"><input type="checkbox" data-i="${i}" ${inPantry(x.f.id) ? '' : 'checked'}><span class="t"><b>${esc(x.f.n)}${x.f.b ? ' · ' + esc(x.f.b) : ''}</b><small>«${esc(x.line)}»${inPantry(x.f.id) ? ' · ήδη στο σπίτι' : ''}</small></span></label>`
      : `<div class="match miss"><span class="t"><b>«${esc(x.line)}»</b><small>δεν βρέθηκε· πρόσθεσέ το με αναζήτηση ή barcode</small></span></div>`).join('') : '<p class="empty">Γράψε ή επικόλλησε μια λίστα.</p>';
    out.querySelectorAll('input').forEach((x) => (x.onchange = count));
    count();
  };
  B.querySelector('[data-find]').onclick = find;
  B.querySelector('[data-paste]').onclick = async () => {
    try { const t = await navigator.clipboard.readText(); if (t) { ta.value = t; find(); } else toast('Το πρόχειρο είναι άδειο'); }
    catch { ta.focus(); toast('Κράτα πατημένο το πεδίο και διάλεξε «Επικόλληση»'); }
  };
  save.onclick = () => {
    const ids = [...out.querySelectorAll('input:checked')].map((x) => found[+x.dataset.i].f.id);
    const n = addPantry(ids); sh.close(true); changed(); toast(`Μπήκαν ${n} τρόφιμα στο σπίτι`);
    if (after) after();
  };
}
