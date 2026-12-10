/** Jauge demi-cercle 0-max avec repère du seuil de réussite. SVG pur. */
export function ScoreGauge({ value, max = 150, pass = 100, label }: { value: number; max?: number; pass?: number; label: string }) {
  const v = Math.max(0, Math.min(max, value))
  const r = 80
  const cx = 100
  const cy = 100
  const arc = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`
  const a = Math.PI * (1 - pass / max)
  const tick = (d: number) => [cx + (r + d) * Math.cos(a), cy - (r + d) * Math.sin(a)] as const
  const [x1, y1] = tick(-14)
  const [x2, y2] = tick(10)
  const [lx, ly] = tick(22)
  const ok = v >= pass
  return (
    <svg viewBox="0 0 200 118" className="w-full max-w-64" role="img" aria-label={label}>
      <path d={arc} pathLength={max} fill="none" strokeWidth={16} strokeLinecap="round" className="stroke-surface-2" />
      <path
        d={arc}
        pathLength={max}
        fill="none"
        strokeWidth={16}
        strokeLinecap="round"
        strokeDasharray={`${v} ${max}`}
        className={`${ok ? 'stroke-ok' : 'stroke-accent'} transition-[stroke-dasharray] duration-700 ease-out`}
        style={v === 0 ? { opacity: 0 } : undefined}
      />
      <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={2.5} strokeLinecap="round" className="stroke-fg" />
      <text x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" className="fill-muted text-[10px] font-semibold">
        {pass}
      </text>
      <text x={cx} y={cy - 12} textAnchor="middle" className="fill-fg text-[34px] font-bold tabular-nums">
        {Math.round(v)}
      </text>
      <text x={cx} y={cy + 10} textAnchor="middle" className="fill-muted text-[11px]">
        sur {max}
      </text>
    </svg>
  )
}
