import { motion } from 'motion/react'
import { Avatar } from '../Avatar'
import { formatValue, type CategoryId, type Entry } from '../../lib/leaderboard'

const STYLE = {
  1: { h: 'h-24', medal: '🥇', ring: 'ring-warn', label: 'Premier' },
  2: { h: 'h-16', medal: '🥈', ring: 'ring-muted', label: 'Deuxième' },
  3: { h: 'h-11', medal: '🥉', ring: 'ring-[#b06a3b]', label: 'Troisième' },
} as const

/** Podium animé : ordre visuel 2 · 1 · 3, les marches montent l'une après l'autre. */
export function Podium({ top, me, cat }: { top: Entry[]; me: string | undefined; cat: CategoryId }) {
  const slots = [top[1], top[0], top[2]]
  return (
    <ol className="grid grid-cols-3 items-end gap-2 pt-6 sm:gap-4" aria-label="Podium de la semaine">
      {slots.map((e, i) => {
        if (!e) return <li key={`empty-${i}`} aria-hidden />
        const place = Math.min(3, e.rank) as 1 | 2 | 3
        const s = STYLE[place]
        const order = i === 1 ? 0 : i === 0 ? 1 : 2
        const isMe = e.user_id === me
        const value = formatValue(cat, e.value)
        return (
          <motion.li
            key={e.user_id}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 + order * 0.12, type: 'spring', stiffness: 260, damping: 22 }}
            className="flex min-w-0 flex-col items-center"
            aria-label={`${s.label} : ${e.name}, ${value}${isMe ? ' (toi)' : ''}`}
          >
            <div className="relative mb-2">
              {i === 1 && (
                <motion.span
                  initial={{ scale: 0, rotate: -30 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ delay: 0.55, type: 'spring', stiffness: 300, damping: 12 }}
                  className="absolute -top-7 left-1/2 -translate-x-1/2 text-2xl"
                  aria-hidden
                >
                  👑
                </motion.span>
              )}
              <span className={`block rounded-full ring-2 ${s.ring} ${isMe ? 'ring-offset-2 ring-offset-surface' : ''}`}>
                <Avatar url={e.avatar_url} name={e.name} firstName={e.first_name} username={e.username} size={i === 1 ? 64 : 48} />
              </span>
              <span className="absolute -right-2 -bottom-1 text-lg leading-none" aria-hidden>
                {s.medal}
              </span>
            </div>
            <p className={`w-full truncate text-center text-sm font-semibold ${isMe ? 'text-accent' : ''}`}>{isMe ? 'Toi' : e.name}</p>
            <p className="text-xs font-semibold text-muted tabular-nums">{value}</p>
            <motion.div
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              style={{ originY: 1 }}
              transition={{ delay: order * 0.12, duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}
              className={`mt-2 grid w-full place-items-start justify-center rounded-t-2xl border border-b-0 border-line pt-1.5 ${s.h} ${
                isMe ? 'bg-accent-soft' : 'bg-surface-2'
              }`}
            >
              <span className="text-sm font-bold text-muted tabular-nums">{e.rank}</span>
            </motion.div>
          </motion.li>
        )
      })}
    </ol>
  )
}
