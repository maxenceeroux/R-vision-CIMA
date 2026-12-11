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

const clean = (v: string | null | undefined) => (v ?? '').split('@')[0].trim()

/**
 * Initiales d'avatar, même règle partout (accueil, profil, classements) : prénom en priorité
 * (deux mots → leurs initiales ; un mot → initiale + 2e lettre, ou initiale du pseudo si le prénom
 * n'a qu'une lettre), sinon le pseudo, sinon `fallback`.
 */
export function avatarInitials(firstName?: string | null, username?: string | null, fallback = ''): string {
  const f = clean(firstName)
  const u = clean(username)
  if (f) {
    const parts = f.split(/[\s._-]+/).filter(Boolean)
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
    const w = parts[0] ?? f
    return (w.length >= 2 ? w.slice(0, 2) : w + (u[0] ?? '')).toUpperCase()
  }
  return initials(u || fallback)
}

/**
 * Avatar rond réutilisable : photo si `url`, sinon initiales sur une couleur stable dérivée du nom.
 * Décoratif par défaut quand le nom est affiché à côté ; passer `label` pour l'annoncer.
 */
export function Avatar({
  url,
  name,
  firstName,
  username,
  size = 40,
  label,
  className = '',
}: {
  url?: string | null
  name: string
  /** Prénom et pseudo : source des initiales et de la teinte (même rendu sur tous les écrans). */
  firstName?: string | null
  username?: string | null
  size?: number
  label?: string
  className?: string
}) {
  const [failed, setFailed] = useState<string | null>(null)
  const showImg = !!url && failed !== url
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const }
  return (
    <span
      {...a11y}
      className={`relative inline-grid shrink-0 select-none place-items-center overflow-hidden rounded-full font-semibold text-white ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)), background: showImg ? 'var(--surface-2)' : hueFor(clean(username) || clean(firstName) || name || '?') }}
    >
      {showImg ? (
        <img src={url!} alt="" width={size} height={size} loading="lazy" decoding="async" className="size-full object-cover" onError={() => setFailed(url!)} />
      ) : (
        avatarInitials(firstName, username, name)
      )}
    </span>
  )
}
