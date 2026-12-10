import type { Card } from '../content/types'
import { formatNumber, parseNumeric, type Response } from '../lib/scoring'
import { Icon } from './Icon'
import { Markdown } from './Markdown'

const LETTERS = 'ABCDEFGH'

export function QuestionText({ card, small = false }: { card: Card; small?: boolean }) {
  return (
    <div className={small ? 'text-sm text-muted' : 'text-[17px] leading-relaxed md:text-lg'}>
      <Markdown>{card.question}</Markdown>
      {card.type === 'multi' && !small && (
        <p className="mt-2 text-sm font-medium text-accent">Plusieurs réponses possibles ({card.answer.length})</p>
      )}
    </div>
  )
}

/**
 * Saisie de la réponse (QCM, multi, numérique, vrai/faux).
 * En mode `reveal`, affiche la correction : bonne réponse en vert, erreur en rouge.
 */
export function AnswerInput({
  card,
  response,
  onChange,
  onSubmit,
  reveal = false,
  disabled = false,
  idPrefix = 'ans',
}: {
  card: Card
  response: Response | null
  onChange?: (r: Response) => void
  onSubmit?: () => void
  reveal?: boolean
  disabled?: boolean
  idPrefix?: string
}) {
  if (card.type === 'numeric') {
    const raw = response?.kind === 'numeric' ? response.raw : ''
    const expected = card.answer[0]
    if (reveal) {
      const v = parseNumeric(raw)
      const ok = v !== null && Math.abs(v - expected) <= (card.tolerance ?? 0) + 1e-9 * Math.max(1, Math.abs(expected))
      return (
        <div className="space-y-2">
          <div className={`rounded-2xl border px-4 py-3 ${ok ? 'border-ok/40 bg-ok-soft' : 'border-bad/40 bg-bad-soft'}`}>
            <p className="text-xs font-medium uppercase tracking-wide text-muted">Ta réponse</p>
            <p className={`text-lg font-semibold tabular-nums ${ok ? 'text-ok' : 'text-bad'}`}>{raw.trim() ? raw : 'aucune'}</p>
          </div>
          {!ok && (
            <div className="rounded-2xl border border-ok/40 bg-ok-soft px-4 py-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">Bonne réponse</p>
              <p className="text-lg font-semibold tabular-nums text-ok">
                {formatNumber(expected, card.unit)}
                {card.tolerance ? <span className="ml-2 text-sm font-normal text-muted">(± {card.tolerance})</span> : null}
              </p>
            </div>
          )}
        </div>
      )
    }
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit?.()
        }}
      >
        <label htmlFor={`${idPrefix}-num`} className="mb-1.5 block text-sm font-medium text-muted">
          Ta réponse{card.unit ? ` (${card.unit})` : ''}
        </label>
        <div className="flex items-center gap-2 rounded-2xl border-2 border-line bg-surface px-4 focus-within:border-accent">
          {card.unit === '$' && <span className="text-lg text-muted">$</span>}
          <input
            id={`${idPrefix}-num`}
            type="text"
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            disabled={disabled}
            value={raw}
            onChange={(e) => onChange?.({ kind: 'numeric', raw: e.target.value })}
            className="min-h-14 w-full bg-transparent text-xl font-semibold tabular-nums outline-none"
            placeholder="0"
          />
          {card.unit && card.unit !== '$' && <span className="text-lg text-muted">{card.unit}</span>}
        </div>
        <p className="mt-1.5 text-xs text-muted">Signe moins autorisé. Virgule ou point pour les décimales.</p>
      </form>
    )
  }

  const options = card.options ?? []
  const selected = response?.kind === 'choice' ? response.indexes : []
  const multi = card.type === 'multi'

  function toggle(i: number) {
    if (disabled || reveal) return
    let next: number[]
    if (multi) next = selected.includes(i) ? selected.filter((x) => x !== i) : [...selected, i].sort()
    else next = [i]
    onChange?.({ kind: 'choice', indexes: next })
  }

  return (
    <div role={multi ? 'group' : 'radiogroup'} aria-label="Options de réponse" className={card.type === 'truefalse' ? 'grid grid-cols-2 gap-2' : 'space-y-2'}>
      {options.map((opt, i) => {
        const isSel = selected.includes(i)
        const isRight = card.answer.includes(i)
        let cls = 'border-line bg-surface hover:border-accent/60'
        let badge = 'bg-surface-2 text-muted'
        if (!reveal && isSel) {
          cls = 'border-accent bg-accent-soft'
          badge = 'bg-accent text-accent-fg'
        }
        if (reveal && isRight) {
          cls = 'border-ok bg-ok-soft'
          badge = 'bg-ok text-white dark:text-black'
        } else if (reveal && isSel) {
          cls = 'border-bad bg-bad-soft'
          badge = 'bg-bad text-white dark:text-black'
        } else if (reveal) cls = 'border-line bg-surface opacity-70'
        return (
          <button
            key={i}
            type="button"
            role={multi ? 'checkbox' : 'radio'}
            aria-checked={isSel}
            disabled={disabled}
            onClick={() => toggle(i)}
            className={`flex min-h-14 w-full items-center gap-3 rounded-2xl border-2 px-3 py-2.5 text-left transition ${cls} ${reveal ? 'cursor-default' : ''}`}
          >
            <span className={`grid size-8 shrink-0 place-items-center ${multi ? "rounded-lg" : "rounded-full"} text-sm font-bold ${badge}`}>
              {reveal && isRight ? <Icon name="check" size={18} /> : reveal && isSel ? <Icon name="close" size={16} /> : LETTERS[i]}
            </span>
            <span className="min-w-0 flex-1 text-[15px] leading-snug">
              <Markdown>{opt}</Markdown>
            </span>
            {reveal && isSel && <span className="sr-only">(ta réponse)</span>}
            {reveal && isRight && <span className="sr-only">(bonne réponse)</span>}
          </button>
        )
      })}
    </div>
  )
}

export function Explanation({ card }: { card: Card }) {
  return (
    <div className="space-y-3">
      <div>
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Explanation</h3>
        <Markdown className="text-[15px]">{card.explanation_en}</Markdown>
      </div>
      {card.explanation_fr && (
        <details className="group rounded-2xl bg-surface-2 px-4 py-2">
          <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between text-sm font-semibold">
            Aide en français
            <Icon name="right" size={18} className="transition group-open:rotate-90" />
          </summary>
          <Markdown className="pb-2 text-[15px]">{card.explanation_fr}</Markdown>
        </details>
      )}
      {card.trap && (
        <div className="rounded-2xl border border-warn/30 bg-warn-soft px-4 py-3 text-[15px]">
          <p className="mb-0.5 text-xs font-semibold uppercase tracking-wide text-warn">Piège classique</p>
          <Markdown>{card.trap}</Markdown>
        </div>
      )}
    </div>
  )
}
