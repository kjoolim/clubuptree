/* ClubUpTree service worker (T-024 push · T-093 update) */
/* BUILD_ID is stamped at export time — see scripts/stamp-sw-build.mjs */
const SW_BUILD_ID = '__SW_BUILD_ID__';
const SHELL_CACHE = `clubuptree-shell-${SW_BUILD_ID}`;

self.addEventListener('install', () => {
  // Do not skipWaiting here — wait for user confirm (AppUpdateBanner).
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('clubuptree-shell-') && key !== SHELL_CACHE)
          .map((key) => caches.delete(key)),
      ),
    ),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

/** Cache hashed static assets only. API responses are never cached (TanStack Query). */
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;
  if (!path.startsWith('/_expo/static/') && !path.startsWith('/assets/')) return;

  event.respondWith(
    caches.open(SHELL_CACHE).then(async (cache) => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) {
        cache.put(req, res.clone());
      }
      return res;
    }),
  );
});

self.addEventListener('push', (event) => {
  let payload = { title: 'ClubUpTree', body: '', deeplink: '/' };
  try {
    payload = { ...payload, ...(event.data ? event.data.json() : {}) };
  } catch {
    // ignore
  }
  event.waitUntil(
    self.registration.showNotification(payload.title || 'ClubUpTree', {
      body: payload.body || '',
      data: { deeplink: payload.deeplink || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const deeplink = (event.notification.data && event.notification.data.deeplink) || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.navigate(deeplink);
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(deeplink);
      return undefined;
    }),
  );
});
