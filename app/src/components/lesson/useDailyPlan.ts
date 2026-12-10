import { useMemo } from 'react'
import { CARDS } from '../../content/load'
import { useData } from '../../state/store'
import { useLessonProgress } from '../../lib/lessonProgress'
import { LESSON_CHAPTERS, subjectsWithLessons } from '../../lib/lessons'
import { buildDailyPlan, type DailyPlan } from '../../lib/dailySession'
import { useProfileLite } from './useProfileLite'

/** Matière du parcours courant : dernière ouverte, sinon la première disponible. */
export function useCurrentSubject(): string {
  const { lastSubject } = useLessonProgress()
  const subjects = subjectsWithLessons()
  return lastSubject && subjects.includes(lastSubject) ? lastSubject : (subjects[0] ?? 'P2')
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
