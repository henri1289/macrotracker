// Houdt de app bruikbaar zonder internet. Eerst het netwerk (zodat updates meteen
// doorkomen), met de bewaarde kopie als het netwerk traag of weg is.
const CACHE = 'macrotracker-v5';
const SHELL = [
  './', 'index.html', 'style.css', 'manifest.webmanifest',
  'js/app.js', 'js/logic.js', 'js/kleur.js', 'js/behoefte.js', 'js/store.js', 'js/api.js', 'js/zoek.js', 'js/basis.js', 'js/scanner.js',
  'vendor/zxing/reader.js', 'vendor/zxing/share.js', 'vendor/zxing/zxing_reader.wasm',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // Enkel onze eigen oude caches: andere sites op hetzelfde github.io-adres delen deze opslag.
    for (const k of await caches.keys()) {
      if (k.startsWith('macrotracker-') && k !== CACHE) await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(e.request, { ignoreSearch: true });
    if (cached && url.pathname.includes('/vendor/')) return cached;
    const network = fetch(e.request, { cache: 'no-cache' }).then((r) => {
      if (r.ok) cache.put(e.request, r.clone());
      return r;
    });
    if (!cached) return network;
    const slow = new Promise((ok) => setTimeout(() => ok(cached), 2500));
    return Promise.race([network.catch(() => cached), slow]);
  })());
});
