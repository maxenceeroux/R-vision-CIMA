import { DefaultScheduler, Rating, type Grade } from 'ts-fsrs'

export { Rating }

export type Swipe = 'right' | 'left'
/** Carte ts-fsrs opaque (dates revivées). */
export type SrsCard = Record<string, unknown> & { dueAt: Date }
/** Vue minimale du planificateur ts-fsrs v6 utilisée par l'app. */
interface Scheduler {
  newCard(o: { now: Date }): SrsCard
  review(o: { card: SrsCard; grade: Grade; now: Date }): { card: SrsCard }
}

/** Etat d'une carte côté app (sérialisable JSON, miroir de card_states). */
export interface CardState {
  card_id: string
  subject: string
  state: Record<string, unknown> // carte ts-fsrs sérialisée
  due: string // ISO
  flagged: boolean
  mastered: boolean
  updated_at: string
}

/** Rétention cible FSRS (recommandation : 0,9). */
export const REQUEST_RETENTION = 0.9

/**
 * Mapping swipe (+ confiance 1-5 facultative) → note FSRS.
 * - réponse fausse ou swipe gauche → Again
 * - swipe droite + correct : confiance 1-2 → Hard, 3-4 ou non renseignée → Good, 5 → Easy
 */
export function ratingFor(swipe: Swipe, correct: boolean, confidence?: number | null): Grade {
  if (!correct || swipe === 'left') return Rating.Again
  if (confidence == null) return Rating.Good
  if (confidence <= 2) return Rating.Hard
  if (confidence >= 5) return Rating.Easy
  return Rating.Good
}

let schedulerPromise: Promise<Scheduler> | null = null
export function getScheduler(): Promise<Scheduler> {
  schedulerPromise ??= DefaultScheduler({ desiredRetention: REQUEST_RETENTION, enableFuzz: true }).then(
    (s) => s as unknown as Scheduler,
  )
  return schedulerPromise
}

const DATE_KEYS = ['dueAt', 'lastReviewAt']

function revive(raw: Record<string, unknown>): SrsCard {
  const c: Record<string, unknown> = { ...raw }
  for (const k of DATE_KEYS) {
    const v = c[k]
    if (typeof v === 'string' || typeof v === 'number') c[k] = new Date(v)
  }
  return c as unknown as SrsCard
}

function serialize(card: SrsCard): Record<string, unknown> {
  return JSON.parse(JSON.stringify(card)) as Record<string, unknown>
}

export async function reviewCard(
  prev: CardState | undefined,
  cardId: string,
  subject: string,
  swipe: Swipe,
  correct: boolean,
  confidence?: number | null,
  now: Date = new Date(),
): Promise<CardState> {
  const s = await getScheduler()
  let base: SrsCard
  try {
    base = prev?.state && Object.keys(prev.state).length ? revive(prev.state) : s.newCard({ now })
  } catch {
    base = s.newCard({ now })
  }
  let next: SrsCard
  try {
    next = s.review({ card: base, grade: ratingFor(swipe, correct, confidence), now }).card
  } catch {
    next = s.review({ card: s.newCard({ now }), grade: ratingFor(swipe, correct, confidence), now }).card
  }
  const due = next.dueAt
  const good = swipe === 'right' && correct
  return {
    card_id: cardId,
    subject,
    state: serialize(next),
    due: new Date(due).toISOString(),
    flagged: !good,
    mastered: good,
    updated_at: now.toISOString(),
  }
}

export function isDue(st: CardState | undefined, now = new Date()): boolean {
  if (!st) return false
  return new Date(st.due).getTime() <= now.getTime()
}
