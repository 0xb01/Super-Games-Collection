import { ALL_GAMES, GAME_PAGES } from './catalog'

export type OfflineStatus = 'idle' | 'caching' | 'ready' | 'error'

export interface OfflineState {
  supported: boolean
  checked: boolean
  status: OfflineStatus
  done: number
  total: number
  installed: boolean
  canInstall: boolean
  isIos: boolean
  errorMessage: string | null
}

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const MEDIA_CACHE = 'sgc-media-v1'
const CONCURRENCY = 6

const CORE_AND_AUDIO_PATHS = [
  './cores/fceumm_libretro.js',
  './cores/fceumm_libretro.wasm',
  './audio/Click1.ogg',
  './audio/High1.ogg',
] as const

function buildOfflineAssetUrls(): string[] {
  const relPaths = new Set<string>(CORE_AND_AUDIO_PATHS)
  for (const page of GAME_PAGES) {
    if (page.imagePath) relPaths.add(page.imagePath)
  }
  for (const game of ALL_GAMES) {
    relPaths.add(game.romPath)
  }
  return [...relPaths].map((p) => new URL(p, window.location.href).href)
}

function detectStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean }
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    nav.standalone === true
  )
}

function detectIos(): boolean {
  const ua = navigator.userAgent
  const isTouchMac =
    navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
  return /iPad|iPhone|iPod/.test(ua) || isTouchMac
}

const listeners = new Set<() => void>()
let deferredPrompt: BeforeInstallPromptEvent | null = null
let activeCachePromise: Promise<void> | null = null
let initialized = false

const state: OfflineState = {
  supported:
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'caches' in window,
  checked: false,
  status: 'idle',
  done: 0,
  total: 0,
  installed: typeof window !== 'undefined' ? detectStandalone() : false,
  canInstall: false,
  isIos: typeof window !== 'undefined' ? detectIos() : false,
  errorMessage: null,
}

function notify(): void {
  for (const fn of listeners) fn()
}

export function getOfflineState(): Readonly<OfflineState> {
  return state
}

export function subscribeOffline(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

async function checkCachedProgress(): Promise<void> {
  if (!state.supported) return
  try {
    const urls = buildOfflineAssetUrls()
    state.total = urls.length
    const cache = await caches.open(MEDIA_CACHE)
    const keys = await cache.keys()
    const cachedSet = new Set(keys.map((req) => req.url))
    let count = 0
    for (const url of urls) {
      if (cachedSet.has(url)) count++
    }
    state.done = count
    if (count >= urls.length && urls.length > 0) {
      state.status = 'ready'
    }
  } catch {
    // ignore cache inspection errors in restricted contexts
  } finally {
    state.checked = true
    notify()
  }
}

export function initOffline(): void {
  if (initialized || typeof window === 'undefined') return
  initialized = true

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferredPrompt = e as BeforeInstallPromptEvent
    state.canInstall = true
    notify()
  })

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    state.canInstall = false
    state.installed = true
    notify()
  })

  if (state.supported) {
    void navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .catch(() => {
        // ignore SW registration failure on unsupported origin
      })
    void checkCachedProgress()
  }
}

async function cacheAllOfflineAssets(): Promise<void> {
  if (!state.supported) return

  const urls = buildOfflineAssetUrls()
  state.total = urls.length
  state.status = 'caching'
  state.errorMessage = null
  notify()

  try {
    void navigator.storage?.persist?.().catch(() => {})

    const cache = await caches.open(MEDIA_CACHE)
    const existingKeys = await cache.keys()
    const cachedSet = new Set(existingKeys.map((req) => req.url))

    const missing: string[] = []
    let done = 0
    for (const url of urls) {
      if (cachedSet.has(url)) {
        done++
      } else {
        missing.push(url)
      }
    }

    state.done = done
    notify()

    let cursor = 0
    let failed = 0

    const worker = async (): Promise<void> => {
      while (cursor < missing.length) {
        const idx = cursor++
        const url = missing[idx]
        try {
          const res = await fetch(url)
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          await cache.put(url, res)
          state.done++
        } catch {
          failed++
        }
        notify()
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, missing.length) }, () =>
        worker()
      )
    )

    if (failed > 0) {
      state.status = 'error'
      state.errorMessage = `${failed} file${failed === 1 ? '' : 's'} failed to download. Check connection and tap Retry.`
    } else {
      state.done = state.total
      state.status = 'ready'
      state.errorMessage = null
    }
  } catch (err) {
    state.status = 'error'
    state.errorMessage =
      err instanceof Error ? err.message : 'Failed to save offline files.'
  }

  notify()
}

export function triggerPlayOffline(): { showShortcutGuide: boolean } {
  const hadInstallPrompt = deferredPrompt !== null

  // Must invoke install prompt synchronously inside user click gesture
  if (deferredPrompt) {
    const promptEvent = deferredPrompt
    deferredPrompt = null
    state.canInstall = false
    notify()
    void promptEvent.prompt().then(() => promptEvent.userChoice).then((res) => {
      if (res.outcome === 'accepted') {
        state.installed = true
      }
      notify()
    }).catch(() => {
      notify()
    })
  }

  if (state.supported && !activeCachePromise && state.status !== 'ready') {
    activeCachePromise = cacheAllOfflineAssets().finally(() => {
      activeCachePromise = null
    })
  }

  const showShortcutGuide = !state.installed && !hadInstallPrompt
  return { showShortcutGuide }
}

export function retryOfflineCache(): void {
  if (!state.supported || activeCachePromise) return
  activeCachePromise = cacheAllOfflineAssets().finally(() => {
    activeCachePromise = null
  })
}
