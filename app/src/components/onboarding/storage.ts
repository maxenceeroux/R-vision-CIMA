/**
 * Drapeau « onboarding vu » : réglage du compte (profiles.settings.onboardingSeen) doublé d'un drapeau
 * d'appareil (l'écran de présentation s'affiche avant la connexion). localStorage peut être indisponible
 * (navigation privée, stockage bloqué).
 */
import { DEVICE_ONBOARDING_KEY, getSettings, updateSettings } from '../../state/store'

export const ONBOARDING_KEY = DEVICE_ONBOARDING_KEY

export function hasSeenOnboarding(): boolean {
  if (getSettings().onboardingSeen) return true
  try {
    return window.localStorage.getItem(ONBOARDING_KEY) === '1'
  } catch {
    return false
  }
}

export function markOnboardingSeen(): void {
  if (!getSettings().onboardingSeen) updateSettings({ onboardingSeen: true })
  try {
    window.localStorage.setItem(ONBOARDING_KEY, '1')
  } catch {
    // stockage indisponible : l'onboarding réapparaîtra, sans bloquer l'app
  }
}

export function resetOnboarding(): void {
  if (getSettings().onboardingSeen) updateSettings({ onboardingSeen: false })
  try {
    window.localStorage.removeItem(ONBOARDING_KEY)
  } catch {
    // rien à faire
  }
}
