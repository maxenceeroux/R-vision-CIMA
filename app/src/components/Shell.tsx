import { useEffect } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Icon, type IconName } from './Icon'
import { useAuth } from '../state/auth'
import { useSyncStatus } from '../state/store'

const NAV: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Accueil', icon: 'home' },
  { to: '/apprendre', label: 'Apprendre', icon: 'bolt' },
  { to: '/reviser', label: 'Réviser', icon: 'cards' },
  { to: '/fiches', label: 'Fiches', icon: 'book' },
  { to: '/examen', label: 'Examen', icon: 'timer' },
  { to: '/dashboard', label: 'Progrès', icon: 'chart' },
]

export function Shell() {
  const { session } = useAuth()
  const sync = useSyncStatus()
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [pathname])
  return (
    <div className="min-h-full md:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-xl focus:bg-surface focus:p-3">
        Aller au contenu
      </a>
      <nav aria-label="Navigation principale" className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-surface p-4 md:flex">
        <div className="mb-8 flex items-center gap-2 px-2 pt-2 text-lg font-bold">
          <span className="grid size-9 place-items-center rounded-xl bg-accent text-accent-fg">
            <Icon name="cards" size={20} />
          </span>
          Révision CIMA
        </div>
        <ul className="space-y-1">
          {NAV.map((n) => (
            <li key={n.to}>
              <NavLink
                to={n.to}
                end={n.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2.5 font-medium transition ${isActive ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-surface-2 hover:text-fg'}`
                }
              >
                <Icon name={n.icon} />
                {n.label}
              </NavLink>
            </li>
          ))}
          <li>
            <NavLink
              to="/profil"
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 font-medium transition ${isActive ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-surface-2 hover:text-fg'}`
              }
            >
              <Icon name="user" />
              Profil
            </NavLink>
          </li>
          {session && (
            <li>
              <NavLink
                to="/leaderboard"
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2.5 font-medium transition ${isActive ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-surface-2 hover:text-fg'}`
                }
              >
                <Icon name="trophy" />
                Classement
              </NavLink>
            </li>
          )}
        </ul>
        {session && (
          <p className="mt-auto flex items-center gap-2 px-3 text-xs text-muted" aria-live="polite">
            <Icon name="cloud" size={16} />
            {sync === 'syncing' ? 'Synchronisation…' : sync === 'offline' ? 'Hors ligne, en attente' : sync === 'error' ? 'Sync en échec, nouvel essai bientôt' : 'Synchronisé'}
          </p>
        )}
      </nav>
      <main id="main" className="mx-auto w-full max-w-3xl px-4 pb-28 pt-safe md:px-8 md:pb-12">
        <div className="pt-5 md:pt-10">
          <Outlet />
        </div>
      </main>
      <nav
        aria-label="Navigation principale"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/90 pb-safe backdrop-blur-xl md:hidden"
      >
        <ul className="mx-auto flex max-w-lg">
          {(session ? NAV.map((n) => (n.to === '/fiches' ? { to: '/leaderboard', label: 'Classement', icon: 'trophy' as IconName } : n)) : NAV).map((n) => (
            <li key={n.to} className="flex-1">
              <NavLink
                to={n.to}
                end={n.to === '/'}
                className={({ isActive }) =>
                  `flex min-h-14 flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${isActive ? 'text-accent' : 'text-muted'}`
                }
              >
                <Icon name={n.icon} />
                {n.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
