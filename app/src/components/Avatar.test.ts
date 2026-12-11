import { describe, expect, it } from 'vitest'
import { avatarInitials } from './Avatar'

describe("initiales d'avatar", () => {
  it('prénom en priorité', () => {
    expect(avatarInitials('Maxence', 'rox')).toBe('MA')
    expect(avatarInitials('Jean-Marc', 'jm75')).toBe('JM')
    expect(avatarInitials('X', 'rox')).toBe('XR')
  })
  it('sinon pseudo, sinon repli', () => {
    expect(avatarInitials('', 'rox_paris')).toBe('RP')
    expect(avatarInitials(null, null, 'Invité')).toBe('IN')
    expect(avatarInitials(null, null)).toBe('?')
  })
})
