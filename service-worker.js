// Service worker — برنامج إدارة مراكز تحفيظ القرآن الكريم
// Everything the app needs (page, scripts, fonts, icons) is stored on the
// device the first time it is opened online, so later it opens with NO
// network at all (even for days). All files are same-origin: nothing is
// fetched from Google/CDN servers any more.

const CACHE_NAME = 'quran-exam-app-v10';
const CORE = [
  './', './index.html', './manifest.json',
  './logo-192.png', './logo-512.png', './logo-maskable-512.png', './logo-apple-180.png',
  './vendor/firebase-app-compat.js', './vendor/firebase-firestore-compat.js', './vendor/firebase-auth-compat.js',
  './vendor/exceljs.min.js', './vendor/jspdf.umd.min.js', './vendor/fonts.css',
];
const FONTS = [
  'tajawal-arabic-400','tajawal-arabic-500','tajawal-arabic-700','tajawal-arabic-900',
  'tajawal-latin-400','tajawal-latin-500','tajawal-latin-700','tajawal-latin-900',
  'cairo-arabic-400','cairo-arabic-600','cairo-arabic-700','cairo-arabic-800',
  'cairo-latin-400','cairo-latin-600','cairo-latin-700','cairo-latin-800',
  'amiri-arabic-400','amiri-arabic-700','amiri-latin-400','amiri-latin-700',
  'aref-ruqaa-arabic-400','aref-ruqaa-arabic-700','aref-ruqaa-latin-400','aref-ruqaa-latin-700',
].map((n) => './vendor/fonts/' + n + '-normal.woff2');

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Core files are all-or-nothing: if one fails the install fails and the
    // previous working version keeps running (never a half-cached app).
    await cache.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })));
    // Fonts: best effort (a missing font only changes the typeface).
    await Promise.all(FONTS.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Firebase / Google servers talk to the network directly (the Firestore
  // SDK has its own offline cache) — never intercept them.
  if (url.origin !== location.origin) return;

  // The page: try the network briefly (so updates arrive on the next open),
  // otherwise serve the stored copy immediately — works offline for days.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const res = await withTimeout(fetch(req, { cache: 'no-cache' }), 3000);
        if (res && res.ok) { cache.put('./index.html', res.clone()).catch(() => {}); return res; }
      } catch (e) { /* offline or slow — fall through to the stored copy */ }
      return (await cache.match('./index.html')) || (await caches.match('./index.html')) || Response.error();
    })());
    return;
  }

  // Everything else (scripts, fonts, icons): stored copy first, refreshed
  // quietly in the background.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req, { ignoreSearch: true });
    const update = fetch(req).then((res) => {
      if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
      return res;
    }).catch(() => null);
    if (cached) { update.catch(() => {}); return cached; }
    const res = await Promise.race([update, new Promise((r) => setTimeout(() => r(null), 6000))]);
    return res || Response.error();
  })());
});
