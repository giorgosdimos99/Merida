// Μικρά βοηθητικά: ημερομηνίες, αριθμοί, αναζήτηση με ελληνικά / greeklish, εικονίδια

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// Ημερομηνίες (πάντα τοπική ώρα, ποτέ toISOString)
export function ymd(d = new Date()) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
export function parseYmd(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(s, n) { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); }
export function daysBetween(a, b) { return Math.round((parseYmd(b) - parseYmd(a)) / 86400000); }
const fDay = new Intl.DateTimeFormat('el-GR', { weekday: 'long', day: 'numeric', month: 'long' });
const fShort = new Intl.DateTimeFormat('el-GR', { day: 'numeric', month: 'short' });
const fLong = new Intl.DateTimeFormat('el-GR', { day: 'numeric', month: 'long', year: 'numeric' });
export const WD = ['Κ', 'Δ', 'Τ', 'Τ', 'Π', 'Π', 'Σ'];
export function dayTitle(s) {
  const t = ymd();
  if (s === t) return 'Σήμερα';
  if (s === addDays(t, -1)) return 'Χθες';
  if (s === addDays(t, 1)) return 'Αύριο';
  const x = fDay.format(parseYmd(s));
  return x.charAt(0).toUpperCase() + x.slice(1);
}
export const dayLong = (s) => fDay.format(parseYmd(s));
export const dayShort = (s) => fShort.format(parseYmd(s)).replace('.', '');
export const dateLong = (d) => fLong.format(d);

// Αριθμοί με ελληνική μορφή (1.500 / 2,5)
const nf0 = new Intl.NumberFormat('el-GR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('el-GR', { maximumFractionDigits: 1 });
export const n0 = (x) => nf0.format(Math.round(x || 0));
export const n1 = (x) => nf1.format(Math.round((x || 0) * 10) / 10);
export function num(s) {
  if (typeof s === 'number') return s;
  const v = parseFloat(String(s ?? '').trim().replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(v) ? v : NaN;
}
export const fmtIn = (x) => (Number.isFinite(x) ? String(Math.round(x * 10) / 10).replace('.', ',') : '');

// Αναζήτηση: ελληνικά, χωρίς τόνους, και greeklish (π.χ. "kotopoulo", "xoirino", "giaourti")
const GR_DI = [['ου', 'u'], ['αι', 'e'], ['ει', 'i'], ['οι', 'i'], ['υι', 'i'], ['μπ', 'b'], ['ντ', 'd'], ['γκ', 'g'], ['γγ', 'g'], ['αυ', 'av'], ['ευ', 'ev']];
const GR = { α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'ks', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'i', φ: 'f', χ: 'h', ψ: 'ps', ω: 'o' };
export function canon(s) {
  s = String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  for (const [a, b] of GR_DI) s = s.split(a).join(b);
  s = s.replace(/[α-ω]/g, (c) => GR[c] ?? c);
  s = s.replace(/ch/g, 'h').replace(/x/g, 'h').replace(/ph/g, 'f').replace(/ou/g, 'u').replace(/ai/g, 'e')
    .replace(/ei|oi/g, 'i').replace(/y/g, 'i').replace(/w/g, 'o').replace(/c/g, 'k').replace(/q/g, 'k')
    .replace(/mp/g, 'b').replace(/nt/g, 'd').replace(/gk|gg/g, 'g');
  return s.replace(/[^a-z0-9%]+/g, ' ').replace(/([a-z])\1+/g, '$1').trim();
}

export function debounce(fn, ms) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// Έλεγχος ψηφίου ελέγχου EAN/UPC
export function validEan(code) {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  const d = code.split('').map(Number); const check = d.pop();
  const sum = d.reverse().reduce((s, x, i) => s + x * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

// Εικονίδια (inline SVG, stroke)
const P = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
  scan: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M8 8v8M11 8v8M14 8v8M17 8v8"/>',
  bolt: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  pot: '<path d="M4 10h16v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M2 10h20M9 6.5c0-1 .8-1.5.8-2.5M13 6.5c0-1 .8-1.5.8-2.5"/>',
  star: '<path d="M12 3.8l2.5 5.2 5.6.7-4.1 3.9 1 5.6-5-2.7-5 2.7 1-5.6-4.1-3.9 5.6-.7z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  torch: '<path d="M8 3h8l-1 6H9zM9 9h6v12H9z"/><path d="M12 13v3"/>',
  share: '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>',
  upload: '<path d="M12 4v11M8 11l4 4 4-4"/><path d="M5 19h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17"/>',
  flame: '<path d="M12 3c.5 3.5 4.5 5.5 4.5 10a4.5 4.5 0 0 1-9 0c0-2.2 1.2-3.6 2.4-4.6.2 1.6 1 2.6 2.1 3C11.4 9 11 6 12 3z"/>',
  home: '<path d="M4 11l8-6.5 8 6.5"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
  shoe: '<path d="M3 16.5c0-1.8.4-3.4 1-5L5.5 7h3.8l.7 2.2c.7 1.2 2 1.8 3.4 1.8 3.6 0 7.6 1.6 7.6 4.6v1.4H3z"/><path d="M3 19.5h18"/>',
  spark: '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z"/><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
  paste: '<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 5V3.5h6V5M9 11h6M9 15h4"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>',
  heart: '<path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z"/>',
  scale: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 9.5a4 4 0 0 1 6 0l-2.2 2.3"/>',
};
export const icon = (name, attrs = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" ${attrs}>${P[name] || ''}</svg>`;
