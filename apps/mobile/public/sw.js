/* ClubUpTree web push service worker (T-024) */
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
