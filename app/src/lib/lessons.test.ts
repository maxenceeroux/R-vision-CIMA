import { describe, expect, it } from 'vitest'
import fixture from '../dev-fixtures/lesson.json'
import {
  resolveLearnSubject,
  buildPath,
  checkBlank,
  collectChapters,
  findLesson,
  isUnlocked,
  learnedChapters,
  lessonAfter,
  lessonPath,
  lessonXp,
  mergeResult,
  nextLesson,
  parseChapter,
  parseQuestion,
  questionCard,
  screenCount,
  starsFor,
  stepTypes,
  type LessonChapter,
  type LessonResult,
  type ProgressMap,
} from './lessons'
import { checkAnswer } from './scoring'

const chapters = collectChapters({ 'content/p2/lessons/ch01.json': fixture })
const lesson = (id: string, n = 1) => ({
  id,
  title: id,
  minutes: 5,
  steps: Array.from({ length: n }, () => ({ type: 'recap', bullets_en: ['x'] })),
})
const two: LessonChapter[] = collectChapters({
  'content/p2/lessons/ch01.json': { subject: 'P2', chapter: 1, section: 'A', title: 'One', lessons: [lesson('a1'), lesson('a2')] },
  'content/p2/lessons/ch02.json': { subject: 'P2', chapter: 2, section: 'B', title: 'Two', lessons: [lesson('b1')] },
  'content/e2/lessons/ch01.json': { subject: 'E2', chapter: 1, title: 'E', lessons: [lesson('e1')] },
})
const done = (stars = 3, at = '2026-12-10T08:00:00Z'): LessonResult => ({ done: true, stars, best: stars, total: 3, xp: 50, completed_at: at })

describe('fixture de leçon', () => {
  it('couvre tous les types d’étapes', () => {
    expect(chapters).toHaveLength(1)
    const types = new Set(chapters[0].lessons.flatMap((l) => [...stepTypes(l)]))
    for (const t of ['pretest', 'concept', 'check', 'worked', 'case', 'recap', 'quiz']) expect(types.has(t as never)).toBe(true)
    expect(chapters[0].lessons).toHaveLength(2)
  })
  it('a des exemples guidés cohérents (avec et sans cases à remplir)', () => {
    const worked = chapters[0].lessons.flatMap((l) => l.steps).filter((s) => s.type === 'worked')
    expect(worked.some((w) => w.type === 'worked' && w.rows.every((r) => !r.blank))).toBe(true)
    expect(worked.some((w) => w.type === 'worked' && w.rows.some((r) => r.blank))).toBe(true)
  })
  it('compte les écrans (une question de quiz par écran)', () => {
    expect(screenCount(chapters[0].lessons[0])).toBe(6 + 3)
  })
})

describe('validation', () => {
  it('rejette une question incohérente', () => {
    expect(parseQuestion({ qtype: 'mcq', question: 'q', options: ['a'], answer: [0] })).toBeNull()
    expect(parseQuestion({ qtype: 'mcq', question: 'q', options: ['a', 'b'], answer: [2] })).toBeNull()
    expect(parseQuestion({ qtype: 'essay', question: 'q', answer: [0] })).toBeNull()
  })
  it('complète vrai/faux et accepte une réponse numérique scalaire', () => {
    const tf = parseQuestion({ qtype: 'truefalse', question: 'q', answer: [1] })
    expect(tf?.options).toEqual(['True', 'False'])
    expect(tf?.options_fr).toEqual(['Vrai', 'Faux'])
    expect(parseQuestion({ qtype: 'numeric', question: 'q', answer: 12 })?.answer).toEqual([12])
  })
  it('ignore les étapes invalides et les doublons', () => {
    const ch = parseChapter({ subject: 'p2', chapter: 3, lessons: [{ id: 'x', steps: [{ type: 'nope' }, { type: 'recap', bullets_en: ['ok'] }] }] })
    expect(ch?.subject).toBe('P2')
    expect(ch?.lessons[0].steps).toHaveLength(1)
    expect(parseChapter({ chapter: 3, lessons: [{ id: 'x', steps: [{ type: 'nope' }] }] })).toBeNull()
    const dup = collectChapters({ a: fixture, b: fixture })
    expect(dup).toHaveLength(1)
  })
  it('déduit chapitre et matière du chemin', () => {
    const ch = parseChapter({ lessons: [lesson('z')] }, '../../../content/f2/lessons/ch07.json')
    expect(ch?.subject).toBe('F2')
    expect(ch?.chapter).toBe(7)
  })
})

describe('chemin', () => {
  it('débloque dans l’ordre et reprend à la première leçon non faite', () => {
    const p0 = buildPath('P2', {}, two)
    expect(p0.flatMap((c) => c.nodes.map((n) => n.status))).toEqual(['current', 'locked', 'locked'])
    const progress: ProgressMap = { a1: done(3), a2: done(2) }
    const p1 = buildPath('P2', progress, two)
    expect(p1.flatMap((c) => c.nodes.map((n) => n.status))).toEqual(['done', 'done', 'current'])
    expect(p1[0].crown).toBe(true)
    expect(p1[0].goldCrown).toBe(false)
    expect(p1[1].nodes[0].index).toBe(2)
    expect(nextLesson('P2', progress, two)?.lesson.id).toBe('b1')
    expect(nextLesson('P2', { ...progress, b1: done() }, two)).toBeNull()
  })
  it('vérifie le déblocage d’une leçon', () => {
    expect(isUnlocked('a1', {}, two)).toBe(true)
    expect(isUnlocked('b1', { a1: done() }, two)).toBe(false)
    expect(isUnlocked('b1', { a1: done(), a2: done() }, two)).toBe(true)
    expect(isUnlocked('e1', {}, two)).toBe(true)
  })
  it('trouve la leçon suivante et construit l’URL', () => {
    expect(lessonAfter('a2', two)?.lesson.id).toBe('b1')
    expect(lessonAfter('b1', two)).toBeNull()
    const ref = findLesson('b1', two)!
    expect(lessonPath(ref)).toBe('/apprendre/p2/2/b1')
  })
  it('un chapitre est appris quand sa première leçon est faite', () => {
    expect([...learnedChapters('P2', { a1: done() }, two)]).toEqual([1])
    expect([...learnedChapters('P2', { a2: done() }, two)]).toEqual([])
  })
})

describe('score', () => {
  it('donne les étoiles selon le quiz', () => {
    expect(starsFor(3, 3)).toBe(3)
    expect(starsFor(2, 3)).toBe(2)
    expect(starsFor(1, 3)).toBe(1)
    expect(starsFor(0, 3)).toBe(1)
    expect(starsFor(0, 0)).toBe(3)
  })
  it('ne retire jamais d’XP', () => {
    expect(lessonXp(0, 5)).toBe(30)
    expect(lessonXp(4, 0)).toBe(60)
    expect(lessonXp(-1, -1)).toBe(20)
  })
  it('garde le meilleur résultat', () => {
    const m = mergeResult(done(3), { ...done(1), best: 1 })
    expect(m.stars).toBe(3)
    expect(m.best).toBe(3)
    expect(m.xp).toBe(100)
  })
  it('corrige les cases à remplir avec tolérance', () => {
    const row = { label: 'x', value: 1200 }
    expect(checkBlank('1,200', row)).toBe(true)
    expect(checkBlank('1 205', row)).toBe(true)
    expect(checkBlank('1250', row)).toBe(false)
    expect(checkBlank('', row)).toBe(false)
    expect(checkBlank('75.4', { label: 'y', value: 75, tolerance: 0.01 })).toBe(false)
  })
  it('réutilise la correction des cartes', () => {
    const quiz = chapters[0].lessons[0].steps.find((s) => s.type === 'quiz')!
    if (quiz.type !== 'quiz') throw new Error()
    const multi = questionCard(quiz.questions[2], 'q')
    expect(checkAnswer(multi, { kind: 'choice', indexes: [2, 0] })).toBe(true)
    const num = questionCard(quiz.questions[0], 'n')
    expect(checkAnswer(num, { kind: 'numeric', raw: '9' })).toBe(true)
  })
})

describe('matière du parcours', () => {
  const av = ['P2', 'E2', 'F2']
  it('learnSubject, puis sélecteur global, puis P2', () => {
    expect(resolveLearnSubject('E2', 'F2', av)).toBe('E2')
    expect(resolveLearnSubject(null, 'F2', av)).toBe('F2')
    expect(resolveLearnSubject('XX', 'MCS', av)).toBe('P2')
    expect(resolveLearnSubject(undefined, undefined, av)).toBe('P2')
  })
})
