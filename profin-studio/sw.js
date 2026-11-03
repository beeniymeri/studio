// Service worker: makes PROFIN Studio installable and usable offline after the first visit.
//   - Same-origin files: network first (so a deploy shows at once), cached copy when offline.
//   - three.js from jsDelivr, Google Fonts and Poly Haven skies: cache first (versioned, immutable URLs).
const CACHE = 'profin-studio-v1';
const CDN = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com', 'dl.polyhaven.org'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './css/app.css']).catch(() => {}))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))); self.clients.claim(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (CDN.includes(url.hostname)) {
    e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(req)) || fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; })));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    try {
      const r = await fetch(req);
      if (r.ok && (r.type === 'basic' || r.type === 'default')) c.put(req, r.clone());
      return r;
    } catch {
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') return (await c.match('./index.html')) || Response.error();
      throw new Error('offline');
    }
  }));
});
