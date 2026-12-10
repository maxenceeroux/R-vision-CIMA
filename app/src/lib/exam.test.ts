import { describe, expect, it } from 'vitest'
import type { Card, Section } from '../content/types'
import { allocate, drawSubjectExam, examDurationMs, examFormat, examWeights } from './exam'
import { OT_SUBJECTS, SUBJECTS, sectionsOf, subjectConfig } from './subjects'

function pool(subject: string, counts: Partial<Record<Section, number>>): Card[] {
  const out: Card[] = []
  for (const [s, n] of Object.entries(counts))
    for (let i = 0; i < (n ?? 0); i++)
      out.push({
        id: `${subject}-${s}${i}`,
        subject,
        chapter: 1,
        section: s as Section,
        topic: 't',
        type: 'mcq',
        difficulty: 2,
        question: 'q',
        options: ['a', 'b'],
        answer: [0],
        explanation_en: '',
        explanation_fr: '',
      })
  return out
}

const bySection = (cards: Card[]) =>
  cards.reduce<Record<string, number>>((m, c) => ((m[c.section] = (m[c.section] ?? 0) + 1), m), {})

describe('pondérations par matière', () => {
  it('somme des poids = 1 pour chaque Objective Test', () => {
    for (const s of OT_SUBJECTS) {
      const total = Object.values(examWeights(s)).reduce((a, b) => a + b, 0)
      expect(total).toBeCloseTo(1, 10)
    }
  })
  it('P2 : 12 / 21 / 18 / 9', () => {
    expect(allocate(60, examWeights('P2'))).toEqual({ A: 12, B: 21, C: 18, D: 9 })
  })
  it('E2 : 18 / 24 / 18 (30 / 40 / 30 %)', () => {
    expect(allocate(60, examWeights('E2'))).toEqual({ A: 18, B: 24, C: 18 })
  })
  it('F2 : 9 / 15 / 15 / 6 / 15 (15 / 25 / 25 / 10 / 25 %)', () => {
    expect(allocate(60, examWeights('F2'))).toEqual({ A: 9, B: 15, C: 15, D: 6, E: 15 })
  })
  it('MCS : pas d’Objective Test', () => {
    expect(SUBJECTS.MCS.exam).toBeNull()
    expect(OT_SUBJECTS).not.toContain('MCS')
    expect(examWeights('MCS')).toEqual({})
  })
  it('format 60 questions / 90 min et durée proportionnelle', () => {
    for (const s of OT_SUBJECTS) expect(examFormat(s)).toEqual({ questions: 60, minutes: 90 })
    expect(examDurationMs('E2', 30)).toBe(45 * 60_000)
  })
  it('sections et tables par matière', () => {
    expect(sectionsOf('e2')).toEqual(['A', 'B', 'C'])
    expect(sectionsOf('F2')).toEqual(['A', 'B', 'C', 'D', 'E'])
    expect(subjectConfig('P2').tables).toEqual(['pv', 'annuity', 'normal'])
    expect(subjectConfig('F2').tables).toContain('f2formulas')
    expect(subjectConfig('E2').tables).toEqual([])
    expect(subjectConfig('inconnu').id).toBe('P2')
  })
})

describe('tirage par matière', () => {
  const all = [
    ...pool('P2', { A: 30, B: 40, C: 30, D: 20 }),
    ...pool('E2', { A: 30, B: 40, C: 30 }),
    ...pool('F2', { A: 20, B: 30, C: 30, D: 10, E: 30 }),
  ]
  it('E2 respecte les quotas et ne mélange pas les matières', () => {
    const a = drawSubjectExam(all, 'E2', 7)
    expect(a).toHaveLength(60)
    expect(a.every((c) => c.subject === 'E2')).toBe(true)
    expect(bySection(a)).toEqual({ A: 18, B: 24, C: 18 })
  })
  it('F2 respecte les quotas, section E comprise', () => {
    const a = drawSubjectExam(all, 'F2', 3)
    expect(new Set(a.map((c) => c.id)).size).toBe(60)
    expect(bySection(a)).toEqual({ A: 9, B: 15, C: 15, D: 6, E: 15 })
  })
  it('pool partiel : tire ce qui existe, sans doublon', () => {
    const partial = pool('F2', { B: 12, C: 5 })
    const a = drawSubjectExam(partial, 'F2', 1)
    expect(a).toHaveLength(17)
    expect(new Set(a.map((c) => c.id)).size).toBe(17)
  })
  it('matière sans carte : examen vide', () => {
    expect(drawSubjectExam(all, 'MCS', 1)).toEqual([])
  })
})
