// Keeps the app working offline after the first visit, and receives videos shared from other apps.
const C = 'bj-v7';
const FILES = ['./', 'index.html', 'app.js', 'engine.js', 'config.js', 'manifest.webmanifest', 'frames.json', 'packets.json', 'packet-raja-nj7005.webp', 'frame-hindi-portrait.png', 'frame-hindi-landscape.png', 'icon-192.png', 'icon-512.png', 'opfs-writer.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C && x !== 'bj-share').map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method === 'POST' && u.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      try {
        const fd = await e.request.formData();
        const list = fd.getAll('video').filter(x => x && x.size);
        if (list.length) {
          await caches.delete('bj-share');
          const c = await caches.open('bj-share');
          for (let i = 0; i < list.length; i++) {
            const f = list[i];
            await c.put('shared-video-' + i, new Response(f, { headers: { 'content-type': f.type || 'video/mp4', 'x-name': encodeURIComponent(f.name || 'Shared video.mp4'), 'x-i': String(i) } }));
          }
        }
      } catch {}
      return Response.redirect('./?shared=1', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // Network first, so a new version of the app shows up straight away; the saved copy is used only without network.
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(C).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
