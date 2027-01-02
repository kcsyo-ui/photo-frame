// アプリ本体だけを保存する（写真・動画は保存しない）。つながるときは新しい版を優先
const C = 'photo-frame-1.7', FILES = ['./', 'index.html', 'style.css', 'app.js', 'logic.js', 'clock.js', 'faces.js', 'places.js', 'places.json', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const URLS = new Set(FILES.map(f => new URL(f, self.registration.scope).href));
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('photo-frame-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = e.request.url.split(/[?#]/)[0];
  if (e.request.method !== 'GET' || !URLS.has(u)) return;
  e.respondWith((async () => {
    const c = await caches.open(C);
    try { const r = await fetch(u, { cache: 'no-cache', signal: AbortSignal.timeout(5000) }); if (r.ok) { await c.put(u, r.clone()); return r; } } catch { /* 保存した版を使う */ }
    return (await c.match(u)) || Response.error();
  })());
});
