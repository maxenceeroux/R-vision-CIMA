import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

export interface RankedEntry {
  user_id: string
  name: string
  xp: number
  streak: number
  rank: number
}

interface RawRow {
  user_id: string
  display_name: string | null
  xp: number | null
  streak_days: number | null
}

/** Nom affichable, jamais d'adresse e-mail (on coupe tout ce qui suit un « @ »). */
export function safeName(name: string | null | undefined): string {
  const n = (name ?? '').split('@')[0].trim()
  return n || 'Anonyme'
}

/** Tri XP desc puis série desc puis nom ; rang « olympique » (ex æquo partagent le rang). */
export function rankRows(rows: RawRow[]): RankedEntry[] {
  const list = rows
    .map((r) => ({ user_id: r.user_id, name: safeName(r.display_name), xp: r.xp ?? 0, streak: r.streak_days ?? 0, rank: 0 }))
    .sort((a, b) => b.xp - a.xp || b.streak - a.streak || a.name.localeCompare(b.name, 'fr'))
  list.forEach((e, i) => {
    const prev = list[i - 1]
    e.rank = prev && prev.xp === e.xp && prev.streak === e.streak ? prev.rank : i + 1
  })
  return list
}

export type LoadState = 'loading' | 'ready' | 'error'

export function useLeaderboard(supabase: SupabaseClient | null, enabled: boolean) {
  const [entries, setEntries] = useState<RankedEntry[]>([])
  const [state, setState] = useState<LoadState>('loading')
  const [refreshing, setRefreshing] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const seq = useRef(0)

  const load = useCallback(async () => {
    if (!supabase || !enabled) return
    const id = ++seq.current
    setRefreshing(true)
    const { data, error } = await supabase
      .from('leaderboard_weekly')
      .select('user_id,display_name,xp,streak_days')
      .order('xp', { ascending: false })
      .limit(200)
    if (id !== seq.current) return
    setRefreshing(false)
    if (error) {
      console.warn('[leaderboard]', error)
      setState((s) => (s === 'ready' ? 'ready' : 'error')) // garde l'ancien classement si on en a un
      return
    }
    setEntries(rankRows((data ?? []) as RawRow[]))
    setUpdatedAt(new Date())
    setState('ready')
  }, [supabase, enabled])

  useEffect(() => {
    void load()
    if (typeof window === 'undefined') return
    const onOnline = () => void load()
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [load])

  return { entries, state, refreshing, updatedAt, refresh: load }
}
