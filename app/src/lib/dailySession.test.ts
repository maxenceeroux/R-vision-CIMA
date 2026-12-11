import { describe, expect, it } from 'vitest'
import type { Card } from '../content/types'
import type { CardState } from './srs'
import type { Attempt } from './stats'
import { collectChapters, type LessonResult, type ProgressMap } from './lessons'
import { buildDailyPlan, CARD_MIN, deckLink, MAX_NEW_CARDS, normalizeGoal, type DailyInput } from './dailySession'

const now = new Date('2026-12-10T12:00:00')
const card = (id: string, chapter: number, subject = 'P2'): Card => ({
  id,
  subject,
  chapter,
  section: 'A',
  topic: 't',
  type: 'mcq',
  difficulty: 2,
  question: 'q',
  options: ['a', 'b'],
  answer: [0],
  explanation_en: '',
  explanation_fr: '',
})
const state = (id: string, due: string, flagged = false): CardState => ({
  card_id: id,
  subject: 'P2',
  state: {},
  due,
  flagged,
  mastered: false,
  updated_at: due,
})
const lesson = (id: string, minutes = 5) => ({ id, title: id, minutes, steps: [{ type: 'recap', bullets_en: ['x'] }] })
const chapters = collectChapters({
  'content/p2/lessons/ch01.json': { subject: 'P2', chapter: 1, lessons: [lesson('a1'), lesson('a2')] },
  'content/p2/lessons/ch02.json': { subject: 'P2', chapter: 2, lessons: [lesson('b1')] },
})
const done = (at: string): LessonResult => ({ done: true, stars: 3, best: 3, total: 3, xp: 50, completed_at: at })
const swipe = (at: string, ms = 1000, mode: Attempt['mode'] = 'swipe'): Attempt => ({ card_id: 'x', subject: 'P2', chapter: 1, section: 'A', correct: true, mode, ms, created_at: at })

const cards = [
  ...Array.from({ length: 10 }, (_, i) => card(`c1-${i}`, 1)),
  ...Array.from({ length: 10 }, (_, i) => card(`c2-${i}`, 2)),
  card('e2', 1, 'E2'),
]
const base = (p: Partial<DailyInput> = {}): DailyInput => ({
  subject: 'P2',
  goalMin: 15,
  cards,
  states: {},
  attempts: [],
  progress: {},
  chapters,
  now,
  ...p,
})

describe('session du jour', () => {
  it('objectif par défaut à 15 min', () => {
    expect(normalizeGoal(undefined)).toBe(15)
    expect(normalizeGoal(0)).toBe(15)
    expect(normalizeGoal(20)).toBe(20)
  })

  it('débutant : une leçon, aucune carte nouvelle avant d’avoir appris', () => {
    const plan = buildDailyPlan(base())
    expect(plan.lesson?.lesson.id).toBe('a1')
    expect(plan.due).toHaveLength(0)
    expect(plan.fresh).toHaveLength(0)
    expect(plan.estimatedMin).toBe(5)
    expect(plan.finished).toBe(false)
  })

  it('propose les nouvelles cartes du chapitre appris seulement', () => {
    const progress: ProgressMap = { a1: done('2026-12-09T10:00:00') }
    const plan = buildDailyPlan(base({ progress }))
    expect(plan.lesson?.lesson.id).toBe('a2')
    expect(plan.fresh.length).toBe(MAX_NEW_CARDS)
    expect(plan.fresh.every((c) => c.chapter === 1 && c.subject === 'P2')).toBe(true)
  })

  it('cartes dues en premier, triées par retard, et jamais plus que l’objectif', () => {
    const states: Record<string, CardState> = {}
    for (let i = 0; i < 10; i++) states[`c1-${i}`] = state(`c1-${i}`, `2026-12-0${(i % 9) + 1}T00:00:00`)
    for (let i = 0; i < 10; i++) states[`c2-${i}`] = state(`c2-${i}`, '2026-12-01T00:00:00')
    const progress: ProgressMap = { a1: done('2026-12-09T10:00:00') }
    const plan = buildDailyPlan(base({ states, progress, goalMin: 10 }))
    expect(plan.lesson?.lesson.id).toBe('a2')
    expect(plan.due).toHaveLength(10) // (10 − 5) / 0,5
    expect(plan.estimatedMin).toBeLessThanOrEqual(10)
    const t = plan.due.map((c) => new Date(states[c.id].due).getTime())
    expect([...t].sort((a, b) => a - b)).toEqual(t)
  })

  it('inclut les cartes « à revoir » même non échues', () => {
    const states = { 'c1-0': state('c1-0', '2027-01-01T00:00:00', true) }
    const plan = buildDailyPlan(base({ states }))
    expect(plan.due.map((c) => c.id)).toEqual(['c1-0'])
  })

  it('une seule leçon nouvelle par jour et le temps déjà fait est déduit', () => {
    const progress: ProgressMap = { a1: done('2026-12-10T09:00:00') }
    // temps actif : 4 cartes × 30 s + 2 questions de leçon × 1 min + 1 pause plafonnée à 3 min + hier ignoré
    const attempts = [
      ...Array.from({ length: 4 }, () => swipe('2026-12-10T09:30:00', 30_000)),
      ...Array.from({ length: 2 }, () => swipe('2026-12-10T09:10:00', 60_000, 'lesson')),
      swipe('2026-12-10T10:00:00', 20 * 60_000, 'exam'),
      swipe('2026-12-09T10:00:00', 60_000),
    ]
    const plan = buildDailyPlan(base({ progress, attempts }))
    expect(plan.lesson).toBeNull()
    expect(plan.doneMin).toBe(4 * CARD_MIN + 2 + 3)
    expect(plan.fresh).toHaveLength(MAX_NEW_CARDS)
    expect(plan.doneMin + plan.estimatedMin).toBeLessThanOrEqual(15)
  })

  it('« fini pour aujourd’hui » quand l’objectif est atteint', () => {
    const attempts = Array.from({ length: 30 }, () => swipe('2026-12-10T08:00:00', 60_000))
    const plan = buildDailyPlan(base({ attempts }))
    expect(plan.finished).toBe(true)
    expect(plan.lesson).toBeNull()
    expect(deckLink(plan)).toBeNull()
  })

  it('lien Deck avec les cartes dues puis nouvelles', () => {
    const states = { 'c1-0': state('c1-0', '2026-12-01T00:00:00') }
    const progress: ProgressMap = { a1: done('2026-12-09T10:00:00') }
    const plan = buildDailyPlan(base({ states, progress, goalMin: 5 }))
    expect(plan.lesson?.lesson.id).toBe('a2')
    expect(plan.due).toHaveLength(0) // la leçon remplit déjà l'objectif de 5 min
    const plan2 = buildDailyPlan(base({ states, progress, goalMin: 7 }))
    expect(deckLink(plan2)).toBe('/deck?ids=c1-0,c1-1,c1-2,c1-3')
  })
})
