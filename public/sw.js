const SHELL_CACHE = 'sgc-shell-dev'
const MEDIA_CACHE = 'sgc-media-v1'
const SHELL_URLS = ['./', './index.html', './manifest.webmanifest']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_URLS))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('sgc-shell-') && k !== SHELL_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  )
})

function isMediaPath(pathname) {
  return (
    pathname.includes('/roms/') ||
    pathname.includes('/images/') ||
    pathname.includes('/cores/') ||
    pathname.includes('/audio/')
  )
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            void caches.open(SHELL_CACHE).then((c) => c.put('./index.html', copy))
          }
          return res
        })
        .catch(async () => {
          return (
            (await caches.match('./index.html')) ||
            (await caches.match('./')) ||
            Response.error()
          )
        })
    )
    return
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached
      return fetch(request).then((res) => {
        if (res.ok) {
          const copy = res.clone()
          const targetCache = isMediaPath(url.pathname) ? MEDIA_CACHE : SHELL_CACHE
          void caches.open(targetCache).then((c) => c.put(request, copy))
        }
        return res
      })
    })
  )
})
