import { describe, expect, it } from 'vitest'
import { rankRows, safeName } from './useLeaderboard'

describe('classement', () => {
  it("n'affiche jamais d'e-mail", () => {
    expect(safeName('alice@ecole.fr')).toBe('alice')
    expect(safeName('  ')).toBe('Anonyme')
    expect(safeName(null)).toBe('Anonyme')
  })

  it('trie par XP puis série, ex æquo au même rang', () => {
    const r = rankRows([
      { user_id: 'a', display_name: 'A', xp: 50, streak_days: 2 },
      { user_id: 'b', display_name: 'B', xp: 80, streak_days: 1 },
      { user_id: 'c', display_name: 'C', xp: 50, streak_days: 2 },
      { user_id: 'd', display_name: 'D', xp: 50, streak_days: 5 },
      { user_id: 'e', display_name: null, xp: null, streak_days: null },
    ])
    expect(r.map((e) => [e.user_id, e.rank])).toEqual([
      ['b', 1],
      ['d', 2],
      ['a', 3],
      ['c', 3],
      ['e', 5],
    ])
  })
})
