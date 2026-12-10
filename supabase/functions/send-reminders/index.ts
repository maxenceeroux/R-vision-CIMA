// send-reminders: hourly study reminders via Web Push (contract: docs/DATA_V2.md).
//
// Called every hour by pg_cron + pg_net (private.invoke_send_reminders), which
// sends the shared secret in the `x-cron-secret` header. Deployed with
// verify_jwt = false (see supabase/config.toml); the secret check below is the
// only way in.
//
// Secrets (supabase secrets set, never in the repo):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...), CRON_SECRET
// Injected by Supabase: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
//
// Payload expected by the app service worker: { title, body, url?, tag? }
// (url relative to the app, e.g. '#/deck'; tag replaces the previous notification).

import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'

type Target = {
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
  first_name: string | null
  daily_goal_min: number | null
  streak_days: number | null
  due_count: number | null
}

type Payload = { title: string; body: string; url?: string; tag?: string }

const CONCURRENCY = 20

function env(name: string): string {
  const v = Deno.env.get(name)
  if (!v) throw new Error(`missing env ${name}`)
  return v
}

// Constant-time comparison of the shared secret.
function safeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a)
  const eb = new TextEncoder().encode(b)
  let diff = ea.length ^ eb.length
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0)
  return diff === 0
}

function pick<T>(list: T[], seed: string): T {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0
  return list[Math.abs(h) % list.length]
}

// Short, motivating French messages.
export function buildMessage(t: Target, day: string): Payload {
  const name = t.first_name ? `${t.first_name}, ` : ''
  const streak = t.streak_days ?? 0
  const due = t.due_count ?? 0
  const goal = t.daily_goal_min ?? 15
  const seed = t.user_id + day

  if (streak >= 2) {
    return {
      title: `🔥 Série de ${streak} jours en jeu`,
      body: pick([
        `${name}${goal} min suffisent pour la garder. On y va ?`,
        `${name}ne lâche pas maintenant : une session et ta série continue.`,
        `${name}ta série compte sur toi aujourd'hui. Quelques cartes et c'est bon !`,
      ], seed),
      url: due > 0 ? '#/deck' : '#/',
      tag: 'daily-reminder',
    }
  }
  if (due > 0) {
    const cards = due === 1 ? '1 carte t\'attend' : `${due} cartes t'attendent`
    return {
      title: `📚 ${cards}`,
      body: pick([
        `${name}c'est le bon moment pour les revoir, ta mémoire te dira merci.`,
        `${name}${goal} min de révision et tu restes dans le rythme.`,
      ], seed),
      url: '#/deck',
      tag: 'daily-reminder',
    }
  }
  return {
    title: "⏰ C'est l'heure de réviser",
    body: pick([
      `${name}un sprint de ${goal} min pour te rapprocher de l'examen.`,
      `${name}chaque jour compte. Lance une petite session ?`,
    ], seed),
    url: '#/',
    tag: 'daily-reminder',
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 })

  const secret = Deno.env.get('CRON_SECRET')
  if (!secret || !safeEqual(req.headers.get('x-cron-secret') ?? '', secret)) {
    return new Response('Unauthorized', { status: 401 })
  }

  try {
    webpush.setVapidDetails(env('VAPID_SUBJECT'), env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'))
    const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const { data, error } = await sb.rpc('reminder_targets')
    if (error) throw error
    const targets = (data ?? []) as Target[]

    const day = new Date().toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })
    let sent = 0
    let failed = 0
    const expired: string[] = []

    for (let i = 0; i < targets.length; i += CONCURRENCY) {
      const batch = targets.slice(i, i + CONCURRENCY)
      const results = await Promise.allSettled(batch.map((t) =>
        webpush.sendNotification(
          { endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } },
          JSON.stringify(buildMessage(t, day)),
          { TTL: 3600, urgency: 'normal', topic: 'daily-reminder' },
        )
      ))
      results.forEach((r, k) => {
        if (r.status === 'fulfilled') return void sent++
        const status = (r.reason as { statusCode?: number })?.statusCode
        if (status === 404 || status === 410) expired.push(batch[k].endpoint)
        else {
          failed++
          console.error('[send-reminders] push failed', status ?? '', String((r.reason as Error)?.message ?? r.reason))
        }
      })
    }

    // Subscriptions gone on the push service side (404/410): delete them.
    if (expired.length) {
      const { error: delError } = await sb.from('push_subscriptions').delete().in('endpoint', expired)
      if (delError) console.error('[send-reminders] cleanup failed', delError.message)
    }

    const summary = { targets: targets.length, sent, removed: expired.length, failed }
    console.log('[send-reminders]', JSON.stringify(summary))
    return Response.json(summary)
  } catch (e) {
    console.error('[send-reminders] error', e instanceof Error ? e.message : e)
    return Response.json({ error: 'internal_error' }, { status: 500 })
  }
})
