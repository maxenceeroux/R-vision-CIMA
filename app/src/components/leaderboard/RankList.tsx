import { forwardRef } from 'react'
import { motion } from 'motion/react'
import { Avatar } from '../Avatar'
import { formatValue, missingLabel, type CategoryId, type Entry, type Unranked } from '../../lib/leaderboard'

interface RowProps {
  e: Entry
  cat: CategoryId
  isMe: boolean
  index?: number
  pinned?: boolean
}

export const RankRow = forwardRef<HTMLLIElement, RowProps>(function RankRow({ e, cat, isMe, index = 0, pinned }, ref) {
  const value = formatValue(cat, e.value)
  return (
    <motion.li
      ref={ref}
      initial={pinned ? { opacity: 0, y: 16 } : { opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      transition={{ delay: pinned ? 0 : 0.25 + Math.min(index, 12) * 0.03 }}
      aria-current={isMe ? 'true' : undefined}
      className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 ${
        isMe ? 'border border-accent/40 bg-accent-soft' : 'border border-transparent'
      } ${pinned ? 'shadow-card backdrop-blur-xl' : ''}`}
    >
      <span className="w-7 text-center text-sm font-bold text-muted tabular-nums">{e.rank}</span>
      <Avatar url={e.avatar_url} name={e.name} firstName={e.first_name} username={e.username} size={36} />
      <span className={`min-w-0 flex-1 truncate font-medium ${isMe ? 'text-accent' : ''}`}>
        {e.name}
        {isMe && <span className="ml-1.5 text-xs font-semibold">(toi)</span>}
      </span>
      <span className="text-right font-semibold tabular-nums">{value}</span>
    </motion.li>
  )
})

export function RankList({ entries, cat, me, myRef }: { entries: Entry[]; cat: CategoryId; me: string | undefined; myRef?: (el: HTMLLIElement | null) => void }) {
  if (!entries.length) return null
  return (
    <ol className="space-y-1" aria-label="Suite du classement">
      {entries.map((e, i) => (
        <RankRow key={e.user_id} ref={e.user_id === me ? myRef : undefined} e={e} cat={cat} isMe={e.user_id === me} index={i} />
      ))}
    </ol>
  )
}

/** Personnes pas encore classées (Cerveau : moins de 50 réponses ; Sniper/Fusée : pas de donnée). */
export function UnrankedList({ list, me, reason }: { list: Unranked[]; me: string | undefined; reason: string }) {
  if (!list.length) return null
  return (
    <details className="group mt-2 rounded-2xl px-3 py-2">
      <summary className="cursor-pointer list-none text-sm text-muted">
        <span className="mr-1 inline-block transition group-open:rotate-90" aria-hidden>
          ›
        </span>
        Pas encore classés ({list.length})
      </summary>
      <ul className="mt-2 space-y-1">
        {list.map((u) => (
          <li key={u.user_id} className="flex items-center gap-3 py-1 text-sm">
            <Avatar url={u.avatar_url} name={u.name} firstName={u.first_name} username={u.username} size={28} />
            <span className={`min-w-0 flex-1 truncate ${u.user_id === me ? 'font-semibold text-accent' : ''}`}>
              {u.user_id === me ? 'Toi' : u.name}
            </span>
            <span className="text-xs text-muted">{u.missing ? missingLabel(u.missing) : reason}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}
