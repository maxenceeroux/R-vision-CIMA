import { Link } from 'react-router-dom'
import { cardsOf, fichesOf } from '../content/load'
import { useSubject } from '../lib/subjects'
import { SubjectPicker } from '../components/SubjectPicker'
import { useData } from '../state/store'
import { PageHeader, ProgressBar, toneFor } from '../components/ui'
import { Icon } from '../components/Icon'

export default function Fiches() {
  const data = useData()
  const [subject, setSubject] = useSubject()
  const fiches = fichesOf(subject)
  const cards = cardsOf(subject)
  return (
    <div>
      <PageHeader title="Fiches" subtitle={`L'essentiel de chaque chapitre ${subject}, en deux écrans.`} />
      <div className="mb-4">
        <SubjectPicker value={subject} onChange={setSubject} />
      </div>
      <ul className="grid gap-3 md:grid-cols-2">
        {fiches.map((f) => {
          const cs = cards.filter((c) => c.chapter === f.chapter)
          const ratio = cs.length ? cs.filter((c) => data.states[c.id]?.mastered).length / cs.length : 0
          return (
            <li key={f.chapter}>
              <Link
                to={`/fiches/${subject.toLowerCase()}/${f.chapter}`}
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
      {fiches.length === 0 && <p className="text-muted">Aucune fiche {subject} disponible pour l'instant.</p>}
    </div>
  )
}
