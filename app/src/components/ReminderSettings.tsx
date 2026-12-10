import { useEffect, useId, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../state/auth'
import {
  DEFAULT_REMINDER_HOUR,
  IOS_INSTALL_STEPS,
  detectPushSupport,
  disableReminders,
  enableReminders,
  loadReminderPrefs,
  showTestNotification,
  updateReminderHour,
  vapidPublicKey,
} from '../lib/push'
import { Button, Chip, Panel } from './ui'

const HOURS = Array.from({ length: 24 }, (_, h) => h)
const fmtHour = (h: number) => `${String(h).padStart(2, '0')} h`

/**
 * Réglage des rappels push. Autonome : masqué en mode invité, sans Supabase
 * ou sans VITE_VAPID_PUBLIC_KEY.
 */
export function ReminderSettings() {
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  const hourId = useId()
  const [support] = useState(() => detectPushSupport())
  const [enabled, setEnabled] = useState(false)
  const [hour, setHour] = useState(DEFAULT_REMINDER_HOUR)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null)
  const [permission, setPermission] = useState<NotificationPermission | null>(() =>
    typeof Notification === 'undefined' ? null : Notification.permission,
  )
  const key = vapidPublicKey()

  useEffect(() => {
    if (!supabase || !userId || !key) return
    let alive = true
    loadReminderPrefs(supabase, userId)
      .then((p) => {
        if (!alive) return
        // le profil dit « activé » mais ce navigateur a refusé : on l'affiche désactivé
        setEnabled(p.enabled && (typeof Notification === 'undefined' || Notification.permission === 'granted'))
        setHour(p.hour)
      })
      .catch(() => {
        /* hors ligne : valeurs par défaut */
      })
      .finally(() => alive && setLoaded(true))
    return () => {
      alive = false
    }
  }, [userId, key])

  if (!supabase || !userId || !key) return null
  const client = supabase

  const onEnable = async () => {
    setBusy(true)
    setMessage(null)
    // appelé directement dans le clic : la demande de permission est autorisée
    const r = await enableReminders({ client, userId }, hour)
    setPermission(typeof Notification === 'undefined' ? null : Notification.permission)
    setBusy(false)
    if (r.ok) {
      setEnabled(true)
      setMessage({ tone: 'ok', text: `Rappels activés vers ${fmtHour(hour)}.` })
    } else if (r.reason === 'denied') {
      setMessage({ tone: 'bad', text: 'Notifications refusées. Autorise-les dans les réglages du navigateur pour ce site, puis réessaie.' })
    } else {
      setMessage({ tone: 'bad', text: `Activation impossible${r.message ? ` : ${r.message}` : ''}.` })
    }
  }

  const onDisable = async () => {
    setBusy(true)
    setMessage(null)
    try {
      await disableReminders({ client, userId })
      setEnabled(false)
      setMessage({ tone: 'ok', text: 'Rappels désactivés.' })
    } catch (e) {
      setMessage({ tone: 'bad', text: `Désactivation impossible : ${e instanceof Error ? e.message : String(e)}` })
    } finally {
      setBusy(false)
    }
  }

  const onHour = async (h: number) => {
    setHour(h)
    setMessage(null)
    if (!enabled) return
    try {
      await updateReminderHour(client, userId, h)
      setMessage({ tone: 'ok', text: `Heure enregistrée : ${fmtHour(h)}.` })
    } catch {
      setMessage({ tone: 'bad', text: 'Heure non enregistrée (hors ligne ?).' })
    }
  }

  const onTest = async () => {
    setMessage(null)
    try {
      await showTestNotification()
    } catch {
      setMessage({ tone: 'bad', text: 'Notification de test impossible.' })
    }
  }

  return (
    <Panel>
      <h2 className="font-semibold">Rappels quotidiens</h2>
      <p className="mt-1 text-sm text-muted">
        Une notification à l’heure choisie (heure de Paris), uniquement les jours où tu n’as pas encore révisé. Elle
        ouvre directement la session du jour.
      </p>

      {support.status === 'ios-needs-install' && (
        <div className="mt-3 rounded-2xl bg-warn-soft px-4 py-3 text-sm text-warn" role="note">
          <p className="font-semibold">Ajoute l’app à l’écran d’accueil pour activer les rappels.</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            {IOS_INSTALL_STEPS.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>
      )}

      {support.status === 'ios-too-old' && (
        <p className="mt-3 rounded-2xl bg-warn-soft px-4 py-3 text-sm text-warn" role="note">
          Les rappels nécessitent iOS 16.4 ou plus récent. Mets ton iPhone à jour pour les activer.
        </p>
      )}

      {support.status === 'unsupported' && (
        <p className="mt-3 text-sm text-muted" role="note">
          Ce navigateur ne gère pas les notifications push. Essaie Chrome, Firefox ou Edge.
        </p>
      )}

      {support.status === 'supported' && (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label htmlFor={hourId} className="text-sm text-muted">
              Heure
            </label>
            <select
              id={hourId}
              value={hour}
              disabled={busy || !loaded}
              onChange={(e) => void onHour(Number(e.target.value))}
              className="min-h-12 rounded-2xl border border-line bg-surface px-4 text-fg"
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {fmtHour(h)}
                </option>
              ))}
            </select>
            <Chip active={enabled} onClick={() => void (enabled ? onDisable() : onEnable())}>
              {busy ? '…' : enabled ? 'Rappels activés' : 'Rappels désactivés'}
            </Chip>
          </div>

          {enabled && permission === 'granted' && (
            <div className="mt-3">
              <Button variant="secondary" onClick={() => void onTest()} disabled={busy}>
                Tester une notification
              </Button>
            </div>
          )}

          {permission === 'denied' && !enabled && (
            <p className="mt-3 text-xs text-muted">
              Les notifications sont bloquées pour ce site. Débloque-les dans les réglages du navigateur (icône à
              gauche de l’adresse), puis active les rappels.
            </p>
          )}
        </>
      )}

      {message && (
        <p className={`mt-3 text-sm ${message.tone === 'ok' ? 'text-ok' : 'text-bad'}`} role="status">
          {message.text}
        </p>
      )}
    </Panel>
  )
}

export default ReminderSettings
