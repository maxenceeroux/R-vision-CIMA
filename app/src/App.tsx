import { lazy, Suspense } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { MotionConfig } from 'motion/react'
import { AuthProvider, useAuth } from './state/auth'
import { Shell } from './components/Shell'
import Home from './pages/Home'
import Login from './pages/Login'
import { FirstRunGate } from './components/onboarding/FirstRunGate'
import { GuestImportDialog } from './components/GuestImportDialog'

const DeckSetup = lazy(() => import('./pages/DeckSetup'))
const Deck = lazy(() => import('./pages/Deck'))
const Fiches = lazy(() => import('./pages/Fiches'))
const FicheView = lazy(() => import('./pages/FicheView'))
const ExamHome = lazy(() => import('./pages/ExamHome'))
const ExamRun = lazy(() => import('./pages/ExamRun'))
const ExamResult = lazy(() => import('./pages/ExamResult'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Leaderboard = lazy(() => import('./pages/Leaderboard'))
const Onboarding = lazy(() => import('./pages/Onboarding'))
const LearnRoutes = lazy(() => import('./pages/learn/LearnRoutes'))
const Profile = lazy(() => import('./pages/Profile'))
const McsRoutes = lazy(() => import('./pages/mcs/McsRoutes'))
const Settings = lazy(() => import('./pages/Settings'))

function Splash() {
  return (
    <div className="grid h-full place-items-center" role="status" aria-label="Chargement">
      <div className="size-10 animate-spin rounded-full border-4 border-accent-soft border-t-accent" />
    </div>
  )
}

function Gate() {
  const { ready, session, guest } = useAuth()
  if (!ready) return <Splash />
  if (!session && !guest) return <Login />
  return (
    <Suspense fallback={<Splash />}>
      {session && <GuestImportDialog />}
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Home />} />
          <Route path="reviser" element={<DeckSetup />} />
          <Route path="fiches" element={<Fiches />} />
          <Route path="fiches/:subject/:chapter" element={<FicheView />} />
          <Route path="examen" element={<ExamHome />} />
          <Route path="examen/resultat/:id" element={<ExamResult />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="apprendre/*" element={<LearnRoutes />} />
          <Route path="profil" element={<Profile />} />
          <Route path="mcs/*" element={<McsRoutes />} />
          <Route path="reglages" element={<Settings />} />
          <Route path="leaderboard" element={session ? <Leaderboard /> : <Navigate to="/" replace />} />
        </Route>
        <Route path="bienvenue" element={<Onboarding />} />
        <Route path="deck" element={<Deck />} />
        <Route path="examen/epreuve" element={<ExamRun />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <HashRouter>
          <FirstRunGate>
            <Gate />
          </FirstRunGate>
        </HashRouter>
      </AuthProvider>
    </MotionConfig>
  )
}
