import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { redirectUrl, supabase, supabaseEnabled } from '../lib/supabase'
import { GUEST, startBackgroundSync, switchUser, syncExamDate } from './store'

const GUEST_KEY = 'cima:v1:guest-mode'

interface AuthValue {
  ready: boolean
  session: Session | null
  guest: boolean
  displayName: string
  classCode: string
  enabled: boolean
  sendLink: (email: string, classCode: string, name: string) => Promise<string | null>
  verifyCode: (email: string, code: string) => Promise<string | null>
  continueAsGuest: () => void
  signOut: () => Promise<void>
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

  // Nettoie ?code=… laissé par le lien magique (PKCE)
  useEffect(() => {
    if (session && /[?&]code=/.test(window.location.search)) {
      window.history.replaceState(null, '', window.location.pathname + window.location.hash)
    }
  }, [session])

  const userId = session?.user.id
  useEffect(() => {
    switchUser(userId ?? GUEST)
    if (!userId || !supabase) return
    void syncExamDate(userId).catch(() => {
      /* hors ligne : réessayé à la prochaine connexion */
    })
    // complète le profil (code de classe) si besoin
    const meta = session?.user.user_metadata ?? {}
    if (meta.class_code) {
      void supabase
        .from('profiles')
        .select('class_code,display_name')
        .eq('id', userId)
        .maybeSingle()
        .then(({ data }) => {
          if (data && !data.class_code) {
            void supabase!
              .from('profiles')
              .update({ class_code: meta.class_code, display_name: data.display_name || meta.display_name })
              .eq('id', userId)
          }
        })
    }
  }, [userId]) // eslint-disable-line react-hooks/exhaustive-deps

  const sendLink = useCallback(async (email: string, classCode: string, name: string) => {
    if (!supabase) return 'Supabase non configuré'
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: redirectUrl(),
        data: { class_code: classCode.trim().toUpperCase(), display_name: name.trim() || email.split('@')[0] },
      },
    })
    return error ? error.message : null
  }, [])

  const verifyCode = useCallback(async (email: string, code: string) => {
    if (!supabase) return 'Supabase non configuré'
    const { error } = await supabase.auth.verifyOtp({ email, token: code.trim(), type: 'email' })
    return error ? error.message : null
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
    return {
      ready,
      session,
      guest: !session && (guestChosen || !supabaseEnabled),
      displayName: (meta.display_name as string) || session?.user.email?.split('@')[0] || 'Invité',
      classCode: (meta.class_code as string) || '',
      enabled: supabaseEnabled,
      sendLink,
      verifyCode,
      continueAsGuest,
      signOut,
    }
  }, [ready, session, guestChosen, sendLink, verifyCode, continueAsGuest, signOut])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth hors AuthProvider')
  return v
}
