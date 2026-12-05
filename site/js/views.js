// Οθόνες: Πρόοδος, Τρόφιμα, Στόχοι (ρυθμίσεις)
import { esc, icon, n0, n1, num, fmtIn, ymd, addDays, parseYmd, daysBetween, dayShort, dateLong, WD, debounce } from './util.js';
import { S, settings, autoTargets, DEFICITS, dayTotals, dayStatus, setWeight, weightsSorted, latestWeight, weightTrend, avgDeficit, save, KCAL_PER_KG, exportData, importData, resetAll, markBackup, togglePantry } from './store.js';
import { search, getFood, customFoods, counts, categories, genericFoods, isReady, whenReady } from './foods.js';
import { toast, confirmBox, changed, selectOnFocus } from './ui.js';
import { openAdd, openFood, openFoodForm, openRecipe, scanFlow, resultRow, defaultMeal } from './sheets.js';
import { openPantry, openPantryImport, openSuggest, pantryScan } from './plan.js';
import { openHealthHelp } from './activity.js';
import { VERSION, BUILT } from './version.js';
import { hasKey, openAiSetup } from './ai.js';
import { manualCheck } from './update.js';

// ---------- Πρόοδος ----------
let wRange = 90;
function linreg(pts) {
  const n = pts.length; if (n < 2) return null;
  const mx = pts.reduce((s, p) => s + p.x, 0) / n, my = pts.reduce((s, p) => s + p.y, 0) / n;
  let a = 0, b = 0; for (const p of pts) { a += (p.x - mx) * (p.y - my); b += (p.x - mx) ** 2; }
  return b ? a / b : null;
}

export function renderProgress(el, { go, cur }) {
  const s = settings(); const today = ymd();
  const cw = latestWeight(); const lost = s.startWeight - cw; const left = cw - s.goalWeight;
  const pct = Math.max(0, Math.min(100, ((s.startWeight - cw) / Math.max(0.1, s.startWeight - s.goalWeight)) * 100));
  const ws = weightsSorted();
  const recent = ws.filter((x) => daysBetween(x.d, today) <= 28);
  const slope = recent.length >= 4 && daysBetween(recent[0].d, recent[recent.length - 1].d) >= 10 ? linreg(recent.map((x) => ({ x: daysBetween(recent[0].d, x.d), y: x.w }))) : null;
  const perWeekScale = slope != null ? slope * 7 : null;
  const ai = avgDeficit(7);
  const planWeek = ((s.maint - s.kcal) * 7) / KCAL_PER_KG;
  const intakeWeek = ai ? (ai.def * 7) / KCAL_PER_KG : null;
  const rate = intakeWeek != null && intakeWeek > 0.05 ? intakeWeek : planWeek;
  const eta = left > 0 && rate > 0 ? new Date(Date.now() + (left / rate) * 7 * 86400000) : null;
  const todayW = S().weights[today];

  // 14 ημέρες θερμίδων
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const tots = days.map((d) => dayTotals(d));
  const maxK = Math.max(s.maint * 1.15, ...tots.map((t) => t.k));
  const logged = tots.filter((t) => t.n);
  const avg14 = logged.length ? logged.reduce((a, t) => a + t.k, 0) / logged.length : 0;
  const onTarget = days.filter((d) => dayStatus(d) === 'ok').length;
  // μέσοι όροι 7 ημερών (χωρίς σήμερα)
  const d7 = Array.from({ length: 7 }, (_, i) => dayTotals(addDays(today, -1 - i))).filter((t) => t.n);
  const av = (k) => (d7.length ? d7.reduce((a, t) => a + t[k], 0) / d7.length : 0);
  let streak = 0; for (let i = 0; i < 400; i++) { const d = addDays(today, -i); if (dayTotals(d).n) streak++; else if (i > 0) break; }

  el.innerHTML = `
  <section class="band">
    <div class="topbar"><h1>Πρόοδος</h1><div class="sub">στόχος ${n1(s.goalWeight)} κιλά</div></div>
    <div class="hero-num num" style="margin-top:8px">${n1(cw)}<small>κιλά</small></div>
    <div class="kpis">
      <div>Έχασες<b class="num">${n1(Math.max(0, lost))} κιλά</b></div>
      <div>Απομένουν<b class="num">${n1(Math.max(0, left))} κιλά</b></div>
      <div>Ζυγαριά<b class="num">${perWeekScale == null ? '—' : `${perWeekScale <= 0 ? '−' : '+'}${n1(Math.abs(perWeekScale))} κ./εβδ.`}</b></div>
    </div>
    <div class="goalbar"><div class="track"><span style="width:${pct}%;background:var(--lime)"></span></div>
      <div class="ends"><span>Αρχή ${n1(s.startWeight)}</span><span>${n0(pct)}%</span><span>Στόχος ${n1(s.goalWeight)}</span></div></div>
  </section>
  <div class="wrap">
    <div class="card" style="margin-top:16px">
      <div class="section-title" style="margin:0 2px 10px"><h2 style="font-size:17px">Ζύγισμα σήμερα</h2><span class="aside">${todayW ? 'καταγράφηκε' : 'πρωί, νηστικός'}</span></div>
      <div class="weigh">
        <button class="step" data-wd aria-label="Μείον 0,1">${icon('minus')}</button>
        <div class="input-unit"><input class="input num" id="w-in" inputmode="decimal" value="${fmtIn(todayW || cw)}" aria-label="Βάρος σε κιλά"><em>κιλά</em></div>
        <button class="step" data-wu aria-label="Συν 0,1">${icon('plus')}</button>
      </div>
      <button class="btn" data-wsave style="margin-top:10px">${todayW ? 'Ενημέρωση βάρους' : 'Καταγραφή βάρους'}</button>
    </div>

    <div class="section-title"><h2>Βάρος</h2>
      <div class="seg" style="width:180px">${[[30, '30 μ.'], [90, '90 μ.'], [0, 'Όλα']].map(([r, l]) => `<button class="${wRange === r ? 'on' : ''}" data-range="${r}">${l}</button>`).join('')}</div></div>
    <div class="card plain">
      <div class="fig" data-wfig><svg aria-label="Γράφημα βάρους"></svg></div>
      <div class="legend" style="margin-top:8px"><span><i style="background:var(--muted);border-radius:50%"></i>Ζυγίσματα</span><span><i style="background:var(--ink)"></i>Τάση</span><span><i style="background:var(--lime-3)"></i>Στόχος</span></div>
    </div>

    <div class="card">
      <p style="margin:0 0 8px;font-weight:700;font-size:17px">${eta ? `Πρόβλεψη: ${n1(s.goalWeight)} κιλά γύρω στις ${esc(dateLong(eta))}` : left <= 0 ? 'Έφτασες τον στόχο σου. Ώρα για συντήρηση.' : 'Πρόβλεψη'}</p>
      <p class="explain" style="margin:0">${ai
        ? `Τις τελευταίες ${ai.days} ${ai.days === 1 ? 'μέρα' : 'μέρες'} έτρωγες κατά μέσο όρο <b>${n0(ai.intake)} kcal</b>${ai.burn >= 20 ? ` και έκαιγες με την κίνηση ≈ ${n0(ai.burn)} kcal` : ''}, δηλαδή ${ai.def >= 0 ? 'έλλειμμα' : 'πλεόνασμα'} ≈ ${n0(Math.abs(ai.def))} kcal τη μέρα από τη συντήρηση (${n0(s.maint)}${ai.burn >= 20 ? ' + κίνηση' : ''}). Αυτό αντιστοιχεί σε ≈ ${n1(Math.abs(intakeWeek))} κιλά την εβδομάδα.`
        : `Με στόχο ${n0(s.kcal)} kcal το έλλειμμα είναι ${n0(s.maint - s.kcal)} kcal τη μέρα, περίπου ${n1(planWeek)} κιλά την εβδομάδα.`}
        ${' '}Τις πρώτες 1–2 εβδομάδες η ζυγαριά πέφτει πιο γρήγορα από νερό· μετά μετράει η τάση.</p>
    </div>

    <div class="section-title"><h2>Θερμίδες 14 ημερών</h2><span class="aside num">μ.ό. ${n0(avg14)}</span></div>
    <div class="card plain">
      <div class="bars" data-bars>
        ${days.map((d, i) => { const t = tots[i]; const st = dayStatus(d) || 'none'; const h = t.n ? Math.max(3, (t.k / maxK) * 141) : 3; return `<button class="b" data-goday="${d}" aria-label="${dayShort(d)}: ${n0(t.k)} kcal"><span class="${st === 'ok' ? '' : st}" style="height:${h}px"></span><small>${WD[parseYmd(d).getDay()]}</small></button>`; }).join('')}
        <div class="line" style="bottom:${19 + (s.kcal / maxK) * 141}px"><em>${n0(s.kcal)}</em></div>
        <div class="line maint" style="bottom:${19 + (s.maint / maxK) * 141}px"><em>${n0(s.maint)}</em></div>
      </div>
      <div class="legend"><span><i style="background:var(--ok)"></i>Εντός στόχου</span><span><i style="background:var(--warn)"></i>Κάτω από συντήρηση</span><span><i style="background:var(--bad)"></i>Πάνω από συντήρηση</span></div>
    </div>

    <div class="section-title"><h2>Μέσοι όροι 7 ημερών</h2><span class="aside">${d7.length} ${d7.length === 1 ? 'μέρα' : 'μέρες'} με καταγραφή</span></div>
    <div class="card plain stat-list">
      <div><span>Θερμίδες</span><b>${n0(av('k'))} / ${n0(s.kcal)}</b></div>
      <div><span>Πρωτεΐνη</span><b>${n0(av('p'))} / ${n0(s.protein)} γρ.</b></div>
      <div><span>Υδατάνθρακες</span><b>${n0(av('c'))} / ${n0(s.carbs)} γρ.</b></div>
      <div><span>Λιπαρά</span><b>${n0(av('f'))} / ${n0(s.fat)} γρ.</b></div>
      <div><span>Φυτικές ίνες</span><b>${n0(av('fib'))} / ${n0(s.fiber)} γρ.</b></div>
      <div><span>Μέρες εντός στόχου (14 ημ.)</span><b>${onTarget}</b></div>
      <div><span>Συνεχόμενες μέρες καταγραφής</span><b>${streak}</b></div>
    </div>

    <details class="card log"><summary>Όλα τα ζυγίσματα (${ws.length})</summary>
      <ul class="wlog">${ws.slice().reverse().map((x) => `<li><span>${esc(dayShort(x.d))} ${parseYmd(x.d).getFullYear()}</span><b>${n1(x.w)} κιλά</b><button class="icon-btn" data-wdel="${x.d}" aria-label="Διαγραφή ${esc(dayShort(x.d))}">${icon('trash')}</button></li>`).join('')}</ul>
    </details>
  </div>`;

  const inp = el.querySelector('#w-in'); selectOnFocus(inp);
  const bump = (d) => { const v = num(inp.value) || cw; inp.value = fmtIn(Math.round((v + d) * 10) / 10); };
  el.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.wd !== undefined) bump(-0.1);
    if (b.dataset.wu !== undefined) bump(0.1);
    if (b.dataset.wsave !== undefined) {
      const v = num(inp.value);
      if (!(v > 30 && v < 300)) { toast('Γράψε ένα έγκυρο βάρος'); return; }
      setWeight(today, v); changed(); toast(`Καταγράφηκε: ${n1(v)} κιλά`);
    }
    if (b.dataset.range) { wRange = +b.dataset.range; changed(); }
    if (b.dataset.goday) { cur.date = b.dataset.goday; go('today'); }
    if (b.dataset.wdel) { const d = b.dataset.wdel; const old = S().weights[d]; setWeight(d, 0); changed(); toast('Διαγράφηκε', 'Αναίρεση', () => { setWeight(d, old); changed(); }); }
  };

  // Γράφημα βάρους σε πραγματικά pixel
  const fig = el.querySelector('[data-wfig]'); const svg = fig.querySelector('svg');
  const draw = () => {
    const W = fig.clientWidth, H = fig.clientHeight; if (!W) return;
    let pts = weightTrend();
    if (wRange) pts = pts.filter((p) => daysBetween(p.d, today) <= wRange);
    if (!pts.length) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle">Κατέγραψε το βάρος σου για να δεις τη γραμμή</text>`; return; }
    const L = 38, R = 12, T = 14, B = 26;
    const x0 = pts[0].d, span = Math.max(7, daysBetween(x0, today));
    const ys = [...pts.map((p) => p.w), s.goalWeight];
    let lo = Math.floor(Math.min(...ys) - 0.5), hi = Math.ceil(Math.max(...ys) + 0.5);
    if (hi - lo < 4) hi = lo + 4;
    const X = (d) => L + (daysBetween(x0, d) / span) * (W - L - R);
    const Y = (w) => T + ((hi - w) / (hi - lo)) * (H - T - B);
    const step = hi - lo > 12 ? 4 : hi - lo > 6 ? 2 : 1;
    let g = '';
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
    g += `<line x1="${L}" x2="${W - R}" y1="${Y(s.goalWeight)}" y2="${Y(s.goalWeight)}" stroke="var(--lime-3)" stroke-width="2.5" stroke-dasharray="6 5"/>`;
    g += `<text x="${W - R}" y="${Y(s.goalWeight) - 7}" text-anchor="end" style="fill:var(--lime-4);font-weight:700">Στόχος ${n1(s.goalWeight)}</text>`;
    g += pts.map((p) => `<circle cx="${X(p.d)}" cy="${Y(p.w)}" r="${pts.length > 60 ? 2.2 : 3.4}" fill="var(--muted)" opacity=".55"/>`).join('');
    if (pts.length > 1) g += `<path d="${pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.d).toFixed(1)},${Y(p.t).toFixed(1)}`).join('')}" fill="none" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
    const last = pts[pts.length - 1];
    g += `<circle cx="${X(last.d)}" cy="${Y(last.t)}" r="5" fill="var(--ink)"/>`;
    g += `<text x="${L}" y="${H - 6}">${esc(dayShort(x0))}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${esc(dayShort(today))}</text>`;
    svg.innerHTML = g;
  };
  draw();
  if (window.__wro) window.__wro.disconnect();
  window.__wro = new ResizeObserver(draw); window.__wro.observe(fig);
}

// ---------- Τρόφιμα (περιήγηση στη βάση) ----------
let fState = { q: '', tab: 'cat', cat: null };
export function renderFoods(el) {
  const c = counts();
  el.innerHTML = `
  <section class="band" style="padding-bottom:18px">
    <div class="topbar"><h1>Τρόφιμα</h1><div class="sub num">${isReady() ? `${n0(c.generic)} πρώτες ύλες · ${n0(c.products)} προϊόντα` : 'φορτώνει…'}</div></div>
    <div class="search" style="margin-top:12px">${icon('search')}
      <input class="input" id="fd-q" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Αναζήτηση σε όλη τη βάση" value="${esc(fState.q)}" style="background:rgba(255,255,255,.1);color:var(--band-ink)">
      <button class="clear ${fState.q ? '' : 'hide'}" data-clear aria-label="Καθαρισμός" style="color:var(--band-muted)">${icon('close')}</button>
      <button class="scan-btn" data-scan aria-label="Σάρωση barcode" style="background:var(--lime);color:var(--band)">${icon('scan')}</button>
    </div>
  </section>
  <div class="wrap">
    <div class="quick" style="margin-top:16px">
      <button data-new>${icon('pencil')}Νέο<br>τρόφιμο</button>
      <button data-recipe>${icon('pot')}Νέα<br>συνταγή</button>
      <button data-scan>${icon('scan')}Σάρωση<br>barcode</button>
    </div>
    <div data-home class="${fState.q ? 'hide' : ''}">
      <div class="tabs" style="margin:0 -16px;padding-left:16px;padding-right:16px">
        ${[['cat', 'Κατηγορίες'], ['home', `Στο σπίτι${S().pantry.length ? ' ' + S().pantry.length : ''}`], ['mine', `Δικά μου${c.custom ? ' ' + c.custom : ''}`], ['fav', 'Αγαπημένα']].map(([k, l]) => `<button class="chip ${fState.tab === k ? 'on' : ''}" data-ftab="${k}">${l}</button>`).join('')}
      </div>
    </div>
    <ul class="results" data-res></ul>
  </div>`;
  const q = el.querySelector('#fd-q'); const res = el.querySelector('[data-res]');
  const render = async () => {
    const text = fState.q.trim();
    el.querySelector('[data-home]').classList.toggle('hide', !!text);
    el.querySelector('[data-clear]').classList.toggle('hide', !text);
    if (text) {
      if (!isReady()) { res.innerHTML = '<li class="empty">Φορτώνει η βάση…</li>'; await whenReady(); }
      const f = search(text, { limit: 80 });
      res.innerHTML = f.length ? f.map((x) => resultRow(x)).join('') : `<li class="empty"><b>Δεν βρέθηκε</b>Σάρωσε το barcode ή φτιάξε το τρόφιμο.</li>`;
      return;
    }
    if (fState.tab === 'cat') {
      if (!fState.cat) {
        const g = genericFoods();
        res.innerHTML = `<li><div class="catgrid">${Object.entries(categories()).map(([k, name]) => `<button data-cat="${k}">${esc(name)}<small>${g.filter((f) => f.cat === k).length} τρόφιμα</small></button>`).join('')}</div></li>
          <li class="empty" style="padding-top:18px">Τα ${n0(c.products)} συσκευασμένα προϊόντα της ελληνικής αγοράς εμφανίζονται στην αναζήτηση και στη σάρωση barcode.</li>`;
      } else {
        res.innerHTML = `<li><button class="chip" data-catback style="margin:6px 0">${icon('back')}${esc(categories()[fState.cat])}</button></li>` + genericFoods().filter((f) => f.cat === fState.cat).map((x) => resultRow(x)).join('');
      }
    } else if (fState.tab === 'home') {
      const list = S().pantry.map(getFood).filter(Boolean);
      res.innerHTML = `<li><div class="quick" style="margin-top:8px">
          <button data-pmanage>${icon('plus')}Πρόσθεσε<br>τρόφιμα</button>
          <button data-pscan>${icon('scan')}Σάρωση<br>barcode</button>
          <button data-psuggest>${icon('spark')}Πρόταση<br>γευμάτων</button></div>
          <p class="explain" style="margin:6px 4px 4px">Ό,τι έχεις στο ψυγείο και στα ντουλάπια. Από αυτά βγαίνουν οι προτάσεις γευμάτων για να κλείσεις τη μέρα στον στόχο. <button class="linkish" data-plist>Πρόσθεσε από λίστα ή φωτογραφίες</button></p></li>`
        + (list.length ? list.map((x) => resultRow(x, { plus: false }).replace('</li>', `<button class="rm" data-rmhome="${esc(x.id)}" aria-label="Αφαίρεση ${esc(x.n)} από το σπίτι">${icon('close')}</button></li>`)).join('') : '<li class="empty"><b>Δεν έχεις βάλει τίποτα ακόμα</b>Σάρωσε τα προϊόντα που έχεις ή γράψε τα από το «Πρόσθεσε τρόφιμα».</li>');
    } else {
      const list = fState.tab === 'mine' ? customFoods() : S().fav.map(getFood).filter(Boolean);
      res.innerHTML = list.length ? list.map((x) => resultRow(x)).join('') : `<li class="empty"><b>${fState.tab === 'mine' ? 'Κανένα δικό σου τρόφιμο ακόμα' : 'Χωρίς αγαπημένα'}</b>${fState.tab === 'mine' ? 'Όσα σαρώνεις ή φτιάχνεις μπαίνουν εδώ.' : 'Πάτα το αστεράκι σε ένα τρόφιμο.'}</li>`;
    }
  };
  q.addEventListener('input', debounce(() => { fState.q = q.value; render(); }, 110));
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') q.blur(); });
  el.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const ctx = { date: ymd(), meal: defaultMeal() };
    if (b.dataset.clear !== undefined) { fState.q = ''; q.value = ''; render(); return; }
    if (b.dataset.scan !== undefined) { scanFlow(ctx); return; }
    if (b.dataset.new !== undefined) { openFoodForm({ after: (f) => openFood(f, ctx) }); return; }
    if (b.dataset.recipe !== undefined) { openRecipe({}); return; }
    if (b.dataset.ftab) { fState.tab = b.dataset.ftab; fState.cat = null; el.querySelectorAll('[data-ftab]').forEach((x) => x.classList.toggle('on', x === b)); render(); return; }
    if (b.dataset.cat) { fState.cat = b.dataset.cat; render(); return; }
    if (b.dataset.catback !== undefined) { fState.cat = null; render(); return; }
    if (b.dataset.open) { const f = getFood(b.dataset.open); if (f) openFood(f, ctx); return; }
    if (b.dataset.plus) { const f = getFood(b.dataset.plus); if (f) openFood(f, ctx); return; }
    if (b.dataset.pmanage !== undefined) { openPantry({ onDone: render }); return; }
    if (b.dataset.pscan !== undefined) { pantryScan(render); return; }
    if (b.dataset.plist !== undefined) { openPantryImport({ after: render }); return; }
    if (b.dataset.psuggest !== undefined) { openSuggest({ date: ymd() }); return; }
    if (b.dataset.rmhome) { const id = b.dataset.rmhome; togglePantry(id); render(); toast('Βγήκε από το σπίτι', 'Αναίρεση', () => { togglePantry(id); render(); }); }
  };
  render();
}

// ---------- Στόχοι / ρυθμίσεις ----------
export function renderSettings(el) {
  const s = settings();
  const st = S();
  const def = s.maint - s.kcal;
  const perWeek = (def * 7) / KCAL_PER_KG;
  const left = latestWeight() - s.goalWeight;
  const weeks = perWeek > 0 && left > 0 ? left / perWeek : null;
  const kP = s.protein * 4, kF = s.fat * 9, kC = s.carbs * 4, kT = kP + kF + kC || 1;
  const fld = (id, label, val, unit, extra = '') => `<label class="field"><span>${label}</span><div class="input-unit"><input class="input num" id="${id}" inputmode="decimal" value="${fmtIn(val)}" ${extra}><em>${unit}</em></div></label>`;
  const c = counts();
  el.innerHTML = `
  <section class="band">
    <div class="topbar"><h1>Στόχοι</h1><div class="sub">βάση, χωρίς άσκηση</div></div>
    <div class="hero-num num" style="margin-top:8px">${n0(s.kcal)}<small>kcal τη μέρα</small></div>
    <div class="kpis">
      <div>Έλλειμμα<b class="num">${n0(def)} kcal</b></div>
      <div>Ρυθμός<b class="num">≈${n1(perWeek)} κ./εβδ.</b></div>
      <div>Ως τα ${n1(s.goalWeight)}<b class="num">${weeks ? `≈${n0(weeks)} εβδ.` : '—'}</b></div>
    </div>
  </section>
  <div class="wrap">
    <div class="section-title"><h2>Βάρος</h2></div>
    <div class="card"><div class="grid2">${fld('s-start', 'Βάρος έναρξης', s.startWeight, 'κιλά')}${fld('s-goal', 'Στόχος', s.goalWeight, 'κιλά')}</div></div>

    <div class="section-title"><h2>Θερμίδες</h2></div>
    <div class="card">
      ${fld('s-maint', 'Θερμίδες συντήρησης (χωρίς γυμναστική)', s.maint, 'kcal')}
      <div class="presets">${DEFICITS.map((d) => `<button class="preset ${!s.customKcal && s.deficit === d.id ? 'on' : ''}" data-def="${d.id}"><span><b>${d.name} · −${d.d}</b><small>≈${n1((d.d * 7) / KCAL_PER_KG)} κιλά την εβδομάδα</small></span><span class="kc num">${n0(Math.round((s.maint - d.d) / 10) * 10)}</span></button>`).join('')}
        <button class="preset ${s.customKcal ? 'on' : ''}" data-def="custom"><span><b>Δικός μου αριθμός</b><small>γράψε τον στόχο σου</small></span><span class="kc">${s.customKcal ? n0(s.kcal) : ''}</span></button></div>
      ${s.customKcal ? fld('s-kcal', 'Ημερήσιος στόχος', s.kcal, 'kcal') : ''}
      <p class="explain">Ο στόχος είναι κάτω από τη συντήρηση κάθε μέρα. Στο «Σήμερα» το πιάτο γίνεται πορτοκαλί όταν περνάς τον στόχο και δείχνει πότε περνάς και τη συντήρηση. Πολύ χαμηλοί στόχοι (κάτω από ~1.200–1.500 kcal) για μεγάλο διάστημα κάνουν πιο δύσκολη τη διατήρηση μυών και την τήρηση.</p>
    </div>

    <div class="section-title"><h2>Μακροθρεπτικά</h2></div>
    <div class="card">
      <div class="split" aria-hidden="true"><span style="width:${(kP / kT) * 100}%;background:var(--prot)"></span><span style="width:${(kC / kT) * 100}%;background:var(--carb)"></span><span style="width:${(kF / kT) * 100}%;background:var(--fat)"></span></div>
      <div class="mleg">
        <div><i style="background:var(--prot)"></i>Πρωτεΐνη<b class="num">${n0(s.protein)} γρ.</b></div>
        <div><i style="background:var(--carb)"></i>Υδατάνθρ.<b class="num">${n0(s.carbs)} γρ.</b></div>
        <div><i style="background:var(--fat)"></i>Λιπαρά<b class="num">${n0(s.fat)} γρ.</b></div>
      </div>
      <label class="toggle"><span>Αυτόματος υπολογισμός</span><input type="checkbox" id="s-auto" ${s.autoMacros ? 'checked' : ''}></label>
      ${s.autoMacros
        ? `<div class="field"><span>Πρωτεΐνη ανά κιλό στόχου</span><div class="seg">${[1.2, 1.6, 2.0].map((x) => `<button class="${s.protPerKg === x ? 'on' : ''}" data-ppk="${x}">${n1(x)} γρ./κ.</button>`).join('')}</div></div>
           <p class="explain">1,6 γρ. ανά κιλό στόχου (${n0(s.goalWeight * 1.6)} γρ.) κρατά τη μυϊκή μάζα σε έλλειμμα και χορταίνει. Λιπαρά ${n1(s.fatPerKg)} γρ./κιλό για ορμόνες και γεύση· οι υδατάνθρακες παίρνουν ό,τι μένει.</p>`
        : `<div class="grid2">${fld('s-p', 'Πρωτεΐνη', s.protein, 'γρ.')}${fld('s-f', 'Λιπαρά', s.fat, 'γρ.')}</div>${fld('s-c', 'Υδατάνθρακες', s.carbs, 'γρ.')}<p class="explain">Σύνολο από μακροθρεπτικά: ${n0(kT)} kcal (στόχος ${n0(s.kcal)}).</p>`}
    </div>

    <div class="section-title"><h2>Κίνηση</h2></div>
    <div class="card">
      <div class="field"><span>Πόσο από την κίνηση μπαίνει στον στόχο της μέρας</span><div class="seg">${[[0, '0%'], [0.5, '50%'], [1, '100%']].map(([v, l]) => `<button class="${(s.eatBack ?? 0.5) === v ? 'on' : ''}" data-eat="${v}">${l}</button>`).join('')}</div></div>
      <p class="explain">Με 50%, αν κάψεις 800 kcal στην προπόνηση, ο στόχος της μέρας ανεβαίνει κατά 400. Οι εκτιμήσεις καύσης (και των ρολογιών) συνήθως είναι λίγο αισιόδοξες, οπότε το 50% κρατά το έλλειμμα ασφαλές. Με 0% ο στόχος μένει σταθερός και όλη η κίνηση γίνεται επιπλέον έλλειμμα.</p>
      <button class="btn ghost small" data-hhelp style="margin-top:12px;background:var(--bg)">${icon('heart')}Βήματα από την εφαρμογή Υγεία</button>
    </div>

    <div class="section-title"><h2>Ίνες και νερό</h2></div>
    <div class="card"><div class="grid2">${fld('s-fib', 'Φυτικές ίνες', s.fiber, 'γρ.')}${fld('s-water', 'Νερό', s.waterL, 'λίτρα')}</div></div>

    <div class="section-title"><h2>Φωτογραφία φαγητού</h2><span class="aside">${hasKey() ? 'ενεργή' : 'δεν έχει ρυθμιστεί'}</span></div>
    <div class="card">
      <p class="explain" style="margin:0 0 12px">Για φαγητό απ' έξω που δεν ζυγίζεται: βγάζεις φωτογραφία και το AI υπολογίζει γραμμάρια, θερμίδες, πρωτεΐνη, υδατάνθρακες και λιπαρά. Περίπου 3–5 λεπτά του ευρώ ανά φωτογραφία, χωρίς συνδρομή.</p>
      <button class="btn ghost" data-aikey style="background:var(--bg)">${icon('camera')}${hasKey() ? 'Αλλαγή κλειδιού' : 'Ρύθμιση (μία φορά)'}</button>
    </div>

    <div class="section-title"><h2>Τα δεδομένα σου</h2><span class="aside">${st.backupAt ? 'αντίγραφο ' + esc(dayShort(ymd(new Date(st.backupAt)))) : 'χωρίς αντίγραφο'}</span></div>
    <div class="card">
      <p class="explain" style="margin:0 0 12px">Όλα μένουν μόνο σε αυτό το κινητό. Κράτα αντίγραφο πού και πού (π.χ. στα Αρχεία ή στο email σου).</p>
      <div style="display:grid;gap:8px">
        <button class="btn ghost" data-export style="background:var(--bg)">${icon('share')}Αντίγραφο ασφαλείας</button>
        <label class="btn ghost" style="background:var(--bg)">${icon('upload')}Επαναφορά από αρχείο<input type="file" accept="application/json,.json" hidden data-import></label>
        <button class="btn danger" data-reset>${icon('trash')}Διαγραφή όλων</button>
      </div>
    </div>

    <div class="section-title"><h2>Η βάση τροφίμων</h2></div>
    <div class="card stat-list" style="padding-top:4px;padding-bottom:4px">
      <div><span>Πρώτες ύλες (ελληνικά ονόματα)</span><b class="num">${n0(c.generic)}</b></div>
      <div><span>Προϊόντα ελληνικής αγοράς</span><b class="num">${n0(c.products)}</b></div>
      <div><span>Δικά σου / από barcode / συνταγές</span><b class="num">${n0(c.custom)}</b></div>
    </div>
    <p class="explain" style="margin:0 4px 24px">Τιμές ανά 100 γρ. ή 100 ml. Πρώτες ύλες από την USDA FoodData Central και ελληνικές ετικέτες. Προϊόντα και barcode από το <a href="https://world.openfoodfacts.org" style="color:inherit">Open Food Facts</a> (ODbL). Ό,τι σαρώνεις και δεν υπάρχει, το περνάς μία φορά και μένει στη βάση σου.</p>

    <div class="section-title"><h2>Εφαρμογή</h2></div>
    <div class="card">
      <div class="stat-list" style="margin:-6px 0 8px"><div><span>Έκδοση</span><b class="num">${VERSION.startsWith('__') ? 'δοκιμαστική' : esc(VERSION)}${BUILT.startsWith('__') ? '' : ' · ' + esc(BUILT)}</b></div></div>
      <button class="btn ghost" data-upcheck style="background:var(--bg)">${icon('refresh')}Έλεγχος για ενημέρωση</button>
      <p class="explain" style="margin:10px 0 0">Η εφαρμογή ενημερώνεται μόνη της. Αν δεις στην κορυφή «Υπάρχει νέα έκδοση», πάτα «Ανανέωση». Τα δεδομένα σου δεν επηρεάζονται.</p>
    </div>
    <div style="height:24px"></div>
  </div>`;

  const apply = () => { autoTargets(s); save(); changed(); };
  const bindNum = (id, key, min, max) => {
    const x = el.querySelector('#' + id); if (!x) return;
    selectOnFocus(x);
    x.addEventListener('change', () => { const v = num(x.value); if (v >= min && v <= max) { s[key] = v; apply(); } else { x.value = fmtIn(s[key]); toast('Τιμή εκτός ορίων'); } });
  };
  bindNum('s-start', 'startWeight', 30, 300); bindNum('s-goal', 'goalWeight', 30, 300); bindNum('s-maint', 'maint', 1000, 5000);
  bindNum('s-kcal', 'kcal', 800, 5000); bindNum('s-p', 'protein', 0, 400); bindNum('s-f', 'fat', 0, 300); bindNum('s-c', 'carbs', 0, 800);
  bindNum('s-fib', 'fiber', 0, 100); bindNum('s-water', 'waterL', 0.5, 6);
  el.querySelector('#s-auto').onchange = (e) => { s.autoMacros = e.target.checked; apply(); };

  el.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.def) { if (b.dataset.def === 'custom') { s.customKcal = true; } else { s.customKcal = false; s.deficit = b.dataset.def; } apply(); return; }
    if (b.dataset.ppk) { s.protPerKg = +b.dataset.ppk; apply(); return; }
    if (b.dataset.eat) { s.eatBack = +b.dataset.eat; apply(); return; }
    if (b.dataset.hhelp !== undefined) { openHealthHelp(); return; }
    if (b.dataset.aikey !== undefined) { openAiSetup(); return; }
    if (b.dataset.upcheck !== undefined) { b.disabled = true; await manualCheck(); b.disabled = false; return; }
    if (b.dataset.export !== undefined) { await doExport(); return; }
    if (b.dataset.reset !== undefined) {
      if (!(await confirmBox({ title: 'Διαγραφή όλων;', text: 'Σβήνονται ημέρες, βάρη, δικά σου τρόφιμα και ρυθμίσεις από αυτό το κινητό. Δεν αναιρείται.', ok: 'Διαγραφή', danger: true }))) return;
      resetAll(); changed(); toast('Όλα διαγράφηκαν');
    }
  };
  el.querySelector('[data-import]').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const text = await f.text();
      if (!(await confirmBox({ title: 'Επαναφορά αντιγράφου;', text: 'Τα τωρινά δεδομένα αντικαθίστανται από αυτά του αρχείου.', ok: 'Επαναφορά' }))) return;
      importData(text); changed(); toast('Τα δεδομένα επανήλθαν');
    } catch (err) { toast(err.message || 'Το αρχείο δεν διαβάστηκε'); }
    e.target.value = '';
  };
}

async function doExport() {
  const data = exportData();
  const name = `merida-${ymd()}.json`;
  try {
    const file = new File([data], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Μερίδα · αντίγραφο' });
      markBackup(); changed(); toast('Το αντίγραφο αποθηκεύτηκε'); return;
    }
  } catch (err) { if (err && err.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  markBackup(); changed(); toast('Το αρχείο κατέβηκε');
}
