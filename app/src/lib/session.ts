import type { Card } from '../content/types'
import type { CardState } from './srs'
import { shuffle } from './rng'

export interface DeckFilter {
  subject?: string
  chapter?: number | null
  section?: string | null
  /** Thème exact (`card.topic`). */
  topic?: string | null
  /** Liste explicite de cartes (ex. erreurs commises avec certitude). */
  ids?: string[] | null
  reviewOnly?: boolean
  mix?: boolean
  size?: number
}

/**
 * Compose une session : cartes dues d'abord (les plus en retard), puis nouvelles,
 * puis le reste (échéance la plus proche). Mélange final si interleaving.
 */
export function buildSession(
  cards: Card[],
  states: Record<string, CardState>,
  f: DeckFilter,
  now = new Date(),
  rand: () => number = Math.random,
): Card[] {
  const size = f.size ?? 20
  const t = now.getTime()
  const ids = f.ids?.length ? new Set(f.ids) : null
  const pool = cards.filter(
    (c) =>
      c.subject === (f.subject ?? 'P2') &&
      (f.chapter == null || c.chapter === f.chapter) &&
      (!f.section || c.section === f.section) &&
      (!f.topic || c.topic === f.topic) &&
      (!ids || ids.has(c.id)),
  )
  const due: Card[] = []
  const fresh: Card[] = []
  const later: Card[] = []
  for (const c of pool) {
    const st = states[c.id]
    if (!st) fresh.push(c)
    else if (new Date(st.due).getTime() <= t || st.flagged) due.push(c)
    else later.push(c)
  }
  const dueTime = (c: Card) => new Date(states[c.id].due).getTime()
  due.sort((a, b) => dueTime(a) - dueTime(b))
  later.sort((a, b) => dueTime(a) - dueTime(b))
  const ordered = f.reviewOnly
    ? due
    : [...due, ...(f.mix ? shuffle(fresh, rand) : fresh), ...later]
  const picked = ordered.slice(0, size)
  return f.mix ? shuffle(picked, rand) : picked
}
