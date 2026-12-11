import { useMemo } from 'react'
import { CARDS } from '../../content/load'
import { useData, useSettings } from '../../state/store'
import { useLessonProgress } from '../../lib/lessonProgress'
import { LESSON_CHAPTERS, resolveLearnSubject, subjectsWithLessons } from '../../lib/lessons'
import { buildDailyPlan, type DailyPlan } from '../../lib/dailySession'
import { useProfileLite } from './useProfileLite'

/** Matière du parcours courant : dernière étudiée dans Apprendre, sinon sélecteur global, sinon P2. */
export function useCurrentSubject(): string {
  const { learnSubject, subject } = useSettings()
  return resolveLearnSubject(learnSubject, subject, subjectsWithLessons())
}

export function useDailyPlan(): DailyPlan & { subject: string } {
  const data = useData()
  const progress = useLessonProgress()
  const { goalMin } = useProfileLite()
  const subject = useCurrentSubject()
  return useMemo(
    () => ({
      subject,
      ...buildDailyPlan({
        subject,
        goalMin,
        cards: CARDS,
        states: data.states,
        attempts: data.attempts,
        progress: progress.lessons,
        chapters: LESSON_CHAPTERS,
      }),
    }),
    [subject, goalMin, data, progress],
  )
}
