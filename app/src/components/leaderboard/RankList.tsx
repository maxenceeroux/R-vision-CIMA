import { motion } from 'motion/react'
import { Icon } from '../Icon'
import { initials } from './Podium'
import type { RankedEntry } from './useLeaderboard'

export function RankRow({ e, isMe, index = 0 }: { e: RankedEntry; isMe: boolean; index?: number }) {
  return (
    <motion.li
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: 0.3 + Math.min(index, 12) * 0.03 }}
      aria-current={isMe ? 'true' : undefined}
      className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 ${
        isMe ? 'border border-accent/40 bg-accent-soft' : 'border border-transparent'
      }`}
    >
      <span className="w-7 text-center text-sm font-bold text-muted tabular-nums">{e.rank}</span>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-2 text-sm font-semibold">{initials(e.name)}</span>
      <span className={`min-w-0 flex-1 truncate font-medium ${isMe ? 'text-accent' : ''}`}>
        {e.name}
        {isMe && <span className="ml-1.5 text-xs font-semibold">(toi)</span>}
      </span>
      <span className="flex items-center gap-1 text-sm text-muted tabular-nums" aria-label={`Série ${e.streak} jours`}>
        <Icon name="flame" size={15} className={e.streak ? 'text-warn' : ''} />
        {e.streak}
      </span>
      <span className="w-16 text-right font-semibold tabular-nums" aria-label={`${e.xp} XP`}>
        {e.xp}
        <span className="ml-0.5 text-xs font-normal text-muted">XP</span>
      </span>
    </motion.li>
  )
}

export function RankList({ entries, me }: { entries: RankedEntry[]; me: string | undefined }) {
  if (!entries.length) return null
  return (
    <ol className="space-y-1" aria-label="Suite du classement">
      {entries.map((e, i) => (
        <RankRow key={e.user_id} e={e} isMe={e.user_id === me} index={i} />
      ))}
    </ol>
  )
}
