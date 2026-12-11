import { useState, type ReactNode } from 'react'
import { useSettings } from '../../state/store'
import { OnboardingCarousel } from './OnboardingCarousel'
import { hasSeenOnboarding, markOnboardingSeen } from './storage'

/**
 * Affiche l'onboarding au premier lancement, puis l'app. Le réglage du compte (profiles.settings.onboardingSeen,
 * reçu au pull) ferme aussi la présentation : un compte qui l'a déjà vue ne la revoit pas sur un nouvel appareil.
 */
export function FirstRunGate({ children }: { children: ReactNode }) {
  const settings = useSettings()
  const [seen, setSeen] = useState(hasSeenOnboarding)
  if (!seen && !settings.onboardingSeen) {
    return (
      <OnboardingCarousel
        onDone={() => {
          markOnboardingSeen()
          setSeen(true)
        }}
      />
    )
  }
  return <>{children}</>
}
