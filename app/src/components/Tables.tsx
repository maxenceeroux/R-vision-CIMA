import { useMemo, useState } from 'react'
import { PERIODS, RATES, annuityFactor, discountFactor, normalTable } from '../lib/tables'

type Tab = 'pv' | 'annuity' | 'normal'

export function ExamTables() {
  const [tab, setTab] = useState<Tab>('pv')
  const normal = useMemo(() => normalTable(), [])
  const tabs: { id: Tab; label: string }[] = [
    { id: 'pv', label: 'Valeur actuelle' },
    { id: 'annuity', label: 'VA cumulée' },
    { id: 'normal', label: 'Loi normale' },
  ]
  const th = 'sticky top-0 bg-surface-2 px-2 py-1.5 text-right font-semibold'
  const thLeft = 'sticky left-0 whitespace-nowrap bg-surface-2 px-2 py-1.5 text-left font-semibold'
  return (
    <div>
      <div role="tablist" className="mb-3 flex gap-2 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={(e) => {
              setTab(t.id)
              // sur mobile la barre d'onglets défile : garder l'onglet choisi visible
              e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
            }}
            className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-medium ${tab === t.id ? 'bg-accent text-accent-fg' : 'bg-surface-2'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab !== 'normal' ? (
        <>
          <p className="mb-2 text-sm text-muted">
            {tab === 'pv' ? 'Present value of $1 : (1 + r)⁻ⁿ' : 'Cumulative present value of $1 per annum : [1 − (1 + r)⁻ⁿ] / r'} · n = périodes, r = taux
          </p>
          <div className="max-h-[60dvh] overflow-auto rounded-xl border border-line">
            <table className="text-xs tabular-nums">
              <thead>
                <tr>
                  <th className={`${thLeft} z-20`}>n \ r</th>
                  {RATES.map((r) => (
                    <th key={r} className={th}>
                      {r}%
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PERIODS.map((n) => (
                  <tr key={n} className="odd:bg-surface even:bg-surface-2/50">
                    <th className={`${thLeft} z-10`}>{n}</th>
                    {RATES.map((r) => (
                      <td key={r} className="px-2 py-1 text-right">
                        {(tab === 'pv' ? discountFactor(r, n) : annuityFactor(r, n)).toFixed(3)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <>
          <p className="mb-2 text-sm text-muted">Aire sous la courbe normale entre la moyenne et z, avec z = (x − μ) / σ.</p>
          <div className="max-h-[60dvh] overflow-auto rounded-xl border border-line">
            <table className="text-xs tabular-nums">
              <thead>
                <tr>
                  <th className={`${thLeft} z-20`}>z</th>
                  {Array.from({ length: 10 }, (_, j) => (
                    <th key={j} className={th}>
                      0.0{j}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {normal.map((row) => (
                  <tr key={row.z} className="odd:bg-surface even:bg-surface-2/50">
                    <th className={`${thLeft} z-10`}>{row.z.toFixed(1)}</th>
                    {row.values.map((v, j) => (
                      <td key={j} className="px-2 py-1 text-right">
                        {v.toFixed(4)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
