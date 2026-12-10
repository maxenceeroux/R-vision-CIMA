import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../state/auth'
import { readLocalGoal, writeLocalGoal } from '../../lib/lessonProgress'
import { DEFAULT_GOAL_MIN } from '../../lib/dailySession'

/**
 * Prénom et objectif quotidien depuis `profiles` (first_name, daily_goal_min, DATA_V2).
 * Repli : réglage local de l'objectif, sinon 15 min ; prénom = displayName.
 */
type Row = { first: string | null; avatarUrl: string | null; goal: number | null }
/** Une seule requête par utilisateur et par chargement de l'app. */
const cache = new Map<string, Promise<Row | null>>()

function fetchRow(userId: string): Promise<Row | null> {
  let p = cache.get(userId)
  if (!p) {
    p = Promise.resolve(
      supabase!.from('profiles').select('first_name,daily_goal_min,avatar_url').eq('id', userId).maybeSingle(),
    ).then(
      ({ data, error }) => {
        if (error || !data) {
          cache.delete(userId)
          return null
        }
        return {
          first: typeof data.first_name === 'string' && data.first_name.trim() ? data.first_name.trim() : null,
          avatarUrl: typeof data.avatar_url === 'string' && data.avatar_url ? data.avatar_url : null,
          goal: typeof data.daily_goal_min === 'number' && data.daily_goal_min > 0 ? data.daily_goal_min : null,
        }
      },
      () => {
        cache.delete(userId) // hors ligne : valeurs locales, nouvel essai plus tard
        return null
      },
    )
    cache.set(userId, p)
  }
  return p
}

export function useProfileLite(): { firstName: string; goalMin: number; avatarUrl: string | null } {
  const { session, displayName } = useAuth()
  const userId = session?.user.id
  const [goal, setGoal] = useState<number>(() => readLocalGoal() ?? DEFAULT_GOAL_MIN)
  const [first, setFirst] = useState<string | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase || !userId) return
    let alive = true
    void fetchRow(userId).then((row) => {
      if (!alive || !row) return
      if (row.first) setFirst(row.first)
      if (row.avatarUrl) setAvatarUrl(row.avatarUrl)
      if (row.goal) {
        setGoal(row.goal)
        writeLocalGoal(row.goal)
      }
    })
    return () => {
      alive = false
    }
  }, [userId])

  const meta = session?.user.user_metadata ?? {}
  const firstName = first || (typeof meta.first_name === 'string' && meta.first_name) || displayName.split(/[\s@]/)[0] || 'toi'
  return { firstName, goalMin: goal, avatarUrl }
}
