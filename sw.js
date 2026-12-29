// Shows notifications. Message text is never put on the lock screen.
self.addEventListener('push', (event) => {
  const data = event.data?.json() ?? {}
  event.waitUntil(self.registration.showNotification(data.title ?? 'Secure Chat', {
    body: data.mention ? 'Mentioned you' : 'New message',
    icon: '/icon-192.png',
    tag: data.tag,
    data: { chat: data.tag },
    renotify: Boolean(data.tag),
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((open) => {
      const chat = event.notification.data?.chat
      if (!open.length) return self.clients.openWindow(chat ? `/?chat=${chat}` : '/')
      open[0].postMessage({ chat })
      return open[0].focus()
    }))
})
