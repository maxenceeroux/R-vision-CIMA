import { useState, type ReactNode } from 'react'
import { OnboardingCarousel } from './OnboardingCarousel'
import { hasSeenOnboarding, markOnboardingSeen } from './storage'

/** Affiche l'onboarding au premier lancement, puis l'app. */
export function FirstRunGate({ children }: { children: ReactNode }) {
  const [seen, setSeen] = useState(hasSeenOnboarding)
  if (!seen) {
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
