import { motion } from 'motion/react'
import { challengeView, type ClassChallenge } from '../../lib/leaderboard'
import { Panel } from '../ui'

/** Défi de classe : barre collective des bonnes réponses de la semaine. */
export function ChallengeCard({ challenge }: { challenge: ClassChallenge | null }) {
  const v = challengeView(challenge)
  if (!v) return null
  const pct = Math.round(v.ratio * 100)
  return (
    <Panel className="overflow-hidden">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">🤝 Défi de classe</h2>
        <p className="text-sm text-muted tabular-nums">
          <strong className="text-fg">{v.done}</strong> / {v.target} bonnes réponses
        </p>
      </div>
      <div
        className="relative mt-3 h-4 w-full overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-label="Défi de classe"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 1, ease: [0.2, 0.8, 0.2, 1] }}
          className={`h-full rounded-full ${v.ratio >= 1 ? 'bg-ok' : 'bg-accent'}`}
        />
        {v.ratio < 1 && pct > 0 && (
          <motion.span
            aria-hidden
            className="absolute inset-y-0 w-10 bg-gradient-to-r from-transparent via-white/40 to-transparent"
            animate={{ left: ['-10%', `${pct}%`] }}
            transition={{ duration: 1.8, repeat: Infinity, repeatDelay: 1.5, ease: 'easeInOut' }}
          />
        )}
      </div>
      <p className="mt-2 text-sm">{v.message}</p>
    </Panel>
  )
}
