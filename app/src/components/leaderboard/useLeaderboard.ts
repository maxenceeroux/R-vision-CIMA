import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { rememberWinners, weekKey, winnersOf, type ClassChallenge, type LeaderboardRow } from '../../lib/leaderboard'

export type LoadState = 'loading' | 'ready' | 'error' | 'offline'

// Jamais d'e-mail : seules ces colonnes sont lues.
const COLUMNS = 'user_id,username,first_name,avatar_url,class_code,xp,streak_days,accuracy,answered,best_exam_pct,progress_delta'
const CACHE_KEY = 'cima:v1:lb-cache'

interface Cache {
  rows: LeaderboardRow[]
  challenge: ClassChallenge | null
  at: string
  week: string
}

function readCache(): Cache | null {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as Cache | null
    return c && c.week === weekKey() ? c : null
  } catch {
    return null
  }
}

function writeCache(c: Cache): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(c))
  } catch {
    /* stockage indisponible */
  }
}

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

/** Classement hebdo de la classe + défi collectif, avec cache local pour le hors-ligne. */
export function useLeaderboard(supabase: SupabaseClient | null, enabled: boolean, classCode: string) {
  const cached = useRef(readCache()).current
  const [rows, setRows] = useState<LeaderboardRow[]>(cached?.rows ?? [])
  const [challenge, setChallenge] = useState<ClassChallenge | null>(cached?.challenge ?? null)
  const [state, setState] = useState<LoadState>(cached ? 'ready' : 'loading')
  const [offline, setOffline] = useState(isOffline)
  const [refreshing, setRefreshing] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(cached ? new Date(cached.at) : null)
  const seq = useRef(0)
  const hasData = useRef(!!cached)

  const load = useCallback(async () => {
    if (!supabase || !enabled) return
    if (isOffline()) {
      setOffline(true)
      setState(hasData.current ? 'ready' : 'offline')
      return
    }
    setOffline(false)
    const id = ++seq.current
    setRefreshing(true)
    let challengeQ = supabase.from('class_challenge').select('class_code,week_start,correct_total,target')
    if (classCode) challengeQ = challengeQ.eq('class_code', classCode)
    const [board, chal] = await Promise.all([
      supabase.from('leaderboard_weekly').select(COLUMNS).limit(300),
      challengeQ.limit(1),
    ])
    if (id !== seq.current) return
    setRefreshing(false)
    if (board.error) {
      console.warn('[leaderboard]', board.error.message)
      setState(hasData.current ? 'ready' : isOffline() ? 'offline' : 'error')
      return
    }
    const nextRows = (board.data ?? []) as LeaderboardRow[]
    const nextChallenge = chal.error ? null : (((chal.data ?? [])[0] as ClassChallenge | undefined) ?? null)
    const now = new Date()
    setRows(nextRows)
    setChallenge(nextChallenge)
    setUpdatedAt(now)
    setState('ready')
    hasData.current = true
    writeCache({ rows: nextRows, challenge: nextChallenge, at: now.toISOString(), week: weekKey(now) })
    rememberWinners(weekKey(now), winnersOf(nextRows))
  }, [supabase, enabled, classCode])

  useEffect(() => {
    void load()
    if (typeof window === 'undefined') return
    const onOnline = () => void load()
    const onOffline = () => setOffline(true)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [load])

  return { rows, challenge, state, offline, refreshing, updatedAt, refresh: load }
}

/** Badges attribués par le serveur (table `badges`) ; null si indisponible. */
export function useServerBadges(supabase: SupabaseClient | null, userId: string | null | undefined) {
  const [badges, setBadges] = useState<{ badge: string; earned_at: string }[] | null>(null)
  useEffect(() => {
    if (!supabase || !userId || isOffline()) return
    let alive = true
    void supabase
      .from('badges')
      .select('badge,earned_at')
      .eq('user_id', userId)
      .then(({ data, error }) => {
        if (alive && !error) setBadges((data ?? []) as { badge: string; earned_at: string }[])
      })
    return () => {
      alive = false
    }
  }, [supabase, userId])
  return badges
}
