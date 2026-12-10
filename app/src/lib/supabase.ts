import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        // PKCE : le lien magique revient avec ?code=… (compatible HashRouter)
        auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      })
    : null

export const supabaseEnabled = supabase !== null

export function redirectUrl(): string {
  return window.location.origin + import.meta.env.BASE_URL
}

/* ---------- Récupération de mot de passe ---------- */

/** Paramètre ajouté au lien de récupération (repère indépendant de l'événement). */
export const RECOVERY_PARAM = 'recovery'

/** Erreur de lien renvoyée par Supabase (lien expiré, déjà utilisé…), lue avant tout routage. */
export interface RecoveryState {
  active: boolean
  error: string | null
}

/**
 * Lu au chargement du module, AVANT que le HashRouter ne lise l'URL :
 * le lien de récupération revient sur `<base>?recovery=1&code=…` (PKCE).
 * supabase-js échange le code et retire `code` lui-même ; on retire le reste.
 */
function readRecovery(): RecoveryState {
  if (typeof window === 'undefined') return { active: false, error: null }
  const url = new URL(window.location.href)
  const q = url.searchParams
  const active = q.has(RECOVERY_PARAM)
  const rawError = q.get('error_description') || q.get('error')
  if (active) {
    for (const k of [RECOVERY_PARAM, 'error', 'error_code', 'error_description']) q.delete(k)
    // `code` reste : supabase-js le consomme (detectSessionInUrl) puis le retire.
    window.history.replaceState(window.history.state, '', url.toString())
  }
  return { active, error: active ? rawError : null }
}

export const initialRecovery: RecoveryState = readRecovery()

type Listener = () => void
const recoveryListeners = new Set<Listener>()
let recoveryEvent = false

// Abonnement synchrone juste après createClient : l'événement PASSWORD_RECOVERY est
// émis pendant l'initialisation, avant que React ne monte AuthProvider.
supabase?.auth.onAuthStateChange((event) => {
  if (event !== 'PASSWORD_RECOVERY') return
  recoveryEvent = true
  recoveryListeners.forEach((l) => l())
})

/** Vrai si supabase-js a signalé un retour de lien de récupération. */
export function recoveryEventSeen(): boolean {
  return recoveryEvent
}

export function onRecoveryEvent(l: Listener): () => void {
  recoveryListeners.add(l)
  return () => recoveryListeners.delete(l)
}

/** URL de retour du lien « mot de passe oublié » (doit être dans additional_redirect_urls). */
export function recoveryRedirectUrl(): string {
  return `${redirectUrl()}?${RECOVERY_PARAM}=1`
}
