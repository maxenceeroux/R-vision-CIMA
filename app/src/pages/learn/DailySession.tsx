import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { ProgressBar } from '../../components/ui'
import { LIcon } from '../../components/lesson/kit'
import { useDailyPlan } from '../../components/lesson/useDailyPlan'
import { deckLink } from '../../lib/dailySession'
import { lessonPath } from '../../lib/lessons'

const plural = (n: number, w: string) => `${n} ${n > 1 ? w.split(' ').map((p) => p + 's').join(' ') : w}`

/** /apprendre/session : la session du jour, étape par étape (leçon puis cartes). */
export default function DailySession() {
  const plan = useDailyPlan()
  const deck = deckLink(plan)
  const cards = plan.due.length + plan.fresh.length
  const pct = plan.goalMin ? plan.doneMin / plan.goalMin : 0
  const start = plan.lesson ? `${lessonPath(plan.lesson)}?session=1` : deck

  return (
    <div className="space-y-6">
      <header className="flex items-center gap-3">
        <Link to="/" aria-label="Retour à l’accueil" className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface-2">
          <Icon name="left" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Ma session du jour</h1>
          <p className="text-sm text-muted">Objectif : {plan.goalMin} min par jour</p>
        </div>
      </header>

      <section className="rounded-3xl border border-line bg-surface p-4 shadow-card" aria-label="Objectif du jour">
        <div className="mb-2 flex justify-between text-sm">
          <span className="font-semibold">Aujourd’hui</span>
          <span className="tabular-nums text-muted">
            {Math.round(Math.min(plan.doneMin, plan.goalMin))}/{plan.goalMin} min
          </span>
        </div>
        <ProgressBar value={pct} label="Objectif du jour" tone={pct >= 1 ? 'ok' : 'accent'} />
      </section>

      {plan.finished || !start ? (
        <section className="space-y-4 rounded-3xl bg-ok-soft p-6 text-center" role="status">
          <p className="text-5xl" aria-hidden="true">🎉</p>
          <h2 className="text-2xl font-bold">Fini pour aujourd’hui 🎉</h2>
          <p className="text-muted">Objectif atteint. Ta mémoire travaille aussi pendant la pause : reviens demain.</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Link to="/apprendre" className="inline-flex min-h-12 items-center justify-center rounded-2xl border border-line bg-surface px-5 font-semibold">
              Continuer le parcours
            </Link>
            <Link to="/deck?mix=1" className="inline-flex min-h-12 items-center justify-center rounded-2xl border border-line bg-surface px-5 font-semibold">
              Réviser en bonus
            </Link>
          </div>
        </section>
      ) : (
        <>
          <ol className="space-y-3" aria-label="Au programme">
            {plan.lesson && (
              <Item
                icon={<LIcon name="path" />}
                title={`Leçon : ${plan.lesson.lesson.title_fr || plan.lesson.lesson.title}`}
                hint={`Chapitre ${plan.lesson.chapter} · ${plan.lesson.lesson.minutes} min`}
                first
              />
            )}
            {plan.due.length > 0 && <Item icon={<Icon name="repeat" />} title={`${plural(plan.due.length, 'carte')} à revoir`} hint="Répétition espacée FSRS" first={!plan.lesson} />}
            {plan.fresh.length > 0 && (
              <Item icon={<LIcon name="spark" />} title={plural(plan.fresh.length, 'nouvelle carte')} hint="Des chapitres déjà appris" first={!plan.lesson && !plan.due.length} />
            )}
          </ol>
          <Link
            to={start}
            className="flex min-h-16 items-center justify-center gap-2 rounded-3xl bg-accent px-5 text-lg font-bold text-accent-fg shadow-card transition active:scale-[0.99]"
          >
            {plan.lesson ? 'Commencer par la leçon' : `Réviser ${plural(cards, 'carte')}`} · ~{Math.ceil(plan.estimatedMin)} min
            <Icon name="right" />
          </Link>
          {plan.lesson && deck && <p className="text-center text-sm text-muted">Les cartes suivront après la leçon.</p>}
        </>
      )}
    </div>
  )
}

function Item({ icon, title, hint, first = false }: { icon: ReactNode; title: string; hint: string; first?: boolean }) {
  return (
    <li className={`flex items-center gap-3 rounded-3xl border p-4 ${first ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}`}>
      <span className={`grid size-11 shrink-0 place-items-center rounded-2xl ${first ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-accent'}`}>{icon}</span>
      <span className="min-w-0">
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted">{hint}</span>
      </span>
    </li>
  )
}
