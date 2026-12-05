// Ενημερώσεις εφαρμογής: ο service worker φέρνει τη νέα έκδοση στο παρασκήνιο, και αν για οποιονδήποτε λόγο
// καθυστερήσει (π.χ. το iPhone «πάγωσε» την εφαρμογή), εμφανίζεται κουμπί «Ανανέωση» που τη φέρνει σίγουρα.
import { VERSION } from './version.js';
import { toast } from './ui.js';

const DEV = VERSION.startsWith('__');
let reg = null;
let busy = false;

// Ποια έκδοση υπάρχει στον server; 'new' | 'same' | 'offline'
export async function checkVersion() {
  if (DEV) return 'same';
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return 'offline';
    const { v } = await r.json();
    return v && v !== VERSION ? 'new' : 'same';
  } catch { return 'offline'; }
}

function banner(show) {
  let b = document.getElementById('upd');
  if (!show) { if (b) b.remove(); return; }
  if (b) return;
  b = document.createElement('div');
  b.id = 'upd';
  b.className = 'upd';
  b.innerHTML = '<span>Υπάρχει νέα έκδοση</span><button type="button">Ανανέωση</button>';
  b.querySelector('button').onclick = () => applyUpdate();
  document.body.appendChild(b);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Φέρνει τη νέα έκδοση. Τα δεδομένα σου (γεύματα, βάρος, ρυθμίσεις) δεν αγγίζονται ποτέ.
export async function applyUpdate() {
  if (busy) return;
  busy = true;
  const b = document.getElementById('upd');
  if (b) { b.querySelector('span').textContent = 'Γίνεται ενημέρωση…'; b.querySelector('button').disabled = true; }
  else toast('Γίνεται ενημέρωση…', null, null, 20000);
  try {
    const r = reg || (navigator.serviceWorker && (await navigator.serviceWorker.getRegistration()));
    if (r) {
      await r.update().catch(() => {});
      // όταν ενεργοποιηθεί η νέα έκδοση, το controllerchange ξαναφορτώνει τη σελίδα
      for (let i = 0; i < 40 && (r.installing || r.waiting); i++) await sleep(500);
      await sleep(800);
      // αν δεν ήρθε: καθαρή φόρτωση από την αρχή, χωρίς την παλιά προσωρινή μνήμη της εφαρμογής
      await r.unregister().catch(() => {});
    }
    if (window.caches) {
      const ks = await caches.keys();
      await Promise.all(ks.filter((k) => k.startsWith('merida-') && !k.startsWith('merida-data-') && k !== 'merida-fonts').map((k) => caches.delete(k)));
    }
  } catch { /* συνεχίζουμε στην ανανέωση */ }
  location.reload();
}

// Έλεγχος από τις Ρυθμίσεις
export async function manualCheck() {
  const s = await checkVersion();
  if (s === 'new') return applyUpdate();
  if (s === 'same') toast(`Έχεις την τελευταία έκδοση (${DEV ? 'δοκιμαστική' : VERSION})`);
  else toast('Δεν υπάρχει σύνδεση. Δοκίμασε ξανά όταν έχεις ίντερνετ.');
}

async function onShow() {
  if (reg) reg.update().catch(() => {});
  if ((await checkVersion()) === 'new') banner(true);
}

export function initUpdates() {
  if (!('serviceWorker' in navigator) || location.protocol !== 'https:') return;
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((r) => { reg = r; }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) return;
    // νέα έκδοση έτοιμη: ανανέωση αμέσως αν δεν είναι ανοιχτό κάποιο φύλλο, αλλιώς το κουμπί μένει στην κορυφή
    if (busy || !document.querySelector('.sheet-wrap')) location.reload();
    else banner(true);
  });
  // στο iPhone η εφαρμογή συνήθως «ξυπνά» αντί να ξανανοίγει: έλεγχος κάθε φορά που εμφανίζεται
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') onShow(); });
  setTimeout(onShow, 1500);
}
