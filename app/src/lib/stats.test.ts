import { describe, expect, it } from 'vitest'
import { activeTimeMs, activeTimeOnDay, MAX_ACTIVE_MS_PER_ATTEMPT, type Attempt } from './stats'

const a = (at: string, ms: number, mode: Attempt['mode'] = 'swipe'): Attempt => ({
  card_id: 'x',
  subject: 'P2',
  chapter: 1,
  section: 'A',
  correct: true,
  mode,
  ms,
  created_at: at,
})

describe('temps actif', () => {
  it('somme des ms de tous les modes, plafonnée par réponse', () => {
    const xs = [a('2026-12-10T09:00:00', 20_000), a('2026-12-10T09:01:00', 90_000, 'lesson'), a('2026-12-10T09:05:00', 3600_000, 'exam')]
    expect(activeTimeMs(xs)).toBe(20_000 + 90_000 + MAX_ACTIVE_MS_PER_ATTEMPT)
  })
  it('ignore les valeurs invalides', () => {
    expect(activeTimeMs([a('2026-12-10T09:00:00', -5), a('2026-12-10T09:00:00', Number.NaN)])).toBe(0)
  })
  it('restreint au jour local', () => {
    const xs = [a('2026-12-09T23:59:00', 60_000), a('2026-12-10T00:00:00', 30_000), a('2026-12-10T23:00:00', 30_000), a('2026-12-11T00:00:00', 60_000)]
    expect(activeTimeOnDay(xs, new Date('2026-12-10T12:00:00'))).toBe(60_000)
  })
})
