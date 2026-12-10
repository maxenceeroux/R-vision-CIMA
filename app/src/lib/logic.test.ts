import { describe, expect, it } from 'vitest'
import type { Card, P2Section } from '../content/types'
import { checkAnswer, isNumericCorrect, parseNumeric } from './scoring'
import { Rating, ratingFor, reviewCard } from './srs'
import { allocate, drawExam, estimateScaled, P2_WEIGHTS } from './exam'
import { evaluate } from './calc'
import { annuityFactor, discountFactor, normalArea } from './tables'
import { streak, type Attempt } from './stats'
import { buildSession } from './session'

const base: Omit<Card, 'id' | 'type' | 'answer'> = {
  subject: 'P2',
  chapter: 1,
  section: 'A',
  topic: 't',
  difficulty: 2,
  question: 'q',
  explanation_en: '',
  explanation_fr: '',
}

describe('saisie numérique', () => {
  it('lit les formats courants', () => {
    expect(parseNumeric('1,234.5')).toBe(1234.5)
    expect(parseNumeric('1 234,5')).toBe(1234.5)
    expect(parseNumeric('12,5')).toBe(12.5)
    expect(parseNumeric('$-260')).toBe(-260)
    expect(parseNumeric('(260)')).toBe(-260)
    expect(parseNumeric('−42')).toBe(-42)
    expect(parseNumeric('15%')).toBe(15)
    expect(parseNumeric('abc')).toBeNull()
    expect(parseNumeric('')).toBeNull()
  })
  it('applique la tolérance absolue', () => {
    expect(isNumericCorrect(-258, -260, 5)).toBe(true)
    expect(isNumericCorrect(-266, -260, 5)).toBe(false)
    expect(isNumericCorrect(15.001, 15, 0)).toBe(false)
    expect(isNumericCorrect(0.1 + 0.2, 0.3, 0)).toBe(true)
    expect(isNumericCorrect(null, 1, 10)).toBe(false)
  })
  it('corrige une carte numérique', () => {
    const c: Card = { ...base, id: 'n', type: 'numeric', answer: [15], tolerance: 0.01 }
    expect(checkAnswer(c, { kind: 'numeric', raw: '15.00' })).toBe(true)
    expect(checkAnswer(c, { kind: 'numeric', raw: '15,2' })).toBe(false)
  })
  it('multi : pas de crédit partiel', () => {
    const c: Card = { ...base, id: 'm', type: 'multi', options: ['a', 'b', 'c', 'd'], answer: [1, 3] }
    expect(checkAnswer(c, { kind: 'choice', indexes: [3, 1] })).toBe(true)
    expect(checkAnswer(c, { kind: 'choice', indexes: [1] })).toBe(false)
    expect(checkAnswer(c, { kind: 'choice', indexes: [1, 2, 3] })).toBe(false)
  })
})

describe('mapping FSRS', () => {
  it('faux ou gauche → Again', () => {
    expect(ratingFor('right', false, 5)).toBe(Rating.Again)
    expect(ratingFor('left', true, 5)).toBe(Rating.Again)
  })
  it('droite + juste selon la confiance', () => {
    expect(ratingFor('right', true)).toBe(Rating.Good)
    expect(ratingFor('right', true, 1)).toBe(Rating.Hard)
    expect(ratingFor('right', true, 3)).toBe(Rating.Good)
    expect(ratingFor('right', true, 5)).toBe(Rating.Easy)
  })
  it('planifie plus loin une carte maîtrisée et survit au JSON', async () => {
    const now = new Date('2026-12-10T10:00:00Z')
    const good = await reviewCard(undefined, 'c1', 'P2', 'right', true, 3, now)
    const again = await reviewCard(undefined, 'c1', 'P2', 'left', true, 3, now)
    expect(good.mastered).toBe(true)
    expect(again.flagged).toBe(true)
    expect(new Date(good.due).getTime()).toBeGreaterThan(new Date(again.due).getTime())
    const revived = JSON.parse(JSON.stringify(good))
    const later = new Date(good.due)
    const next = await reviewCard(revived, 'c1', 'P2', 'right', true, 4, later)
    expect(new Date(next.due).getTime()).toBeGreaterThan(later.getTime())
  })
})

describe("tirage d'examen", () => {
  const pool: Card[] = []
  const counts: Record<P2Section, number> = { A: 76, B: 102, C: 76, D: 61 }
  for (const s of Object.keys(counts) as P2Section[])
    for (let i = 0; i < counts[s]; i++) pool.push({ ...base, id: `${s}${i}`, section: s, type: 'mcq', options: ['a', 'b'], answer: [0] })

  it('quotas blueprint 12/21/18/9', () => {
    expect(allocate(60, P2_WEIGHTS)).toEqual({ A: 12, B: 21, C: 18, D: 9 })
  })
  it('respecte les quotas, sans doublon, déterministe', () => {
    const a = drawExam(pool, 60, P2_WEIGHTS, 42)
    expect(a).toHaveLength(60)
    expect(new Set(a.map((c) => c.id)).size).toBe(60)
    const by = a.reduce<Record<string, number>>((m, c) => ((m[c.section] = (m[c.section] ?? 0) + 1), m), {})
    expect(by).toEqual({ A: 12, B: 21, C: 18, D: 9 })
    expect(drawExam(pool, 60, P2_WEIGHTS, 42).map((c) => c.id)).toEqual(a.map((c) => c.id))
  })
  it('complète si une section manque', () => {
    const small = pool.filter((c) => c.section !== 'B' || c.id === 'B0')
    const a = drawExam(small, 60, P2_WEIGHTS, 1)
    expect(a).toHaveLength(60)
    expect(new Set(a.map((c) => c.id)).size).toBe(60)
  })
  it('estime le score sur 150', () => {
    expect(estimateScaled(40, 60)).toBe(100)
    expect(estimateScaled(0, 0)).toBe(0)
  })
})

describe('outils', () => {
  it('calculatrice', () => {
    expect(evaluate('2+3×4')).toBe(14)
    expect(evaluate('(2+3)*4')).toBe(20)
    expect(evaluate('1.1^-2')).toBeCloseTo(0.8264, 4)
    expect(evaluate('50%*200')).toBe(100)
    expect(() => evaluate('2+')).toThrow()
  })
  it('tables', () => {
    expect(discountFactor(10, 3).toFixed(3)).toBe('0.751')
    expect(annuityFactor(10, 3).toFixed(3)).toBe('2.487')
    expect(normalArea(1.96).toFixed(4)).toBe('0.4750')
    expect(normalArea(1).toFixed(4)).toBe('0.3413')
  })
})

describe('série tolérante', () => {
  const at = (d: string): Attempt => ({ card_id: 'x', subject: 'P2', chapter: 1, section: 'A', correct: true, mode: 'swipe', ms: 1, created_at: d })
  const now = new Date(2026, 11, 10, 12)
  const day = (offset: number) => new Date(2026, 11, 10 - offset, 9).toISOString()
  it("compte la chaîne même si aujourd'hui n'est pas fait", () => {
    expect(streak([at(day(1)), at(day(2)), at(day(3))], now)).toBe(3)
  })
  it('un jour manqué ne casse pas la série', () => {
    expect(streak([at(day(0)), at(day(2)), at(day(3))], now)).toBe(3)
  })
  it('deux jours manqués la cassent', () => {
    expect(streak([at(day(0)), at(day(3)), at(day(4))], now)).toBe(1)
    expect(streak([at(day(3))], now)).toBe(0)
  })
})

describe('buildSession : filtres', () => {
  const mk = (id: string, chapter: number, topic: string): Card => ({ ...base, id, chapter, topic, type: 'truefalse', options: ['Vrai', 'Faux'], answer: [0] })
  const cards = [mk('a', 1, 'NPV'), mk('b', 1, 'IRR'), mk('c', 2, 'NPV'), mk('d', 2, 'Budget')]
  it('filtre par thème (et chapitre)', () => {
    expect(buildSession(cards, {}, { topic: 'NPV' }).map((c) => c.id).sort()).toEqual(['a', 'c'])
    expect(buildSession(cards, {}, { topic: 'NPV', chapter: 2 }).map((c) => c.id)).toEqual(['c'])
  })
  it('filtre par liste d’identifiants, liste vide = pas de filtre', () => {
    expect(buildSession(cards, {}, { ids: ['d', 'b', 'zz'] }).map((c) => c.id).sort()).toEqual(['b', 'd'])
    expect(buildSession(cards, {}, { ids: [] })).toHaveLength(4)
  })
})
