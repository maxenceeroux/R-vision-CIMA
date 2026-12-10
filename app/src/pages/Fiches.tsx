import { Link } from 'react-router-dom'
import { CARDS, FICHES } from '../content/load'
import { useData } from '../state/store'
import { PageHeader, ProgressBar, toneFor } from '../components/ui'
import { Icon } from '../components/Icon'

export default function Fiches() {
  const data = useData()
  const p2 = FICHES.filter((f) => f.subject === 'P2')
  return (
    <div>
      <PageHeader title="Fiches" subtitle="L'essentiel de chaque chapitre P2, en deux écrans." />
      <ul className="grid gap-3 md:grid-cols-2">
        {p2.map((f) => {
          const cs = CARDS.filter((c) => c.subject === 'P2' && c.chapter === f.chapter)
          const ratio = cs.length ? cs.filter((c) => data.states[c.id]?.mastered).length / cs.length : 0
          return (
            <li key={f.chapter}>
              <Link
                to={`/fiches/p2/${f.chapter}`}
                className="flex h-full flex-col rounded-3xl border border-line bg-surface p-4 shadow-card transition hover:border-accent"
              >
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent-soft font-bold text-accent tabular-nums">{f.chapter}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold leading-snug">{f.title}</p>
                    <p className="text-sm text-muted">
                      Section {f.section || '?'} · {cs.length} carte{cs.length > 1 ? 's' : ''}
                    </p>
                  </div>
                  <Icon name="right" className="mt-2 text-muted" size={18} />
                </div>
                <div className="mt-auto pt-3">
                  <ProgressBar value={ratio} label={`Maîtrise du chapitre ${f.chapter}`} tone={toneFor(ratio)} />
                </div>
              </Link>
            </li>
          )
        })}
      </ul>
      {p2.length === 0 && <p className="text-muted">Aucune fiche disponible pour l'instant.</p>}
    </div>
  )
}
