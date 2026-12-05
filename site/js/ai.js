// Φωτογραφία φαγητού → εκτίμηση γραμμαρίων, θερμίδων και μακροθρεπτικών με το Claude (Anthropic).
// Για φαγητό απ' έξω που δεν ζυγίζεται. Το κλειδί API μένει μόνο σε αυτό το κινητό (όχι στα αντίγραφα ασφαλείας)
// και στέλνεται μόνο στην Anthropic μαζί με τη φωτογραφία.
import { esc, icon, n0, n1, num, ymd } from './util.js';
import { MEALS, addEntry, removeEntry } from './store.js';
import { openSheet, toast, changed, selectOnFocus } from './ui.js';
import { mealSeg, bindSeg, defaultMeal } from './sheets.js';

const KEY = 'merida.ai';
const MODEL = 'claude-opus-5-5';
export const getKey = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}').key || ''; } catch { return ''; } };
export const setKey = (k) => (k ? localStorage.setItem(KEY, JSON.stringify({ key: k })) : localStorage.removeItem(KEY));
export const hasKey = () => !!getKey();

let sdk = null;
async function client(key = getKey()) {
  sdk ||= await import('../vendor/anthropic.js');
  return new sdk.Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, timeout: 120000, maxRetries: 1 });
}

const SCHEMA = {
  type: 'object',
  properties: {
    is_food: { type: 'boolean' },
    dish: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          grams: { type: 'number' },
          ml: { type: 'boolean' },
          kcal: { type: 'number' },
          protein: { type: 'number' },
          carbs: { type: 'number' },
          fat: { type: 'number' },
        },
        required: ['name', 'grams', 'ml', 'kcal', 'protein', 'carbs', 'fat'],
        additionalProperties: false,
      },
    },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
    note: { type: 'string' },
  },
  required: ['is_food', 'dish', 'items', 'confidence', 'note'],
  additionalProperties: false,
};

const SYSTEM = `You estimate the nutrition of a meal from a photo, for a calorie-tracking app used in Greece.
The person usually photographs takeaway or delivery food that cannot be weighed (souvlaki, gyros, pizza, burgers, club sandwiches, salads, Greek dishes, pastries, coffee, drinks).

How to answer:
- List each distinct component separately (for example pita, meat, fries, tzatziki, sauce, cheese, drink), with the amount actually in the photo.
- Estimate grams from visual cues: plate and container size (standard Greek delivery containers, a pita is about 22-24 cm), cutlery, hands, packaging. For drinks give millilitres in "grams" and set "ml" to true.
- kcal, protein, carbs and fat are totals for that amount (not per 100 g). Assume typical Greek restaurant preparation, including frying or cooking oil and sauces you can see or that are normally used. Restaurant and delivery food usually has more oil than home cooking: do not underestimate.
- Keep the numbers consistent: kcal should be close to 4 × protein + 4 × carbs + 9 × fat (plus 7 kcal per gram of alcohol for alcoholic drinks).
- Write "dish", every item "name" and "note" in Greek. Names are short, like «Πίτα», «Γύρος χοιρινός», «Πατάτες τηγανητές», «Τζατζίκι».
- If the person adds a note (what it is, the size, what was left uneaten), trust it over the photo.
- "confidence" says how sure you are of the total calories. "note" is one short Greek sentence with the main assumption, for example «Υπολόγισα κανονική μερίδα delivery με λίγο λάδι στις πατάτες».
- If there is no food or drink in the photo, set is_food to false and return no items.`;

// Μικραίνει τη φωτογραφία (γρηγορότερη αποστολή, λιγότερο κόστος) και τη γυρίζει σε JPEG
async function shrink(file, max = 1280) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const data = c.toDataURL('image/jpeg', 0.82);
    return { data: data.slice(data.indexOf(',') + 1), preview: data };
  } finally { URL.revokeObjectURL(url); }
}

// Ελληνικό μήνυμα για κάθε είδος σφάλματος
function errorText(err) {
  const A = sdk && sdk.Anthropic;
  if (A) {
    if (err instanceof A.AuthenticationError) return 'Το κλειδί API δεν είναι σωστό ή έχει ανακληθεί. Βάλε νέο κλειδί από τις Ρυθμίσεις.';
    if (err instanceof A.PermissionDeniedError) return 'Το κλειδί δεν έχει πρόσβαση. Έλεγξε τον λογαριασμό σου στο platform.claude.com.';
    if (err instanceof A.RateLimitError) return 'Πολλά αιτήματα μαζί ή τελείωσε το μηνιαίο όριο. Δοκίμασε ξανά σε λίγο.';
    if (err instanceof A.BadRequestError) return `Η υπηρεσία απέρριψε το αίτημα (π.χ. δεν υπάρχει υπόλοιπο στον λογαριασμό). ${err.message || ''}`;
    if (err instanceof A.APIConnectionError) return 'Δεν υπάρχει σύνδεση με την υπηρεσία. Έλεγξε το ίντερνετ και δοκίμασε ξανά.';
    if (err instanceof A.APIError) return `Η υπηρεσία δεν απάντησε σωστά (${err.status || 'σφάλμα'}). Δοκίμασε ξανά σε λίγο.`;
  }
  return err && err.message ? err.message : 'Κάτι πήγε στραβά. Δοκίμασε ξανά.';
}

async function analyze(img, note) {
  const c = await client();
  const msg = await c.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: sdk.jsonSchemaOutputFormat(SCHEMA) },
    system: SYSTEM,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: img.data } },
        { type: 'text', text: note ? `Σημείωση: ${note}` : 'Τι έχει αυτό το γεύμα;' },
      ],
    }],
  });
  if (msg.stop_reason === 'refusal') throw new Error('Δεν μπόρεσα να αναλύσω αυτή τη φωτογραφία. Πρόσθεσέ το με «Γρήγορη προσθήκη».');
  if (msg.stop_reason === 'max_tokens' || !msg.parsed_output) throw new Error('Η απάντηση δεν ολοκληρώθηκε. Δοκίμασε ξανά.');
  return msg.parsed_output;
}

// Διαλέγει φωτογραφία (κάμερα ή βιβλιοθήκη). Πρέπει να καλείται μέσα στο πάτημα του χρήστη.
function pickPhoto(onFile) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*'; inp.hidden = true;
  inp.onchange = () => { const f = inp.files && inp.files[0]; inp.remove(); if (f) onFile(f); };
  document.body.appendChild(inp);
  inp.click();
}

export function openPhoto({ date = ymd(), meal = defaultMeal() } = {}) {
  if (!hasKey()) { openAiSetup({ after: () => toast('Έτοιμο! Πάτα ξανά «Φωτογραφία» για να βγάλεις το φαγητό.', null, null, 6000) }); return; }
  pickPhoto((file) => openResult({ file, date, meal }));
}

const CONF = { low: 'Χαμηλή βεβαιότητα', medium: 'Μέτρια βεβαιότητα', high: 'Υψηλή βεβαιότητα' };

function openResult({ file, date, meal }) {
  let img = null, items = [], m = meal, res = null;
  const sh = openSheet({
    title: 'Φωτογραφία φαγητού',
    full: true,
    body: `<div class="ph-top"><img class="ph-img" alt="Η φωτογραφία σου" data-img><div class="ph-head" data-head><div class="ph-wait"><span class="spin"></span>Υπολογίζω τι έχει το πιάτο…</div><p class="explain" style="margin:6px 0 0">Συνήθως 10–30 δευτερόλεπτα.</p></div></div>
      <div data-out></div>`,
    foot: '<button class="btn" data-save disabled>Υπολογισμός…</button>',
  });
  const B = sh.body, F = sh.foot, save = F.querySelector('[data-save]');

  const tot = () => items.filter((x) => x.on).reduce((a, x) => { const f = x.g / x.g0; a.k += x.k * f; a.p += x.p * f; a.c += x.c * f; a.f += x.f * f; return a; }, { k: 0, p: 0, c: 0, f: 0 });
  function refreshTotals() {
    const t = tot();
    const el = B.querySelector('[data-tot]');
    if (el) el.innerHTML = `<b class="num">${n0(t.k)}</b> kcal<span>Π ${n0(t.p)} · Υ ${n0(t.c)} · Λ ${n0(t.f)} γρ.</span>`;
    save.disabled = !t.k;
    save.textContent = t.k ? `Προσθήκη στο ${MEALS[m]} · ${n0(t.k)} kcal` : 'Διάλεξε τουλάχιστον ένα';
    items.forEach((x, i) => {
      const row = B.querySelector(`[data-it="${i}"]`); if (!row) return;
      const f = x.g / x.g0;
      row.classList.toggle('off', !x.on);
      row.querySelector('[data-k]').textContent = `${n0(x.k * f)} kcal · Π ${n1(x.p * f)} · Υ ${n1(x.c * f)} · Λ ${n1(x.f * f)}`;
    });
  }

  function render() {
    const head = B.querySelector('[data-head]');
    if (!res.is_food || !items.length) {
      head.innerHTML = '<div class="ph-dish">Δεν βρήκα φαγητό</div><p class="explain" style="margin:6px 0 0">Δοκίμασε άλλη φωτογραφία ή γράψε τι είναι παρακάτω.</p>';
    } else {
      head.innerHTML = `<div class="ph-dish">${esc(res.dish)}</div><span class="badge ph-conf ${esc(res.confidence)}">${CONF[res.confidence] || ''}</span>${res.note ? `<p class="explain" style="margin:6px 0 0">${esc(res.note)}</p>` : ''}`;
    }
    B.querySelector('[data-out]').innerHTML = `
      ${items.length ? `<div class="ph-tot" data-tot></div>
      <ul class="ph-items">${items.map((x, i) => `<li data-it="${i}">
        <button class="ph-chk" data-tog="${i}" aria-label="Συμπερίληψη ${esc(x.n)}">${icon('check')}</button>
        <div class="ph-n"><div>${esc(x.n)}</div><small data-k></small></div>
        <div class="input-unit ph-g"><input class="input num" inputmode="decimal" data-g="${i}" value="${n0(x.g)}" aria-label="Ποσότητα ${esc(x.n)}"><em>${x.ml ? 'ml' : 'γρ.'}</em></div>
      </li>`).join('')}</ul>
      <p class="explain">Είναι εκτίμηση. Αν η μερίδα ήταν μεγαλύτερη ή μικρότερη, άλλαξε τα γραμμάρια· οι θερμίδες αλλάζουν μαζί. Ξετσέκαρε ό,τι δεν έφαγες.</p>
      <div class="field"><span>Γεύμα</span>${mealSeg(m, 'data-pmeal')}</div>` : ''}
      <label class="field"><span>Διόρθωση ή λεπτομέρεια (προαιρετικά)</span><textarea class="input" rows="2" data-note placeholder="π.χ. χοιρινό σουβλάκι με πίτα, έφαγα τις μισές πατάτες"></textarea></label>
      <button class="btn ghost" data-again style="background:var(--surface)">${icon('refresh')}Ξανά υπολογισμός με τη σημείωση</button>`;
    if (items.length) bindSeg(B, 'data-pmeal', (x) => { m = x; refreshTotals(); });
    B.querySelectorAll('[data-g]').forEach((inp) => {
      selectOnFocus(inp);
      inp.addEventListener('input', () => { const v = num(inp.value); if (Number.isFinite(v) && v >= 0) { items[+inp.dataset.g].g = v; refreshTotals(); } });
    });
    refreshTotals();
  }

  async function run(note) {
    save.disabled = true; save.textContent = 'Υπολογισμός…';
    B.querySelector('[data-head]').innerHTML = '<div class="ph-wait"><span class="spin"></span>Υπολογίζω τι έχει το πιάτο…</div><p class="explain" style="margin:6px 0 0">Συνήθως 10–30 δευτερόλεπτα.</p>';
    B.querySelector('[data-out]').innerHTML = '';
    try {
      img ||= await shrink(file);
      B.querySelector('[data-img]').src = img.preview;
      res = await analyze(img, note);
      items = res.items.filter((x) => x.grams > 0 && x.kcal >= 0).map((x) => ({ n: x.name, g: x.grams, g0: x.grams, ml: x.ml, k: x.kcal, p: x.protein, c: x.carbs, f: x.fat, on: true }));
      render();
    } catch (err) {
      B.querySelector('[data-head]').innerHTML = `<div class="ph-dish">Δεν ολοκληρώθηκε</div><p class="explain" style="margin:6px 0 0">${esc(errorText(err))}</p>`;
      B.querySelector('[data-out]').innerHTML = `<button class="btn ghost" data-again style="background:var(--surface)">${icon('refresh')}Δοκίμασε ξανά</button>`;
      save.textContent = 'Δεν υπάρχει αποτέλεσμα';
    }
  }

  B.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tog) { const x = items[+b.dataset.tog]; x.on = !x.on; refreshTotals(); return; }
    if (b.dataset.again !== undefined) { const t = B.querySelector('[data-note]'); run(t ? t.value.trim() : ''); }
  });
  save.onclick = () => {
    const chosen = items.filter((x) => x.on && x.g > 0);
    if (!chosen.length) return;
    const added = chosen.map((x) => {
      const f = x.g / x.g0;
      const k = Math.round(x.k * f), p = Math.round(x.p * f * 10) / 10, c = Math.round(x.c * f * 10) / 10, fa = Math.round(x.f * f * 10) / 10;
      return addEntry(date, { id: 'photo', n: x.n, v: [k, p, c, fa, 0, null, null] }, 100, m, null, null, { quick: true, photo: Math.round(x.g), ml: !!x.ml });
    });
    const t = tot();
    sh.close(true); changed();
    toast(`${MEALS[m]}: ${res.dish || 'Φαγητό'} · ${n0(t.k)} kcal`, 'Αναίρεση', () => { added.forEach((en) => removeEntry(date, en.id)); changed(); }, 6000);
  };
  run('');
}

// ---------- Ρύθμιση κλειδιού (μία φορά) ----------
export function openAiSetup({ after } = {}) {
  const has = hasKey();
  const sh = openSheet({
    title: 'Φωτογραφία φαγητού',
    full: true,
    body: `
      <p class="explain" style="margin-top:0">Βγάζεις φωτογραφία το φαγητό (π.χ. delivery) και το <b>Claude</b>, το AI της Anthropic, βρίσκει τι έχει, πόσα γραμμάρια περίπου, θερμίδες, πρωτεΐνη, υδατάνθρακες και λιπαρά.</p>
      <div class="card notice"><p><b>Κόστος:</b> δεν είναι συνδρομή. Πληρώνεις μόνο όσο το χρησιμοποιείς, περίπου <b>3–5 λεπτά του ευρώ ανά φωτογραφία</b>. Με 5 $ βγάζεις πάνω από 100 φωτογραφίες.</p></div>
      <h3 class="howto-h">Ρύθμιση μία φορά (3 λεπτά)</h3>
      <ol class="howto">
        <li>Άνοιξε το <a href="https://platform.claude.com/" target="_blank" rel="noopener">platform.claude.com</a> και φτιάξε λογαριασμό (είναι ξεχωριστός από την εφαρμογή Claude).</li>
        <li>Στο <b>Billing</b> πρόσθεσε 5 $ με κάρτα. Καλό είναι να βάλεις και ένα μηνιαίο όριο, π.χ. 5 $, στο <b>Limits</b>.</li>
        <li>Στο <b>API keys</b> πάτα <b>Create key</b> και αντέγραψε το κλειδί (αρχίζει από <code>sk-ant-</code>).</li>
        <li>Γύρνα εδώ και πάτα <b>Επικόλληση</b>.</li>
      </ol>
      <label class="field"><span>Κλειδί API</span><input class="input" id="ai-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${has ? 'Υπάρχει αποθηκευμένο κλειδί' : 'sk-ant-…'}"></label>
      <button class="btn ghost" data-paste style="background:var(--surface)">${icon('paste')}Επικόλληση</button>
      <p class="explain">Το κλειδί μένει μόνο σε αυτό το κινητό και δεν μπαίνει στα αντίγραφα ασφαλείας. Η φωτογραφία στέλνεται μόνο στην Anthropic για τον υπολογισμό.</p>
      ${has ? `<button class="btn danger" data-remove style="margin-top:6px">${icon('trash')}Αφαίρεση κλειδιού</button>` : ''}`,
    foot: '<button class="btn" data-save>Αποθήκευση</button>',
  });
  const inp = sh.body.querySelector('#ai-key');
  const save = sh.foot.querySelector('[data-save]');
  sh.body.querySelector('[data-paste]').onclick = async () => {
    try { inp.value = (await navigator.clipboard.readText()).trim(); } catch { inp.focus(); toast('Κράτα πατημένο το πεδίο και διάλεξε «Επικόλληση».'); }
  };
  const rm = sh.body.querySelector('[data-remove]');
  if (rm) rm.onclick = () => { setKey(''); sh.close(true); changed(); toast('Το κλειδί αφαιρέθηκε'); };
  save.onclick = async () => {
    const k = inp.value.trim().replace(/\s+/g, '');
    if (!k) { if (has) { sh.close(true); return; } inp.focus(); return; }
    if (!/^sk-ant-/.test(k)) { toast('Το κλειδί πρέπει να αρχίζει από sk-ant-'); return; }
    save.disabled = true; save.textContent = 'Έλεγχος κλειδιού…';
    try {
      const c = await client(k);
      await c.models.list({ limit: 1 }); // δωρεάν έλεγχος ότι το κλειδί δουλεύει
    } catch (err) {
      const A = sdk && sdk.Anthropic;
      if (A && (err instanceof A.AuthenticationError || err instanceof A.PermissionDeniedError)) {
        save.disabled = false; save.textContent = 'Αποθήκευση'; toast('Το κλειδί δεν δουλεύει. Έλεγξε ότι το αντέγραψες ολόκληρο.', null, null, 6000); return;
      }
      // χωρίς σύνδεση: το κρατάμε και θα ελεγχθεί στην πρώτη φωτογραφία
    }
    setKey(k); sh.close(true); changed();
    if (after) after(); else toast('Το κλειδί αποθηκεύτηκε');
  };
}
