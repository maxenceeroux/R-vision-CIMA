import { useEffect } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { isSubjectId, setSubject } from '../lib/subjects'
import { CARDS, FICHES } from '../content/load'
import { Markdown } from '../components/Markdown'
import { PageHeader } from '../components/ui'
import { Icon } from '../components/Icon'

export default function FicheView() {
  const { subject = 'p2', chapter = '' } = useParams()
  const ch = Number(chapter)
  // le retour vers /fiches garde la matière de la fiche consultée
  useEffect(() => {
    const id = subject.toUpperCase()
    if (isSubjectId(id)) setSubject(id)
  }, [subject])
  const fiche = FICHES.find((f) => f.subject === subject.toUpperCase() && f.chapter === ch)
  if (!fiche) return <Navigate to="/fiches" replace />
  const count = CARDS.filter((c) => c.subject === fiche.subject && c.chapter === ch).length
  const prev = FICHES.find((f) => f.subject === fiche.subject && f.chapter === ch - 1)
  const next = FICHES.find((f) => f.subject === fiche.subject && f.chapter === ch + 1)
  return (
    <article>
      <PageHeader back="/fiches" title={fiche.title} subtitle={`${fiche.subject} · Chapitre ${ch} · Section ${fiche.section}`} />
      <div className="rounded-3xl border border-line bg-surface p-5 shadow-card md:p-8">
        <Markdown>{fiche.body}</Markdown>
      </div>
      {count > 0 && (
        <Link
          to={`/deck?subject=${fiche.subject}&ch=${ch}`}
          className="sticky bottom-20 mt-6 flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-accent font-semibold text-accent-fg shadow-card md:bottom-6"
        >
          <Icon name="cards" /> Réviser ce chapitre ({count} carte{count > 1 ? 's' : ''})
        </Link>
      )}
      <nav className="mt-6 flex justify-between gap-3 text-sm" aria-label="Fiches voisines">
        {prev ? (
          <Link to={`/fiches/${subject}/${prev.chapter}`} className="flex items-center gap-1 rounded-xl p-2 text-muted hover:bg-surface-2">
            <Icon name="left" size={18} /> Ch. {prev.chapter}
          </Link>
        ) : (
          <span />
        )}
        {next && (
          <Link to={`/fiches/${subject}/${next.chapter}`} className="flex items-center gap-1 rounded-xl p-2 text-muted hover:bg-surface-2">
            Ch. {next.chapter} <Icon name="right" size={18} />
          </Link>
        )}
      </nav>
    </article>
  )
}
