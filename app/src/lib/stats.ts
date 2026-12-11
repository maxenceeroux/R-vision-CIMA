import type { Card } from '../content/types'
import type { CardState } from './srs'

export interface Attempt {
  card_id: string
  subject: string
  chapter: number
  section: string
  correct: boolean
  mode: 'swipe' | 'exam' | 'lesson'
  ms: number
  created_at: string
  /** Confiance 1-5 déclarée avant de répondre (local uniquement). */
  confidence?: number | null
}

export interface ExamRecord {
  id: string
  subject: string
  total: number
  correct: number
  by_section: Record<string, { correct: number; total: number }>
  duration_s: number
  created_at: string
}

export function dayKey(d: Date | string): string {
  const x = typeof d === 'string' ? new Date(d) : d
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}

/**
 * Série tolérante : nombre de jours travaillés dans la chaîne récente,
 * un seul jour manqué ne casse pas la série (deux jours d'affilée, si).
 */
export function streak(attempts: Attempt[], now = new Date()): number {
  const days = new Set(attempts.map((a) => dayKey(a.created_at)))
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  let n = 0
  let missed = 0
  for (let i = 0; i < 3660; i++) {
    if (days.has(dayKey(d))) {
      n++
      missed = 0
    } else if (i > 0 || n > 0) {
      // aujourd'hui pas encore travaillé : ne compte pas comme jour manqué
      missed++
      if (missed >= 2) break
    }
    d.setDate(d.getDate() - 1)
  }
  return n
}

/** Erreurs commises avec certitude (confiance ≥ 4 mais réponse fausse). */
export function confidentErrors(attempts: Attempt[]): Attempt[] {
  return attempts.filter((a) => !a.correct && (a.confidence ?? 0) >= 4)
}

export function didStudyToday(attempts: Attempt[], now = new Date()): boolean {
  const k = dayKey(now)
  return attempts.some((a) => dayKey(a.created_at) === k)
}

export function weeklyXp(attempts: Attempt[], now = new Date()): number {
  const since = now.getTime() - 7 * 86400e3
  return attempts.reduce((s, a) => (new Date(a.created_at).getTime() >= since ? s + (a.correct ? 10 : 2) : s), 0)
}

export interface Mastery {
  key: string
  total: number
  mastered: number
  seen: number
  ratio: number
}

export function masteryBy(
  cards: Card[],
  states: Record<string, CardState>,
  keyOf: (c: Card) => string,
): Mastery[] {
  const map = new Map<string, Mastery>()
  for (const c of cards) {
    const k = keyOf(c)
    const m = map.get(k) ?? { key: k, total: 0, mastered: 0, seen: 0, ratio: 0 }
    m.total++
    const st = states[c.id]
    if (st) {
      m.seen++
      if (st.mastered) m.mastered++
    }
    map.set(k, m)
  }
  return [...map.values()].map((m) => ({ ...m, ratio: m.total ? m.mastered / m.total : 0 }))
}

export interface Weak {
  topic: string
  chapter: number
  attempts: number
  accuracy: number
}

export function weakPoints(cards: Map<string, Card>, attempts: Attempt[], min = 3): Weak[] {
  const map = new Map<string, { chapter: number; n: number; ok: number }>()
  for (const a of attempts) {
    const c = cards.get(a.card_id)
    if (!c) continue
    const m = map.get(c.topic) ?? { chapter: c.chapter, n: 0, ok: 0 }
    m.n++
    if (a.correct) m.ok++
    map.set(c.topic, m)
  }
  return [...map.entries()]
    .filter(([, m]) => m.n >= min)
    .map(([topic, m]) => ({ topic, chapter: m.chapter, attempts: m.n, accuracy: m.ok / m.n }))
    .filter((w) => w.accuracy < 0.75)
    .sort((a, b) => a.accuracy - b.accuracy)
    .slice(0, 6)
}

/** Plafond par réponse : au-delà, l'écran est resté ouvert (pause) et le surplus n'est pas compté. */
export const MAX_ACTIVE_MS_PER_ATTEMPT = 3 * 60e3

/**
 * Temps actif, mesure unique de l'app (objectif du jour de l'accueil, Progrès) : somme des `ms` des
 * réponses (cartes, examens blancs, leçons), chacune plafonnée à 3 min pour ignorer les pauses.
 * `from` / `to` (inclus / exclu) restreignent à une période.
 */
export function activeTimeMs(attempts: Attempt[], from?: Date, to?: Date): number {
  const a = from?.getTime() ?? -Infinity
  const b = to?.getTime() ?? Infinity
  let total = 0
  for (const x of attempts) {
    const t = new Date(x.created_at).getTime()
    if (t < a || t >= b) continue
    const ms = Number.isFinite(x.ms) ? Math.max(0, x.ms) : 0
    total += Math.min(ms, MAX_ACTIVE_MS_PER_ATTEMPT)
  }
  return total
}

/** Temps actif du jour calendaire (local) de `day`. */
export function activeTimeOnDay(attempts: Attempt[], day: Date = new Date()): number {
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate())
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
  return activeTimeMs(attempts, start, end)
}

export function formatDuration(ms: number): string {
  const min = Math.round(ms / 60000)
  if (min < 60) return `${min} min`
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`
}
