import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { QuestionLang } from '../../content/types'
import { AnswerInput, QuestionText } from '../Answer'
import { Markdown } from '../Markdown'
import { Icon } from '../Icon'
import { checkAnswer, type Response } from '../../lib/scoring'
import { questionCard, type LessonQuestion } from '../../lib/lessons'
import { haptic } from '../../lib/haptics'
import { ActionBar, BigButton, Kbd, LIcon, pick, useEnter } from './kit'

export type QuestionKind = 'pretest' | 'check' | 'case' | 'quiz'

const PRAISE = ['Bravo !', 'Exactement !', 'Bien vu !', 'Parfait !', 'Excellent !']

function filled(r: Response | null): boolean {
  if (!r) return false
  return r.kind === 'numeric' ? r.raw.trim().length > 0 : r.indexes.length > 0
}

/**
 * Question de leçon : réponse, validation, feedback immédiat + explication.
 * Le pretest est présenté comme « Devine ! » : une erreur n'est jamais pénalisée.
 */
export function QuestionStep({
  q,
  id,
  kind,
  lang,
  scenario,
  label,
  onDone,
}: {
  q: LessonQuestion
  id: string
  kind: QuestionKind
  lang: QuestionLang
  scenario?: { en: string; fr?: string }
  label?: string
  onDone: (correct: boolean) => void
}) {
  const card = useMemo(() => questionCard(q, id), [q, id])
  const [response, setResponse] = useState<Response | null>(null)
  const [result, setResult] = useState<boolean | null>(null)
  const revealed = result !== null
  const praise = useMemo(() => PRAISE[Math.floor(Math.random() * PRAISE.length)], [])

  function validate() {
    if (revealed || !filled(response)) return
    const ok = checkAnswer(card, response)
    setResult(ok)
    haptic(ok ? 'success' : kind === 'pretest' ? 'tap' : 'error')
  }
  function next() {
    if (result !== null) onDone(result)
  }
  useEnter(() => (revealed ? next() : validate()))

  // Raccourcis 1-8 pour choisir une option (desktop)
  useEffect(() => {
    if (revealed || q.qtype === 'numeric') return
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      const i = Number(e.key) - 1
      if (!Number.isInteger(i) || i < 0 || i >= (q.options?.length ?? 0)) return
      setResponse((prev) => {
        const cur = prev?.kind === 'choice' ? prev.indexes : []
        if (q.qtype === 'multi') return { kind: 'choice', indexes: cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i].sort() }
        return { kind: 'choice', indexes: [i] }
      })
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [revealed, q])

  const fr = lang === 'fr'
  const expl = pick(lang, q.explanation_en, q.explanation_fr)
  const other = fr ? (q.explanation_fr ? q.explanation_en : '') : q.explanation_fr
  const pretest = kind === 'pretest'
  const tone = !revealed ? 'none' : result ? 'ok' : pretest ? 'info' : 'bad'

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 space-y-4">
        {pretest ? (
          <div className="flex items-center gap-2">
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-warn-soft px-3 py-1 text-sm font-bold text-warn">
              <LIcon name="bulb" size={16} /> Devine !
            </span>
            <span className="text-sm text-muted">Aucune pénalité : essayer avant d’apprendre aide à retenir.</span>
          </div>
        ) : label ? (
          <p className="text-sm font-semibold uppercase tracking-wide text-accent">{label}</p>
        ) : null}

        {scenario && (
          <div className="rounded-3xl border border-line bg-surface-2 p-4" lang={fr && scenario.fr ? 'fr' : 'en'}>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Cas pratique</p>
            <Markdown className="text-[15px]">{pick(lang, scenario.en, scenario.fr)}</Markdown>
          </div>
        )}

        <QuestionText card={card} lang={lang} />
        <AnswerInput
          card={card}
          response={response}
          onChange={setResponse}
          onSubmit={validate}
          reveal={revealed}
          idPrefix={id}
          lang={lang}
        />
      </div>

      <ActionBar tone={tone}>
        <AnimatePresence initial={false}>
          {revealed && (
            <motion.div
              key="fb"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-3 space-y-2"
              role="status"
              aria-live="polite"
            >
              <p className={`flex items-center gap-2 text-lg font-bold ${result ? 'text-ok' : pretest ? 'text-accent' : 'text-bad'}`}>
                {result ? <Icon name="check" /> : pretest ? <LIcon name="bulb" /> : <Icon name="close" />}
                {result ? praise : pretest ? 'Bien essayé ! Voici la réponse.' : 'Pas tout à fait. On retient :'}
              </p>
              {expl && <Markdown className="text-[15px]">{expl}</Markdown>}
              {other && (
                <details className="text-sm text-muted">
                  <summary className="cursor-pointer font-semibold">{fr ? 'In English' : 'Aide en français'}</summary>
                  <Markdown className="pt-1">{other}</Markdown>
                </details>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        {revealed ? (
          <BigButton onClick={next} variant={result ? 'ok' : pretest ? 'primary' : 'bad'}>
            Continuer <Kbd>Entrée</Kbd>
          </BigButton>
        ) : (
          <BigButton onClick={validate} disabled={!filled(response)}>
            Valider <Kbd>Entrée</Kbd>
          </BigButton>
        )}
      </ActionBar>
    </div>
  )
}
