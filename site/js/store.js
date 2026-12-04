// Κατάσταση εφαρμογής: ρυθμίσεις, ημέρες, βάρη, δικά μου τρόφιμα. Αποθήκευση στο localStorage της συσκευής.
import { ymd, uid, addDays } from './util.js';

const KEY = 'merida.v1';
export const MEALS = ['Πρωινό', 'Μεσημεριανό', 'Βραδινό', 'Σνακ'];
export const MEALS_SHORT = ['Πρωινό', 'Μεσημέρι', 'Βράδυ', 'Σνακ'];
export const MEAL_COLORS = ['var(--lime)', 'var(--lime-2)', 'var(--lime-3)', 'var(--lime-4)'];
export const KCAL_PER_KG = 7700;

export const DEFICITS = [
  { id: 'soft', name: 'Ήπιο', d: 300 },
  { id: 'mid', name: 'Σταθερό', d: 400 },
  { id: 'fast', name: 'Γρήγορο', d: 550 },
];

function defaults() {
  const today = ymd();
  const s = {
    startWeight: 90, goalWeight: 82, maint: 1900, deficit: 'mid', kcal: 1500, customKcal: false,
    protein: 0, fat: 0, carbs: 0, autoMacros: true, protPerKg: 1.6, fatPerKg: 0.7,
    fiber: 30, waterL: 3, eatBack: 0.5, startDate: today,
  };
  return { v: 1, settings: autoTargets(s), days: {}, weights: { [today]: 90 }, custom: {}, fav: [], recent: [], last: {}, pantry: [], ui: { hideInstall: false }, backupAt: null };
}

// Στόχοι: θερμίδες = συντήρηση − έλλειμμα, πρωτεΐνη/λίπος ανά κιλό στόχου, υδατάνθρακες ό,τι μένει
export function autoTargets(s) {
  if (!s.customKcal) {
    const d = (DEFICITS.find((x) => x.id === s.deficit) || DEFICITS[1]).d;
    s.kcal = Math.round((s.maint - d) / 10) * 10;
  }
  if (s.autoMacros) {
    const ref = s.goalWeight || 80;
    s.protein = Math.round((ref * s.protPerKg) / 5) * 5;
    s.fat = Math.round((ref * s.fatPerKg) / 5) * 5;
    s.carbs = Math.max(0, Math.round((s.kcal - s.protein * 4 - s.fat * 9) / 4 / 5) * 5);
  }
  return s;
}

let state;
try {
  state = JSON.parse(localStorage.getItem(KEY) || 'null');
} catch { state = null; }
if (!state || state.v !== 1) state = defaults();
migrate(state);

// Νέα πεδία σε παλιότερα δεδομένα (και σε αντίγραφα ασφαλείας)
function migrate(st) {
  st.ui = st.ui || {};
  st.last = st.last || {};
  st.pantry = st.pantry || [];
  const s = st.settings;
  if (s.waterL == null) { s.waterL = 3; delete s.waterGoal; }
  if (s.eatBack == null) s.eatBack = 0.5;
}

let saveT;
export let storageOk = true;
export function save(now = false) {
  clearTimeout(saveT);
  const run = () => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); storageOk = true; } catch { storageOk = false; }
  };
  if (now) run(); else saveT = setTimeout(run, 150);
}
window.addEventListener('pagehide', () => save(true));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(true); });

export const S = () => state;
export const settings = () => state.settings;

export function day(date) { return state.days[date] || { e: [], w: 0 }; }
function dayW(date) { return (state.days[date] ||= { e: [], w: 0 }); }
function actW(date) { const d = dayW(date); return (d.a ||= { steps: null, x: [] }); }

// Θρεπτικά μιας καταχώρισης: v = [kcal, P, C, F, ίνες, σάκχαρα, αλάτι] ανά 100 g
export function entryTotals(e) {
  const f = e.g / 100;
  return { k: (e.v[0] || 0) * f, p: (e.v[1] || 0) * f, c: (e.v[2] || 0) * f, f: (e.v[3] || 0) * f, fib: (e.v[4] || 0) * f, sug: e.v[5] == null ? null : e.v[5] * f };
}
export function dayTotals(date) {
  const t = { k: 0, p: 0, c: 0, f: 0, fib: 0, sug: 0, meals: [0, 0, 0, 0], n: 0 };
  for (const e of day(date).e) {
    const x = entryTotals(e);
    t.k += x.k; t.p += x.p; t.c += x.c; t.f += x.f; t.fib += x.fib; t.sug += x.sug || 0; t.meals[e.m] += x.k; t.n++;
  }
  return t;
}
// Κατάσταση ημέρας: εντός στόχου / κάτω από συντήρηση / πάνω από συντήρηση (μαζί με την κίνηση της μέρας)
export function dayStatus(date) {
  const t = dayTotals(date);
  if (!t.n) return '';
  const g = dayTargets(date);
  if (t.k <= g.kcal + 25) return 'ok';
  if (t.k <= g.maint) return 'warn';
  return 'bad';
}

// ---------- Κίνηση: βήματα και ασκήσεις ----------
// MET ανά ένταση [χαλαρά, κανονικά, έντονα] (Compendium of Physical Activities).
// Μετράμε τις καθαρές θερμίδες: (MET − 1) × κιλά × ώρες, γιατί η ηρεμία είναι ήδη μέσα στη συντήρηση.
export const LEVELS = ['Χαλαρά', 'Κανονικά', 'Έντονα'];
export const ACTS = [
  { id: 'football', n: 'Ποδόσφαιρο', met: [5, 7, 10], hint: 'προπόνηση ή αγώνας' },
  { id: 'gym', n: 'Γυμναστήριο – βάρη', met: [3.5, 5, 6], hint: 'με διαλείμματα ανάμεσα στα σετ' },
  { id: 'circuit', n: 'Κυκλική / HIIT', met: [4.5, 6.5, 8.5] },
  { id: 'run', n: 'Τρέξιμο', met: [7, 9, 11.5], hint: '8 / 10 / 12 χλμ. την ώρα' },
  { id: 'walk', n: 'Περπάτημα', met: [3, 3.8, 5], hint: 'μόνο αν δεν είχες το κινητό μαζί' },
  { id: 'bike', n: 'Ποδήλατο', met: [4, 6.8, 10] },
  { id: 'swim', n: 'Κολύμβηση', met: [5, 7, 9.8] },
  { id: 'basket', n: 'Μπάσκετ', met: [4.5, 6.5, 8] },
  { id: 'racket', n: 'Τένις / πάντελ', met: [5, 7, 8] },
  { id: 'cardio', n: 'Διάδρομος / ελλειπτικό', met: [4.5, 6.5, 9] },
  { id: 'hike', n: 'Πεζοπορία', met: [5, 6, 7.8] },
  { id: 'yoga', n: 'Γιόγκα / pilates', met: [2.5, 3, 4] },
  { id: 'other', n: 'Άλλο (θερμίδες από ρολόι)', met: null },
];
export const STEP_BASE = 4000; // βήματα που ήδη καλύπτει η συντήρηση «χωρίς γυμναστική»
export const actKcal = (met, min, kg) => Math.max(0, Math.round((met - 1) * kg * (min / 60)));
export const stepsKcal = (steps, kg) => Math.max(0, Math.round((steps - STEP_BASE) * kg * 0.0004));

export function weightOn(date) {
  const w = weightsSorted(); let last = null;
  for (const x of w) { if (x.d <= date) last = x.w; else break; }
  return last ?? (w.length ? w[0].w : state.settings.startWeight);
}
export function activity(date) { return day(date).a || { steps: null, x: [] }; }
export function dayBurn(date) {
  const a = activity(date); const kg = weightOn(date);
  const stepsK = a.steps ? stepsKcal(a.steps, kg) : 0;
  const exK = a.x.reduce((s, w) => s + (w.kcal || 0), 0);
  return { steps: a.steps, stepsK, ex: a.x, exK, total: stepsK + exK, kg };
}
// Στόχοι της ημέρας: η κίνηση ανεβάζει τη συντήρηση· στον στόχο μπαίνει μόνο ένα μέρος της (ρύθμιση eatBack)
export function dayTargets(date) {
  const s = state.settings; const b = dayBurn(date);
  const bonus = Math.round((b.total * (s.eatBack ?? 0.5)) / 10) * 10;
  return { kcal: s.kcal + bonus, maint: s.maint + b.total, protein: s.protein, fat: s.fat, carbs: s.carbs + Math.round(bonus / 4), bonus, burn: b.total };
}
export function setSteps(date, n, src = 'manual') { const a = actW(date); a.steps = n > 0 ? Math.round(n) : null; a.src = src; save(); }
export function saveWorkout(date, w) {
  const a = actW(date); const i = a.x.findIndex((x) => x.id === w.id);
  if (i >= 0) a.x[i] = w; else a.x.push({ ...w, id: w.id || uid() });
  save();
}
export function removeWorkout(date, id) {
  const a = actW(date); const i = a.x.findIndex((x) => x.id === id); if (i < 0) return null;
  const [w] = a.x.splice(i, 1); save(); return { w, i };
}
export function restoreWorkout(date, { w, i }) { actW(date).x.splice(i, 0, w); save(); }

export function addEntry(date, food, grams, meal, unit, qty, extra) {
  const e = { id: uid(), m: meal, fid: food.id, n: food.n, b: food.b || '', g: Math.round(grams * 10) / 10, v: food.v.slice(0, 7), ml: !!food.ml, u: unit || null, q: qty ?? null, ts: Date.now(), ...(extra || {}) };
  dayW(date).e.push(e);
  if (!e.quick) touchRecent(food.id, grams, unit);
  save();
  return e;
}
export function updateEntry(date, id, patch) {
  const e = dayW(date).e.find((x) => x.id === id);
  if (e) Object.assign(e, patch);
  save();
}
export function removeEntry(date, id) {
  const d = dayW(date); const i = d.e.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const [e] = d.e.splice(i, 1); save();
  return { e, i };
}
export function restoreEntry(date, { e, i }) { dayW(date).e.splice(i, 0, e); save(); }

export function copyMeal(fromDate, toDate, meal) {
  const src = day(fromDate).e.filter((e) => e.m === meal);
  for (const e of src) dayW(toDate).e.push({ ...e, id: uid(), ts: Date.now(), v: e.v.slice() });
  save();
  return src.length;
}

export function setWater(date, n) { dayW(date).w = Math.max(0, n); save(); }

export function touchRecent(id, grams, unit) {
  state.recent = [id, ...state.recent.filter((x) => x !== id)].slice(0, 80);
  if (grams) state.last[id] = { g: grams, u: unit || null };
}
export function isFav(id) { return state.fav.includes(id); }
export function toggleFav(id) {
  state.fav = isFav(id) ? state.fav.filter((x) => x !== id) : [id, ...state.fav];
  save(); return isFav(id);
}

// Τι έχω στο σπίτι (για τις προτάσεις γευμάτων)
export function inPantry(id) { return state.pantry.includes(id); }
export function togglePantry(id) {
  state.pantry = inPantry(id) ? state.pantry.filter((x) => x !== id) : [id, ...state.pantry];
  save(); return inPantry(id);
}
export function addPantry(ids) { let n = 0; for (const id of ids) if (!inPantry(id)) { state.pantry.unshift(id); n++; } save(); return n; }
export function clearPantry() { const old = state.pantry; state.pantry = []; save(); return old; }
export function setPantry(list) { state.pantry = list; save(); }

// Δικά μου τρόφιμα (και όσα ήρθαν από σάρωση barcode)
export function saveCustom(food) { state.custom[food.id] = food; save(); return food; }
export function deleteCustom(id) { delete state.custom[id]; state.fav = state.fav.filter((x) => x !== id); state.pantry = state.pantry.filter((x) => x !== id); save(); }

// Βάρος
export function setWeight(date, kg) { if (kg > 0) state.weights[date] = Math.round(kg * 10) / 10; else delete state.weights[date]; save(); }
export function weightsSorted() { return Object.entries(state.weights).sort((a, b) => a[0].localeCompare(b[0])).map(([d, w]) => ({ d, w })); }
export function latestWeight() { const w = weightsSorted(); return w.length ? w[w.length - 1].w : state.settings.startWeight; }

// Τάση βάρους: εκθετικός μέσος όρος (εξομαλύνει τις μέρες με νερό/αλάτι)
export function weightTrend() {
  const w = weightsSorted(); let ema = null; const out = [];
  for (const x of w) { ema = ema == null ? x.w : ema + 0.25 * (x.w - ema); out.push({ d: x.d, w: x.w, t: ema }); }
  return out;
}

// Μέσος όρος θερμίδων των τελευταίων n ημερών με καταγραφές (χωρίς σήμερα αν είναι μισή μέρα)
export function avgIntake(n = 7, includeToday = false) {
  const t = ymd(); let sum = 0, cnt = 0;
  for (let i = includeToday ? 0 : 1; i <= n; i++) {
    const d = addDays(t, -i); const x = dayTotals(d);
    if (x.n) { sum += x.k; cnt++; }
  }
  return cnt ? { avg: sum / cnt, days: cnt } : null;
}
// Μέσο ημερήσιο έλλειμμα (συντήρηση + κίνηση − φαγητό) των τελευταίων n ημερών με καταγραφές
export function avgDeficit(n = 7) {
  const t = ymd(); let sum = 0, burn = 0, eat = 0, cnt = 0;
  for (let i = 1; i <= n; i++) {
    const d = addDays(t, -i); const x = dayTotals(d);
    if (!x.n) continue;
    const g = dayTargets(d); sum += g.maint - x.k; burn += g.burn; eat += x.k; cnt++;
  }
  return cnt ? { def: sum / cnt, burn: burn / cnt, intake: eat / cnt, days: cnt } : null;
}

export function exportData() { return JSON.stringify({ app: 'merida', exportedAt: new Date().toISOString(), ...state }, null, 1); }
export function importData(text) {
  const d = JSON.parse(text);
  if (!d || d.v !== 1 || !d.settings || !d.days) throw new Error('Δεν είναι αρχείο αντιγράφου της Μερίδας');
  delete d.app; delete d.exportedAt;
  state = d; migrate(state);
  save(true);
}
export function resetAll() { state = defaults(); save(true); }
export function markBackup() { state.backupAt = Date.now(); save(); }
