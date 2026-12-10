import { motion } from 'motion/react'
import { Icon } from '../Icon'
import type { RankedEntry } from './useLeaderboard'

const STYLE = {
  1: { h: 'h-28', medal: 'bg-warn text-bg', ring: 'ring-warn', label: 'Premier' },
  2: { h: 'h-20', medal: 'bg-muted text-bg', ring: 'ring-muted', label: 'Deuxième' },
  3: { h: 'h-14', medal: 'bg-[#b06a3b] text-white', ring: 'ring-[#b06a3b]', label: 'Troisième' },
} as const

export function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase()
}

/** Podium animé : ordre visuel 2 · 1 · 3, les marches montent l'une après l'autre. */
export function Podium({ top, me }: { top: RankedEntry[]; me: string | undefined }) {
  const slots = [top[1], top[0], top[2]]
  return (
    <ol className="grid grid-cols-3 items-end gap-2 sm:gap-4" aria-label="Podium de la semaine">
      {slots.map((e, i) => {
        if (!e) return <li key={`empty-${i}`} aria-hidden />
        const place = (e.rank <= 3 ? e.rank : 3) as 1 | 2 | 3
        const s = STYLE[place]
        const order = place === 1 ? 0 : place === 2 ? 1 : 2
        const isMe = e.user_id === me
        return (
          <motion.li
            key={e.user_id}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 + order * 0.12, type: 'spring', stiffness: 260, damping: 22 }}
            className="flex min-w-0 flex-col items-center"
            aria-label={`${s.label} : ${e.name}, ${e.xp} XP${isMe ? ' (toi)' : ''}`}
          >
            <div className="relative mb-2">
              {place === 1 && (
                <motion.span
                  initial={{ scale: 0, rotate: -30 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ delay: 0.55, type: 'spring', stiffness: 300, damping: 14 }}
                  className="absolute -top-6 left-1/2 -translate-x-1/2 text-warn"
                  aria-hidden
                >
                  <Icon name="trophy" size={22} />
                </motion.span>
              )}
              <div
                className={`grid place-items-center rounded-full bg-accent-soft font-bold text-accent ring-2 ${s.ring} ${
                  place === 1 ? 'size-16 text-xl' : 'size-12 text-base'
                } ${isMe ? 'ring-offset-2 ring-offset-bg' : ''}`}
              >
                {initials(e.name)}
              </div>
              <span className={`absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-full text-xs font-bold ${s.medal}`}>
                {e.rank}
              </span>
            </div>
            <p className={`w-full truncate text-center text-sm font-semibold ${isMe ? 'text-accent' : ''}`}>
              {isMe ? 'Toi' : e.name}
            </p>
            <p className="text-xs text-muted tabular-nums">{e.xp} XP</p>
            <motion.div
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              style={{ originY: 1 }}
              transition={{ delay: order * 0.12, duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}
              className={`mt-2 w-full rounded-t-2xl border border-b-0 border-line ${s.h} ${
                isMe ? 'bg-accent-soft' : 'bg-surface-2'
              } grid place-items-start justify-center pt-2`}
            >
              <span className="flex items-center gap-1 text-xs text-muted tabular-nums">
                <Icon name="flame" size={14} className={e.streak ? 'text-warn' : ''} />
                {e.streak} j
              </span>
            </motion.div>
          </motion.li>
        )
      })}
    </ol>
  )
}
