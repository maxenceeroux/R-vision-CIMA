import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { CARDS } from '../../content/load'
import { badgeStatuses, type BadgeStatus } from '../../lib/badges'
import { supabase } from '../../lib/supabase'
import { useData } from '../../state/store'
import { useServerBadges } from './useLeaderboard'

const COVERAGE = [...new Set(CARDS.map((c) => `${c.subject}:${c.section}`))]

/**
 * Section « Mes badges » réutilisable (classement, profil…).
 * Calcul local depuis le store ; fusionne la table `badges` si `userId` est fourni.
 */
export function BadgeGrid({ userId, title = 'Mes badges', limit }: { userId?: string | null; title?: string; limit?: number }) {
  const data = useData()
  const server = useServerBadges(supabase, userId)
  const statuses = useMemo(
    () => badgeStatuses({ attempts: data.attempts, exams: data.exams, coverage: COVERAGE }, server),
    [data.attempts, data.exams, server],
  )
  const [open, setOpen] = useState<string | null>(null)
  const earned = statuses.filter((s) => s.earned).length
  const shown = limit ? statuses.slice(0, limit) : statuses
  const selected = statuses.find((s) => s.badge.id === open)

  return (
    <section aria-labelledby="badges-title" className="rounded-3xl border border-line bg-surface p-5 shadow-card">
      <div className="flex items-baseline justify-between">
        <h2 id="badges-title" className="font-semibold">
          {title}
        </h2>
        <span className="text-sm text-muted tabular-nums">
          {earned} / {statuses.length}
        </span>
      </div>
      <ul className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-6">
        {shown.map((s, i) => (
          <BadgeTile key={s.badge.id} s={s} index={i} active={open === s.badge.id} onClick={() => setOpen(open === s.badge.id ? null : s.badge.id)} />
        ))}
      </ul>
      <div aria-live="polite" className="min-h-[3rem]">
        {selected && (
          <motion.p key={selected.badge.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="mt-3 text-sm">
            <strong>
              {selected.badge.emoji} {selected.badge.name}
            </strong>{' '}
            · {selected.badge.description}{' '}
            <span className="text-muted">
              {selected.earned
                ? selected.earnedAt
                  ? `Obtenu le ${new Date(selected.earnedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}.`
                  : 'Obtenu !'
                : `${selected.progress.current} / ${selected.progress.target}`}
            </span>
          </motion.p>
        )}
      </div>
    </section>
  )
}

function BadgeTile({ s, index, active, onClick }: { s: BadgeStatus; index: number; active: boolean; onClick: () => void }) {
  const ratio = s.progress.current / s.progress.target
  return (
    <motion.li initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: Math.min(index, 16) * 0.025 }}>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        aria-label={`${s.badge.name}${s.earned ? ', obtenu' : `, ${s.progress.current} sur ${s.progress.target}`}`}
        className={`flex w-full flex-col items-center gap-1 rounded-2xl border p-2 transition ${
          active ? 'border-accent bg-accent-soft' : 'border-line hover:bg-surface-2'
        }`}
      >
        <span className={`text-3xl leading-none ${s.earned ? '' : 'opacity-35 grayscale'}`} aria-hidden>
          {s.badge.emoji}
        </span>
        <span className={`w-full truncate text-center text-[11px] font-medium ${s.earned ? '' : 'text-muted'}`}>{s.badge.name}</span>
        {!s.earned && (
          <span className="h-1 w-full overflow-hidden rounded-full bg-surface-2" aria-hidden>
            <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round(ratio * 100)}%` }} />
          </span>
        )}
      </button>
    </motion.li>
  )
}
