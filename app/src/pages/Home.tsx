import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { usingFixtures } from '../content/load'
import { useData, useSettings } from '../state/store'
import { useAuth } from '../state/auth'
import { didStudyToday, streak, type Attempt } from '../lib/stats'
import { Icon } from '../components/Icon'
import { Avatar } from '../components/Avatar'
import { ProgressBar } from '../components/ui'
import { LIcon } from '../components/lesson/kit'
import { useDailyPlan } from '../components/lesson/useDailyPlan'
import { useProfileLite } from '../components/lesson/useProfileLite'
import { useLessonProgress } from '../lib/lessonProgress'
import { SUBJECT_NAMES, nextLesson, pathProgress } from '../lib/lessons'
import { DEFAULT_EXAM_DATE } from '../config'

function daysUntil(date: string, now: Date): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!m) return null
  const exam = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((exam.getTime() - today.getTime()) / 86400e3)
}

function hello(now: Date): string {
  const h = now.getHours()
  return h < 5 || h >= 18 ? 'Bonsoir' : 'Bonjour'
}

export default function Home() {
  const data = useData()
  const { session, displayName, firstName: authFirst, username } = useAuth()
  const { examDate } = useSettings()
  const { firstName, avatarUrl } = useProfileLite()
  const lessons = useLessonProgress()
  const plan = useDailyPlan()
  const now = new Date()

  // La série compte aussi les jours où une leçon a été terminée
  const days = useMemo(() => {
    const lessonDays: Attempt[] = Object.values(lessons.lessons)
      .filter((r) => r.done && r.completed_at)
      .map((r) => ({ card_id: '', subject: '', chapter: 0, section: '', correct: true, mode: 'swipe', ms: 0, created_at: r.completed_at! }))
    return [...data.attempts, ...lessonDays]
  }, [data.attempts, lessons.lessons])
  const s = streak(days, now)
  const today = didStudyToday(days, now)

  const j = daysUntil(examDate ?? DEFAULT_EXAM_DATE, now)
  const subject = plan.subject
  const path = pathProgress(subject, lessons.lessons)
  const next = nextLesson(subject, lessons.lessons)
  const remaining = Math.max(1, Math.ceil(plan.estimatedMin))
  const goalPct = plan.goalMin ? Math.min(1, plan.doneMin / plan.goalMin) : 0

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link to="/profil" aria-label="Mon profil" className="rounded-full">
            <Avatar url={avatarUrl} name={displayName} firstName={authFirst} username={username} size={48} />
          </Link>
          <div className="min-w-0">
            <p className="text-sm text-muted">{hello(now)}</p>
            <h1 className="truncate text-2xl font-bold tracking-tight md:text-3xl">{firstName} 👋</h1>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`inline-flex min-h-10 items-center gap-1 rounded-full px-3 font-bold tabular-nums ${today ? 'bg-warn-soft text-warn' : 'bg-surface-2 text-muted'}`}
            title={today ? 'Série prolongée aujourd’hui' : 'Fais ta session pour prolonger ta série'}
          >
            <span aria-hidden="true">🔥</span> {s}
            <span className="sr-only">jour{s > 1 ? 's' : ''} de série</span>
          </span>
          {j !== null && (
            <Link
              to="/reglages"
              className="inline-flex min-h-10 items-center rounded-full bg-accent-soft px-3 font-bold tabular-nums text-accent"
              aria-label={j > 0 ? `Examen dans ${j} jours` : j === 0 ? 'Examen aujourd’hui' : 'Date d’examen passée'}
            >
              {j > 0 ? `J-${j}` : j === 0 ? 'Jour J' : 'Passé'}
            </Link>
          )}
        </div>
      </header>

      {usingFixtures && (
        <p className="rounded-2xl bg-warn-soft px-4 py-3 text-sm text-warn" role="note">
          Contenu de démonstration : les cartes P2 ne sont pas encore générées.
        </p>
      )}

      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <Link
          to="/apprendre/session"
          className={`group block rounded-3xl p-5 shadow-card transition active:scale-[0.99] ${plan.finished ? 'bg-ok-soft text-fg' : 'bg-accent text-accent-fg'}`}
        >
          <span className="flex items-center gap-4">
            <span className={`grid size-14 shrink-0 place-items-center rounded-2xl ${plan.finished ? 'bg-ok text-white dark:text-black' : 'bg-white/15'}`}>
              {plan.finished ? <Icon name="check" size={28} /> : <LIcon name="play" size={28} filled />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xl font-bold">{plan.finished ? 'Fini pour aujourd’hui 🎉' : `Ma session du jour (~${remaining} min)`}</span>
              <span className="block text-sm opacity-85">
                {plan.finished
                  ? 'Objectif atteint, reviens demain.'
                  : [
                      plan.lesson && '1 leçon',
                      plan.due.length && `${plan.due.length} à revoir`,
                      plan.fresh.length && `${plan.fresh.length} nouvelle${plan.fresh.length > 1 ? 's' : ''}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              </span>
            </span>
            <Icon name="right" className="transition group-hover:translate-x-1" />
          </span>
          <span className="mt-4 block">
            <span className="mb-1 flex justify-between text-xs font-medium opacity-85">
              <span>Objectif du jour</span>
              <span className="tabular-nums">
                {Math.round(Math.min(plan.doneMin, plan.goalMin))}/{plan.goalMin} min
              </span>
            </span>
            <span className={`block h-2 overflow-hidden rounded-full ${plan.finished ? 'bg-ok/20' : 'bg-white/20'}`} aria-hidden="true">
              <span className={`block h-full rounded-full ${plan.finished ? 'bg-ok' : 'bg-white'}`} style={{ width: `${Math.round(goalPct * 100)}%` }} />
            </span>
          </span>
        </Link>
      </motion.div>

      {path.total > 0 && (
        <Link to="/apprendre" className="block rounded-3xl border border-line bg-surface p-4 shadow-card transition hover:border-accent">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
              <LIcon name="path" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                Parcours {subject} <span className="font-normal text-muted">· {SUBJECT_NAMES[subject] ?? ''}</span>
              </p>
              <p className="truncate text-sm text-muted">
                {next ? `Prochaine leçon : ${next.lesson.title_fr || next.lesson.title}` : 'Parcours terminé, bravo !'}
              </p>
            </div>
            <span className="text-sm font-semibold tabular-nums text-muted">
              {path.done}/{path.total}
            </span>
          </div>
          <div className="mt-3">
            <ProgressBar value={path.done / path.total} label={`Parcours ${subject}`} tone={path.done === path.total ? 'ok' : 'accent'} />
          </div>
        </Link>
      )}

      <section aria-labelledby="raccourcis">
        <h2 id="raccourcis" className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
          Raccourcis
        </h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Quick to="/apprendre" icon={<LIcon name="path" />} label="Apprendre" />
          <Quick to="/reviser" icon={<Icon name="cards" />} label="Réviser" />
          <Quick to="/examen" icon={<Icon name="timer" />} label="Examen blanc" />
          {session ? (
            <Quick to="/leaderboard" icon={<Icon name="trophy" />} label="Classements" />
          ) : (
            <Quick to="/dashboard" icon={<Icon name="chart" />} label="Progrès" />
          )}
        </div>
      </section>
    </div>
  )
}

function Quick({ to, icon, label }: { to: string; icon: ReactNode; label: string }) {
  return (
    <Link to={to} className="flex min-h-20 flex-col justify-between rounded-3xl border border-line bg-surface p-4 shadow-card transition hover:border-accent">
      <span className="text-accent">{icon}</span>
      <span className="font-semibold">{label}</span>
    </Link>
  )
}
