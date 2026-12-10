/** Drapeau « onboarding vu » : localStorage peut être indisponible (navigation privée, stockage bloqué). */
export const ONBOARDING_KEY = 'cima.onboarding.v1'

export function hasSeenOnboarding(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_KEY) === '1'
  } catch {
    return false
  }
}

export function markOnboardingSeen(): void {
  try {
    window.localStorage.setItem(ONBOARDING_KEY, '1')
  } catch {
    // stockage indisponible : l'onboarding réapparaîtra, sans bloquer l'app
  }
}

export function resetOnboarding(): void {
  try {
    window.localStorage.removeItem(ONBOARDING_KEY)
  } catch {
    // rien à faire
  }
}
