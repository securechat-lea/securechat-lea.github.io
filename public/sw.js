// Shows notifications. Message text is never put on the lock screen.
self.addEventListener('push', (event) => {
  const data = event.data?.json() ?? {}
  event.waitUntil(self.registration.showNotification(data.title ?? 'Secure Chat', {
    body: 'New message',
    icon: '/icon-192.png',
    tag: data.tag,
    renotify: Boolean(data.tag),
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((open) => open.length ? open[0].focus() : self.clients.openWindow('/')))
})
