/* Se añade al service worker de la app (ver vite.config.js). */
self.addEventListener('push', (event) => {
  const data = event.data?.json() ?? {}
  event.waitUntil(
    self.registration.showNotification(data.title ?? 'pedrOS', {
      body: data.body,
      icon: '/icon-192.png',
      tag: data.tag,
      data: { url: data.url ?? '/' },
    })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url ?? '/', self.location.origin).href
  event.waitUntil((async () => {
    const [client] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (client) {
      try {
        await client.focus()
        await client.navigate(url)
        return
      } catch { /* si no se puede reutilizar la ventana, se abre otra */ }
    }
    await self.clients.openWindow(url)
  })())
})
