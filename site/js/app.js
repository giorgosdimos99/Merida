// Μερίδα: μετρητής θερμίδων. Εκκίνηση, καρτέλες και η οθόνη «Σήμερα».
import { $, esc, icon, n0, n1, ymd, addDays, parseYmd, dayTitle, dayLong, WD } from './util.js';
import { S, settings, MEALS, MEAL_COLORS, day, dayTotals, dayStatus, entryTotals, copyMeal, setWater, save, KCAL_PER_KG } from './store.js';
import { loadFoods } from './foods.js';
import { openSheet, toast, bus, changed, closeAllSheets } from './ui.js';
import { openAdd, openEntry, defaultMeal, scanFlow } from './sheets.js';
import { renderProgress, renderFoods, renderSettings } from './views.js';

const view = $('#view');
export const cur = { tab: 'today', date: ymd(), scroll: {} };
const RENDER = { today: renderToday, progress: renderProgress, foods: renderFoods, settings: renderSettings };

function go(tab, { keepScroll = false } = {}) {
  if (!keepScroll) cur.scroll[cur.tab] = view.scrollTop;
  cur.tab = tab;
  document.querySelectorAll('.tab[data-tab]').forEach((t) => {
    t.classList.toggle('on', t.dataset.tab === tab);
    if (t.dataset.tab === tab) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  RENDER[tab](view, { go, cur, rerender });
  view.scrollTop = keepScroll ? view.scrollTop : cur.scroll[tab] || 0;
  if (location.hash.slice(1) !== tab) history.replaceState(null, '', '#' + tab);
}
function rerender() { const y = view.scrollTop; RENDER[cur.tab](view, { go, cur, rerender }); view.scrollTop = y; }
export const goTo = go;
bus.addEventListener('changed', rerender);

document.querySelector('.tabbar').addEventListener('click', (e) => {
  const t = e.target.closest('.tab'); if (!t) return;
  if (t.dataset.action === 'add') { openAdd({ date: cur.tab === 'today' ? cur.date : ymd() }); return; }
  if (t.dataset.tab === cur.tab) { view.scrollTo({ top: 0, behavior: 'smooth' }); if (cur.tab === 'today' && cur.date !== ymd()) { cur.date = ymd(); rerender(); } return; }
  go(t.dataset.tab);
});

// ---------- Σήμερα ----------
function plateSvg(t, s) {
  const R = 80, C = 2 * Math.PI * R, W = 22;
  const base = Math.max(s.kcal, t.k, 1);
  let off = 0, segs = '';
  t.meals.forEach((k, i) => {
    if (k <= 0) return;
    const len = (k / base) * C;
    segs += `<circle cx="100" cy="100" r="${R}" fill="none" stroke="${MEAL_COLORS[i]}" stroke-width="${W}" stroke-dasharray="${Math.max(0.1, len - 1.5)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 100 100)"/>`;
    off += len;
  });
  const over = t.k - s.kcal;
  let outer = '';
  if (over > 0) {
    const R2 = 96, C2 = 2 * Math.PI * R2;
    const frac = Math.min(1, over / s.kcal);
    const mFrac = Math.min(1, (s.maint - s.kcal) / s.kcal);
    const a = mFrac * 2 * Math.PI - Math.PI / 2;
    outer = `<circle cx="100" cy="100" r="${R2}" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="5"/>
      <circle cx="100" cy="100" r="${R2}" fill="none" stroke="#ff7a5c" stroke-width="5" stroke-linecap="round" stroke-dasharray="${frac * C2} ${C2}" transform="rotate(-90 100 100)"/>
      <line x1="${100 + 91 * Math.cos(a)}" y1="${100 + 91 * Math.sin(a)}" x2="${100 + 101 * Math.cos(a)}" y2="${100 + 101 * Math.sin(a)}" stroke="#f3f7e6" stroke-width="2.5"/>`;
  }
  return `<svg viewBox="-4 -4 208 208" role="img" aria-label="Θερμίδες ημέρας: ${n0(t.k)} από ${n0(s.kcal)}">
    <circle cx="100" cy="100" r="${R}" fill="none" stroke="rgba(255,255,255,.09)" stroke-width="${W}"/>
    <circle cx="100" cy="100" r="${R - W / 2 - 6}" fill="rgba(255,255,255,.04)"/>
    ${segs}${outer}</svg>`;
}

function weekStrip(date) {
  const d = parseYmd(date); const dow = (d.getDay() + 6) % 7; // Δευτέρα πρώτη
  const mon = addDays(date, -dow); const today = ymd();
  let h = '';
  for (let i = 0; i < 7; i++) {
    const x = addDays(mon, i); const st = dayStatus(x);
    h += `<button class="wd ${x === date ? 'on' : ''} ${x === today ? 'today' : ''}" data-day="${x}" aria-label="${esc(dayLong(x))}">${WD[parseYmd(x).getDay()]}<b>${parseYmd(x).getDate()}</b><i class="${st}"></i></button>`;
  }
  return h;
}

function macro(label, val, goal, color) {
  const pct = goal ? Math.min(100, (val / goal) * 100) : 0;
  return `<div class="macro"><div class="mh">${label}</div><div class="mv num">${n0(val)}<small> / ${n0(goal)} γρ.</small></div><div class="track"><span style="width:${pct}%;background:${color}"></span></div></div>`;
}

function amountText(e) {
  if (e.quick) return 'Γρήγορη προσθήκη';
  const gu = e.ml ? 'ml' : 'γρ.';
  if (e.u) return `${esc(e.u)}${e.q && e.q !== 1 ? ' ×' + n1(e.q) : ''} · ${n0(e.g)} ${gu}`;
  return `${n0(e.g)} ${gu}`;
}

function mealCard(date, i) {
  const es = day(date).e.filter((e) => e.m === i);
  const k = es.reduce((s, e) => s + entryTotals(e).k, 0);
  const yHas = day(addDays(date, -1)).e.some((e) => e.m === i);
  return `<section class="meal" aria-label="${MEALS[i]}">
    <header class="meal-h"><span class="dot" style="background:${MEAL_COLORS[i]}"></span><h3>${MEALS[i]}</h3>
      ${es.length ? `<span class="kc num">${n0(k)} <small>kcal</small></span>` : ''}
      <button class="add-btn" data-add-meal="${i}" aria-label="Προσθήκη στο ${MEALS[i]}"><span>${icon('plus')}</span></button></header>
    ${es.length ? `<ul class="entries">${es.map((e) => {
      const x = entryTotals(e);
      return `<li><button class="entry" data-entry="${e.id}"><div class="t"><div class="n">${esc(e.n)}</div>
        <div class="d">${amountText(e)} · Π ${n0(x.p)} · Υ ${n0(x.c)} · Λ ${n0(x.f)}</div></div><div class="k num">${n0(x.k)}</div></button></li>`;
    }).join('')}</ul>` : `<div class="meal-empty"><button class="chip" data-add-meal="${i}">${icon('plus')}Πρόσθεσε</button>${yHas ? `<button class="chip" data-copy="${i}">${icon('copy')}Όπως χθες</button>` : ''}</div>`}
  </section>`;
}

const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function renderToday(el) {
  const s = settings(); const date = cur.date; const t = dayTotals(date);
  const eaten = Math.round(t.k); const rem = s.kcal - eaten; const over = rem < 0; const overMaint = eaten > s.maint;
  const w = day(date).w || 0;
  const center = !over
    ? `<div class="lbl">Απομένουν</div><div class="big num">${n0(rem)}</div><div class="small">Έφαγες ${n0(eaten)} από ${n0(s.kcal)}</div>`
    : `<div class="lbl">${overMaint ? 'Πάνω από τη συντήρηση' : 'Πάνω από τον στόχο'}</div><div class="big over num">+${n0(-rem)}</div><div class="small">${overMaint ? `Συντήρηση ${n0(s.maint)} · έφαγες ${n0(t.k)}` : `Ακόμα κάτω από τη συντήρηση (${n0(s.maint)})`}</div>`;
  const deficit = s.maint - t.k;
  const installCard = !isStandalone() && !S().ui.hideInstall
    ? `<div class="card notice" style="margin-top:16px"><p>${isIOS() ? 'Για να ανοίγει σαν εφαρμογή σε πλήρη οθόνη: πάτα <b>Κοινοποίηση</b> στο Safari και μετά <b>«Προσθήκη στην οθόνη Αφετηρίας»</b>.' : 'Για να ανοίγει σαν εφαρμογή: από το μενού του browser επίλεξε <b>«Εγκατάσταση εφαρμογής»</b> ή <b>«Προσθήκη στην αρχική οθόνη»</b>.'}</p><button class="icon-btn x" data-hideinstall aria-label="Απόκρυψη">${icon('close')}</button></div>`
    : '';
  el.innerHTML = `
  <section class="band">
    <div class="topbar">
      <button class="icon-btn" data-shift="-1" aria-label="Προηγούμενη μέρα">${icon('back')}</button>
      <div style="text-align:center"><h1>${esc(dayTitle(date))}</h1><div class="sub">${date === ymd() || date === addDays(ymd(), -1) ? esc(dayLong(date)) : '&nbsp;'}</div></div>
      <button class="icon-btn" data-shift="1" aria-label="Επόμενη μέρα">${icon('next')}</button>
    </div>
    <div class="week">${weekStrip(date)}</div>
    <div class="plate">${plateSvg(t, s)}<div class="center">${center}</div></div>
    <div class="plate-legend">${MEALS.map((m, i) => `<span><i style="background:${MEAL_COLORS[i]}"></i>${m} ${t.meals[i] ? n0(t.meals[i]) : ''}</span>`).join('')}</div>
    <div class="macros">
      ${macro('Πρωτεΐνη', t.p, s.protein, '#ff7d5f')}${macro('Υδατάνθρακες', t.c, s.carbs, '#f3bd45')}${macro('Λιπαρά', t.f, s.fat, '#b9d36a')}
    </div>
  </section>
  <div class="wrap">
    ${installCard}
    <div class="section-title"><h2>Γεύματα</h2><span class="aside num">${t.n ? `${t.n} ${t.n === 1 ? 'καταχώριση' : 'καταχωρίσεις'}` : ''}</span></div>
    ${MEALS.map((_, i) => mealCard(date, i)).join('')}
    <div class="card water">
      <div class="wl">Νερό ${w}/${s.waterGoal}<small>${n1(w * 0.25)} λίτρα</small></div>
      <div class="cups" role="group" aria-label="Ποτήρια νερού">${Array.from({ length: Math.max(s.waterGoal, w) }, (_, i) => `<button class="cup ${i < w ? 'on' : ''}" data-cup="${i}" aria-label="${i + 1} ποτήρια"><svg viewBox="0 0 22 28"><path class="fill" d="M5.2 12h11.6l-1.2 12.2a1.6 1.6 0 0 1-1.6 1.4H8a1.6 1.6 0 0 1-1.6-1.4z"/><path class="glass" d="M3 3h16l-2.4 21.2a1.6 1.6 0 0 1-1.6 1.4H7a1.6 1.6 0 0 1-1.6-1.4z"/></svg></button>`).join('')}</div>
    </div>
    ${t.n ? `<div class="daysum">
      <div><b class="num">${n0(t.fib)}<small class="muted"> / ${s.fiber} γρ.</small></b><span>Φυτικές ίνες</span></div>
      <div><b class="num">${n0(t.sug)} γρ.</b><span>Σάκχαρα</span></div>
      <div><b class="num" style="color:${deficit >= 0 ? 'var(--ok)' : 'var(--bad)'}">${deficit >= 0 ? '−' : '+'}${n0(Math.abs(deficit))}</b><span>${deficit >= 0 ? `έλλειμμα ≈ ${n0((deficit / KCAL_PER_KG) * 1000)} γρ. λίπος` : 'πάνω από συντήρηση'}</span></div>
    </div>` : ''}
  </div>`;

  el.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.shift) { cur.date = addDays(cur.date, +b.dataset.shift); rerender(); return; }
    if (b.dataset.day) { cur.date = b.dataset.day; rerender(); return; }
    if (b.dataset.addMeal) { openAdd({ date: cur.date, meal: +b.dataset.addMeal }); return; }
    if (b.dataset.entry) { const en = day(cur.date).e.find((x) => x.id === b.dataset.entry); if (en) openEntry(cur.date, en); return; }
    if (b.dataset.copy) {
      const n = copyMeal(addDays(cur.date, -1), cur.date, +b.dataset.copy);
      changed(); toast(`Αντιγράφηκαν ${n} ${n === 1 ? 'τρόφιμο' : 'τρόφιμα'} από χθες`);
      return;
    }
    if (b.dataset.cup) { const i = +b.dataset.cup; setWater(cur.date, i + 1 === w ? i : i + 1); rerender(); return; }
    if (b.dataset.hideinstall !== undefined) { S().ui.hideInstall = true; save(); rerender(); }
  };
  // σύρσιμο αριστερά/δεξιά στη ζώνη για αλλαγή ημέρας
  const band = el.querySelector('.band'); let x0 = null, y0 = null;
  band.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  band.addEventListener('touchend', (e) => {
    if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 50) { cur.date = addDays(cur.date, dx < 0 ? 1 : -1); rerender(); }
  });
}

// ---------- Εκκίνηση ----------
function boot() {
  const h = location.hash.slice(1);
  go(RENDER[h] ? h : 'today');
  loadFoods().then(() => { if (cur.tab === 'foods') rerender(); }).catch(() => toast('Η βάση τροφίμων δεν φόρτωσε. Έλεγξε τη σύνδεση και άνοιξε ξανά την εφαρμογή.'));
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  // όταν αλλάζει η μέρα ενώ η εφαρμογή μένει ανοιχτή
  let lastToday = ymd();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const t = ymd();
    if (t !== lastToday) { if (cur.date === lastToday) cur.date = t; lastToday = t; rerender(); }
  });
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (had) toast('Υπάρχει νέα έκδοση', 'Ανανέωση', () => location.reload(), 12000);
    });
  }
}
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (RENDER[h] && h !== cur.tab) { closeAllSheets(); go(h); } });
export { openSheet, scanFlow, defaultMeal };
boot();
