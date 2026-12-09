/* Расписание 7А — Service Worker: офлайн-кэш и уведомления. */
const CACHE = 'klass1-v5';
const ASSETS = [
  './', './index.html', './styles.css', './app.js', './state.json', './manifest.json',
  './icon.svg', './icon-192.png', './icon-512.png',
  './bg-night.webp', './bg-day.webp', './bg-night.jpg', './bg-day.jpg'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.all(ASSETS.map(url => cache.add(url).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request, fallback) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) cache.put(request, response.clone()).catch(() => null);
    return response;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (fallback) {
      const page = await cache.match(fallback);
      if (page) return page;
    }
    return new Response('Нет соединения с сайтом расписания.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return; // Google Sheets не кэшируем
  if (req.mode === 'navigate') { e.respondWith(networkFirst(req, './index.html')); return; }
  e.respondWith(networkFirst(req));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const client of list) {
        if ('focus' in client) {
          client.postMessage({ type: 'open-panel', panel: 'schedule' });
          return client.focus();
        }
      }
      return self.clients.openWindow('./');
    })
  );
});
