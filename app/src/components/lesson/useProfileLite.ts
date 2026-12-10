import { useEffect } from 'react'
import { useAuth } from '../../state/auth'
import { readLocalGoal, writeLocalGoal } from '../../lib/lessonProgress'
import { DEFAULT_GOAL_MIN } from '../../lib/dailySession'

/**
 * Prénom, avatar et objectif quotidien du compte, lus dans le profil chargé par AuthProvider
 * (`useAuth().profile`) : une modification faite dans Profil (refreshProfile) se reflète partout
 * sans recharger. Repli hors ligne : dernier objectif connu (cache local), sinon 15 min.
 */
export function useProfileLite(): { firstName: string; goalMin: number; avatarUrl: string | null } {
  const { session, displayName, profile, firstName: authFirst, avatarUrl } = useAuth()
  const remoteGoal = profile?.daily_goal_min
  const validGoal = typeof remoteGoal === 'number' && remoteGoal > 0 ? remoteGoal : null

  useEffect(() => {
    if (validGoal) writeLocalGoal(validGoal)
  }, [validGoal])

  const meta = session?.user.user_metadata ?? {}
  const metaGoal = typeof meta.daily_goal_min === 'number' && meta.daily_goal_min > 0 ? (meta.daily_goal_min as number) : null
  const goalMin = validGoal ?? (session ? readLocalGoal() : null) ?? metaGoal ?? DEFAULT_GOAL_MIN
  const firstName = authFirst.trim() || displayName.split(/[\s@]/)[0] || 'toi'
  return { firstName, goalMin, avatarUrl }
}
