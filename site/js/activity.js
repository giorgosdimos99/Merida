// Κίνηση: ασκήσεις (θερμίδες από MET), βήματα και μεταφορά βημάτων από την εφαρμογή Υγεία του iPhone
import { esc, icon, n0, n1, num, fmtIn, ymd, dayTitle } from './util.js';
import { settings, ACTS, LEVELS, STEP_BASE, actKcal, stepsKcal, weightOn, activity, setSteps, saveWorkout, removeWorkout, restoreWorkout } from './store.js';
import { openSheet, toast, changed, selectOnFocus } from './ui.js';

const pct = () => Math.round((settings().eatBack ?? 0.5) * 100);
const bonusText = (k) => {
  const p = pct();
  return p ? `Στον στόχο της μέρας μπαίνουν <b>+${n0(Math.round((k * p) / 1000) * 10)} kcal</b> (${p}% της κίνησης).` : 'Ο στόχος της μέρας μένει ίδιος· η κίνηση μεγαλώνει μόνο το έλλειμμα.';
};
export const workoutLine = (w) => (w.t === 'other' ? esc(w.n || 'Άσκηση') : `${esc(w.n)} · ${n0(w.min)}′ · ${LEVELS[w.lvl].toLowerCase()}`);

// ---------- Άσκηση ----------
export function openWorkout({ date = ymd(), w = null } = {}) {
  const kg = weightOn(date);
  const st = w ? { ...w } : { t: 'football', min: 60, lvl: 1, kcal: 0, n: '' };
  const sh = openSheet({
    title: w ? 'Άσκηση' : date === ymd() ? 'Νέα άσκηση' : `Άσκηση · ${dayTitle(date)}`,
    body: `
      <div class="acts" role="radiogroup" aria-label="Δραστηριότητα">${ACTS.map((a) => `<button type="button" class="chip ${a.id === st.t ? 'on' : ''}" data-act="${a.id}">${esc(a.n)}</button>`).join('')}</div>
      <div data-met>
        <div class="field"><span>Διάρκεια</span>
          <div class="amount">
            <button class="step" data-dec aria-label="Λιγότερα λεπτά">${icon('minus')}</button>
            <div class="input-unit"><input class="input num" id="wk-min" inputmode="numeric" enterkeyhint="done" aria-label="Λεπτά"><em>λεπτά</em></div>
            <button class="step" data-inc aria-label="Περισσότερα λεπτά">${icon('plus')}</button>
          </div>
          <div class="units">${[30, 45, 60, 90, 120].map((m) => `<button type="button" class="chip" data-min="${m}">${m === 90 ? '1,5 ώρα' : m === 120 ? '2 ώρες' : m === 60 ? '1 ώρα' : m + '′'}</button>`).join('')}</div>
        </div>
        <div class="field"><span>Ένταση</span><div class="seg" role="radiogroup">${LEVELS.map((l, i) => `<button type="button" class="${i === st.lvl ? 'on' : ''}" data-lvl="${i}">${l}</button>`).join('')}</div></div>
      </div>
      <div data-other class="hide">
        <label class="field"><span>Θερμίδες (ενεργές, από ρολόι ή μηχάνημα)</span><div class="input-unit"><input class="input num" id="wk-k" inputmode="numeric" value="${st.t === 'other' ? fmtIn(st.kcal) : ''}" placeholder="π.χ. 450"><em>kcal</em></div></label>
        <label class="field"><span>Περιγραφή</span><input class="input" id="wk-n" value="${esc(st.t === 'other' ? st.n : '')}" placeholder="π.χ. Προπόνηση με ρολόι"></label>
      </div>
      <div class="burn-big"><span>Έκαψες περίπου</span><b class="num" data-k>0</b><em>kcal</em></div>
      <p class="explain" data-why></p>`,
    foot: w
      ? `<div class="row"><button class="btn danger" data-del style="flex:0 0 auto;width:auto">${icon('trash')}</button><button class="btn" data-save>Αποθήκευση</button></div>`
      : '<button class="btn" data-save>Προσθήκη</button>',
  });
  const B = sh.body;
  const minIn = B.querySelector('#wk-min'); selectOnFocus(minIn); selectOnFocus(B.querySelector('#wk-k'));
  minIn.value = fmtIn(st.min);
  const act = () => ACTS.find((a) => a.id === st.t);
  function calc() {
    const a = act();
    if (!a.met) { const k = num(B.querySelector('#wk-k').value); return Number.isFinite(k) && k > 0 ? Math.round(k) : 0; }
    const m = num(minIn.value); st.min = Number.isFinite(m) && m > 0 ? m : 0;
    return actKcal(a.met[st.lvl], st.min, kg);
  }
  function update() {
    const a = act();
    B.querySelector('[data-met]').classList.toggle('hide', !a.met);
    B.querySelector('[data-other]').classList.toggle('hide', !!a.met);
    const k = calc(); st.kcal = k;
    B.querySelector('[data-k]').textContent = n0(k);
    B.querySelectorAll('[data-min]').forEach((x) => x.classList.toggle('on', +x.dataset.min === st.min));
    B.querySelector('[data-why]').innerHTML = (a.met
      ? `${esc(a.n)}${a.hint ? ` (${esc(a.hint)})` : ''}: ${n1(a.met[st.lvl])} MET. Μετράνε μόνο οι θερμίδες πάνω από όσες καις ούτως ή άλλως: (${n1(a.met[st.lvl])} − 1) × ${n1(kg)} κιλά × ${n1(st.min / 60)} ώρες. `
      : 'Γράψε τις ενεργές θερμίδες (Active) που δείχνει το ρολόι, όχι τις συνολικές. ') + bonusText(k);
    const sb = sh.foot.querySelector('[data-save]');
    sb.disabled = !k; sb.textContent = `${w ? 'Αποθήκευση' : 'Προσθήκη'}${k ? ` · ${n0(k)} kcal` : ''}`;
  }
  B.querySelectorAll('[data-act]').forEach((x) => (x.onclick = () => {
    st.t = x.dataset.act; B.querySelectorAll('[data-act]').forEach((y) => y.classList.toggle('on', y === x)); update();
    if (st.t === 'other') setTimeout(() => B.querySelector('#wk-k').focus(), 50);
  }));
  B.querySelectorAll('[data-lvl]').forEach((x) => (x.onclick = () => { st.lvl = +x.dataset.lvl; B.querySelectorAll('[data-lvl]').forEach((y) => y.classList.toggle('on', y === x)); update(); }));
  B.querySelectorAll('[data-min]').forEach((x) => (x.onclick = () => { minIn.value = fmtIn(+x.dataset.min); update(); }));
  const bump = (d) => { const m = num(minIn.value) || 0; minIn.value = fmtIn(Math.max(5, Math.round((m + d) / 5) * 5)); update(); };
  B.querySelector('[data-dec]').onclick = () => bump(-5);
  B.querySelector('[data-inc]').onclick = () => bump(5);
  minIn.addEventListener('input', update);
  minIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') minIn.blur(); });
  B.querySelector('#wk-k').addEventListener('input', update);
  sh.foot.querySelector('[data-save]').onclick = () => {
    const a = act(); const k = calc(); if (!k) return;
    const rec = a.met
      ? { id: w?.id, t: a.id, n: a.n, min: st.min, lvl: st.lvl, met: a.met[st.lvl], kcal: k }
      : { id: w?.id, t: 'other', n: B.querySelector('#wk-n').value.trim() || 'Άσκηση', min: 0, lvl: 1, kcal: k };
    saveWorkout(date, rec);
    sh.close(true); changed(); toast(`${rec.n}: ${n0(k)} kcal`);
  };
  const del = sh.foot.querySelector('[data-del]');
  if (del) del.onclick = () => { const r = removeWorkout(date, w.id); sh.close(true); changed(); toast('Η άσκηση διαγράφηκε', 'Αναίρεση', () => { restoreWorkout(date, r); changed(); }); };
  update();
}

// ---------- Βήματα ----------
// Το iPhone δεν δίνει την Υγεία σε εφαρμογές ιστού. Μια Συντόμευση αντιγράφει «merida 8234» και εδώ γίνεται επικόλληση.
export function parseHealth(text) {
  const t = String(text || '').trim();
  const m = t.match(/merida\D{0,12}([\d.,\s]{1,12})/i) || (/^[\d.,\s]{1,12}$/.test(t) ? [t, t] : null);
  if (!m) return null;
  let s = m[1].replace(/\s/g, '');
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, ''); else s = s.replace(',', '.');
  const n = Math.round(parseFloat(s));
  if (!Number.isFinite(n) || n < 0 || n > 150000) return null;
  const d = t.match(/(20\d\d)-(\d\d)-(\d\d)/);
  return { steps: n, date: d ? d[0] : null };
}
export async function readHealthClipboard() {
  if (!navigator.clipboard || !navigator.clipboard.readText) throw new Error('noclip');
  return parseHealth(await navigator.clipboard.readText());
}

export function openSteps({ date = ymd(), auto = false } = {}) {
  const a = activity(date); const kg = weightOn(date);
  const sh = openSheet({
    title: date === ymd() ? 'Βήματα σήμερα' : `Βήματα · ${dayTitle(date)}`,
    body: `
      <button class="btn health" data-paste>${icon('heart')}Επικόλληση από Υγεία</button>
      <label class="field" style="margin-top:14px"><span>Βήματα</span><div class="input-unit"><input class="input num" id="st-n" inputmode="numeric" enterkeyhint="done" value="${a.steps ? a.steps : ''}" placeholder="π.χ. 8500" style="font-size:22px;font-weight:700"><em>βήματα</em></div></label>
      <div class="burn-big"><span>Πάνω από τα ${n0(STEP_BASE)} της συντήρησης</span><b class="num" data-k>0</b><em>kcal</em></div>
      <p class="explain" data-why></p>
      <button class="btn ghost small" data-help style="margin-top:6px">Πώς έρχονται τα βήματα από την Υγεία</button>`,
    foot: a.steps ? `<div class="row"><button class="btn danger" data-del style="flex:0 0 auto;width:auto">${icon('trash')}</button><button class="btn" data-save>Αποθήκευση</button></div>` : '<button class="btn" data-save>Αποθήκευση</button>',
  });
  const B = sh.body; const inp = B.querySelector('#st-n'); selectOnFocus(inp);
  let src = a.src || 'manual';
  const val = () => { const x = num(inp.value); return Number.isFinite(x) && x > 0 ? Math.round(x) : 0; };
  function update() {
    const k = stepsKcal(val(), kg);
    B.querySelector('[data-k]').textContent = n0(k);
    B.querySelector('[data-why]').innerHTML = `Η συντήρηση «χωρίς γυμναστική» περιλαμβάνει ήδη περίπου ${n0(STEP_BASE)} βήματα τη μέρα, οπότε μετράνε μόνο τα επιπλέον (≈${n1(kg * 0.4)} kcal ανά 1.000 βήματα για ${n1(kg)} κιλά). ${bonusText(k)}`;
  }
  inp.addEventListener('input', () => { src = 'manual'; update(); });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
  const paste = async () => {
    try {
      const r = await readHealthClipboard();
      if (!r) { toast('Στο πρόχειρο δεν υπάρχουν βήματα. Τρέξε πρώτα τη Συντόμευση «Βήματα Μερίδα».', 'Οδηγίες', openHealthHelp, 7000); return; }
      inp.value = r.steps; src = 'health'; update();
      toast(`Από Υγεία: ${n0(r.steps)} βήματα`);
    } catch { toast('Δεν επιτράπηκε η επικόλληση. Πάτα ξανά και μετά «Επικόλληση».'); }
  };
  B.querySelector('[data-paste]').onclick = paste;
  B.querySelector('[data-help]').onclick = openHealthHelp;
  sh.foot.querySelector('[data-save]').onclick = () => {
    setSteps(date, val(), src); sh.close(true); changed();
    toast(val() ? `Βήματα: ${n0(val())} · ${n0(stepsKcal(val(), kg))} kcal` : 'Τα βήματα σβήστηκαν');
  };
  const del = sh.foot.querySelector('[data-del]');
  if (del) del.onclick = () => { const old = a.steps; setSteps(date, 0); sh.close(true); changed(); toast('Τα βήματα σβήστηκαν', 'Αναίρεση', () => { setSteps(date, old, src); changed(); }); };
  update();
  if (auto) paste();
}

// Επικόλληση με ένα πάτημα από την κάρτα «Κίνηση»: αν το πρόχειρο έχει βήματα, μπαίνουν κατευθείαν
export async function quickHealth(date) {
  try {
    const r = await readHealthClipboard();
    if (!r) { openHealthHelp({ missing: true }); return; }
    const kg = weightOn(date); const old = activity(date).steps;
    setSteps(date, r.steps, 'health'); changed();
    toast(`Από Υγεία: ${n0(r.steps)} βήματα · ${n0(stepsKcal(r.steps, kg))} kcal`, old ? 'Αναίρεση' : null, () => { setSteps(date, old || 0); changed(); }, 5000);
  } catch { openSteps({ date }); }
}

export function openHealthHelp({ missing = false } = {}) {
  openSheet({
    title: 'Βήματα από την Υγεία',
    full: true,
    body: `
      ${missing ? '<div class="card notice"><p>Στο πρόχειρο δεν βρέθηκαν βήματα. Τρέξε πρώτα τη Συντόμευση και μετά ξαναπάτα «Από Υγεία».</p></div>' : ''}
      <p class="explain" style="margin-top:0">Η Apple δίνει τα δεδομένα της Υγείας μόνο σε εφαρμογές του App Store, όχι σε εφαρμογές ιστού όπως η Μερίδα. Γι' αυτό μια Συντόμευση διαβάζει τα βήματα και τα αντιγράφει, και εδώ τα επικολλάς με ένα πάτημα. Τη φτιάχνεις μία φορά (2 λεπτά).</p>
      <h3 class="howto-h">Φτιάξε τη Συντόμευση</h3>
      <ol class="howto">
        <li>Άνοιξε την εφαρμογή <b>Συντομεύσεις</b> και πάτα <b>+</b> πάνω δεξιά. Ονόμασέ τη <b>Βήματα Μερίδα</b>.</li>
        <li>Πρόσθεσε την ενέργεια <b>Εύρεση δειγμάτων υγείας</b> (Find Health Samples). Τύπος: <b>Βήματα</b>. Φίλτρο: <b>Ημερομηνία έναρξης</b> → <b>είναι σήμερα</b> (is today). Κανένα άλλο φίλτρο: αν εμφανιστεί γραμμή «Τιμή είναι…», σβήσ' τη με το ⊖. <b>Ομαδοποίηση κατά</b> → <b>Ημέρα</b>, για να βγαίνει ίδιο νούμερο με την Υγεία.</li>
        <li>Πρόσθεσε <b>Υπολογισμός στατιστικών</b> (Calculate Statistics) και διάλεξε <b>Άθροισμα</b> (Sum).</li>
        <li>Πρόσθεσε <b>Κείμενο</b> (Text). Γράψε <code>merida</code>, ένα κενό, και βάλε δίπλα τη μεταβλητή <b>Στατιστικά</b> (Statistics) από τις προτάσεις πάνω από το πληκτρολόγιο.</li>
        <li>Πρόσθεσε <b>Αντιγραφή στο πρόχειρο</b> (Copy to Clipboard).</li>
        <li>Πάτα ▶ για δοκιμή. Την πρώτη φορά ζητά άδεια για την Υγεία: <b>Να επιτρέπεται</b>.</li>
      </ol>
      <h3 class="howto-h">Κάθε μέρα</h3>
      <ol class="howto">
        <li>Τρέξε τη <b>Βήματα Μερίδα</b>: από το widget των Συντομεύσεων ή με διπλό χτύπημα στην πλάτη του κινητού (δες παρακάτω).</li>
        <li>Άνοιξε τη Μερίδα και πάτα <b>Από Υγεία</b> στην κάρτα «Κίνηση». Το iPhone δείχνει «Επικόλληση»: πάτα το και τα βήματα μπαίνουν.</li>
      </ol>
      <p class="explain"><b>Διπλό χτύπημα στην πλάτη:</b> Ρυθμίσεις → Προσβασιμότητα → Άγγιγμα → Πίσω άγγιγμα → Διπλό άγγιγμα → <b>Βήματα Μερίδα</b>.</p>
      <p class="explain">Αν έκανες προπόνηση χωρίς το κινητό (π.χ. ποδόσφαιρο), πρόσθεσέ τη ως <b>Άσκηση</b>· τα βήματα της Υγείας δεν τη μετράνε, οπότε δεν διπλομετριέται.</p>`,
  });
}
