/** Barre empilée : maîtrisées / vues non maîtrisées / jamais vues. */
export function StackedBar({ total, mastered, seen, label }: { total: number; mastered: number; seen: number; label: string }) {
  const pct = (n: number) => (total ? (100 * n) / total : 0)
  const m = pct(mastered)
  const s = pct(Math.max(0, seen - mastered))
  return (
    <div
      className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-2"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(m)}
    >
      <div className="h-full bg-ok transition-[width] duration-500" style={{ width: `${m}%` }} />
      <div className="h-full bg-warn/60 transition-[width] duration-500" style={{ width: `${s}%` }} />
    </div>
  )
}

export function StackedLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Légende">
      <li className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full bg-ok" /> Maîtrisées
      </li>
      <li className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full bg-warn/60" /> Vues, pas encore acquises
      </li>
      <li className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full bg-surface-2 ring-1 ring-line" /> Jamais vues
      </li>
    </ul>
  )
}
