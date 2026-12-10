import { Link } from 'react-router-dom'
import { PageHeader, Panel } from '../../components/ui'
import { Icon } from '../../components/Icon'
import { MCS_TASKS, loadAttempt, selfScore } from './tasks'

export default function McsList() {
  return (
    <div className="space-y-5">
      <PageHeader back="/examen" title="Entraînement MCS" subtitle="Exercices rédigés chronométrés, barème et réponse modèle." />
      <Panel>
        <p className="text-sm text-muted">
          Lis le contexte, lance le minuteur et rédige ta réponse (sauvegardée sur cet appareil). À la fin, compare-toi à la réponse modèle et
          coche chaque point du barème que ta copie couvre vraiment. Le jour J : 3 heures, seuil 80/150, et une tâche soumise est verrouillée.
        </p>
      </Panel>
      {MCS_TASKS.length === 0 ? (
        <p className="text-muted">Les exercices MCS sont en préparation : ils apparaîtront ici dès leur publication.</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {MCS_TASKS.map((t, i) => {
            const a = loadAttempt(t.id)
            const status = a.submittedAt
              ? `Fait · ${selfScore(t, a.checked)}/${t.totalMarks}`
              : a.startedAt
                ? 'En cours'
                : a.draft
                  ? 'Brouillon'
                  : null
            return (
              <li key={t.id}>
                <Link
                  to={`/mcs/${encodeURIComponent(t.id)}`}
                  className="flex h-full items-start gap-3 rounded-3xl border border-line bg-surface p-4 shadow-card transition hover:border-accent"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent-soft font-bold text-accent tabular-nums">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold leading-snug">{t.title}</p>
                    {t.title_fr && t.title_fr !== t.title && <p className="text-sm text-muted">{t.title_fr}</p>}
                    <p className="mt-1 text-sm text-muted">
                      {t.minutes} min{t.totalMarks ? ` · ${t.totalMarks} points` : ''}
                      {t.activity ? ` · activité ${t.activity}` : ''}
                      {status && <span className="font-medium text-accent"> · {status}</span>}
                    </p>
                  </div>
                  <Icon name="right" className="mt-2 text-muted" size={18} />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
