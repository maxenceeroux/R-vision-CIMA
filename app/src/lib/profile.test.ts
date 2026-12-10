import { describe, expect, it } from 'vitest'
import { authErrorMessage, cropRect, isDailyGoal, normalizeClassCode, passwordStrength, validateUsername } from './profile'

describe('validateUsername', () => {
  it('accepte le contrat [a-z0-9_.-]{3,20}', () => {
    expect(validateUsername('max_r.1-a')).toBeNull()
    expect(validateUsername('  MaxR ')).toBeNull() // normalisé en minuscules
  })
  it('refuse longueur et caractères invalides', () => {
    expect(validateUsername('ab')).not.toBeNull()
    expect(validateUsername('a'.repeat(21))).not.toBeNull()
    expect(validateUsername('élève')).not.toBeNull()
    expect(validateUsername('max r')).not.toBeNull()
  })
})

describe('passwordStrength', () => {
  it('exige 8 caractères', () => {
    expect(passwordStrength('abc12').ok).toBe(false)
    expect(passwordStrength('').score).toBe(0)
  })
  it('gradue la force', () => {
    expect(passwordStrength('abcdefgh').score).toBe(2)
    expect(passwordStrength('Abcdef12').score).toBe(3)
    expect(passwordStrength('Abcdef12!xyz').score).toBe(4)
    expect(passwordStrength('aaaaaaaaaaaaaaaa').score).toBe(2)
  })
})

describe('divers', () => {
  it('objectif quotidien', () => {
    expect(isDailyGoal(15)).toBe(true)
    expect(isDailyGoal(12)).toBe(false)
  })
  it('code de classe normalisé', () => expect(normalizeClassCode(' p2-paris ')).toBe('P2-PARIS'))
  it('messages auth en français', () => {
    expect(authErrorMessage('Invalid login credentials', 'signin')).toMatch(/incorrect/)
    expect(authErrorMessage('Database error saving new user', 'signup')).toMatch(/Code de classe/)
  })
  it('cropRect reste dans l’image', () => {
    const r = cropRect(1000, 500, 1, 1, 0)
    expect(r.side).toBe(500)
    expect(r.sx + r.side).toBeCloseTo(1000)
    const z = cropRect(1000, 500, 2, -1, -1)
    expect(z.side).toBe(250)
    expect(z.sx).toBeCloseTo(0)
    expect(z.sy).toBeCloseTo(0)
  })
})
