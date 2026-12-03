// Φύλλα (sheets), ειδοποιήσεις, διάλογοι, πληκτρολόγιο iOS
import { $, esc, icon } from './util.js';

const stack = [];

// Το ορατό ύψος αλλάζει όταν ανοίγει το πληκτρολόγιο· τα φύλλα μένουν πάνω από αυτό
const vv = window.visualViewport;
function syncVV() {
  const h = vv ? vv.height : window.innerHeight;
  document.documentElement.style.setProperty('--vvh', h + 'px');
  document.documentElement.classList.toggle('kb-open', vv ? window.innerHeight - vv.height > 120 : false);
  if (vv) for (const w of document.querySelectorAll('.sheet-wrap')) {
    w.style.top = vv.offsetTop + 'px'; w.style.height = vv.height + 'px'; w.style.bottom = 'auto';
  }
}
if (vv) { vv.addEventListener('resize', syncVV); vv.addEventListener('scroll', syncVV); }
window.addEventListener('resize', syncVV);
syncVV();
// Χωρίς pinch-zoom και double-tap zoom στο iPhone
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

export function openSheet({ title = '', body = '', foot = '', full = false, onClose, cls = '' } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet-back"></div>
    <section class="sheet ${full ? 'full' : ''} ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="grab" aria-hidden="true"></div>
      <header class="sheet-h"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Κλείσιμο">${icon('close')}</button></header>
      <div class="sheet-b">${body}</div>
      ${foot ? `<footer class="sheet-f">${foot}</footer>` : ''}
    </section>`;
  $('#sheets').appendChild(wrap);
  const sheet = wrap.querySelector('.sheet');
  const api = {
    el: sheet, body: sheet.querySelector('.sheet-b'), foot: sheet.querySelector('.sheet-f'),
    setTitle: (t) => { sheet.querySelector('.sheet-h h2').textContent = t; },
    close: (silent) => {
      const i = stack.indexOf(api); if (i >= 0) stack.splice(i, 1);
      wrap.classList.remove('open');
      setTimeout(() => wrap.remove(), 300);
      if (!silent && onClose) onClose();
    },
  };
  wrap.querySelector('.sheet-back').onclick = () => api.close();
  wrap.querySelector('[data-close]').onclick = () => api.close();
  // σύρσιμο προς τα κάτω από τη λαβή/τίτλο για κλείσιμο
  let y0 = null;
  const head = sheet.querySelector('.sheet-h');
  const grab = sheet.querySelector('.grab');
  for (const h of [head, grab]) {
    h.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; sheet.style.transition = 'none'; }, { passive: true });
    h.addEventListener('touchmove', (e) => { if (y0 == null) return; const dy = Math.max(0, e.touches[0].clientY - y0); sheet.style.transform = `translateY(${dy}px)`; }, { passive: true });
    h.addEventListener('touchend', (e) => {
      if (y0 == null) return; const dy = e.changedTouches[0].clientY - y0; y0 = null;
      sheet.style.transition = ''; sheet.style.transform = '';
      if (dy > 90) api.close();
    });
  }
  stack.push(api);
  syncVV();
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
  return api;
}
export const topSheet = () => stack[stack.length - 1];
export function closeAllSheets() { [...stack].reverse().forEach((s) => s.close(true)); }

let toastT;
export function toast(text, action, onAction, ms = 3800) {
  const host = $('#toast');
  host.innerHTML = `<div class="toast"><span>${esc(text)}</span>${action ? `<button>${esc(action)}</button>` : ''}</div>`;
  const t = host.firstChild;
  if (action) t.querySelector('button').onclick = () => { onAction(); t.classList.remove('show'); };
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), ms);
}

export function confirmBox({ title, text = '', ok = 'Εντάξει', cancel = 'Άκυρο', danger = false }) {
  return new Promise((res) => {
    const w = document.createElement('div');
    w.className = 'dialog-wrap';
    w.innerHTML = `<div class="dialog" role="alertdialog" aria-modal="true"><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}
      <div class="row"><button class="btn ghost" data-c>${esc(cancel)}</button><button class="btn ${danger ? 'danger' : ''}" data-o>${esc(ok)}</button></div></div>`;
    document.body.appendChild(w);
    const end = (v) => { w.remove(); res(v); };
    w.querySelector('[data-c]').onclick = () => end(false);
    w.querySelector('[data-o]').onclick = () => end(true);
    w.onclick = (e) => { if (e.target === w) end(false); };
  });
}

// Επιλογή όλου του κειμένου στο άγγιγμα, για γρήγορη αλλαγή αριθμών
export function selectOnFocus(input) {
  input.addEventListener('focus', () => setTimeout(() => { try { input.select(); } catch { /* */ } }, 30));
}

// Απλό κανάλι ειδοποιήσεων: όταν αλλάζουν δεδομένα ξαναζωγραφίζεται η τρέχουσα οθόνη
export const bus = new EventTarget();
export const changed = () => bus.dispatchEvent(new Event('changed'));
