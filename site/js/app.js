// Μερίδα: μετρητής θερμίδων. Εκκίνηση, καρτέλες και η οθόνη «Σήμερα».
import { $, esc, icon, n0, n1, ymd, addDays, parseYmd, dayTitle, dayLong, WD } from './util.js';
import { S, settings, MEALS, MEAL_COLORS, day, dayTotals, dayStatus, dayTargets, dayBurn, entryTotals, copyMeal, setWater, save, KCAL_PER_KG } from './store.js';
import { loadFoods } from './foods.js';
import { openSheet, toast, bus, changed, closeAllSheets } from './ui.js';
import { openAdd, openEntry, defaultMeal, scanFlow } from './sheets.js';
import { renderProgress, renderFoods, renderSettings } from './views.js';
import { openWorkout, openSteps, quickHealth, workoutLine } from './activity.js';
import { openSuggest } from './plan.js';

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
  const g = dayTargets(date); const burn = dayBurn(date);
  const eaten = Math.round(t.k); const rem = g.kcal - eaten; const over = rem < 0; const overMaint = eaten > g.maint;
  const w = day(date).w || 0;
  const center = !over
    ? `<div class="lbl">Απομένουν</div><div class="big num">${n0(rem)}</div><div class="small">Έφαγες ${n0(eaten)} από ${n0(g.kcal)}</div>`
    : `<div class="lbl">${overMaint ? 'Πάνω από τη συντήρηση' : 'Πάνω από τον στόχο'}</div><div class="big over num">+${n0(-rem)}</div><div class="small">${overMaint ? `Συντήρηση ${n0(g.maint)} · έφαγες ${n0(t.k)}` : `Ακόμα κάτω από τη συντήρηση (${n0(g.maint)})`}</div>`;
  const deficit = g.maint - t.k;
  const wGoal = Math.round((s.waterL || 3) / 0.25);
  const canSuggest = date >= ymd() && rem > 120;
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
    <div class="plate">${plateSvg(t, g)}<div class="center">${center}</div></div>
    <div class="plate-legend">${MEALS.map((m, i) => `<span><i style="background:${MEAL_COLORS[i]}"></i>${m} ${t.meals[i] ? n0(t.meals[i]) : ''}</span>`).join('')}</div>
    ${burn.total ? `<button class="burn-pill" data-gomove>${icon('flame')}Κίνηση ${n0(burn.total)} kcal${g.bonus ? ` · στόχος ${n0(s.kcal)} + ${n0(g.bonus)}` : ''}</button>` : ''}
    <div class="macros">
      ${macro('Πρωτεΐνη', t.p, g.protein, '#ff7d5f')}${macro('Υδατάνθρακες', t.c, g.carbs, '#f3bd45')}${macro('Λιπαρά', t.f, g.fat, '#b9d36a')}
    </div>
  </section>
  <div class="wrap">
    ${installCard}
    <div class="section-title"><h2>Γεύματα</h2><span class="aside num">${t.n ? `${t.n} ${t.n === 1 ? 'καταχώριση' : 'καταχωρίσεις'}` : ''}</span></div>
    ${MEALS.map((_, i) => mealCard(date, i)).join('')}
    ${canSuggest ? `<button class="btn ghost suggest-btn" data-suggest>${icon('spark')}Πρόταση για τα υπόλοιπα γεύματα</button>` : ''}
    <div class="section-title" id="move"><h2>Κίνηση</h2><span class="aside num">${burn.total ? `${n0(burn.total)} kcal` : ''}</span></div>
    <section class="card move">
      <button class="mrow" data-steps><span class="ic">${icon('shoe')}</span><span class="t"><b>${burn.steps ? `${n0(burn.steps)} βήματα` : 'Βήματα'}</b><small>${burn.steps ? (S().days[date]?.a?.src === 'health' ? 'από Υγεία' : 'χειροκίνητα') : 'πάτα για να τα γράψεις'}</small></span><span class="k num">${burn.steps ? n0(burn.stepsK) : ''}</span></button>
      ${burn.ex.map((x) => `<button class="mrow" data-wk="${x.id}"><span class="ic">${icon('flame')}</span><span class="t"><b>${workoutLine(x)}</b><small>${x.t === 'other' ? 'από ρολόι' : `${String(x.met).replace('.', ',')} MET`}</small></span><span class="k num">${n0(x.kcal)}</span></button>`).join('')}
      <div class="move-actions"><button class="chip" data-addwk>${icon('plus')}Άσκηση</button><button class="chip" data-health>${icon('heart')}Βήματα από Υγεία</button></div>
      ${burn.total ? `<p class="explain" style="margin:10px 2px 0">Συντήρηση σήμερα ${n0(g.maint)} kcal. ${g.bonus ? `Στον στόχο μπήκαν +${n0(g.bonus)} (${Math.round((s.eatBack ?? 0.5) * 100)}%), γιατί οι εκτιμήσεις καύσης συνήθως είναι λίγο αισιόδοξες.` : 'Ο στόχος μένει ίδιος· η κίνηση μεγαλώνει το έλλειμμα.'}</p>` : ''}
    </section>
    <div class="card water">
      <div class="wtop"><div class="wl">Νερό<small><b class="num">${n1(w * 0.25)}</b> / ${n1(s.waterL || 3)} λίτρα</small></div>
        <div class="wbtns"><button class="step sm" data-wminus aria-label="Ένα ποτήρι λιγότερο">${icon('minus')}</button><button class="chip" data-wadd="1">+250 ml</button><button class="chip" data-wadd="2">+½ λ.</button></div></div>
      <div class="wbar" role="group" aria-label="Νερό σε ποτήρια των 250 ml">${Array.from({ length: Math.max(wGoal, w) }, (_, i) => `<button class="${i < w ? 'on' : ''}${i >= wGoal ? ' extra' : ''}" data-cup="${i}" aria-label="${n1((i + 1) * 0.25)} λίτρα"><span></span></button>`).join('')}</div>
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
    if (b.dataset.wadd) { setWater(cur.date, w + +b.dataset.wadd); rerender(); return; }
    if (b.dataset.wminus !== undefined) { setWater(cur.date, w - 1); rerender(); return; }
    if (b.dataset.steps !== undefined) { openSteps({ date: cur.date }); return; }
    if (b.dataset.health !== undefined) { quickHealth(cur.date); return; }
    if (b.dataset.addwk !== undefined) { openWorkout({ date: cur.date }); return; }
    if (b.dataset.wk) { const x = dayBurn(cur.date).ex.find((y) => y.id === b.dataset.wk); if (x) openWorkout({ date: cur.date, w: x }); return; }
    if (b.dataset.gomove !== undefined) { el.querySelector('#move')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (b.dataset.suggest !== undefined) { openSuggest({ date: cur.date }); return; }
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
    navigator.serviceWorker.register('sw.js').then((reg) => {
      // στο iPhone η εφαρμογή συνήθως «ξυπνά» αντί να ξανανοίγει: έλεγχος για νέα έκδοση κάθε φορά που εμφανίζεται
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!had) return;
      // νέα έκδοση: ανανέωση αμέσως αν δεν είναι ανοιχτό κάποιο φύλλο, αλλιώς ειδοποίηση
      if (!document.querySelector('.sheet-wrap')) location.reload();
      else toast('Υπάρχει νέα έκδοση', 'Ανανέωση', () => location.reload(), 15000);
    });
  }
}
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (RENDER[h] && h !== cur.tab) { closeAllSheets(); go(h); } });
export { openSheet, scanFlow, defaultMeal };
boot();
