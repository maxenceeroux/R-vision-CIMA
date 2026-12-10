import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { Icon } from '../Icon'
import { lessonPath, type PathChapter } from '../../lib/lessons'
import { LIcon, Stars } from './kit'

/** Décalage horizontal en zigzag (px), façon Duolingo. */
const OFFSETS = [0, 44, 66, 44, 0, -44, -66, -44]

export function PathMap({ path, resume, autoScroll = true }: { path: PathChapter[]; resume: Record<string, unknown>; autoScroll?: boolean }) {
  const currentRef = useRef<HTMLAnchorElement>(null)
  const reduce = useReducedMotion()
  useEffect(() => {
    if (autoScroll) currentRef.current?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
  }, [autoScroll, reduce])

  return (
    <ol className="space-y-8" aria-label="Parcours">
      {path.map((pc) => {
        const ch = pc.chapter
        return (
          <li key={ch.chapter}>
            <div className={`flex items-center gap-3 rounded-3xl p-4 ${pc.crown ? 'bg-accent text-accent-fg' : 'border border-line bg-surface'} shadow-card`}>
              <div className="min-w-0 flex-1">
                <p className={`text-xs font-semibold uppercase tracking-wide ${pc.crown ? 'opacity-80' : 'text-muted'}`}>
                  Chapitre {ch.chapter}
                  {ch.section ? ` · section ${ch.section}` : ''} · {pc.done}/{pc.nodes.length}
                </p>
                <h2 className="font-bold leading-snug">{ch.title_fr || ch.title}</h2>
                {ch.title_fr && <p className={`text-sm ${pc.crown ? 'opacity-80' : 'text-muted'}`} lang="en">{ch.title}</p>}
              </div>
              {pc.crown && (
                <span title={pc.goldCrown ? 'Couronne d’or : tout à 3 étoiles' : 'Chapitre terminé'}>
                  <LIcon name="crown" size={32} filled className={pc.goldCrown ? 'text-amber-300' : 'opacity-90'} />
                  <span className="sr-only">{pc.goldCrown ? 'Couronne d’or' : 'Chapitre terminé'}</span>
                </span>
              )}
            </div>

            <ul className="mt-6 flex flex-col items-center gap-6">
              {pc.nodes.map((n) => {
                const x = OFFSETS[n.index % OFFSETS.length]
                const title = n.lesson.title_fr || n.lesson.title
                const isCurrent = n.status === 'current'
                const started = !!resume[n.lesson.id]
                const circle =
                  n.status === 'done'
                    ? 'bg-accent text-accent-fg shadow-[0_6px_0_0_color-mix(in_oklab,var(--accent)_60%,black)]'
                    : isCurrent
                      ? 'bg-accent text-accent-fg shadow-[0_6px_0_0_color-mix(in_oklab,var(--accent)_60%,black)] ring-4 ring-accent/30 ring-offset-4 ring-offset-bg'
                      : 'bg-surface-2 text-muted shadow-[0_6px_0_0_var(--line)]'
                const inner = (
                  <>
                    <span className={`relative grid size-18 place-items-center rounded-full transition active:translate-y-1 ${circle}`}>
                      {n.status === 'done' ? <Icon name="check" size={32} /> : isCurrent ? <LIcon name="play" size={30} filled /> : <LIcon name="lock" size={26} />}
                      {isCurrent && !reduce && (
                        <motion.span
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full border-4 border-accent"
                          animate={{ scale: [1, 1.25], opacity: [0.6, 0] }}
                          transition={{ duration: 1.6, repeat: Infinity }}
                        />
                      )}
                    </span>
                    {n.status === 'done' && <Stars value={n.stars} className="mt-2" />}
                    <span className={`mt-1 max-w-44 text-center text-sm font-semibold leading-tight ${n.status === 'locked' ? 'text-muted' : ''}`}>{title}</span>
                    {isCurrent && (
                      <span className="mt-1 rounded-full bg-accent-soft px-3 py-0.5 text-xs font-bold text-accent">
                        {started ? 'Reprendre' : 'Commencer'} · {n.lesson.minutes} min
                      </span>
                    )}
                  </>
                )
                const label = `${title} : ${n.status === 'done' ? `terminée, ${n.stars} étoile${n.stars > 1 ? 's' : ''}` : isCurrent ? (started ? 'en cours, reprendre' : 'à faire') : 'verrouillée'}`
                return (
                  <li key={n.lesson.id} style={{ transform: `translateX(${x}px)` }}>
                    {n.status === 'locked' ? (
                      <span className="flex cursor-not-allowed flex-col items-center opacity-70" aria-label={label} role="img">
                        {inner}
                      </span>
                    ) : (
                      <Link
                        ref={isCurrent ? currentRef : undefined}
                        to={lessonPath(n)}
                        aria-label={label}
                        className="flex flex-col items-center rounded-3xl p-1"
                      >
                        {inner}
                      </Link>
                    )}
                  </li>
                )
              })}
            </ul>
          </li>
        )
      })}
    </ol>
  )
}
