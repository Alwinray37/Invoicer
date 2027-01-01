// The part of Invoicer that runs without a page open. It shows notifications,
// and keeps a copy of the app's own files so it opens without a connection.
// It never keeps anything about jobs, invoices or clients.

const FILES = 'invoicer-files-1'
const HOME = new URL('./', self.location).href // works under /Invoicer/ too

self.addEventListener('install', event => {
  event.waitUntil(caches.open(FILES).then(cache => cache.add(new Request(HOME, { cache: 'reload' }))))
  self.skipWaiting()
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('invoicer-') && name !== FILES) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

/** The newest page when online. Every address is the same page, so one copy is enough. */
async function page(request) {
  try {
    const fresh = await fetch(request)
    if (fresh.ok && fresh.type === 'basic') {
      const cache = await caches.open(FILES)
      await cache.put(HOME, fresh.clone())
    }
    return fresh
  } catch {
    return (await caches.match(HOME)) ?? Response.error()
  }
}

/** Built files have a new name whenever they change, so a copy never goes stale. */
async function file(request) {
  const saved = await caches.match(request)
  if (saved) return saved
  const fresh = await fetch(request)
  if (fresh.ok) {
    const cache = await caches.open(FILES)
    await cache.put(request, fresh.clone())
    const keys = await cache.keys()
    for (const old of keys.slice(0, Math.max(keys.length - 120, 0))) {
      if (old.url !== HOME) await cache.delete(old)
    }
  }
  return fresh
}

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(HOME)) return
  const path = request.url.slice(HOME.length)
  if (request.mode === 'navigate') event.respondWith(page(request))
  else if (/^(assets|fonts|icons)\//.test(path)) event.respondWith(file(request))
})

self.addEventListener('push', event => {
  let message = {}
  try {
    message = event.data.json()
  } catch {
    // Browsers insist on showing something for every push.
  }
  event.waitUntil(self.registration.showNotification(message.title ?? 'Invoicer', {
    body: message.body ?? '',
    tag: message.tag,
    icon: 'icons/icon-192.png',
    badge: 'icons/badge-96.png',
    data: { path: message.path ?? '/' },
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const url = new URL(`.${event.notification.data?.path ?? '/'}`, HOME)
  event.waitUntil((async () => {
    if (!url.href.startsWith(HOME)) return
    const [open] = (await self.clients.matchAll({ type: 'window' })).filter(c => c.url.startsWith(HOME) && !c.url.includes('/view/'))
    if (!open) return self.clients.openWindow(url.href)
    await open.focus().catch(() => {})
    // The page moves there itself, without loading again.
    open.postMessage({ open: event.notification.data?.path ?? '/' })
  })())
})
