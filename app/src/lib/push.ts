/**
 * Rappels par notification push (Web Push + VAPID).
 *
 * - `detectPushSupport` : Android / desktop (Chrome, Firefox, Edge…) OK ;
 *   iOS ≥ 16.4 uniquement quand l'app est installée (mode standalone).
 * - `enableReminders` : permission (à appeler depuis un clic), abonnement avec
 *   VITE_VAPID_PUBLIC_KEY, upsert dans `push_subscriptions`, puis
 *   `profiles.reminders_enabled / reminder_hour`.
 * - `disableReminders` : suppression de la ligne, désabonnement du navigateur,
 *   `reminders_enabled = false`.
 * L'envoi est fait côté serveur par l'edge function `send-reminders`.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

/* ─── Détection du support ───────────────────────────────────────────────── */

export type PushSupport =
  | { status: 'supported' }
  /** iOS ≥ 16.4 dans Safari : il faut installer l'app sur l'écran d'accueil. */
  | { status: 'ios-needs-install' }
  /** iOS < 16.4 : Web Push indisponible. */
  | { status: 'ios-too-old' }
  | { status: 'unsupported' }

export interface PushEnv {
  userAgent: string
  maxTouchPoints: number
  /** navigator.standalone (iOS) ou display-mode: standalone */
  standalone: boolean
  hasServiceWorker: boolean
  hasPushManager: boolean
  hasNotification: boolean
}

export function readPushEnv(): PushEnv {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { userAgent: '', maxTouchPoints: 0, standalone: false, hasServiceWorker: false, hasPushManager: false, hasNotification: false }
  }
  const nav = navigator as Navigator & { standalone?: boolean }
  let displayStandalone = false
  try {
    displayStandalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false
  } catch {
    /* ignore */
  }
  return {
    userAgent: nav.userAgent,
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    standalone: nav.standalone === true || displayStandalone,
    hasServiceWorker: 'serviceWorker' in nav,
    hasPushManager: 'PushManager' in window,
    hasNotification: 'Notification' in window,
  }
}

/** iPhone / iPad / iPod, y compris iPadOS qui se présente comme un Mac. */
export function isIOS(env: Pick<PushEnv, 'userAgent' | 'maxTouchPoints'>): boolean {
  if (/iPad|iPhone|iPod/.test(env.userAgent)) return true
  return /Macintosh/.test(env.userAgent) && env.maxTouchPoints > 1
}

/** Version iOS lue dans l'UA (`OS 16_4` ou `Version/16.4`), sinon null. */
export function iosVersion(userAgent: string): [number, number] | null {
  const m = /OS (\d+)[_.](\d+)/.exec(userAgent) ?? /Version\/(\d+)\.(\d+)/.exec(userAgent)
  return m ? [Number(m[1]), Number(m[2])] : null
}

export function detectPushSupport(env: PushEnv = readPushEnv()): PushSupport {
  const apis = env.hasServiceWorker && env.hasPushManager && env.hasNotification
  if (isIOS(env)) {
    const v = iosVersion(env.userAgent)
    if (v && (v[0] < 16 || (v[0] === 16 && v[1] < 4))) return { status: 'ios-too-old' }
    // Safari iOS n'expose PushManager qu'en mode installé
    if (!env.standalone) return { status: 'ios-needs-install' }
    return apis ? { status: 'supported' } : { status: 'unsupported' }
  }
  return apis ? { status: 'supported' } : { status: 'unsupported' }
}

/* ─── Clé VAPID ──────────────────────────────────────────────────────────── */

export function vapidPublicKey(): string | null {
  const k = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined
  return k && k.trim() ? k.trim() : null
}

export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false
  const x = new Uint8Array(a)
  return x.length === b.length && x.every((v, i) => v === b[i])
}

/* ─── Lignes Supabase ────────────────────────────────────────────────────── */

export interface PushSubscriptionRow {
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
}

export function subscriptionRow(userId: string, sub: Pick<PushSubscription, 'toJSON'>): PushSubscriptionRow {
  const j = sub.toJSON()
  if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) throw new Error('Abonnement push incomplet')
  return { user_id: userId, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }
}

export function clampHour(h: number): number {
  return Number.isFinite(h) ? Math.min(23, Math.max(0, Math.round(h))) : 19
}

export interface ReminderPrefs {
  enabled: boolean
  hour: number
}

export const DEFAULT_REMINDER_HOUR = 19

export async function loadReminderPrefs(client: SupabaseClient, userId: string): Promise<ReminderPrefs> {
  const { data, error } = await client.from('profiles').select('reminders_enabled, reminder_hour').eq('id', userId).maybeSingle()
  if (error) throw new Error(error.message)
  const row = data as { reminders_enabled?: boolean | null; reminder_hour?: number | null } | null
  return {
    enabled: row?.reminders_enabled === true,
    hour: row?.reminder_hour == null ? DEFAULT_REMINDER_HOUR : clampHour(row.reminder_hour),
  }
}

/* ─── Abonnement ─────────────────────────────────────────────────────────── */

export type EnableResult = { ok: true } | { ok: false; reason: 'denied' | 'unsupported' | 'no-key' | 'error'; message?: string }

export interface PushDeps {
  client: SupabaseClient
  userId: string
  /** registration du SW (par défaut navigator.serviceWorker.ready) */
  registration?: Pick<ServiceWorkerRegistration, 'pushManager' | 'showNotification'>
  /** Notification.requestPermission (injectable pour les tests) */
  requestPermission?: () => Promise<NotificationPermission>
  vapidKey?: string | null
}

async function getRegistration(deps: PushDeps) {
  if (deps.registration) return deps.registration
  return navigator.serviceWorker.ready
}

/**
 * Active les rappels. À appeler directement dans un gestionnaire de clic :
 * Safari / Firefox refusent la demande de permission hors geste utilisateur.
 */
export async function enableReminders(deps: PushDeps, hour: number): Promise<EnableResult> {
  const key = deps.vapidKey === undefined ? vapidPublicKey() : deps.vapidKey
  if (!key) return { ok: false, reason: 'no-key' }
  const ask = deps.requestPermission ?? (() => Notification.requestPermission())
  let permission: NotificationPermission
  try {
    permission = await ask()
  } catch {
    return { ok: false, reason: 'unsupported' }
  }
  if (permission !== 'granted') return { ok: false, reason: 'denied' }

  try {
    const reg = await getRegistration(deps)
    const appKey = urlBase64ToUint8Array(key)
    let sub = await reg.pushManager.getSubscription()
    if (sub && !sameKey(sub.options?.applicationServerKey, appKey)) {
      // clé VAPID changée : l'ancien abonnement ne recevra plus rien
      await deleteRow(deps.client, sub.endpoint)
      await sub.unsubscribe().catch(() => false)
      sub = null
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey })

    const { error: e1 } = await deps.client.from('push_subscriptions').upsert(subscriptionRow(deps.userId, sub), { onConflict: 'endpoint' })
    if (e1) throw new Error(e1.message)
    const { error: e2 } = await deps.client
      .from('profiles')
      .update({ reminders_enabled: true, reminder_hour: clampHour(hour) })
      .eq('id', deps.userId)
    if (e2) throw new Error(e2.message)
    return { ok: true }
  } catch (e) {
    return { ok: false, reason: 'error', message: e instanceof Error ? e.message : String(e) }
  }
}

async function deleteRow(client: SupabaseClient, endpoint: string): Promise<void> {
  const { error } = await client.from('push_subscriptions').delete().eq('endpoint', endpoint)
  if (error) throw new Error(error.message)
}

/** Désactive les rappels : ligne supprimée, navigateur désabonné, profil mis à jour. */
export async function disableReminders(deps: PushDeps): Promise<void> {
  let sub: PushSubscription | null = null
  try {
    const reg = await getRegistration(deps)
    sub = await reg.pushManager.getSubscription()
  } catch {
    /* pas de SW / push : on met quand même le profil à jour */
  }
  if (sub) {
    await deleteRow(deps.client, sub.endpoint)
    await sub.unsubscribe().catch(() => false)
  }
  const { error } = await deps.client.from('profiles').update({ reminders_enabled: false }).eq('id', deps.userId)
  if (error) throw new Error(error.message)
}

/** Change l'heure d'envoi (Europe/Paris). */
export async function updateReminderHour(client: SupabaseClient, userId: string, hour: number): Promise<void> {
  const { error } = await client.from('profiles').update({ reminder_hour: clampHour(hour) }).eq('id', userId)
  if (error) throw new Error(error.message)
}

/** Notification locale de test (sans passer par le serveur). */
export async function showTestNotification(registration?: Pick<ServiceWorkerRegistration, 'showNotification'>): Promise<void> {
  const reg = registration ?? (await navigator.serviceWorker.ready)
  await reg.showNotification('Révision CIMA', {
    body: 'Les rappels fonctionnent. Tu recevras un message à l’heure choisie si tu n’as pas encore révisé.',
    icon: `${import.meta.env.BASE_URL}pwa-192.png`,
    tag: 'cima-reminder-test',
    data: { url: `${import.meta.env.BASE_URL}#/deck` },
  })
}

/** Procédure d'installation iOS, affichée quand `ios-needs-install`. */
export const IOS_INSTALL_STEPS = [
  'Ouvre l’app dans Safari.',
  'Touche le bouton Partager (carré avec une flèche vers le haut).',
  'Choisis « Sur l’écran d’accueil », puis « Ajouter ».',
  'Lance l’app depuis la nouvelle icône et reviens ici pour activer les rappels.',
] as const
