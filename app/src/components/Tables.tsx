import { useMemo, useState } from 'react'
import { PERIODS, RATES, annuityFactor, discountFactor, normalTable } from '../lib/tables'
import { subjectConfig, type TableId } from '../lib/subjects'

type Tab = TableId

const LABELS: Record<Tab, string> = {
  pv: 'Valeur actuelle',
  annuity: 'VA cumulée',
  normal: 'Loi normale',
  f2formulas: 'Formules',
}

/** Formules fournies à l'examen F2 : reprise exacte de la fiche officielle CIMA (version juillet 2018). */
const F2_FORMULAS: { title: string; rows: [string, string][] }[] = [
  {
    title: 'DVM (dividend valuation model)',
    rows: [
      ['Share price', 'P0 = d1 / (ke − g)'],
      ['Cost of equity', 'ke = d1 / P0 + g'],
      ['Growth (retention)', 'g = r × b'],
      ['Growth (past dividends)', 'g = ⁿ√(latest dividend / past dividend) − 1'],
    ],
  },
  {
    title: 'Cost of irredeemable debt',
    rows: [['After-tax cost of debt', 'Kd = I (1 − t) / P0']],
  },
  {
    title: 'WACC',
    rows: [['Weighted average cost of capital', 'WACC = keg × [VE / (VE + VD)] + kd (1 − t) × [VD / (VE + VD)]']],
  },
]

export function ExamTables({ subject = 'P2' }: { subject?: string }) {
  const available = subjectConfig(subject).tables
  const [chosen, setTab] = useState<Tab>(available[0] ?? 'pv')
  const tab: Tab = available.includes(chosen) ? chosen : (available[0] ?? 'pv')
  const normal = useMemo(() => normalTable(), [])
  const tabs = available.map((id) => ({ id, label: LABELS[id] }))
  if (!available.length) return <p className="text-muted">Aucune table fournie pour cette matière.</p>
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
      {tab === 'f2formulas' ? (
        <div className="max-h-[60dvh] space-y-4 overflow-auto">
          {F2_FORMULAS.map((g) => (
            <section key={g.title}>
              <h3 className="mb-2 text-sm font-semibold">{g.title}</h3>
              <table className="w-full text-sm">
                <tbody>
                  {g.rows.map(([k, v]) => (
                    <tr key={k} className="border-t border-line align-top">
                      <th className="py-1.5 pr-3 text-left font-normal text-muted">{k}</th>
                      <td className="py-1.5 font-mono text-xs">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
          <p className="text-xs text-muted">d = dividende, i = intérêt, t = taux d'impôt, r = taux, VE / VD = valeurs de marché des capitaux propres / dette.</p>
        </div>
      ) : tab !== 'normal' ? (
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
