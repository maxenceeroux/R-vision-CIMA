/**
 * Service worker custom (vite-plugin-pwa, stratégie injectManifest).
 * - Precache workbox identique à l'ancien generateSW (manifeste injecté au build,
 *   fallback de navigation vers index.html, nettoyage des anciens caches,
 *   mise à jour automatique).
 * - Rappels : handlers `push` (affiche la notification envoyée par l'edge
 *   function send-reminders) et `notificationclick` (focalise un onglet ouvert
 *   ou ouvre l'app sur la session du jour).
 *
 * Le tsconfig de l'app charge la lib DOM (pas WebWorker) : on décrit ici le
 * strict nécessaire de l'API service worker.
 */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

interface ExtendableEvent extends Event {
  waitUntil(p: Promise<unknown>): void
}
interface PushMessage {
  json(): unknown
  text(): string
}
interface PushEvent extends ExtendableEvent {
  readonly data: PushMessage | null
}
interface NotificationEvent extends ExtendableEvent {
  readonly notification: Notification
}
interface WindowClientLike {
  readonly url: string
  focus(): Promise<WindowClientLike>
  navigate(url: string): Promise<WindowClientLike | null>
}
declare global {
  // manifeste injecté au build par workbox (motif littéral `self.__WB_MANIFEST`)
  interface Window {
    __WB_MANIFEST: Array<string | { url: string; revision: string | null }>
  }
}
interface SWScope {
  location: Location
  registration: ServiceWorkerRegistration
  clients: {
    claim(): Promise<void>
    matchAll(o: { type: 'window'; includeUncontrolled: boolean }): Promise<WindowClientLike[]>
    openWindow(url: string): Promise<WindowClientLike | null>
  }
  skipWaiting(): Promise<void>
  addEventListener(type: 'install' | 'activate', fn: (e: ExtendableEvent) => void): void
  addEventListener(type: 'push', fn: (e: PushEvent) => void): void
  addEventListener(type: 'notificationclick', fn: (e: NotificationEvent) => void): void
}

const sw = self as unknown as SWScope

/* ─── Precache (offline) ─────────────────────────────────────────────────── */

// registerType 'autoUpdate' : le nouveau SW prend la main immédiatement
sw.addEventListener('install', () => void sw.skipWaiting())
sw.addEventListener('activate', (e) => e.waitUntil(sw.clients.claim()))

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')))

/* ─── Rappels push ───────────────────────────────────────────────────────── */

/** Session du jour : cartes dues d'abord, puis nouvelles (HashRouter). */
const SESSION_PATH = '#/deck'

interface ReminderPayload {
  title?: string
  body?: string
  url?: string
  tag?: string
}

function parsePayload(data: PushMessage | null): ReminderPayload {
  if (!data) return {}
  try {
    const v = data.json()
    return v && typeof v === 'object' ? (v as ReminderPayload) : {}
  } catch {
    const text = data.text()
    return text ? { body: text } : {}
  }
}

/** URL cible absolue, limitée au scope de l'app. */
function targetUrl(url: string | undefined): string {
  const scope = sw.registration.scope
  try {
    const u = new URL(url ?? SESSION_PATH, scope)
    if (u.href.startsWith(scope)) return u.href
  } catch {
    /* URL invalide : on retombe sur la session du jour */
  }
  return new URL(SESSION_PATH, scope).href
}

sw.addEventListener('push', (event) => {
  const p = parsePayload(event.data)
  const scope = sw.registration.scope
  event.waitUntil(
    sw.registration.showNotification(p.title || 'Révision CIMA', {
      body: p.body || 'Ta session du jour t’attend. Quelques minutes suffisent pour garder ta série.',
      icon: new URL('pwa-192.png', scope).href,
      badge: new URL('pwa-192.png', scope).href,
      tag: p.tag || 'cima-reminder',
      lang: 'fr',
      data: { url: targetUrl(p.url) },
    }),
  )
})

sw.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const data = event.notification.data as { url?: string } | null
  const url = targetUrl(data?.url)
  event.waitUntil(
    (async () => {
      const wins = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const scope = sw.registration.scope
      const existing = wins.find((w) => w.url.startsWith(scope))
      if (existing) {
        const focused = await existing.focus()
        if (focused.url !== url) await focused.navigate(url).catch(() => null)
        return
      }
      await sw.clients.openWindow(url)
    })(),
  )
})
