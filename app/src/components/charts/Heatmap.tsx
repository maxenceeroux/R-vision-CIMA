export interface HeatDay {
  key: string
  date: Date
  count: number
  level: 0 | 1 | 2 | 3 | 4
}

const LEVEL = ['bg-surface-2', 'bg-accent/25', 'bg-accent/50', 'bg-accent/75', 'bg-accent']
const ROWS = ['L', '', 'M', '', 'V', '', 'D']

/** Grille d'activité type GitHub : colonnes = semaines (lundi en haut). */
export function Heatmap({ days, label }: { days: HeatDay[]; label: string }) {
  const lead = days.length ? (days[0].date.getDay() + 6) % 7 : 0
  const cells: (HeatDay | null)[] = [...Array<null>(lead).fill(null), ...days]
  const fmt = (d: Date) => d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
  return (
    <figure className="flex flex-col gap-2" aria-label={label}>
      <div className="flex gap-1.5">
        <div className="grid grid-rows-7 gap-1 text-[10px] leading-none text-muted" aria-hidden="true">
          {ROWS.map((r, i) => (
            <span key={i} className="flex size-5 items-center sm:size-6">
              {r}
            </span>
          ))}
        </div>
        <div className="grid grid-flow-col grid-rows-7 gap-1" role="list">
          {cells.map((d, i) =>
            d ? (
              <div
                key={d.key}
                role="listitem"
                title={`${fmt(d.date)} : ${d.count} question${d.count > 1 ? 's' : ''}`}
                aria-label={`${fmt(d.date)} : ${d.count} question${d.count > 1 ? 's' : ''}`}
                className={`size-5 rounded-[5px] sm:size-6 ${LEVEL[d.level]} ${i === cells.length - 1 ? 'ring-2 ring-fg/40' : ''}`}
              />
            ) : (
              <div key={`pad-${i}`} className="size-5 sm:size-6" aria-hidden="true" />
            ),
          )}
        </div>
      </div>
      <figcaption className="flex items-center gap-1.5 text-[11px] text-muted">
        Moins
        {LEVEL.map((c) => (
          <span key={c} className={`size-3 rounded-[3px] ${c}`} aria-hidden="true" />
        ))}
        Plus
      </figcaption>
    </figure>
  )
}
