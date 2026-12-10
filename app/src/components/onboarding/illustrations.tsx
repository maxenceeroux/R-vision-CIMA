import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Icon } from '../Icon'
import { detectPlatform, useInstallPrompt, type Platform } from './install'

/* ---------- 1. Une carte : répondre, retourner, glisser ---------- */

function Face({ children, back = false }: { children: ReactNode; back?: boolean }) {
  return (
    <div
      className="absolute inset-0 flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4 shadow-card backface-hidden"
      style={back ? { transform: 'rotateY(180deg)' } : undefined}
    >
      {children}
    </div>
  )
}

function FrontContent() {
  return (
    <>
      <span className="text-xs font-semibold uppercase tracking-wide text-muted">Question</span>
      <span className="h-2 w-full rounded-full bg-surface-2" />
      <span className="h-2 w-4/5 rounded-full bg-surface-2" />
      <span className="mt-auto rounded-xl border border-accent/40 bg-accent-soft px-3 py-2 text-xs font-medium text-accent">
        Ta réponse
      </span>
    </>
  )
}

function BackContent() {
  return (
    <>
      <span className="text-xs font-semibold uppercase tracking-wide text-muted">Correction</span>
      <span className="flex items-center gap-1.5 text-sm font-semibold text-ok">
        <Icon name="check" size={16} /> Bonne réponse
      </span>
      <span className="h-2 w-full rounded-full bg-surface-2" />
      <span className="h-2 w-3/5 rounded-full bg-surface-2" />
    </>
  )
}

const T = [0, 0.08, 0.3, 0.45, 0.62, 0.85, 1]
const LOOP = { duration: 5, times: T, repeat: Infinity, repeatDelay: 0.6, ease: 'easeInOut' } as const

export function CardDemo() {
  const reduce = useReducedMotion()
  return (
    <div className="flex w-full flex-col items-center gap-4" aria-hidden="true">
      <div className="relative h-40 w-32" style={{ perspective: 800 }}>
        {reduce ? (
          <div className="absolute inset-0">
            <div className="absolute inset-0 flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4 shadow-card">
              <BackContent />
            </div>
          </div>
        ) : (
          <motion.div
            className="absolute inset-0"
            animate={{ opacity: [0, 1, 1, 1, 1, 0, 0], x: [0, 0, 0, 0, 0, 150, 150], rotate: [0, 0, 0, 0, 0, 12, 12] }}
            transition={LOOP}
          >
            <motion.div
              className="absolute inset-0"
              style={{ transformStyle: 'preserve-3d' }}
              animate={{ rotateY: [0, 0, 0, 180, 180, 180, 180] }}
              transition={LOOP}
            >
              <Face>
                <FrontContent />
              </Face>
              <Face back>
                <BackContent />
              </Face>
            </motion.div>
            {/* appui du doigt */}
            <motion.span
              className="absolute bottom-6 left-1/2 size-8 -translate-x-1/2 rounded-full bg-accent/30 ring-2 ring-accent"
              animate={{ opacity: [0, 0, 1, 0, 0, 0, 0], scale: [1, 1, 0.8, 1.2, 1, 1, 1] }}
              transition={LOOP}
            />
            <motion.span
              className="absolute -top-3 right-0 rounded-full bg-ok px-2 py-0.5 text-xs font-bold text-white dark:text-bg"
              animate={{ opacity: [0, 0, 0, 0, 0.6, 1, 0] }}
              transition={LOOP}
            >
              Maîtrisé
            </motion.span>
          </motion.div>
        )}
      </div>
      <div className="flex w-full max-w-xs justify-between text-sm font-semibold">
        <span className="inline-flex items-center gap-1 rounded-full bg-bad-soft px-3 py-1 text-bad">
          <Icon name="left" size={16} /> À revoir
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-3 py-1 text-ok">
          Maîtrisé <Icon name="right" size={16} />
        </span>
      </div>
    </div>
  )
}

/* ---------- 2. Répétition espacée ---------- */

const STEPS = [
  { at: 0, label: 'Auj.' },
  { at: 0.18, label: '1 j' },
  { at: 0.38, label: '4 j' },
  { at: 0.66, label: '2 sem.' },
  { at: 1, label: '2 mois' },
]

export function SpacingDemo() {
  const reduce = useReducedMotion()
  return (
    <div className="w-full max-w-xs" aria-hidden="true">
      <div className="relative mx-4 h-16">
        <div className="absolute inset-x-0 top-5 h-1 rounded-full bg-surface-2" />
        <motion.div
          className="absolute left-0 top-5 h-1 origin-left rounded-full bg-accent"
          style={{ width: '100%' }}
          initial={reduce ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 1.2, ease: 'easeOut', delay: 0.2 }}
        />
        {STEPS.map((s, i) => (
          <motion.div
            key={s.label}
            className="absolute top-2.5 flex -translate-x-1/2 flex-col items-center gap-2"
            style={{ left: `${s.at * 100}%` }}
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 + i * 0.22, duration: 0.3 }}
          >
            <span className="grid size-6 place-items-center rounded-full border-2 border-accent bg-surface">
              <span className="size-2 rounded-full bg-accent" />
            </span>
            <span className="whitespace-nowrap text-xs font-medium text-muted">{s.label}</span>
          </motion.div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <span className="rounded-xl bg-ok-soft px-3 py-2 text-ok">Maîtrisé : l’intervalle s’allonge</span>
        <span className="rounded-xl bg-bad-soft px-3 py-2 text-bad">À revoir : la carte revient vite</span>
      </div>
    </div>
  )
}

/* ---------- 3. Format de l'examen P2 ---------- */

export function ExamFacts() {
  const stats = [
    { value: '90', unit: 'min', label: 'durée' },
    { value: '60', unit: '', label: 'questions' },
    { value: '100', unit: '/150', label: 'pour réussir' },
  ]
  return (
    <div className="w-full max-w-xs">
      <dl className="grid grid-cols-3 gap-2">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border border-line bg-surface p-3 text-center shadow-card">
            <dt className="sr-only">{s.label}</dt>
            <dd className="text-2xl font-bold tabular-nums tracking-tight">
              {s.value}
              <span className="text-sm font-semibold text-muted">{s.unit}</span>
            </dd>
            <dd className="text-xs text-muted" aria-hidden="true">
              {s.label}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/* ---------- 4. Installer sur l'écran d'accueil ---------- */

function ShareGlyph() {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  )
}

function MenuGlyph() {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="5" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="12" cy="19" r="2" />
    </svg>
  )
}

const Kbd = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-2 px-1.5 py-0.5 align-middle font-semibold">
    {children}
  </span>
)

function Steps({ platform, active }: { platform: Exclude<Platform, 'other'>; active: boolean }) {
  const ios = platform === 'ios'
  return (
    <li className={`rounded-2xl border p-4 text-left ${active ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}`}>
      <p className="mb-1 text-sm font-bold">{ios ? 'iPhone / iPad (Safari)' : 'Android (Chrome)'}</p>
      <p className="text-sm leading-relaxed text-muted">
        {ios ? (
          <>
            Touche <Kbd><ShareGlyph /> Partager</Kbd> puis <Kbd>Sur l’écran d’accueil</Kbd>.
          </>
        ) : (
          <>
            Ouvre le menu <Kbd><MenuGlyph /></Kbd> puis <Kbd>Installer l’application</Kbd>.
          </>
        )}
      </p>
    </li>
  )
}

export function InstallGuide() {
  const platform = detectPlatform()
  const { canPrompt, installed, install } = useInstallPrompt()

  if (installed) {
    return (
      <p className="flex items-center gap-2 rounded-2xl bg-ok-soft px-4 py-3 font-semibold text-ok">
        <Icon name="check" size={18} /> L’app est déjà installée.
      </p>
    )
  }
  const order: Exclude<Platform, 'other'>[] = platform === 'android' ? ['android', 'ios'] : ['ios', 'android']
  return (
    <div className="flex w-full max-w-xs flex-col gap-3">
      {canPrompt && (
        <button
          type="button"
          onClick={() => void install()}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-accent px-5 font-semibold text-accent-fg transition hover:brightness-110 active:scale-[0.98]"
        >
          Installer maintenant
        </button>
      )}
      <ul className="flex flex-col gap-2">
        {order.map((p) => (
          <Steps key={p} platform={p} active={p === platform} />
        ))}
      </ul>
    </div>
  )
}
