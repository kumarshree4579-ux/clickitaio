self.addEventListener('push', event => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data?.text() };
  }

  event.waitUntil(self.registration.showNotification(payload.title || 'Clickit', {
    body: payload.body || 'You have a new update.',
    icon: '/unnamed.webp',
    badge: '/unnamed.webp',
    tag: payload.tag || 'clickit-notification',
    renotify: false,
    silent: Boolean(payload.silent),
    vibrate: payload.vibrate || [300, 100, 300],
    data: { url: payload.url || '/' },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const targetUrl = new URL(event.notification.data?.url || '/', self.location.origin);
    if (targetUrl.origin !== self.location.origin) targetUrl.href = `${self.location.origin}/`;

    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existingWindow = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (existingWindow) {
      await existingWindow.navigate(targetUrl.href);
      await existingWindow.focus();
      return;
    }
    await self.clients.openWindow(targetUrl.href);
  })());
});
