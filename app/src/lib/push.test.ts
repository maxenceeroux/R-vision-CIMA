import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  clampHour,
  detectPushSupport,
  disableReminders,
  enableReminders,
  iosVersion,
  isIOS,
  loadReminderPrefs,
  subscriptionRow,
  urlBase64ToUint8Array,
  type PushEnv,
} from './push'

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36'
const IPHONE_17 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
const IPHONE_16_3 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.3 Mobile/15E148 Safari/604.1'
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15'

const env = (p: Partial<PushEnv>): PushEnv => ({
  userAgent: ANDROID,
  maxTouchPoints: 0,
  standalone: false,
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  ...p,
})

describe('detectPushSupport', () => {
  it('Android / desktop : supporté sans installation', () => {
    expect(detectPushSupport(env({}))).toEqual({ status: 'supported' })
  })
  it('navigateur sans PushManager : non supporté', () => {
    expect(detectPushSupport(env({ hasPushManager: false }))).toEqual({ status: 'unsupported' })
  })
  it('iOS ≥ 16.4 dans Safari : installation requise', () => {
    expect(detectPushSupport(env({ userAgent: IPHONE_17, hasPushManager: false }))).toEqual({ status: 'ios-needs-install' })
  })
  it('iOS ≥ 16.4 installé : supporté', () => {
    expect(detectPushSupport(env({ userAgent: IPHONE_17, standalone: true }))).toEqual({ status: 'supported' })
  })
  it('iOS < 16.4 : trop ancien, même installé', () => {
    expect(detectPushSupport(env({ userAgent: IPHONE_16_3, standalone: true }))).toEqual({ status: 'ios-too-old' })
  })
  it('iPadOS (UA Mac + tactile) traité comme iOS', () => {
    expect(isIOS({ userAgent: IPAD_DESKTOP, maxTouchPoints: 5 })).toBe(true)
    expect(isIOS({ userAgent: IPAD_DESKTOP, maxTouchPoints: 0 })).toBe(false)
    expect(detectPushSupport(env({ userAgent: IPAD_DESKTOP, maxTouchPoints: 5 }))).toEqual({ status: 'ios-needs-install' })
  })
  it('lit la version iOS', () => {
    expect(iosVersion(IPHONE_17)).toEqual([17, 5])
    expect(iosVersion(ANDROID)).toBeNull()
  })
})

describe('utilitaires', () => {
  it('décode une clé base64url', () => {
    expect(Array.from(urlBase64ToUint8Array('AQID_-8'))).toEqual([1, 2, 3, 255, 239])
  })
  it('borne l’heure', () => {
    expect(clampHour(-3)).toBe(0)
    expect(clampHour(30)).toBe(23)
    expect(clampHour(Number.NaN)).toBe(19)
  })
  it('construit la ligne push_subscriptions', () => {
    const sub = { toJSON: () => ({ endpoint: 'https://push/x', keys: { p256dh: 'P', auth: 'A' } }) }
    expect(subscriptionRow('u1', sub)).toEqual({ user_id: 'u1', endpoint: 'https://push/x', p256dh: 'P', auth: 'A' })
    expect(() => subscriptionRow('u1', { toJSON: () => ({ endpoint: 'x' }) })).toThrow()
  })
})

/* ─── Faux Supabase + faux PushManager ───────────────────────────────────── */

interface Call {
  table: string
  op: string
  payload?: unknown
  opts?: unknown
  eq?: [string, unknown]
}

function fakeClient(profile: Record<string, unknown> | null = null) {
  const calls: Call[] = []
  const from = (table: string) => {
    const call: Call = { table, op: '' }
    const q = {
      select() {
        call.op = 'select'
        calls.push(call)
        return q
      },
      upsert(payload: unknown, opts: unknown) {
        Object.assign(call, { op: 'upsert', payload, opts })
        calls.push(call)
        return Promise.resolve({ error: null })
      },
      update(payload: unknown) {
        Object.assign(call, { op: 'update', payload })
        calls.push(call)
        return q
      },
      delete() {
        call.op = 'delete'
        calls.push(call)
        return q
      },
      eq(col: string, v: unknown) {
        call.eq = [col, v]
        return q
      },
      maybeSingle: () => Promise.resolve({ data: profile, error: null }),
      then: (res: (v: { error: null }) => void) => res({ error: null }),
    }
    return q
  }
  return { client: { from } as unknown as SupabaseClient, calls }
}

const KEY = 'AQID'

function fakeRegistration(existing: { key: number[] } | null = null) {
  const unsubscribe = vi.fn(async () => true)
  const mkSub = (endpoint: string, key: number[]) =>
    ({
      endpoint,
      options: { applicationServerKey: new Uint8Array(key).buffer },
      unsubscribe,
      toJSON: () => ({ endpoint, keys: { p256dh: 'P', auth: 'A' } }),
    }) as unknown as PushSubscription
  let current: PushSubscription | null = existing ? mkSub('https://push/old', existing.key) : null
  const subscribe = vi.fn(async () => {
    current = mkSub('https://push/new', [1, 2, 3])
    return current
  })
  const registration = {
    pushManager: { getSubscription: async () => current, subscribe },
    showNotification: vi.fn(async () => undefined),
  } as unknown as Pick<ServiceWorkerRegistration, 'pushManager' | 'showNotification'>
  return { registration, subscribe, unsubscribe }
}

describe('enableReminders', () => {
  it('sans clé VAPID : refuse sans demander la permission', async () => {
    const { client } = fakeClient()
    const ask = vi.fn(async () => 'granted' as NotificationPermission)
    const r = await enableReminders({ client, userId: 'u1', vapidKey: null, requestPermission: ask }, 19)
    expect(r).toEqual({ ok: false, reason: 'no-key' })
    expect(ask).not.toHaveBeenCalled()
  })

  it('permission refusée : rien n’est écrit', async () => {
    const { client, calls } = fakeClient()
    const { registration, subscribe } = fakeRegistration()
    const r = await enableReminders(
      { client, userId: 'u1', vapidKey: KEY, registration, requestPermission: async () => 'denied' },
      19,
    )
    expect(r).toEqual({ ok: false, reason: 'denied' })
    expect(subscribe).not.toHaveBeenCalled()
    expect(calls).toHaveLength(0)
  })

  it('abonne, upsert la ligne et met à jour le profil', async () => {
    const { client, calls } = fakeClient()
    const { registration, subscribe } = fakeRegistration()
    const r = await enableReminders(
      { client, userId: 'u1', vapidKey: KEY, registration, requestPermission: async () => 'granted' },
      7,
    )
    expect(r).toEqual({ ok: true })
    expect(subscribe).toHaveBeenCalledOnce()
    expect(calls[0]).toMatchObject({
      table: 'push_subscriptions',
      op: 'upsert',
      payload: { user_id: 'u1', endpoint: 'https://push/new', p256dh: 'P', auth: 'A' },
      opts: { onConflict: 'endpoint' },
    })
    expect(calls[1]).toMatchObject({ table: 'profiles', op: 'update', payload: { reminders_enabled: true, reminder_hour: 7 }, eq: ['id', 'u1'] })
  })

  it('réutilise un abonnement existant avec la même clé', async () => {
    const { client } = fakeClient()
    const { registration, subscribe, unsubscribe } = fakeRegistration({ key: [1, 2, 3] })
    await enableReminders({ client, userId: 'u1', vapidKey: KEY, registration, requestPermission: async () => 'granted' }, 19)
    expect(subscribe).not.toHaveBeenCalled()
    expect(unsubscribe).not.toHaveBeenCalled()
  })

  it('réabonne si la clé VAPID a changé', async () => {
    const { client, calls } = fakeClient()
    const { registration, subscribe, unsubscribe } = fakeRegistration({ key: [9, 9] })
    await enableReminders({ client, userId: 'u1', vapidKey: KEY, registration, requestPermission: async () => 'granted' }, 19)
    expect(unsubscribe).toHaveBeenCalledOnce()
    expect(subscribe).toHaveBeenCalledOnce()
    expect(calls[0]).toMatchObject({ table: 'push_subscriptions', op: 'delete', eq: ['endpoint', 'https://push/old'] })
  })
})

describe('disableReminders', () => {
  it('supprime la ligne, désabonne et coupe le profil', async () => {
    const { client, calls } = fakeClient()
    const { registration, unsubscribe } = fakeRegistration({ key: [1, 2, 3] })
    await disableReminders({ client, userId: 'u1', registration })
    expect(unsubscribe).toHaveBeenCalledOnce()
    expect(calls.map((c) => `${c.table}:${c.op}`)).toEqual(['push_subscriptions:delete', 'profiles:update'])
    expect(calls[1].payload).toEqual({ reminders_enabled: false })
  })
})

describe('loadReminderPrefs', () => {
  it('valeurs par défaut sans heure', async () => {
    const { client } = fakeClient({ reminders_enabled: null, reminder_hour: null })
    expect(await loadReminderPrefs(client, 'u1')).toEqual({ enabled: false, hour: 19 })
  })
  it('lit le profil', async () => {
    const { client } = fakeClient({ reminders_enabled: true, reminder_hour: 8 })
    expect(await loadReminderPrefs(client, 'u1')).toEqual({ enabled: true, hour: 8 })
  })
})
