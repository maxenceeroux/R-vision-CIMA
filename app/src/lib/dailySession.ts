/**
 * Session du jour : ~1 leçon nouvelle + cartes dues (FSRS) + quelques nouvelles cartes
 * des chapitres déjà appris, sans dépasser l'objectif quotidien (minutes).
 * Les cartes d'un chapitre ne sont proposées en nouvelles qu'une fois sa première leçon faite.
 */
import type { Card } from '../content/types'
import type { CardState } from './srs'
import type { Attempt } from './stats'
import { learnedChapters, nextLesson, type LessonChapter, type LessonRef, type ProgressMap } from './lessons'

export const DEFAULT_GOAL_MIN = 15
/** Durée moyenne d'une carte (minutes). */
export const CARD_MIN = 0.5
/** Nouvelles cartes maximum par session. */
export const MAX_NEW_CARDS = 5

export interface DailyInput {
  subject: string
  goalMin: number | null | undefined
  cards: Card[]
  states: Record<string, CardState>
  attempts: Attempt[]
  progress: ProgressMap
  chapters: LessonChapter[]
  now?: Date
}

export interface DailyPlan {
  goalMin: number
  /** Minutes déjà faites aujourd'hui (leçons + cartes). */
  doneMin: number
  lesson: LessonRef | null
  due: Card[]
  fresh: Card[]
  /** Durée estimée de ce qui reste proposé. */
  estimatedMin: number
  /** Objectif atteint ou plus rien à proposer. */
  finished: boolean
}

export function normalizeGoal(g: number | null | undefined): number {
  return typeof g === 'number' && Number.isFinite(g) && g > 0 ? Math.round(g) : DEFAULT_GOAL_MIN
}

const sameDay = (iso: string, now: Date) => new Date(iso).toDateString() === now.toDateString()

export function buildDailyPlan(input: DailyInput): DailyPlan {
  const now = input.now ?? new Date()
  const goalMin = normalizeGoal(input.goalMin)
  const subject = input.subject.toUpperCase()

  const lessonsToday = Object.entries(input.progress).filter(([, r]) => r.done && r.completed_at && sameDay(r.completed_at, now))
  const minutesOf = (id: string) => {
    for (const ch of input.chapters) for (const l of ch.lessons) if (l.id === id) return l.minutes
    return 5
  }
  const lessonMin = lessonsToday.reduce((s, [id]) => s + minutesOf(id), 0)
  const cardsToday = input.attempts.filter((a) => a.mode === 'swipe' && sameDay(a.created_at, now)).length
  const doneMin = lessonMin + cardsToday * CARD_MIN
  let budget = goalMin - doneMin

  // 1. Une leçon nouvelle par jour, si elle tient dans le temps restant
  let lesson: LessonRef | null = null
  if (!lessonsToday.length) {
    const next = nextLesson(subject, input.progress, input.chapters)
    if (next && next.lesson.minutes <= budget) {
      lesson = next
      budget -= next.lesson.minutes
    }
  }

  const t = now.getTime()
  const pool = input.cards.filter((c) => c.subject === subject)

  // 2. Cartes dues (les plus en retard d'abord ; « à revoir » incluses)
  const dueAll = pool
    .filter((c) => {
      const st = input.states[c.id]
      return !!st && (new Date(st.due).getTime() <= t || st.flagged)
    })
    .sort((a, b) => new Date(input.states[a.id].due).getTime() - new Date(input.states[b.id].due).getTime())
  const maxCards = Math.max(0, Math.floor(budget / CARD_MIN + 1e-9))
  const due = dueAll.slice(0, maxCards)
  budget -= due.length * CARD_MIN

  // 3. Quelques nouvelles cartes, seulement des chapitres dont la première leçon est faite
  const learned = learnedChapters(subject, input.progress, input.chapters)
  const newMax = Math.min(MAX_NEW_CARDS, Math.max(0, Math.floor(budget / CARD_MIN + 1e-9)))
  const fresh = pool
    .filter((c) => !input.states[c.id] && learned.has(c.chapter))
    .sort((a, b) => a.chapter - b.chapter || a.difficulty - b.difficulty || a.id.localeCompare(b.id))
    .slice(0, newMax)

  const estimatedMin = (lesson?.lesson.minutes ?? 0) + (due.length + fresh.length) * CARD_MIN
  return {
    goalMin,
    doneMin,
    lesson,
    due,
    fresh,
    estimatedMin,
    finished: doneMin >= goalMin || estimatedMin === 0,
  }
}

/** Lien Deck pour les cartes de la session (dues puis nouvelles). */
export function deckLink(plan: DailyPlan): string | null {
  const ids = [...plan.due, ...plan.fresh].map((c) => c.id)
  return ids.length ? `/deck?ids=${ids.map(encodeURIComponent).join(',')}` : null
}
