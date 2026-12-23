/* Rehla's offline shell.
   The cache name carries the build, so a new deploy installs a new cache and
   deletes the old one. The HTML and the app bundle go to the network first, so
   an update is picked up as soon as there is a connection; everything else
   (icons, world geometry, the three.js build) is served from the cache. */
const BUILD = 'v229';
const CACHE = 'rehla-' + BUILD;
const SHELL = ['./', './index.html', './app.v227.js', './i18n.js?v=5', './auth.js?v=11', './world.js',
               './three.module.min.js', './manifest.webmanifest', './icon-192.png',
               './icon-512.png', './privacy.html', './bg.jpg'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    /* one missing file must not stop the worker from installing */
    await Promise.all(SHELL.map(u => c.add(u).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const ks = await caches.keys();
    await Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   /* YouTube, Firebase, fonts: never cached */
  const isDoc = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  const isCode = /\.js$/.test(url.pathname);
  if (isDoc || isCode){
    e.respondWith((async () => {
      try{
        const r = await fetch(req, { cache: 'no-store' });
        if (r && r.ok){ const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return r;
      }catch(err){
        const m = await caches.match(req, { ignoreSearch: true });
        return m || (isDoc ? (await caches.match('./index.html')) || Response.error() : Response.error());
      }
    })());
    return;
  }
  e.respondWith((async () => {
    const m = await caches.match(req);
    if (m) return m;
    const r = await fetch(req);
    if (r && r.ok){ const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return r;
  })());
});

/* ---------- notifications ----------
   A push is shown here, not in the page: the page is usually closed when it
   arrives. The click opens the screen the payload names, in a tab that is
   already on this site when there is one. */
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; }
  catch (err) { d = { notification: { title: 'Rehla', body: (e.data && e.data.text && e.data.text()) || '' } }; }
  const n = d.notification || d;
  const title = n.title || 'Rehla';
  const body = n.body || '';
  const url = (d.data && d.data.url) || n.click_action || './';
  e.waitUntil(self.registration.showNotification(title, {
    body: body,
    icon: './icon-192.png',
    badge: './icon-192.png',
    tag: (d.data && d.data.tag) || 'rehla',
    data: { url: url }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all){
      if (c.url.indexOf(self.location.origin) === 0){
        try { await c.focus(); if (c.navigate) await c.navigate(url); return; } catch (err) {}
      }
    }
    await self.clients.openWindow(url);
  })());
});
