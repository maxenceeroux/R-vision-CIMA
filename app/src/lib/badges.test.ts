import { describe, expect, it } from 'vitest'
import { BADGES, badgeStatuses, bestStreak, earnedBadgeIds, hasRevenge, sessionsOf } from './badges'
import type { Attempt, ExamRecord } from './stats'

function at(d: Date, correct = true, extra: Partial<Attempt> = {}): Attempt {
  return { card_id: 'c1', subject: 'P2', chapter: 1, section: 'A', correct, mode: 'swipe', ms: 20_000, created_at: d.toISOString(), ...extra }
}
const local = (day: number, h: number, min = 0) => new Date(2026, 11, day, h, min)

describe('catalogue', () => {
  it('une quinzaine de badges, identifiants uniques, textes en français', () => {
    expect(BADGES.length).toBeGreaterThanOrEqual(14)
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(BADGES.length)
    for (const b of BADGES) expect(b.emoji && b.name && b.description).toBeTruthy()
  })

  it('rien sans activité', () => {
    expect(earnedBadgeIds({ attempts: [], exams: [] })).toEqual([])
  })
})

describe('conditions', () => {
  it('Lève-tôt et Noctambule selon l’heure locale', () => {
    expect(earnedBadgeIds({ attempts: [at(local(1, 7, 30))], exams: [] })).toContain('early_bird')
    expect(earnedBadgeIds({ attempts: [at(local(1, 8, 0))], exams: [] })).not.toContain('early_bird')
    expect(earnedBadgeIds({ attempts: [at(local(1, 23, 10))], exams: [] })).toContain('night_owl')
    expect(earnedBadgeIds({ attempts: [at(local(1, 22, 59))], exams: [] })).not.toContain('night_owl')
  })

  it('Sniper : séance de 10 cartes sans faute', () => {
    const ten = Array.from({ length: 10 }, (_, i) => at(local(2, 10, i)))
    expect(sessionsOf(ten)).toHaveLength(1)
    expect(earnedBadgeIds({ attempts: ten, exams: [] })).toContain('sniper')
    const oneWrong = [...ten.slice(0, 9), at(local(2, 10, 9), false)]
    expect(earnedBadgeIds({ attempts: oneWrong, exams: [] })).not.toContain('sniper')
    // 9 + 1 séparés par une pause d'une heure : deux séances
    const split = [...ten.slice(0, 9), at(local(2, 12, 0))]
    expect(sessionsOf(split)).toHaveLength(2)
    expect(earnedBadgeIds({ attempts: split, exams: [] })).not.toContain('sniper')
  })

  it('Inarrêtable : série tolérante à un jour manqué', () => {
    const days = [1, 2, 3, 5, 6, 7, 8].map((d) => at(local(d, 12)))
    expect(bestStreak(days)).toBe(7)
    expect(earnedBadgeIds({ attempts: days, exams: [] })).toContain('streak_7')
    expect(bestStreak([1, 2, 5].map((d) => at(local(d, 12))))).toBe(2)
  })

  it('Revanche : 3 échecs puis une réussite sur la même carte', () => {
    const fails = [1, 2, 3].map((h) => at(local(3, h + 9), false))
    expect(hasRevenge(fails)).toBe(false)
    expect(hasRevenge([...fails, at(local(3, 15))])).toBe(true)
    expect(hasRevenge([...fails.slice(0, 2), at(local(3, 15))])).toBe(false)
  })

  it('Polyglotte : toutes les matières et sections du contenu', () => {
    const coverage = ['P2:A', 'P2:B', 'E2:A']
    const some = [at(local(4, 10)), at(local(4, 11), true, { section: 'B' })]
    expect(earnedBadgeIds({ attempts: some, exams: [], coverage })).not.toContain('polyglot')
    const all = [...some, at(local(4, 12), true, { subject: 'E2' })]
    expect(earnedBadgeIds({ attempts: all, exams: [], coverage })).toContain('polyglot')
  })

  it('Examen blanc ≥ 100/150', () => {
    const exam = (correct: number): ExamRecord => ({ id: 'e', subject: 'P2', total: 60, correct, by_section: {}, duration_s: 0, created_at: local(5, 9).toISOString() })
    expect(earnedBadgeIds({ attempts: [], exams: [exam(39)] })).toEqual(['first_mock']) // 98/150
    expect(earnedBadgeIds({ attempts: [], exams: [exam(40)] })).toContain('mock_pass') // 100/150
  })
})

describe('statuts', () => {
  it('le serveur fait foi et les obtenus passent en tête', () => {
    const s = badgeStatuses({ attempts: [at(local(1, 7))], exams: [] }, [{ badge: 'streak_30', earned_at: '2026-12-01T10:00:00Z' }])
    expect(s[0].badge.id).toBe('streak_30')
    expect(s[0].earnedAt).toBe('2026-12-01T10:00:00Z')
    const earned = s.filter((x) => x.earned).map((x) => x.badge.id)
    expect(earned).toEqual(expect.arrayContaining(['streak_30', 'first_step', 'early_bird']))
    const centurion = s.find((x) => x.badge.id === 'centurion')!
    expect(centurion.progress).toEqual({ current: 1, target: 100 })
  })
})
