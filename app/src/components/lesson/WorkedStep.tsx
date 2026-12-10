import { useState } from 'react'
import { motion } from 'motion/react'
import type { QuestionLang } from '../../content/types'
import { Markdown } from '../Markdown'
import { Icon } from '../Icon'
import { formatNumber } from '../../lib/scoring'
import { checkBlank, type WorkedRow } from '../../lib/lessons'
import { haptic } from '../../lib/haptics'
import { ActionBar, BigButton, Kbd, pick, useEnter } from './kit'

type RowState = { input: string; tries: number; solved: boolean; gaveUp: boolean }

const fmt = (r: WorkedRow) => formatNumber(r.value, r.unit)

/**
 * Exemple guidé : révélation ligne par ligne. Les lignes `blank` demandent la valeur
 * (tolérance), avec réponse montrée après 2 essais. Aucune pénalité bloquante.
 */
export function WorkedStep({
  title,
  context,
  rows,
  lang,
  onDone,
}: {
  title: string
  context?: string
  rows: WorkedRow[]
  lang: QuestionLang
  onDone: (correct: number, wrong: number) => void
}) {
  const [shown, setShown] = useState(1)
  const [st, setSt] = useState<RowState[]>(() => rows.map(() => ({ input: '', tries: 0, solved: false, gaveUp: false })))
  const [shake, setShake] = useState(0)
  const cur = shown - 1
  const row = rows[cur]
  const needsInput = !!row.blank && !st[cur].solved && !st[cur].gaveUp
  const last = shown >= rows.length

  function patch(i: number, p: Partial<RowState>) {
    setSt((s) => s.map((x, j) => (j === i ? { ...x, ...p } : x)))
  }

  function check() {
    const s = st[cur]
    if (!s.input.trim()) return
    if (checkBlank(s.input, row)) {
      patch(cur, { solved: true })
      haptic('success')
    } else {
      const tries = s.tries + 1
      patch(cur, { tries, gaveUp: tries >= 2 })
      setShake((n) => n + 1)
      haptic('error')
    }
  }
  function advance() {
    if (needsInput) return check()
    if (!last) setShown((n) => n + 1)
    else {
      const blanks = st.filter((_, i) => rows[i].blank)
      onDone(blanks.filter((b) => b.solved && b.tries === 0).length, blanks.filter((b) => b.tries > 0).length)
    }
  }
  useEnter(advance)

  const fr = lang === 'fr'
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 space-y-4">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">Exemple guidé</p>
        <h2 className="text-xl font-bold">{title}</h2>
        {context && <Markdown className="text-[15px]">{context}</Markdown>}

        <ol className="space-y-2" aria-label="Étapes du calcul">
          {rows.slice(0, shown).map((r, i) => {
            const s = st[i]
            const ask = r.blank && !s.solved && !s.gaveUp
            return (
              <motion.li
                key={i}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`rounded-2xl border p-3 ${i === cur ? 'border-accent bg-surface shadow-card' : 'border-line bg-surface'}`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="font-semibold" lang={fr && r.label_fr ? 'fr' : 'en'}>
                    <span className="mr-2 text-muted tabular-nums">{i + 1}.</span>
                    {pick(lang, r.label, r.label_fr)}
                  </span>
                  {!ask && (
                    <span className={`font-bold tabular-nums ${r.blank ? (s.solved ? 'text-ok' : 'text-warn') : ''}`}>
                      {r.blank && s.solved && <Icon name="check" size={16} className="mr-1 inline" />}
                      {fmt(r)}
                    </span>
                  )}
                </div>
                {r.formula && <p className="mt-1 font-mono text-sm text-muted">{r.formula}{ask ? ' = ?' : ` = ${fmt(r)}`}</p>}
                {ask && (
                  <motion.form
                    key={shake}
                    animate={shake ? { x: [0, -8, 8, -5, 5, 0] } : undefined}
                    transition={{ duration: 0.35 }}
                    className="mt-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      check()
                    }}
                  >
                    <label htmlFor={`blank-${i}`} className="sr-only">
                      Valeur de « {pick(lang, r.label, r.label_fr)} »
                    </label>
                    <div className="flex items-center gap-2 rounded-xl border-2 border-line bg-bg px-3 focus-within:border-accent">
                      {r.unit === '$' && <span className="text-muted">$</span>}
                      <input
                        id={`blank-${i}`}
                        autoFocus
                        inputMode="decimal"
                        autoComplete="off"
                        enterKeyHint="done"
                        value={s.input}
                        onChange={(e) => patch(i, { input: e.target.value })}
                        placeholder="À toi !"
                        className="no-focus-ring min-h-12 w-full bg-transparent text-lg font-semibold tabular-nums outline-none"
                      />
                      {r.unit && r.unit !== '$' && <span className="text-muted">{r.unit}</span>}
                    </div>
                    {s.tries === 1 && <p className="mt-1 text-sm font-medium text-bad" role="alert">Pas encore. Relis la formule et réessaie.</p>}
                  </motion.form>
                )}
                {r.blank && s.gaveUp && !s.solved && (
                  <p className="mt-1 text-sm text-warn" role="status">
                    La bonne valeur est {fmt(r)}. On continue.
                  </p>
                )}
                {!ask && r.explain_fr && <p className="mt-1 text-sm text-muted" lang="fr">{r.explain_fr}</p>}
              </motion.li>
            )
          })}
        </ol>
      </div>

      <ActionBar>
        <BigButton onClick={advance} disabled={needsInput && !st[cur].input.trim()}>
          {needsInput ? 'Vérifier' : last ? 'Continuer' : 'Ligne suivante'} <Kbd>Entrée</Kbd>
        </BigButton>
      </ActionBar>
    </div>
  )
}
