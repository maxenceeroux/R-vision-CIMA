import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { CARDS, usingFixtures } from '../content/load'
import { useData, useSettings } from '../state/store'
import { useAuth } from '../state/auth'
import { isDue } from '../lib/srs'
import { didStudyToday, streak, weeklyXp } from '../lib/stats'
import { examPlan } from '../lib/insights'
import { Icon, type IconName } from '../components/Icon'
import { ProgressBar } from '../components/ui'
import { DEFAULT_EXAM_DATE } from '../config'

const SUBJECTS = [
  { code: 'P2', name: 'Advanced Management Accounting', active: true },
  { code: 'E2', name: 'Managing Performance', active: false },
  { code: 'F2', name: 'Advanced Financial Reporting', active: false },
  { code: 'MCS', name: 'Management Case Study', active: false },
]

export default function Home() {
  const data = useData()
  const { displayName, session } = useAuth()
  const { examDate } = useSettings()
  const now = new Date()
  const p2 = CARDS.filter((c) => c.subject === 'P2')
  const due = p2.filter((c) => isDue(data.states[c.id], now)).length
  const fresh = p2.filter((c) => !data.states[c.id]).length
  const mastered = p2.filter((c) => data.states[c.id]?.mastered).length
  const s = streak(data.attempts, now)
  const today = didStudyToday(data.attempts, now)
  const xp = weeklyXp(data.attempts, now)
  // objectif du jour = cartes révisées ; les questions d'examen blanc (même laissées vides) n'y comptent pas
  const todayCount = data.attempts.filter((a) => a.mode === 'swipe' && new Date(a.created_at).toDateString() === now.toDateString()).length
  const plan = examPlan(examDate ?? DEFAULT_EXAM_DATE, p2.length - mastered, now)

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm text-muted">Bonjour</p>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{displayName}</h1>
        </div>
        <Link
          to="/reglages"
          aria-label="Réglages et profil"
          className="grid size-11 shrink-0 place-items-center rounded-full border border-line text-muted hover:bg-surface-2"
        >
          <Icon name="user" />
        </Link>
      </header>

      {plan ? (
        <Link
          to="/reglages"
          className="flex items-center gap-4 rounded-3xl border border-line bg-surface p-4 shadow-card transition hover:border-accent"
          aria-label={`Examen ${plan.days > 0 ? `dans ${plan.days} jours` : plan.days === 0 ? 'aujourd’hui' : 'passé'}, objectif ${plan.dailyGoal} cartes par jour`}
        >
          <span className="grid min-w-16 shrink-0 place-items-center rounded-2xl bg-accent-soft px-2 py-3 text-xl font-bold tabular-nums text-accent">
            {plan.days > 0 ? `J-${plan.days}` : plan.days === 0 ? 'Jour J' : 'Passé'}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">
              {plan.days >= 0 ? `Objectif : ${plan.dailyGoal} cartes par jour` : 'Date d’examen passée'}
            </span>
            {plan.days >= 0 ? (
              <span className="mt-1.5 block">
                <ProgressBar value={todayCount / plan.dailyGoal} label="Objectif du jour" tone={todayCount >= plan.dailyGoal ? 'ok' : 'accent'} />
                <span className="mt-1 block text-xs text-muted">
                  {todayCount}/{plan.dailyGoal} aujourd’hui · {p2.length - mastered} carte{p2.length - mastered > 1 ? 's' : ''} non maîtrisée{p2.length - mastered > 1 ? 's' : ''}
                </span>
              </span>
            ) : (
              <span className="block text-sm text-muted">Mets à jour ta date dans les réglages.</span>
            )}
          </span>
        </Link>
      ) : (
        <Link to="/reglages" className="flex items-center gap-3 rounded-3xl border border-dashed border-line p-4 text-sm text-muted hover:border-accent">
          <Icon name="timer" className="text-accent" />
          <span className="flex-1">Indique ta date d’examen pour un compte à rebours et un objectif quotidien.</span>
          <Icon name="right" size={18} />
        </Link>
      )}

      {usingFixtures && (
        <p className="rounded-2xl bg-warn-soft px-4 py-3 text-sm text-warn" role="note">
          Contenu de démonstration : les cartes P2 ne sont pas encore générées.
        </p>
      )}

      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="grid grid-cols-3 gap-3"
        aria-label="Résumé du jour"
      >
        <Stat icon="flame" label="Série" value={`${s} j`} hint={today ? 'fait aujourd’hui' : s ? 'à prolonger' : 'commence !'} tone={today ? 'text-warn' : 'text-muted'} />
        <Stat icon="repeat" label="Dues" value={String(due)} hint={`${fresh} nouvelle${fresh > 1 ? 's' : ''}`} tone="text-accent" />
        <Stat icon="bolt" label="XP 7 j" value={String(xp)} hint={`${todayCount} carte${todayCount > 1 ? 's' : ''} auj.`} tone="text-ok" />
      </motion.section>

      <Link
        to={due > 0 ? '/deck?review=1' : '/deck?mix=1'}
        className="group flex items-center gap-4 rounded-3xl bg-accent p-5 text-accent-fg shadow-card transition active:scale-[0.99]"
      >
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white/15">
          <Icon name="cards" size={28} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold">{due > 0 ? `Réviser ${Math.min(due, 20)} carte${Math.min(due, 20) > 1 ? 's' : ''} due${Math.min(due, 20) > 1 ? 's' : ''}` : 'Session du jour'}</span>
          <span className="block text-sm opacity-85">{due > 0 ? 'Répétition espacée FSRS' : 'Questions mélangées, toutes sections'}</span>
        </span>
        <Icon name="right" className="transition group-hover:translate-x-1" />
      </Link>

      <section aria-labelledby="acces">
        <h2 id="acces" className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">Accès rapides</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Quick to="/reviser" icon="grid" label="Par chapitre" />
          <Quick to="/fiches" icon="book" label="Fiches" />
          <Quick to="/examen" icon="timer" label="Examen blanc" />
          {session ? <Quick to="/leaderboard" icon="trophy" label="Classement" /> : <Quick to="/dashboard" icon="chart" label="Progrès" />}
        </div>
      </section>

      <section aria-labelledby="matieres">
        <h2 id="matieres" className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">Matières</h2>
        <ul className="grid gap-3 md:grid-cols-2">
          {SUBJECTS.map((sub) => (
            <li key={sub.code}>
              {sub.active ? (
                <Link to="/reviser" className="block rounded-3xl border border-line bg-surface p-4 shadow-card transition hover:border-accent">
                  <div className="flex items-center gap-3">
                    <span className="grid size-11 place-items-center rounded-2xl bg-accent-soft font-bold text-accent">{sub.code}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{sub.name}</p>
                      <p className="text-sm text-muted">
                        {mastered}/{p2.length} cartes maîtrisées
                      </p>
                    </div>
                  </div>
                  <div className="mt-3">
                    <ProgressBar value={p2.length ? mastered / p2.length : 0} label={`Maîtrise ${sub.code}`} />
                  </div>
                </Link>
              ) : (
                <div className="flex items-center gap-3 rounded-3xl border border-dashed border-line p-4 opacity-70" aria-disabled="true">
                  <span className="grid size-11 place-items-center rounded-2xl bg-surface-2 font-bold text-muted">{sub.code}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{sub.name}</p>
                    <p className="text-sm text-muted">Bientôt</p>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function Stat({ icon, label, value, hint, tone }: { icon: IconName; label: string; value: string; hint: string; tone: string }) {
  return (
    <div className="rounded-3xl border border-line bg-surface p-3 shadow-card md:p-4">
      <div className={`flex items-center gap-1.5 text-xs font-medium ${tone}`}>
        <Icon name={icon} size={16} />
        {label}
      </div>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      <p className="truncate text-xs text-muted">{hint}</p>
    </div>
  )
}

function Quick({ to, icon, label }: { to: string; icon: IconName; label: string }) {
  return (
    <Link to={to} className="flex min-h-20 flex-col justify-between rounded-3xl border border-line bg-surface p-4 shadow-card transition hover:border-accent">
      <Icon name={icon} className="text-accent" />
      <span className="font-semibold">{label}</span>
    </Link>
  )
}
