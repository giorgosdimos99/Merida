// Φύλλα προσθήκης: αναζήτηση, τρόφιμο (ποσότητα), γρήγορη προσθήκη, νέο τρόφιμο, συνταγή, barcode
import { esc, icon, n0, n1, num, fmtIn, debounce, uid, dayTitle, ymd, $ } from './util.js';
import { S, MEALS, MEALS_SHORT, addEntry, updateEntry, removeEntry, restoreEntry, isFav, toggleFav, deleteCustom, entryTotals, inPantry, togglePantry } from './store.js';
import { search, getFood, customFoods, units, defaultAmount, whenReady, isReady, searchOnline, rememberOnline, storeCustom, findByCode, lookupBarcodeOnline, SRC, genericFoods, categories } from './foods.js';
import { openSheet, toast, confirmBox, changed, selectOnFocus } from './ui.js';
import { openScanner } from './scanner.js';
import { openPhoto } from './ai.js';

export function defaultMeal() {
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  if (h < 11) return 0; if (h < 16) return 1; if (h < 18.5) return 3; if (h < 23) return 2; return 3;
}
const gl = (f) => (f.ml ? 'ml' : 'γρ.');
export const mealSeg = (m, attr = 'data-meal') => `<div class="seg" role="radiogroup" aria-label="Γεύμα">${MEALS_SHORT.map((x, i) => `<button type="button" role="radio" aria-checked="${i === m}" class="${i === m ? 'on' : ''}" ${attr}="${i}">${x}</button>`).join('')}</div>`;
export function bindSeg(root, attr, onPick) {
  root.querySelectorAll(`[${attr}]`).forEach((b) => (b.onclick = () => {
    root.querySelectorAll(`[${attr}]`).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
    onPick(+b.getAttribute(attr));
  }));
}

export function resultRow(f, { plus = true } = {}) {
  const v = f.v;
  const badge = f.src === 'r' ? 'Συνταγή' : f.src === 'u' ? 'Δικό μου' : f.src === 'off' ? 'Barcode' : '';
  return `<li class="res"><button class="main" data-open="${esc(f.id)}">
    <div class="n">${esc(f.n)}</div>
    <div class="d">${badge ? `<span class="badge">${badge}</span>` : ''}${f.b ? esc(f.b) + ' · ' : ''}<b>${n0(v[0])}</b> kcal/100${f.ml ? 'ml' : 'γρ.'} · Π ${n1(v[1])} · Υ ${n1(v[2])} · Λ ${n1(v[3])}</div>
  </button>${plus ? `<button class="plus" data-plus="${esc(f.id)}" aria-label="Γρήγορη προσθήκη ${esc(f.n)}"><span>${icon('plus')}</span></button>` : ''}</li>`;
}

// ---------- Αναζήτηση / προσθήκη ----------
// ctx: { date, meal, mode: 'add' | 'pick', onPick(food, grams, unitLabel, qty) }
export function openAdd(ctx = {}) {
  const c = { date: ctx.date || ymd(), meal: ctx.meal ?? defaultMeal(), mode: ctx.mode || 'add', onPick: ctx.onPick };
  const pick = c.mode === 'pick';
  const title = pick ? 'Υλικό συνταγής' : c.date === ymd() ? 'Προσθήκη φαγητού' : `Προσθήκη · ${dayTitle(c.date)}`;
  const sh = openSheet({
    title, full: true,
    body: `
      ${pick ? '' : mealSeg(c.meal)}
      <div class="search" style="margin-top:12px">${icon('search')}
        <input class="input" id="add-q" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Τρόφιμο, προϊόν ή μάρκα" aria-label="Αναζήτηση">
        <button class="clear hide" data-clear aria-label="Καθαρισμός">${icon('close')}</button>
        <button class="scan-btn" data-scan aria-label="Σάρωση barcode">${icon('scan')}</button>
      </div>
      <div data-home>
        ${pick ? '' : `<div class="quick q4">
          <button data-photo class="ai">${icon('camera')}Φωτογραφία<br>φαγητού</button>
          <button data-quick>${icon('bolt')}Γρήγορη<br>προσθήκη</button>
          <button data-new>${icon('pencil')}Νέο<br>τρόφιμο</button>
          <button data-recipe>${icon('pot')}Νέα<br>συνταγή</button></div>`}
        <div class="tabs" role="tablist">
          <button class="chip on" data-list="recent">Πρόσφατα</button>
          <button class="chip" data-list="fav">Αγαπημένα</button>
          <button class="chip" data-list="mine">Δικά μου</button>
          <button class="chip" data-list="cat">Κατηγορίες</button>
        </div>
      </div>
      <ul class="results" data-results></ul>
      <div data-more></div>`,
  });
  const b = sh.body;
  const q = b.querySelector('#add-q');
  const res = b.querySelector('[data-results]');
  const more = b.querySelector('[data-more]');
  const home = b.querySelector('[data-home]');
  let list = 'recent', catSel = null;

  if (!pick) bindSeg(b, 'data-meal', (m) => (c.meal = m));
  const choose = (f) => openFood(f, { date: c.date, meal: c.meal, mode: c.mode, onPick: c.onPick ? (...a) => { sh.close(true); c.onPick(...a); } : null, onAdded: () => sh.close(true) });

  function renderHome() {
    more.innerHTML = '';
    const st = S();
    let foods = [];
    if (list === 'recent') foods = st.recent.map(getFood).filter(Boolean).slice(0, 40);
    if (list === 'fav') foods = st.fav.map(getFood).filter(Boolean);
    if (list === 'mine') foods = customFoods();
    if (list === 'cat') {
      if (!catSel) {
        const cats = categories(); const g = genericFoods();
        res.innerHTML = `<li><div class="catgrid">${Object.entries(cats).map(([k, name]) => `<button data-cat="${k}">${esc(name)}<small>${g.filter((f) => f.cat === k).length} τρόφιμα</small></button>`).join('')}</div></li>`;
        return;
      }
      foods = genericFoods().filter((f) => f.cat === catSel);
      res.innerHTML = `<li><button class="chip" data-catback style="margin:6px 0">${icon('back')}${esc(categories()[catSel])}</button></li>` + foods.map((f) => resultRow(f, { plus: !pick })).join('');
      return;
    }
    const empty = {
      recent: ['Ακόμα τίποτα εδώ', 'Ό,τι προσθέτεις εμφανίζεται εδώ για να το ξαναβάζεις με ένα πάτημα.'],
      fav: ['Χωρίς αγαπημένα', 'Πάτα το αστεράκι σε ένα τρόφιμο για να το κρατήσεις εδώ.'],
      mine: ['Χωρίς δικά σου τρόφιμα', 'Όσα σαρώνεις, φτιάχνεις ή μαγειρεύεις ως συνταγή μένουν εδώ.'],
    }[list];
    res.innerHTML = foods.length ? foods.map((f) => resultRow(f, { plus: !pick })).join('') : `<li class="empty"><b>${empty[0]}</b>${empty[1]}</li>`;
  }

  const runSearch = debounce(async () => {
    const text = q.value.trim();
    b.querySelector('[data-clear]').classList.toggle('hide', !text);
    home.classList.toggle('hide', !!text);
    if (!text) { renderHome(); return; }
    if (!isReady()) { res.innerHTML = '<li class="empty">Φορτώνει η βάση τροφίμων…</li>'; await whenReady(); if (q.value.trim() !== text) return; }
    const found = search(text);
    res.innerHTML = found.length ? found.map((f) => resultRow(f, { plus: !pick })).join('') : `<li class="empty"><b>Δεν βρέθηκε «${esc(text)}»</b>Δοκίμασε άλλη λέξη, σάρωσε το barcode ή ψάξε online.</li>`;
    more.innerHTML = `<div style="display:grid;gap:8px;margin:14px 0 8px">
      <button class="btn ghost" data-online>${icon('globe')}Ψάξε «${esc(text)}» online</button>
      ${pick ? '' : `<button class="btn ghost" data-newname>${icon('pencil')}Φτιάξε το «${esc(text)}»</button>`}</div>`;
  }, 110);
  q.addEventListener('input', runSearch);
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') q.blur(); });

  b.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.clear !== undefined) { q.value = ''; runSearch(); q.focus(); return; }
    if (t.dataset.scan !== undefined) { scanFlow({ date: c.date, meal: c.meal, mode: c.mode, onPick: c.onPick ? (...a) => { sh.close(true); c.onPick(...a); } : null }); return; }
    if (t.dataset.photo !== undefined) { sh.close(true); openPhoto({ date: c.date, meal: c.meal }); return; }
    if (t.dataset.quick !== undefined) { openQuickAdd({ date: c.date, meal: c.meal }); return; }
    if (t.dataset.new !== undefined) { openFoodForm({ after: (f) => choose(f) }); return; }
    if (t.dataset.newname !== undefined) { openFoodForm({ n: q.value.trim(), after: (f) => choose(f) }); return; }
    if (t.dataset.recipe !== undefined) { openRecipe({ after: (f) => choose(f) }); return; }
    if (t.dataset.list) {
      list = t.dataset.list; catSel = null;
      b.querySelectorAll('[data-list]').forEach((x) => x.classList.toggle('on', x === t));
      renderHome(); return;
    }
    if (t.dataset.cat) { catSel = t.dataset.cat; renderHome(); return; }
    if (t.dataset.catback !== undefined) { catSel = null; renderHome(); return; }
    if (t.dataset.online !== undefined) {
      const text = q.value.trim();
      more.innerHTML = '<p class="empty">Ψάχνω στο Open Food Facts…</p>';
      try {
        const items = await searchOnline(text);
        more.innerHTML = items.length
          ? `<div class="section-title" style="margin:18px 2px 4px"><h2>Online</h2><span class="aside">Open Food Facts</span></div><ul class="results">${items.map((f) => resultRow(f, { plus: false }).replace('data-open=', 'data-online-open=')).join('')}</ul>`
          : '<p class="empty"><b>Ούτε online βρέθηκε</b>Σάρωσε το barcode ή φτιάξ\' το με τα στοιχεία της ετικέτας.</p>';
        more._items = items;
      } catch {
        more.innerHTML = '<p class="empty"><b>Η online αναζήτηση δεν απαντά τώρα</b>Η υπηρεσία είναι συχνά φορτωμένη. Το barcode δουλεύει πιο σίγουρα.</p>';
      }
      return;
    }
    const oo = t.dataset.onlineOpen;
    if (oo) { const f = (more._items || []).find((x) => x.id === oo); if (f) choose(rememberOnline(f)); return; }
    if (t.dataset.open) { const f = getFood(t.dataset.open); if (f) choose(f); return; }
    if (t.dataset.plus) {
      const f = getFood(t.dataset.plus); if (!f) return;
      const a = defaultAmount(f); const u = units(f)[a.unit] || units(f)[0];
      const g = a.qty * u.g;
      const en = addEntry(c.date, f, g, c.meal, a.unit ? u.label : null, a.qty);
      t.classList.add('done'); t.querySelector('span').innerHTML = icon('check');
      changed();
      toast(`${f.n} · ${a.unit ? u.label : n0(g) + ' ' + gl(f)} · ${n0(entryTotals(en).k)} kcal`, 'Αναίρεση', () => { removeEntry(c.date, en.id); changed(); t.classList.remove('done'); t.querySelector('span').innerHTML = icon('plus'); });
    }
  });

  renderHome();
  if (!S().recent.length && !pick) { /* πρώτη φορά: δείξε κατηγορίες */ list = 'cat'; b.querySelectorAll('[data-list]').forEach((x) => x.classList.toggle('on', x.dataset.list === 'cat')); renderHome(); }
  setTimeout(() => q.focus(), 350);
  return sh;
}

// ---------- Τρόφιμο: ποσότητα και προσθήκη / επεξεργασία ----------
// opts: { date, meal, entry, mode: 'add'|'pick'|'browse', onPick }
export function openFood(food, opts = {}) {
  if (!food.v) { openFoodForm({ ...food, code: food.code, edit: null }); return; }
  const entry = opts.entry || null;
  const pick = opts.mode === 'pick';
  const us = units(food);
  let unit = 0, qty = 100, meal = entry ? entry.m : opts.meal ?? defaultMeal();
  if (entry) {
    const ui = entry.u ? us.findIndex((u) => u.label === entry.u) : -1;
    if (ui > 0) { unit = ui; qty = entry.q ?? Math.round((entry.g / us[ui].g) * 100) / 100; } else { unit = 0; qty = entry.g; }
  } else if (opts.grams) { qty = opts.grams; } else { const a = defaultAmount(food); unit = Math.min(a.unit, us.length - 1); qty = a.qty; }
  const date = opts.date || ymd();
  const v = food.v;
  const per = food.ml ? '100 ml' : '100 γρ.';
  const row = (l, x, u = 'γρ.', cls = '') => (x == null ? '' : `<tr class="${cls}"><td>${l}</td><td>${n1(x)} ${u}</td></tr>`);
  const sh = openSheet({
    title: food.n,
    body: `
      <p class="food-sub">${food.b ? esc(food.b) + ' · ' : ''}${SRC[food.src] || ''}</p>
      <div class="food-kcal"><b class="num" data-k>0</b><span>kcal</span></div>
      <div class="mbar" data-mbar></div>
      <div class="mleg" data-mleg></div>
      <div class="amount">
        <button class="step" data-dec aria-label="Λιγότερο">${icon('minus')}</button>
        <input class="input num" id="food-amt" inputmode="decimal" enterkeyhint="done" autocomplete="off" aria-label="Ποσότητα">
        <button class="step" data-inc aria-label="Περισσότερο">${icon('plus')}</button>
      </div>
      <div class="units" role="radiogroup" aria-label="Μονάδα">${us.map((u, i) => `<button type="button" class="chip ${i === unit ? 'on' : ''}" data-unit="${i}">${esc(u.label)}${i ? ` · ${n0(u.g)} ${gl(food)}` : ''}</button>`).join('')}</div>
      ${pick ? '' : `<div class="field"><span>Γεύμα</span>${mealSeg(meal, 'data-fmeal')}</div>`}
      <table class="per100"><tbody>
        <tr><td><b>Ανά ${per}</b></td><td></td></tr>
        ${row('Θερμίδες', v[0], 'kcal')}${row('Πρωτεΐνη', v[1])}${row('Υδατάνθρακες', v[2])}${row('σάκχαρα', v[5], 'γρ.', 'sub')}${row('Λιπαρά', v[3])}${row('Φυτικές ίνες', v[4])}${row('Αλάτι', v[6])}
      </tbody></table>
      <div class="row" style="margin-top:14px;flex-wrap:wrap">
        <button class="btn ghost small star ${isFav(food.id) ? 'on' : ''}" data-fav>${icon('star')}<span>${isFav(food.id) ? 'Στα αγαπημένα' : 'Αγαπημένο'}</span></button>
        <button class="btn ghost small home ${inPantry(food.id) ? 'on' : ''}" data-home>${icon(inPantry(food.id) ? 'check' : 'home')}<span>${inPantry(food.id) ? 'Το έχω σπίτι' : 'Στο σπίτι'}</span></button>
        ${['u', 'off', 'r'].includes(food.src) ? `<button class="btn ghost small" data-edit>${icon('pencil')}Επεξεργασία</button>` : ''}
      </div>
      ${food.cat === 'alc' ? '<p class="src-note">Το γκρι κομμάτι της μπάρας είναι θερμίδες από το ίδιο το αλκοόλ (7 kcal ανά γραμμάριο). Δεν είναι πρωτεΐνη, υδατάνθρακες ή λιπαρά, αλλά μετράνε κανονικά στις θερμίδες της ημέρας.</p>' : ''}
      <p class="src-note">${food.src === 'g' ? (food.from === 'USDA' ? 'Πηγή: USDA FoodData Central' : 'Τιμές κατά προσέγγιση από ελληνικές ετικέτες') : food.src === 'p' || food.src === 'off' ? `Πηγή: Open Food Facts${food.code ? ' · ' + esc(food.code) : ''}. Αν διαφέρει από τη συσκευασία, διόρθωσέ το με «Επεξεργασία» αφού το σαρώσεις.` : ''}</p>`,
    foot: entry
      ? `<div class="row"><button class="btn danger" data-del style="flex:0 0 auto;width:auto">${icon('trash')}</button><button class="btn" data-save>Αποθήκευση</button></div>`
      : `<button class="btn" data-save>Προσθήκη</button>`,
  });
  const b = sh.body, f = sh.foot;
  const amt = b.querySelector('#food-amt');
  selectOnFocus(amt);
  const grams = () => { const x = num(amt.value); return Number.isFinite(x) && x > 0 ? x * us[unit].g : 0; };
  function update() {
    const g = grams(); const k = (v[0] * g) / 100, p = (v[1] * g) / 100, c = (v[2] * g) / 100, fa = (v[3] * g) / 100;
    b.querySelector('[data-k]').textContent = n0(k);
    const alc = food.cat === 'alc' ? Math.max(0, k - (p * 4 + c * 4 + fa * 9)) : 0; // θερμίδες από το αλκοόλ
    const tot = p * 4 + c * 4 + fa * 9 + alc || 1;
    b.querySelector('[data-mbar]').innerHTML = `<span style="width:${(p * 400) / tot}%;background:var(--prot)"></span><span style="width:${(c * 400) / tot}%;background:var(--carb)"></span><span style="width:${(fa * 900) / tot}%;background:var(--fat)"></span>${alc ? `<span style="width:${(alc * 100) / tot}%;background:var(--muted);opacity:.45" title="Αλκοόλ"></span>` : ''}`;
    b.querySelector('[data-mleg]').innerHTML = [['Πρωτεΐνη', p, 'prot'], ['Υδατάνθρ.', c, 'carb'], ['Λιπαρά', fa, 'fat']].map(([l, x, k2]) => `<div><i style="background:var(--${k2})"></i>${l}<b>${n1(x)} γρ.</b></div>`).join('');
    const btn = f.querySelector('[data-save]');
    btn.disabled = !g;
    if (!entry) btn.textContent = pick ? `Προσθήκη στη συνταγή · ${n0(g)} ${gl(food)}` : `Προσθήκη στο ${MEALS[meal]} · ${n0(k)} kcal`;
  }
  const setQty = (x) => { qty = Math.max(0, Math.round(x * 100) / 100); amt.value = fmtIn(qty); update(); };
  setQty(qty);
  amt.addEventListener('input', update);
  amt.addEventListener('keydown', (e) => { if (e.key === 'Enter') amt.blur(); });
  const step = () => (unit ? 0.5 : food.ml ? 25 : num(amt.value) < 30 ? 5 : 10);
  b.querySelector('[data-dec]').onclick = () => setQty((num(amt.value) || 0) - step());
  b.querySelector('[data-inc]').onclick = () => setQty((num(amt.value) || 0) + step());
  b.querySelectorAll('[data-unit]').forEach((x) => (x.onclick = () => {
    const g = grams(); unit = +x.dataset.unit;
    b.querySelectorAll('[data-unit]').forEach((y) => y.classList.toggle('on', y === x));
    setQty(unit ? 1 : Math.round(g || 100));
  }));
  if (!pick) bindSeg(b, 'data-fmeal', (m) => { meal = m; update(); });
  b.querySelector('[data-fav]').onclick = (e) => {
    const on = toggleFav(food.id); const t = e.currentTarget;
    t.classList.toggle('on', on); t.querySelector('span').textContent = on ? 'Στα αγαπημένα' : 'Αγαπημένο';
  };
  b.querySelector('[data-home]').onclick = (e) => {
    const on = togglePantry(food.id); const t = e.currentTarget;
    t.classList.toggle('on', on); t.innerHTML = `${icon(on ? 'check' : 'home')}<span>${on ? 'Το έχω σπίτι' : 'Στο σπίτι'}</span>`;
    changed();
  };
  const ed = b.querySelector('[data-edit]');
  if (ed) ed.onclick = () => { sh.close(true); food.src === 'r' ? openRecipe({ edit: food }) : openFoodForm({ edit: food }); };
  f.querySelector('[data-save]').onclick = () => {
    const g = grams(); if (!g) return;
    const ul = unit ? us[unit].label : null;
    if (pick) { sh.close(true); opts.onPick && opts.onPick(food, g, ul, unit ? qty : null); return; }
    if (entry) {
      updateEntry(date, entry.id, { g: Math.round(g * 10) / 10, m: meal, u: ul, q: unit ? qty : null });
      sh.close(true); changed(); toast('Αποθηκεύτηκε');
    } else {
      const en = addEntry(date, food, g, meal, ul, unit ? qty : null);
      sh.close(true); changed();
      toast(`${MEALS[meal]}: ${food.n} · ${n0(entryTotals(en).k)} kcal`, 'Αναίρεση', () => { removeEntry(date, en.id); changed(); });
      if (opts.onAdded) opts.onAdded(en);
    }
  };
  const del = f.querySelector('[data-del]');
  if (del) del.onclick = () => {
    const r = removeEntry(date, entry.id); sh.close(true); changed();
    toast('Διαγράφηκε', 'Αναίρεση', () => { restoreEntry(date, r); changed(); });
  };
  update();
  return sh;
}

// ---------- Γρήγορη προσθήκη θερμίδων (π.χ. έξω για φαγητό) ----------
export function openQuickAdd({ date = ymd(), meal = defaultMeal(), entry = null } = {}) {
  const v = entry ? entry.v : [null, null, null, null];
  const sh = openSheet({
    title: entry ? 'Γρήγορη καταχώριση' : 'Γρήγορη προσθήκη',
    body: `
      <p class="food-sub">Για όταν ξέρεις μόνο τις θερμίδες, π.χ. φαγητό έξω.</p>
      <label class="field"><span>Θερμίδες</span><div class="input-unit"><input class="input num" id="qa-k" inputmode="numeric" value="${fmtIn(v[0])}" placeholder="π.χ. 650" style="font-size:22px;font-weight:700"><em>kcal</em></div></label>
      <div class="grid2">
        <label class="field"><span>Πρωτεΐνη</span><div class="input-unit"><input class="input num" id="qa-p" inputmode="decimal" value="${fmtIn(v[1])}" placeholder="προαιρ."><em>γρ.</em></div></label>
        <label class="field"><span>Υδατάνθρακες</span><div class="input-unit"><input class="input num" id="qa-c" inputmode="decimal" value="${fmtIn(v[2])}" placeholder="προαιρ."><em>γρ.</em></div></label>
        <label class="field"><span>Λιπαρά</span><div class="input-unit"><input class="input num" id="qa-f" inputmode="decimal" value="${fmtIn(v[3])}" placeholder="προαιρ."><em>γρ.</em></div></label>
        <label class="field"><span>Περιγραφή</span><input class="input" id="qa-n" value="${entry && entry.n !== 'Γρήγορη προσθήκη' ? esc(entry.n) : ''}" placeholder="π.χ. Σουβλάκι έξω"></label>
      </div>
      <div class="field"><span>Γεύμα</span>${mealSeg(entry ? entry.m : meal, 'data-qmeal')}</div>`,
    foot: entry ? `<div class="row"><button class="btn danger" data-del style="flex:0 0 auto;width:auto">${icon('trash')}</button><button class="btn" data-save>Αποθήκευση</button></div>` : `<button class="btn" data-save>Προσθήκη</button>`,
  });
  let m = entry ? entry.m : meal;
  bindSeg(sh.body, 'data-qmeal', (x) => (m = x));
  ['#qa-k', '#qa-p', '#qa-c', '#qa-f'].forEach((s) => selectOnFocus(sh.body.querySelector(s)));
  sh.foot.querySelector('[data-save]').onclick = () => {
    const val = (s) => { const x = num(sh.body.querySelector(s).value); return Number.isFinite(x) && x >= 0 ? x : 0; };
    let k = val('#qa-k'); const p = val('#qa-p'), c = val('#qa-c'), f = val('#qa-f');
    if (!k && (p || c || f)) k = p * 4 + c * 4 + f * 9;
    if (!k) { sh.body.querySelector('#qa-k').focus(); return; }
    const n = sh.body.querySelector('#qa-n').value.trim() || 'Γρήγορη προσθήκη';
    if (entry) updateEntry(date, entry.id, { n, m, v: [k, p, c, f, 0, null, null], g: 100 });
    else addEntry(date, { id: 'quick', n, v: [k, p, c, f, 0, null, null] }, 100, m, null, null, { quick: true });
    sh.close(true); changed(); toast(entry ? 'Αποθηκεύτηκε' : `${MEALS[m]}: ${n0(k)} kcal`);
  };
  const del = sh.foot.querySelector('[data-del]');
  if (del) del.onclick = () => { const r = removeEntry(date, entry.id); sh.close(true); changed(); toast('Διαγράφηκε', 'Αναίρεση', () => { restoreEntry(date, r); changed(); }); };
  if (!entry) setTimeout(() => sh.body.querySelector('#qa-k').focus(), 350);
}

// ---------- Νέο / επεξεργασία τροφίμου (και από barcode) ----------
export function openFoodForm({ edit = null, code = '', n = '', b = '', note = '', after } = {}) {
  const f = edit || { n, b, code, v: [null, null, null, null, null, null, null], por: [], ml: false };
  const p0 = (f.por || [])[0] || ['', ''];
  const pk = (f.por || []).find((x) => x[0] === 'Συσκευασία');
  const val = (x) => fmtIn(x);
  const sh = openSheet({
    title: edit ? 'Επεξεργασία τροφίμου' : 'Νέο τρόφιμο',
    full: true,
    body: `
      ${note ? `<div class="card notice"><p>${esc(note)}</p></div>` : ''}
      <label class="field"><span>Όνομα</span><input class="input" id="ff-n" value="${esc(f.n)}" placeholder="π.χ. Γιαούρτι στραγγιστό 2%" autocomplete="off"></label>
      <div class="grid2">
        <label class="field"><span>Μάρκα</span><input class="input" id="ff-b" value="${esc(f.b || '')}" placeholder="προαιρετικό" autocomplete="off"></label>
        <label class="field"><span>Barcode</span><div class="search"><input class="input num" id="ff-code" inputmode="numeric" value="${esc(f.code || '')}" placeholder="προαιρ." style="padding-left:14px;padding-right:14px"></div></label>
      </div>
      <div class="field"><span>Οι τιμές της ετικέτας είναι ανά</span><div class="seg"><button type="button" data-ml="0" class="${f.ml ? '' : 'on'}">100 γρ.</button><button type="button" data-ml="1" class="${f.ml ? 'on' : ''}">100 ml</button></div></div>
      <label class="field"><span>Ενέργεια</span><div class="input-unit"><input class="input num" id="ff-k" inputmode="decimal" value="${val(f.v[0])}" placeholder="αν λείπει, υπολογίζεται"><em>kcal</em></div></label>
      <div class="grid2">
        <label class="field"><span>Πρωτεΐνη</span><div class="input-unit"><input class="input num" id="ff-p" inputmode="decimal" value="${val(f.v[1])}"><em>γρ.</em></div></label>
        <label class="field"><span>Υδατάνθρακες</span><div class="input-unit"><input class="input num" id="ff-c" inputmode="decimal" value="${val(f.v[2])}"><em>γρ.</em></div></label>
        <label class="field"><span>Λιπαρά</span><div class="input-unit"><input class="input num" id="ff-f" inputmode="decimal" value="${val(f.v[3])}"><em>γρ.</em></div></label>
        <label class="field"><span>εκ των οποίων σάκχαρα</span><div class="input-unit"><input class="input num" id="ff-s" inputmode="decimal" value="${val(f.v[5])}" placeholder="προαιρ."><em>γρ.</em></div></label>
        <label class="field"><span>Φυτικές ίνες</span><div class="input-unit"><input class="input num" id="ff-fib" inputmode="decimal" value="${val(f.v[4])}" placeholder="προαιρ."><em>γρ.</em></div></label>
        <label class="field"><span>Αλάτι</span><div class="input-unit"><input class="input num" id="ff-salt" inputmode="decimal" value="${val(f.v[6])}" placeholder="προαιρ."><em>γρ.</em></div></label>
      </div>
      <div class="grid2">
        <label class="field"><span>Μερίδα (όνομα)</span><input class="input" id="ff-pn" value="${esc(p0[0] === 'Συσκευασία' ? '' : p0[0])}" placeholder="π.χ. 1 κεσεδάκι"></label>
        <label class="field"><span>Μερίδα σε γρ./ml</span><input class="input num" id="ff-pg" inputmode="decimal" value="${p0[0] === 'Συσκευασία' ? '' : val(p0[1])}" placeholder="π.χ. 170"></label>
      </div>
      <label class="field"><span>Βάρος συσκευασίας</span><div class="input-unit"><input class="input num" id="ff-pk" inputmode="decimal" value="${pk ? val(pk[1]) : ''}" placeholder="προαιρετικό"><em>γρ.</em></div></label>
      <p class="explain" data-err></p>
      ${edit ? `<button class="btn danger" data-delfood style="margin-top:10px">${icon('trash')}Διαγραφή τροφίμου</button>` : ''}`,
    foot: `<button class="btn" data-save>${edit ? 'Αποθήκευση' : 'Αποθήκευση τροφίμου'}</button>`,
  });
  const B = sh.body;
  let ml = !!f.ml;
  B.querySelectorAll('[data-ml]').forEach((x) => (x.onclick = () => { ml = x.dataset.ml === '1'; B.querySelectorAll('[data-ml]').forEach((y) => y.classList.toggle('on', y === x)); }));
  B.querySelectorAll('input.num').forEach(selectOnFocus);
  sh.foot.querySelector('[data-save]').onclick = () => {
    const g = (id) => { const x = num(B.querySelector(id).value); return Number.isFinite(x) && x >= 0 ? x : null; };
    const name = B.querySelector('#ff-n').value.trim();
    const p = g('#ff-p') ?? 0, c = g('#ff-c') ?? 0, fa = g('#ff-f') ?? 0;
    let k = g('#ff-k');
    if (k == null) k = Math.round(p * 4 + c * 4 + fa * 9);
    const err = B.querySelector('[data-err]');
    if (!name) { err.textContent = 'Γράψε ένα όνομα.'; B.querySelector('#ff-n').focus(); return; }
    if (!k && !p && !c && !fa) { err.textContent = 'Συμπλήρωσε τουλάχιστον θερμίδες ή μακροθρεπτικά.'; return; }
    if (p + c + fa > 100.5) { err.textContent = 'Πρωτεΐνη + υδατάνθρακες + λιπαρά δεν γίνεται να ξεπερνούν τα 100 γρ.'; return; }
    const codeV = B.querySelector('#ff-code').value.replace(/\D/g, '');
    const por = [];
    const pn = B.querySelector('#ff-pn').value.trim(), pg = g('#ff-pg'), pkg = g('#ff-pk');
    if (pg) por.push([pn || '1 μερίδα', pg]);
    if (pkg && pkg !== pg) por.push(['Συσκευασία', pkg]);
    const id = edit ? edit.id : codeV || 'u' + uid();
    const food = storeCustom({ id, code: codeV || null, n: name, b: B.querySelector('#ff-b').value.trim(), src: edit && edit.src === 'off' ? 'off' : 'u', v: [k, p, c, fa, g('#ff-fib') ?? 0, g('#ff-s'), g('#ff-salt')], por, ml, ts: edit?.ts });
    sh.close(true); changed(); toast(edit ? 'Το τρόφιμο ενημερώθηκε' : 'Αποθηκεύτηκε στα δικά σου τρόφιμα');
    if (after) after(food);
  };
  const delf = B.querySelector('[data-delfood]');
  if (delf) delf.onclick = async () => {
    if (!(await confirmBox({ title: 'Διαγραφή τροφίμου;', text: 'Οι καταχωρίσεις που έχεις ήδη κάνει μένουν όπως είναι.', ok: 'Διαγραφή', danger: true }))) return;
    deleteCustom(edit.id); sh.close(true); changed(); toast('Διαγράφηκε');
  };
  if (!edit && !n) setTimeout(() => B.querySelector('#ff-n').focus(), 350);
}

// ---------- Συνταγή: υλικά → θερμίδες ανά μερίδα ----------
export function openRecipe({ edit = null, after } = {}) {
  const r = edit ? { n: edit.n, items: (edit.ing || []).map((x) => ({ ...x })), final: edit.final || null, servings: edit.servings || 4 } : { n: '', items: [], final: null, servings: 4 };
  const sh = openSheet({
    title: edit ? 'Επεξεργασία συνταγής' : 'Νέα συνταγή', full: true,
    body: `
      <label class="field"><span>Όνομα</span><input class="input" id="rc-n" value="${esc(r.n)}" placeholder="π.χ. Φακές της μαμάς" autocomplete="off"></label>
      <div class="section-title" style="margin:8px 2px 4px"><h2>Υλικά</h2><span class="aside" data-raw></span></div>
      <div data-items></div>
      <button class="btn ghost" data-additem style="margin:10px 0 18px">${icon('plus')}Πρόσθεσε υλικό</button>
      <div class="grid2">
        <label class="field"><span>Βάρος έτοιμου φαγητού</span><div class="input-unit"><input class="input num" id="rc-final" inputmode="decimal" value="${fmtIn(r.final)}" placeholder="ζύγισέ το"><em>γρ.</em></div></label>
        <label class="field"><span>Μερίδες</span><input class="input num" id="rc-serv" inputmode="numeric" value="${r.servings}"></label>
      </div>
      <p class="explain">Αν ζυγίσεις την κατσαρόλα μετά το μαγείρεμα (χωρίς το σκεύος), οι θερμίδες ανά γραμμάριο βγαίνουν ακριβείς ακόμα κι αν εξατμίστηκε νερό.</p>
      <div class="recipe-sum" data-sum></div>`,
    foot: `<button class="btn" data-save>Αποθήκευση συνταγής</button>`,
  });
  const B = sh.body;
  selectOnFocus(B.querySelector('#rc-final')); selectOnFocus(B.querySelector('#rc-serv'));
  function totals() {
    const t = { g: 0, v: [0, 0, 0, 0, 0, 0] };
    for (const it of r.items) { t.g += it.g; for (let i = 0; i < 6; i++) t.v[i] += ((it.v[i] || 0) * it.g) / 100; }
    return t;
  }
  function render() {
    B.querySelector('[data-items]').innerHTML = r.items.length
      ? r.items.map((it, i) => `<div class="ing"><div class="t"><div class="n">${esc(it.n)}</div><div class="d">${n0((it.v[0] * it.g) / 100)} kcal</div></div>
          <div class="g input-unit"><input class="input num" data-ig="${i}" inputmode="decimal" value="${fmtIn(it.g)}" aria-label="Γραμμάρια ${esc(it.n)}"><em>γρ.</em></div>
          <button class="icon-btn" data-rm="${i}" aria-label="Αφαίρεση ${esc(it.n)}">${icon('close')}</button></div>`).join('')
      : '<p class="empty">Πρόσθεσε τα υλικά όπως τα ζυγίζεις ωμά.</p>';
    B.querySelectorAll('[data-ig]').forEach((x) => { selectOnFocus(x); x.oninput = () => { const v = num(x.value); r.items[+x.dataset.ig].g = Number.isFinite(v) ? v : 0; sum(); }; });
    B.querySelectorAll('[data-rm]').forEach((x) => (x.onclick = () => { r.items.splice(+x.dataset.rm, 1); render(); }));
    sum();
  }
  function sum() {
    const t = totals();
    const fin = num(B.querySelector('#rc-final').value) || t.g;
    const sv = Math.max(1, Math.round(num(B.querySelector('#rc-serv').value) || 1));
    B.querySelector('[data-raw]').textContent = r.items.length ? `${n0(t.g)} γρ. ωμά` : '';
    B.querySelector('#rc-final').placeholder = t.g ? `${n0(t.g)} (ωμά)` : 'ζύγισέ το';
    B.querySelector('[data-sum]').innerHTML = `
      <div>Ανά μερίδα<b>${n0(t.v[0] / sv)} kcal</b></div>
      <div>Μερίδα<b>${n0(fin / sv)} γρ.</b></div>
      <div>Π / Υ / Λ ανά μερίδα<b>${n0(t.v[1] / sv)} / ${n0(t.v[2] / sv)} / ${n0(t.v[3] / sv)}</b></div>
      <div>Ανά 100 γρ.<b>${fin ? n0((t.v[0] * 100) / fin) : 0} kcal</b></div>`;
  }
  B.querySelector('#rc-final').oninput = sum;
  B.querySelector('#rc-serv').oninput = sum;
  B.querySelector('[data-additem]').onclick = () => openAdd({ mode: 'pick', onPick: (food, g) => { r.items.push({ fid: food.id, n: food.n, g: Math.round(g), v: food.v.slice(0, 6) }); render(); } });
  sh.foot.querySelector('[data-save]').onclick = () => {
    const name = B.querySelector('#rc-n').value.trim();
    if (!name) { B.querySelector('#rc-n').focus(); return; }
    if (!r.items.length) { toast('Πρόσθεσε τουλάχιστον ένα υλικό'); return; }
    const t = totals();
    const fin = num(B.querySelector('#rc-final').value) || t.g;
    const sv = Math.max(1, Math.round(num(B.querySelector('#rc-serv').value) || 1));
    const v = t.v.map((x) => Math.round(((x * 100) / fin) * 10) / 10);
    const food = storeCustom({ id: edit ? edit.id : 'r' + uid(), n: name, b: '', src: 'r', v: [v[0], v[1], v[2], v[3], v[4], v[5], null], por: [['1 μερίδα', Math.round(fin / sv)], ['Όλη η συνταγή', Math.round(fin)]], ml: false, ing: r.items, final: num(B.querySelector('#rc-final').value) || null, servings: sv, ts: edit?.ts });
    sh.close(true); changed(); toast('Η συνταγή αποθηκεύτηκε');
    if (after) after(food);
  };
  render();
}

// ---------- Barcode: τοπική βάση → Open Food Facts → καταχώριση από ετικέτα ----------
export function scanFlow(ctx = {}) {
  openScanner((code) => handleCode(code, ctx));
}
export async function handleCode(code, ctx = {}) {
  await whenReady();
  const local = findByCode(code);
  const open = (f) => (ctx.pantry ? ctx.pantry(f) : openFood(f, ctx));
  if (local) { open(local); return; }
  const form = (extra) => openFoodForm({ code, ...extra, after: (f) => open(f) });
  if (!navigator.onLine) { form({ note: 'Δεν υπάρχει σύνδεση για να ψάξω το barcode online. Πέρασε τα στοιχεία της ετικέτας μία φορά.' }); return; }
  toast('Ψάχνω το προϊόν online…', null, null, 8000);
  try {
    const r = await lookupBarcodeOnline(code);
    if (r && r.complete) {
      const f = rememberOnline(r.food);
      if (!ctx.pantry) toast('Βρέθηκε και μπήκε στη βάση σου');
      changed(); open(f);
    } else if (r) {
      form({ n: r.name, b: r.brand, note: 'Το προϊόν βρέθηκε αλλά χωρίς διατροφικά στοιχεία. Πέρασέ τα από την ετικέτα μία φορά και θα το βρίσκει αμέσως.' });
    } else {
      form({ note: 'Αυτό το barcode δεν υπάρχει ακόμα στη βάση. Πέρασε τα στοιχεία της ετικέτας μία φορά και την επόμενη θα το βρίσκει αμέσως.' });
    }
  } catch {
    form({ note: 'Η αναζήτηση online δεν απάντησε. Πέρασε τα στοιχεία της ετικέτας ή δοκίμασε ξανά σε λίγο.' });
  }
}

export function openEntry(date, e) {
  if (e.quick) { openQuickAdd({ date, entry: e }); return; }
  const f = getFood(e.fid) || { id: e.fid, n: e.n, b: e.b, src: 'u', v: e.v, por: [], ml: e.ml };
  // οι τιμές της καταχώρισης είναι αυτές που ίσχυαν όταν μπήκε
  openFood({ ...f, v: e.v }, { date, entry: e });
}
export { $ };
