import { beforeEach, describe, expect, it } from 'vitest'
import {
  BRAIN_MIN_ANSWERS,
  challengeView,
  formatCountdown,
  formatValue,
  isEmptyRanking,
  lastWeekWinners,
  missingLabel,
  nextReset,
  rankCategory,
  rememberWinners,
  safeName,
  toPct,
  weekKey,
  weekStart,
  winnersOf,
  type LeaderboardRow,
} from './leaderboard'

const rows: LeaderboardRow[] = [
  { user_id: 'a', username: 'alice', xp: 300, streak_days: 4, accuracy: 0.8, answered: 60, best_exam_pct: 72, progress_delta: 0.05 },
  { user_id: 'b', username: 'bob', xp: 500, streak_days: 4, accuracy: 0.95, answered: 49, best_exam_pct: null, progress_delta: -0.02 },
  { user_id: 'c', first_name: 'Chloé', xp: 300, streak_days: 9, accuracy: 0.8, answered: 120, best_exam_pct: 80, progress_delta: null },
  { user_id: 'd', username: 'dan@ecole.fr', xp: null, streak_days: null, accuracy: null, answered: 0 },
]

describe('noms', () => {
  it("n'affiche jamais d'e-mail", () => {
    expect(safeName('alice@ecole.fr')).toBe('alice')
    expect(safeName({ username: '  ', first_name: 'Léa' })).toBe('Léa')
    expect(safeName({ username: null, first_name: 'x@y.z' })).toBe('x')
    expect(safeName(null)).toBe('Anonyme')
  })
})

describe('classements', () => {
  it('Cerveau : seuil de 50 réponses, ex æquo au même rang', () => {
    const r = rankCategory(rows, 'brain')
    expect(r.ranked.map((e) => [e.user_id, e.rank, e.value])).toEqual([
      ['a', 1, 80],
      ['c', 1, 80],
    ])
    expect(r.unranked.map((u) => [u.user_id, u.missing])).toEqual([
      ['b', 1],
      ['d', BRAIN_MIN_ANSWERS],
    ])
    expect(missingLabel(1)).toBe('encore 1 réponse pour être classé')
    expect(missingLabel(12)).toBe('encore 12 réponses pour être classé')
  })

  it('Machine : XP décroissant, rang olympique', () => {
    const r = rankCategory(rows, 'machine')
    expect(r.ranked.map((e) => [e.user_id, e.rank])).toEqual([
      ['b', 1],
      ['a', 2],
      ['c', 2],
      ['d', 4],
    ])
  })

  it('Sniper et Fusée : les valeurs absentes ne sont pas classées', () => {
    expect(rankCategory(rows, 'sniper').ranked.map((e) => e.user_id)).toEqual(['c', 'a'])
    const f = rankCategory(rows, 'rocket')
    expect(f.ranked.map((e) => [e.user_id, Math.round(e.value)])).toEqual([
      ['a', 5],
      ['b', -2],
    ])
    expect(formatValue('rocket', 5)).toBe('+5 pts')
    expect(formatValue('rocket', -2)).toBe('−2 pts')
  })

  it('Marathonien vide si tout le monde est à 0', () => {
    const r = rankCategory([{ user_id: 'x', streak_days: 0 }], 'marathon')
    expect(isEmptyRanking(r, 'marathon')).toBe(true)
    expect(isEmptyRanking(rankCategory(rows, 'marathon'), 'marathon')).toBe(false)
  })

  it('accepte ratio ou points', () => {
    expect(toPct(0.42)).toBeCloseTo(42)
    expect(toPct(87)).toBe(87)
    expect(toPct(null)).toBeNull()
  })
})

describe('semaine', () => {
  it('lundi 00:00 Paris, en hiver et en été', () => {
    // Mercredi 10 déc. 2026 15:00 UTC → lundi 7 déc. 00:00 Paris = 6 déc. 23:00 UTC
    const now = new Date('2026-12-10T15:00:00Z')
    expect(weekStart(now).toISOString()).toBe('2026-12-06T23:00:00.000Z')
    expect(nextReset(now).toISOString()).toBe('2026-12-13T23:00:00.000Z')
    expect(weekKey(now)).toBe('2026-12-07')
    // été (UTC+2)
    expect(weekStart(new Date('2026-07-01T10:00:00Z')).toISOString()).toBe('2026-06-28T22:00:00.000Z')
    // dimanche 23:30 Paris : toujours la même semaine
    expect(weekKey(new Date('2026-12-13T22:30:00Z'))).toBe('2026-12-07')
    // lundi 00:30 Paris : nouvelle semaine
    expect(weekKey(new Date('2026-12-13T23:30:00Z'))).toBe('2026-12-14')
  })

  it('traverse le passage à l’heure d’été', () => {
    // Semaine du lundi 23 mars 2026 (UTC+1) → reset lundi 30 mars 00:00 (UTC+2)
    expect(nextReset(new Date('2026-03-26T12:00:00Z')).toISOString()).toBe('2026-03-29T22:00:00.000Z')
  })

  it('compte à rebours lisible', () => {
    expect(formatCountdown((2 * 24 + 5) * 3600e3 + 120e3)).toBe('2j 5h')
    expect(formatCountdown(5 * 3600e3 + 12 * 60e3)).toBe('5h 12min')
    expect(formatCountdown(30e3)).toBe('1min')
  })
})

describe('gagnants de la semaine dernière', () => {
  beforeEach(() => {
    const m = new Map<string, string>()
    globalThis.localStorage = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      clear: () => m.clear(),
      key: () => null,
      length: 0,
    } as Storage
  })

  it('un seul premier par catégorie, Fusée seulement si progression', () => {
    const w = winnersOf(rows)
    expect(w).toEqual({ marathon: 'Chloé', machine: 'bob', sniper: 'Chloé', rocket: 'alice' })
    rememberWinners('2026-11-30', w)
    expect(lastWeekWinners(new Date('2026-12-10T15:00:00Z'))).toEqual(w)
    expect(lastWeekWinners(new Date('2026-12-17T15:00:00Z'))).toEqual({})
  })
})

describe('défi de classe', () => {
  it('progression et message', () => {
    expect(challengeView(null)).toBeNull()
    expect(challengeView({ correct_total: 10, target: 0 })).toBeNull()
    const v = challengeView({ correct_total: 240, target: 300 })!
    expect(v.ratio).toBeCloseTo(0.8)
    expect(v.remaining).toBe(60)
    expect(v.message).toContain('60')
    expect(challengeView({ correct_total: 400, target: 300 })!.ratio).toBe(1)
  })
})
