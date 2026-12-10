import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { initialRecovery, onRecoveryEvent, recoveryEventSeen, recoveryRedirectUrl, supabase, supabaseEnabled } from '../lib/supabase'
import {
  authErrorMessage,
  DEFAULT_DAILY_GOAL,
  fetchProfile,
  isDailyGoal,
  normalizeClassCode,
  normalizeUsername,
  type DailyGoal,
  type Profile,
} from '../lib/profile'
import { GUEST, startBackgroundSync, switchUser, syncExamDate } from './store'

const GUEST_KEY = 'cima:v1:guest-mode'

// Écran rendu à la place de l'app (donc avant le HashRouter) au retour d'un lien de récupération.
const ResetPassword = lazy(() => import('../pages/ResetPassword'))

export interface SignUpInput {
  firstName: string
  username: string
  email: string
  password: string
  classCode: string
  dailyGoal: DailyGoal
}

interface AuthValue {
  ready: boolean
  session: Session | null
  guest: boolean
  /** Pseudo (ou prénom) affiché ; « Invité » hors connexion. */
  displayName: string
  firstName: string
  username: string
  avatarUrl: string | null
  dailyGoal: DailyGoal
  classCode: string
  /** Ligne `profiles` (null en invité ou avant chargement). */
  profile: Profile | null
  enabled: boolean
  /** Renvoie un message d'erreur en français, ou null si succès. */
  signIn: (email: string, password: string) => Promise<string | null>
  /** Renvoie un message d'erreur en français, ou null si succès. */
  signUp: (input: SignUpInput) => Promise<string | null>
  /** Recharge le profil (ou applique une version déjà connue). */
  refreshProfile: (next?: Profile) => Promise<void>
  continueAsGuest: () => void
  signOut: () => Promise<void>
  /* ---- Récupération de mot de passe ---- */
  /** Vrai au retour d'un lien « mot de passe oublié » : l'app affiche ResetPassword avant tout routage. */
  recovery: boolean
  /** Erreur transmise par le lien (expiré, déjà utilisé…), en clair. */
  recoveryLinkError: string | null
  /** Envoie le lien. Renvoie une erreur réseau / limite, sinon null (réponse neutre, pas d'énumération). */
  requestPasswordReset: (email: string) => Promise<string | null>
  /** Change le mot de passe de l'utilisateur connecté. Renvoie un message d'erreur ou null. */
  updatePassword: (password: string) => Promise<string | null>
  /** Quitte l'écran de récupération (après succès ou abandon). */
  finishRecovery: () => void
}

const Ctx = createContext<AuthValue | null>(null)

function readGuest(): boolean {
  try {
    return localStorage.getItem(GUEST_KEY) === '1'
  } catch {
    return false
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!supabaseEnabled)
  const [session, setSession] = useState<Session | null>(null)
  const [guestChosen, setGuestChosen] = useState(readGuest)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [recovery, setRecovery] = useState(() => initialRecovery.active || recoveryEventSeen())

  useEffect(() => {
    if (recoveryEventSeen()) setRecovery(true)
    return onRecoveryEvent(() => setRecovery(true))
  }, [])

  useEffect(() => {
    if (!supabase) return
    startBackgroundSync()
    let alive = true
    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return
      setSession(data.session)
      setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => {
      alive = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const userId = session?.user.id
  useEffect(() => {
    switchUser(userId ?? GUEST)
    setProfile(null)
    if (!userId || !supabase) return
    let alive = true
    void syncExamDate(userId).catch(() => {
      /* hors ligne : réessayé à la prochaine connexion */
    })
    void fetchProfile(userId).then((p) => {
      if (alive) setProfile(p)
    })
    return () => {
      alive = false
    }
  }, [userId])

  const refreshProfile = useCallback(
    async (next?: Profile) => {
      if (next) {
        setProfile(next)
        return
      }
      if (!userId) return
      const p = await fetchProfile(userId)
      if (p) setProfile(p)
    },
    [userId],
  )

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) return 'Supabase non configuré'
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      return error ? authErrorMessage(error.message, 'signin') : null
    } catch (e) {
      return authErrorMessage(String(e), 'signin')
    }
  }, [])

  const signUp = useCallback(async (input: SignUpInput) => {
    if (!supabase) return 'Supabase non configuré'
    const username = normalizeUsername(input.username)
    try {
      const { data, error } = await supabase.auth.signUp({
        email: input.email.trim(),
        password: input.password,
        options: {
          // lus par le trigger de création de `profiles` (contrat DATA_V2)
          data: {
            first_name: input.firstName.trim(),
            username,
            display_name: username,
            class_code: normalizeClassCode(input.classCode),
            daily_goal_min: input.dailyGoal,
          },
        },
      })
      if (error) return authErrorMessage(error.message, 'signup')
      if (!data.session) return 'Compte créé, mais la connexion automatique a échoué. Connecte-toi avec ton email et ton mot de passe.'
      return null
    } catch (e) {
      return authErrorMessage(String(e), 'signup')
    }
  }, [])

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!supabase) return 'Supabase non configuré'
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: recoveryRedirectUrl() })
      if (!error) return null
      const m = error.message.toLowerCase()
      // seules les erreurs qui ne révèlent rien sur l'existence du compte sont montrées
      if (m.includes('rate limit') || m.includes('too many') || m.includes('fetch') || m.includes('network') || m.includes('invalid email') || m.includes('unable to validate email'))
        return authErrorMessage(error.message, 'signin')
      return null
    } catch (e) {
      return authErrorMessage(String(e), 'signin')
    }
  }, [])

  const updatePassword = useCallback(async (password: string) => {
    if (!supabase) return 'Supabase non configuré'
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (!error) return null
      const m = error.message.toLowerCase()
      if (m.includes('should be different') || m.includes('same password')) return 'Le nouveau mot de passe doit être différent de l’ancien.'
      if (m.includes('session') || m.includes('jwt') || m.includes('not authenticated')) return 'Session expirée : redemande un lien de réinitialisation.'
      if (m.includes('reauthentication')) return 'Reconnecte-toi avant de changer ton mot de passe.'
      return authErrorMessage(error.message, 'signin')
    } catch (e) {
      return authErrorMessage(String(e), 'signin')
    }
  }, [])

  const finishRecovery = useCallback(() => {
    // lien invalide : supabase-js laisse `?code=` en place ; on le retire pour ne pas le rejouer
    try {
      const url = new URL(window.location.href)
      if (url.searchParams.has('code')) {
        url.searchParams.delete('code')
        window.history.replaceState(window.history.state, '', url.toString())
      }
    } catch {
      /* ignore */
    }
    setRecovery(false)
  }, [])

  const continueAsGuest = useCallback(() => {
    try {
      localStorage.setItem(GUEST_KEY, '1')
    } catch {
      /* ignore */
    }
    setGuestChosen(true)
  }, [])

  const signOut = useCallback(async () => {
    try {
      localStorage.removeItem(GUEST_KEY)
    } catch {
      /* ignore */
    }
    setGuestChosen(false)
    if (supabase) await supabase.auth.signOut()
  }, [])

  const value = useMemo<AuthValue>(() => {
    const meta = session?.user.user_metadata ?? {}
    const username = profile?.username || (meta.username as string) || ''
    const firstName = profile?.first_name || (meta.first_name as string) || ''
    const goal = profile?.daily_goal_min ?? meta.daily_goal_min
    return {
      ready,
      session,
      guest: !session && (guestChosen || !supabaseEnabled),
      displayName: session
        ? username || profile?.display_name || (meta.display_name as string) || firstName || session.user.email?.split('@')[0] || 'Moi'
        : 'Invité',
      firstName,
      username,
      avatarUrl: profile?.avatar_url ?? null,
      dailyGoal: isDailyGoal(goal) ? goal : DEFAULT_DAILY_GOAL,
      classCode: profile?.class_code || (meta.class_code as string) || '',
      profile,
      enabled: supabaseEnabled,
      signIn,
      signUp,
      refreshProfile,
      continueAsGuest,
      signOut,
      recovery,
      recoveryLinkError: initialRecovery.error,
      requestPasswordReset,
      updatePassword,
      finishRecovery,
    }
  }, [ready, session, guestChosen, profile, signIn, signUp, refreshProfile, continueAsGuest, signOut, recovery, requestPasswordReset, updatePassword, finishRecovery])

  return (
    <Ctx.Provider value={value}>
      {recovery ? (
        <Suspense fallback={null}>
          <ResetPassword />
        </Suspense>
      ) : (
        children
      )}
    </Ctx.Provider>
  )
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth hors AuthProvider')
  return v
}
