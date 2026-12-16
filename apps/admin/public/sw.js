self.addEventListener('push', event => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data?.text() };
  }

  const options = {
    body: payload.body || 'A new order has arrived.',
    icon: '/clickit-logo.webp',
    badge: '/clickit-logo.webp',
    tag: payload.tag || 'new-order',
    renotify: false,
    requireInteraction: true,
    silent: Boolean(payload.silent),
    vibrate: payload.vibrate || [250, 100, 250, 100, 250],
    data: { url: payload.url || '/dashboard/orders' },
  };

  event.waitUntil(self.registration.showNotification(payload.title || 'New order received', options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const targetUrl = new URL(event.notification.data?.url || '/dashboard/orders', self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existingWindow = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (existingWindow) {
      await existingWindow.navigate(targetUrl);
      await existingWindow.focus();
      return;
    }
    await self.clients.openWindow(targetUrl);
  })());
});
