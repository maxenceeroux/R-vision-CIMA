import { useEffect } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { ProgressBar } from '../../components/ui'
import { PathMap } from '../../components/lesson/PathMap'
import { useCurrentSubject } from '../../components/lesson/useDailyPlan'
import { ALL_SUBJECTS, SUBJECT_NAMES, buildPath, lessonPath, nextLesson, pathProgress, subjectsWithLessons, usingLessonFixtures } from '../../lib/lessons'
import { setLastSubject, useLessonProgress } from '../../lib/lessonProgress'

/** /apprendre et /apprendre/:subject : choix de la matière puis carte du parcours. */
export default function LearnHome() {
  const { subject: param } = useParams()
  const fallback = useCurrentSubject()
  const progress = useLessonProgress()
  const available = subjectsWithLessons()
  const subject = (param ?? fallback).toUpperCase()

  useEffect(() => {
    if (available.includes(subject)) setLastSubject(subject)
  }, [subject]) // eslint-disable-line react-hooks/exhaustive-deps

  if (param && !available.includes(subject)) return <Navigate to="/apprendre" replace />

  const path = buildPath(subject, progress.lessons)
  const { done, total } = pathProgress(subject, progress.lessons)
  const next = nextLesson(subject, progress.lessons)
  const resumed = next && progress.resume[next.lesson.id]

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Apprendre</h1>
        <p className="text-sm text-muted">Des leçons de 5 minutes, dans l’ordre. On apprend d’abord, on révise ensuite.</p>
      </header>

      <nav aria-label="Matières" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {ALL_SUBJECTS.map((s) => {
          const on = available.includes(s)
          const active = s === subject
          return on ? (
            <Link
              key={s}
              to={`/apprendre/${s.toLowerCase()}`}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-11 shrink-0 items-center rounded-full px-4 font-semibold transition ${active ? 'bg-accent text-accent-fg' : 'border border-line bg-surface hover:border-accent'}`}
            >
              {s}
            </Link>
          ) : (
            <span key={s} aria-disabled="true" title="Bientôt" className="flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-dashed border-line px-4 text-muted">
              {s} <span className="text-xs">· bientôt</span>
            </span>
          )
        })}
      </nav>

      {usingLessonFixtures && (
        <p className="rounded-2xl bg-warn-soft px-4 py-3 text-sm text-warn" role="note">
          Leçons de démonstration : le contenu des chapitres arrive bientôt.
        </p>
      )}

      {total > 0 ? (
        <section className="rounded-3xl border border-line bg-surface p-4 shadow-card" aria-label="Avancement">
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-semibold">
              {subject} · {SUBJECT_NAMES[subject] ?? ''}
            </p>
            <p className="text-sm tabular-nums text-muted">
              {done}/{total} leçons
            </p>
          </div>
          <div className="mt-2">
            <ProgressBar value={done / total} label={`Parcours ${subject}`} tone={done === total ? 'ok' : 'accent'} />
          </div>
          {next ? (
            <Link
              to={lessonPath(next)}
              className="mt-4 flex min-h-14 items-center gap-3 rounded-2xl bg-accent px-4 font-bold text-accent-fg transition active:scale-[0.99]"
            >
              <span className="min-w-0 flex-1 truncate">
                {resumed ? 'Reprendre' : done ? 'Continuer' : 'Commencer'} : {next.lesson.title_fr || next.lesson.title}
              </span>
              <Icon name="right" />
            </Link>
          ) : (
            <p className="mt-3 font-semibold text-ok">Parcours terminé ! Place aux révisions et aux examens blancs.</p>
          )}
        </section>
      ) : (
        <p className="rounded-3xl border border-dashed border-line p-6 text-center text-muted">Aucune leçon pour cette matière pour l’instant.</p>
      )}

      <PathMap path={path} resume={progress.resume} autoScroll={done > 0} />
    </div>
  )
}
