import { useEffect, useMemo } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { haptic } from '../../lib/haptics'
import { BigButton, Kbd, LIcon, useEnter } from './kit'

const COLORS = ['#4f46e5', '#22c55e', '#f59e0b', '#ec4899', '#06b6d4', '#a855f7']

/** Confettis 100 % CSS, légers (40 éléments), masqués si mouvement réduit. */
export function Confetti() {
  const reduce = useReducedMotion()
  const bits = useMemo(
    () =>
      Array.from({ length: 40 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.6,
        dur: 1.8 + Math.random() * 1.4,
        rot: Math.random() * 360,
        color: COLORS[i % COLORS.length],
        w: 6 + Math.random() * 6,
      })),
    [],
  )
  if (reduce) return null
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      <style>{`@keyframes lesson-confetti{0%{transform:translateY(-10vh) rotate(0)}100%{transform:translateY(110vh) rotate(720deg)}}
@media (prefers-reduced-motion: reduce){.lesson-confetti{display:none}}`}</style>
      {bits.map((b, i) => (
        <span
          key={i}
          className="lesson-confetti absolute top-0 block rounded-sm"
          style={{
            left: `${b.left}%`,
            width: b.w,
            height: b.w * 0.45,
            background: b.color,
            transform: `rotate(${b.rot}deg)`,
            animation: `lesson-confetti ${b.dur}s ${b.delay}s cubic-bezier(.2,.6,.4,1) forwards`,
            opacity: 0.9,
          }}
        />
      ))}
    </div>
  )
}

export function EndScreen({
  title,
  stars,
  xp,
  quizCorrect,
  quizTotal,
  correct,
  onContinue,
  continueLabel,
  onBack,
}: {
  title: string
  stars: number
  xp: number
  quizCorrect: number
  quizTotal: number
  correct: number
  onContinue: () => void
  continueLabel: string
  onBack: () => void
}) {
  useEffect(() => haptic('success'), [])
  useEnter(onContinue)
  const msg = stars === 3 ? 'Sans faute, impressionnant !' : stars === 2 ? 'Très bien joué !' : 'Leçon terminée, c’est ça qui compte !'
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 py-8 text-center">
      <Confetti />
      <motion.div
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 18 }}
        className="grid size-24 place-items-center rounded-full bg-accent text-accent-fg shadow-card"
      >
        <LIcon name="crown" size={48} filled />
      </motion.div>
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Leçon terminée !</h1>
        <p className="mt-1 text-muted">{title}</p>
      </div>
      <div className="flex gap-2" role="img" aria-label={`${stars} étoile${stars > 1 ? 's' : ''} sur 3`}>
        {[1, 2, 3].map((i) => (
          <motion.span
            key={i}
            initial={{ scale: 0, rotate: -30 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ delay: 0.25 + i * 0.15, type: 'spring', stiffness: 300, damping: 15 }}
          >
            <LIcon name="star" size={44} filled={i <= stars} className={i <= stars ? 'text-amber-400' : 'text-line'} />
          </motion.span>
        ))}
      </div>
      <p className="font-semibold">{msg}</p>
      <dl className="grid w-full max-w-sm grid-cols-3 gap-2">
        <Stat label="XP" value={`+${xp}`} tone="text-ok" />
        <Stat label="Quiz" value={`${quizCorrect}/${quizTotal}`} tone="text-accent" />
        <Stat label="Bonnes rép." value={String(correct)} tone="text-warn" />
      </dl>
      <div className="w-full max-w-sm space-y-2">
        <BigButton onClick={onContinue} autoFocus>
          {continueLabel} <Kbd>Entrée</Kbd>
        </BigButton>
        <button type="button" onClick={onBack} className="min-h-12 w-full rounded-2xl font-semibold text-muted hover:bg-surface-2">
          Retour au parcours
        </button>
      </div>
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`text-xl font-bold tabular-nums ${tone}`}>{value}</dd>
    </div>
  )
}
