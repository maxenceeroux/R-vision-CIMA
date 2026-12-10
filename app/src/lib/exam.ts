import type { Card, P2Section } from '../content/types'
import { mulberry32, shuffle } from './rng'
import { SUBJECTS, subjectConfig } from './subjects'

export const EXAM_QUESTIONS = 60
export const EXAM_MINUTES = 90
/** Réussite CIMA : 100 sur une échelle de 0 à 150 (score mis à l'échelle, non publié). */
export const PASS_SCALED = 100
/** Objectif pratique conseillé en examen blanc (heuristique, non officiel). */
export const TARGET_RATIO = 0.75

/** Pondération P2 du blueprint 2026-27 : 12 / 21 / 18 / 9 questions sur 60. */
export const P2_WEIGHTS: Record<P2Section, number> = { A: 0.2, B: 0.35, C: 0.3, D: 0.15 }

/** Pondération des sections pour l'examen blanc d'une matière ({} si pas d'Objective Test). */
export function examWeights(subject: string): Record<string, number> {
  const w = subjectConfig(subject).exam?.weights ?? {}
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(w)) if (v) out[k] = v
  return out
}

/** Nombre de questions et durée (min) de l'Objective Test d'une matière. */
export function examFormat(subject: string): { questions: number; minutes: number } {
  const e = subjectConfig(subject).exam ?? SUBJECTS.P2.exam!
  return { questions: e.questions, minutes: e.minutes }
}

/** Durée allouée (ms), proportionnelle si le pool a moins de questions que l'examen réel. */
export function examDurationMs(subject: string, n: number): number {
  const f = examFormat(subject)
  return Math.round((f.minutes * 60_000 * n) / f.questions)
}

/** Tire un examen blanc pour une matière (cartes filtrées sur la matière). */
export function drawSubjectExam(all: Card[], subject: string, seed = Date.now()): Card[] {
  const id = subjectConfig(subject).id
  const pool = all.filter((c) => c.subject === id)
  return drawExam(pool, examFormat(id).questions, examWeights(id), seed)
}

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
  weights: Record<string, number> = P2_WEIGHTS,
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
