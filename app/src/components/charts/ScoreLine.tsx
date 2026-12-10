export interface ScorePoint {
  id: string
  date: string
  value: number
}

const W = 320
const H = 150
const PAD = { l: 30, r: 12, t: 10, b: 22 }

function fmt(d: string): string {
  return new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

/** Courbe des scores (0-max) avec ligne de seuil. SVG pur, responsive via viewBox. */
export function ScoreLine({ points, max = 150, pass = 100, label }: { points: ScorePoint[]; max?: number; pass?: number; label: string }) {
  const iw = W - PAD.l - PAD.r
  const ih = H - PAD.t - PAD.b
  const x = (i: number) => PAD.l + (points.length < 2 ? iw / 2 : (i * iw) / (points.length - 1))
  const y = (v: number) => PAD.t + ih - (Math.max(0, Math.min(max, v)) / max) * ih
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  const area = points.length > 1 ? `${line} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z` : ''
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
      {[0, 50, 150].map((g) => (
        <g key={g}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(g)} y2={y(g)} className="stroke-line" strokeWidth={1} />
          <text x={PAD.l - 6} y={y(g)} textAnchor="end" dominantBaseline="middle" className="fill-muted text-[9px] tabular-nums">
            {g}
          </text>
        </g>
      ))}
      <line x1={PAD.l} x2={W - PAD.r} y1={y(pass)} y2={y(pass)} strokeDasharray="4 4" strokeWidth={1.5} className="stroke-ok" />
      <text x={PAD.l - 6} y={y(pass)} textAnchor="end" dominantBaseline="middle" className="fill-ok text-[9px] font-semibold">
        {pass}
      </text>
      {area && <path d={area} className="fill-accent/10" />}
      {points.length > 1 && <path d={line} fill="none" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" className="stroke-accent" />}
      {points.map((p, i) => (
        <circle key={p.id} cx={x(i)} cy={y(p.value)} r={4} strokeWidth={2} className={`${p.value >= pass ? 'fill-ok' : 'fill-accent'} stroke-surface`}>
          <title>{`${fmt(p.date)} : ${p.value}/${max}`}</title>
        </circle>
      ))}
      {points.length > 0 && (
        <>
          <text x={x(0)} y={H - 6} textAnchor={points.length > 1 ? 'start' : 'middle'} className="fill-muted text-[9px]">
            {fmt(points[0].date)}
          </text>
          {points.length > 1 && (
            <text x={x(points.length - 1)} y={H - 6} textAnchor="end" className="fill-muted text-[9px]">
              {fmt(points[points.length - 1].date)}
            </text>
          )}
        </>
      )}
    </svg>
  )
}
