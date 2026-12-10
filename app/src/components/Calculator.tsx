import { useState } from 'react'
import { evaluate } from '../lib/calc'

const KEYS = ['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', '.', '^', '=']

export function Calculator() {
  const [expr, setExpr] = useState('')
  const [result, setResult] = useState<string>('0')
  const [error, setError] = useState(false)

  function compute(e = expr) {
    try {
      const v = evaluate(e)
      const s = String(Math.round(v * 1e10) / 1e10)
      setResult(s)
      setError(false)
      return s
    } catch {
      setError(true)
      return null
    }
  }

  function press(k: string) {
    if (k === 'C') {
      setExpr('')
      setResult('0')
      setError(false)
    } else if (k === '=') {
      const s = compute()
      if (s !== null) setExpr(s)
    } else setExpr((x) => x + k)
  }

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-surface-2 p-3 text-right">
        <input
          aria-label="Expression"
          // focus direct au clavier sur ordinateur, sans ouvrir le clavier virtuel sur mobile
          data-autofocus={typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches ? '' : undefined}
          value={expr}
          onChange={(e) => setExpr(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              press('=')
            }
          }}
          inputMode="decimal"
          className="w-full bg-transparent text-right text-lg tabular-nums outline-none"
          placeholder="0"
        />
        <p className={`text-3xl font-bold tabular-nums ${error ? 'text-bad' : ''}`} aria-live="polite">
          {error ? 'Erreur' : result}
        </p>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => press(k)}
            className={`min-h-12 rounded-xl text-lg font-semibold transition active:scale-95 ${
              k === '=' ? 'bg-accent text-accent-fg' : /[÷×−+^()C]/.test(k) ? 'bg-accent-soft text-accent' : 'bg-surface-2'
            }`}
            aria-label={k === 'C' ? 'Effacer' : k === '^' ? 'Puissance' : k}
          >
            {k}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted">Astuce : 1.1^-3 pour un facteur d'actualisation, 15% = 0,15.</p>
    </div>
  )
}
