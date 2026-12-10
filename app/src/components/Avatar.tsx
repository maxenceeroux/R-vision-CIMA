import { useState } from 'react'

/** Teintes de repli (initiales) : lisibles en clair comme en sombre avec texte blanc. */
const HUES = ['#4f46e5', '#0e7490', '#b45309', '#be185d', '#15803d', '#7c3aed', '#c2410c', '#0369a1']

function hueFor(name: string): string {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return HUES[h % HUES.length]
}

export function initials(name: string): string {
  const parts = name.trim().split(/[\s._-]+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const s = parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[1][0]
  return s.toUpperCase()
}

/**
 * Avatar rond réutilisable : photo si `url`, sinon initiales sur une couleur stable dérivée du nom.
 * Décoratif par défaut quand le nom est affiché à côté ; passer `label` pour l'annoncer.
 */
export function Avatar({ url, name, size = 40, label, className = '' }: { url?: string | null; name: string; size?: number; label?: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  const showImg = !!url && failed !== url
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const }
  return (
    <span
      {...a11y}
      className={`relative inline-grid shrink-0 select-none place-items-center overflow-hidden rounded-full font-semibold text-white ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)), background: showImg ? 'var(--surface-2)' : hueFor(name || '?') }}
    >
      {showImg ? (
        <img src={url!} alt="" width={size} height={size} loading="lazy" decoding="async" className="size-full object-cover" onError={() => setFailed(url!)} />
      ) : (
        initials(name)
      )}
    </span>
  )
}
