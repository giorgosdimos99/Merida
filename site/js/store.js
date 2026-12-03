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
    fiber: 30, waterGoal: 8, startDate: today,
  };
  return { v: 1, settings: autoTargets(s), days: {}, weights: { [today]: 90 }, custom: {}, fav: [], recent: [], last: {}, ui: { hideInstall: false }, backupAt: null };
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
state.ui = state.ui || {};
state.last = state.last || {};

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
// Κατάσταση ημέρας: εντός στόχου / κάτω από συντήρηση / πάνω από συντήρηση
export function dayStatus(date) {
  const t = dayTotals(date);
  if (!t.n) return '';
  const s = state.settings;
  if (t.k <= s.kcal + 25) return 'ok';
  if (t.k <= s.maint) return 'warn';
  return 'bad';
}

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

// Δικά μου τρόφιμα (και όσα ήρθαν από σάρωση barcode)
export function saveCustom(food) { state.custom[food.id] = food; save(); return food; }
export function deleteCustom(id) { delete state.custom[id]; state.fav = state.fav.filter((x) => x !== id); save(); }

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

export function exportData() { return JSON.stringify({ app: 'merida', exportedAt: new Date().toISOString(), ...state }, null, 1); }
export function importData(text) {
  const d = JSON.parse(text);
  if (!d || d.v !== 1 || !d.settings || !d.days) throw new Error('Δεν είναι αρχείο αντιγράφου της Μερίδας');
  delete d.app; delete d.exportedAt;
  state = d; state.ui = state.ui || {}; state.last = state.last || {};
  save(true);
}
export function resetAll() { state = defaults(); save(true); }
export function markBackup() { state.backupAt = Date.now(); save(); }
