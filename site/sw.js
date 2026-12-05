// Service worker: η εφαρμογή ανοίγει και χωρίς ίντερνετ. Η VERSION αλλάζει σε κάθε δημοσίευση.
// Τα μεγάλα αρχεία (βάση προϊόντων, σαρωτής, AI) έχουν δική τους μνήμη με το «αποτύπωμά» τους (DATA),
// ώστε μια ενημέρωση να κατεβάζει μόνο τα λίγα KB που άλλαξαν και να ολοκληρώνεται σε δευτερόλεπτα.
const VERSION = '__VERSION__';
const DATA_V = '__DATA__';
const CACHE = 'merida-' + VERSION;
const DATA = 'merida-data-' + DATA_V;
const CORE = [
  './', 'index.html', 'style.css', 'manifest.json',
  'js/app.js', 'js/util.js', 'js/store.js', 'js/foods.js', 'js/ui.js', 'js/sheets.js', 'js/views.js', 'js/scanner.js',
  'js/activity.js', 'js/plan.js', 'js/ai.js', 'js/update.js', 'js/version.js',
  'data/generic.json',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
const BIG = ['data/products.json', 'vendor/zxing-reader.js', 'vendor/zxing_reader.wasm', 'vendor/anthropic.js'];
const fresh = (u) => new Request(u, { cache: 'reload' });

self.addEventListener('install', (e) => {
  e.waitUntil(Promise.all([
    caches.open(CACHE).then((c) => c.addAll(CORE.map(fresh))),
    caches.open(DATA).then((c) => Promise.all(BIG.map(async (u) => { if (!(await c.match(u))) await c.add(fresh(u)); }))),
  ]).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  const keep = new Set([CACHE, DATA, 'merida-fonts']);
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('merida-') && !keep.has(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Γραμματοσειρές Google: κρατιούνται για offline
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open('merida-fonts').then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const r = await fetch(e.request); c.put(e.request, r.clone()); return r;
    }).catch(() => fetch(e.request)));
    return;
  }
  if (u.origin !== location.origin) return; // Open Food Facts, Claude: πάντα από το δίκτυο
  if (u.pathname.endsWith('/version.json')) return; // έλεγχος για νέα έκδοση: πάντα από το δίκτυο
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((r) => {
    if (r.ok && u.pathname.startsWith(new URL('./', location).pathname)) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); }
    return r;
  }).catch(() => (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
