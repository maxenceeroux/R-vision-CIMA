import type { Card, Section } from '../content/types'
import { mulberry32, shuffle } from './rng'

export const EXAM_QUESTIONS = 60
export const EXAM_MINUTES = 90
/** Réussite CIMA : 100 sur une échelle de 0 à 150 (score mis à l'échelle, non publié). */
export const PASS_SCALED = 100
/** Objectif pratique conseillé en examen blanc (heuristique, non officiel). */
export const TARGET_RATIO = 0.75

/** Pondération P2 du blueprint 2026-27 : 12 / 21 / 18 / 9 questions sur 60. */
export const P2_WEIGHTS: Record<Section, number> = { A: 0.2, B: 0.35, C: 0.3, D: 0.15 }

/** Estimation NON officielle du score sur 150 (proportionnelle). */
export function estimateScaled(correct: number, total: number): number {
  return total ? Math.round((150 * correct) / total) : 0
}

/** Répartit n questions selon les poids (méthode du plus fort reste). */
export function allocate(n: number, weights: Record<string, number>): Record<string, number> {
  const keys = Object.keys(weights)
  const total = keys.reduce((s, k) => s + weights[k], 0) || 1
  const exact = keys.map((k) => ({ k, v: (n * weights[k]) / total }))
  const out: Record<string, number> = {}
  let used = 0
  for (const e of exact) {
    out[e.k] = Math.floor(e.v)
    used += out[e.k]
  }
  exact
    .sort((a, b) => b.v - Math.floor(b.v) - (a.v - Math.floor(a.v)))
    .slice(0, n - used)
    .forEach((e) => (out[e.k] += 1))
  return out
}

/**
 * Tire les questions d'un examen : quotas par section, sans doublon.
 * Si une section manque de cartes, le reliquat est complété ailleurs.
 */
export function drawExam(
  pool: Card[],
  n = EXAM_QUESTIONS,
  weights: Record<Section, number> = P2_WEIGHTS,
  seed = Date.now(),
): Card[] {
  const rand = mulberry32(seed)
  const target = Math.min(n, pool.length)
  const quotas = allocate(target, weights)
  const bySection = new Map<string, Card[]>()
  for (const c of shuffle(pool, rand)) {
    const list = bySection.get(c.section) ?? []
    list.push(c)
    bySection.set(c.section, list)
  }
  const picked: Card[] = []
  const used = new Set<string>()
  for (const [sec, q] of Object.entries(quotas)) {
    for (const c of (bySection.get(sec) ?? []).slice(0, q)) {
      picked.push(c)
      used.add(c.id)
    }
  }
  if (picked.length < target) {
    for (const c of shuffle(pool, rand)) {
      if (picked.length >= target) break
      if (!used.has(c.id)) {
        picked.push(c)
        used.add(c.id)
      }
    }
  }
  return shuffle(picked, rand)
}

export interface SectionScore {
  correct: number
  total: number
}

export function scoreBySection(cards: Card[], correct: boolean[]): Record<string, SectionScore> {
  const out: Record<string, SectionScore> = {}
  cards.forEach((c, i) => {
    const s = (out[c.section] ??= { correct: 0, total: 0 })
    s.total += 1
    if (correct[i]) s.correct += 1
  })
  return out
}
