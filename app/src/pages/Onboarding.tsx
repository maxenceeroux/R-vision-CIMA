import { useNavigate } from 'react-router-dom'
import { OnboardingCarousel } from '../components/onboarding/OnboardingCarousel'
import { markOnboardingSeen } from '../components/onboarding/storage'

/** Route `/bienvenue` : revoir la présentation à la demande. */
export default function Onboarding() {
  const navigate = useNavigate()
  return (
    <OnboardingCarousel
      onDone={() => {
        markOnboardingSeen()
        navigate('/', { replace: true })
      }}
    />
  )
}
