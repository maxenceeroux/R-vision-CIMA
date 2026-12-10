import { SECTIONS, type Card, type Section } from '../content/types'
import { isDue, type CardState } from './srs'
import { confidentErrors, dayKey, timeSpentMs, type Attempt, type ExamRecord } from './stats'
import { P2_WEIGHTS, PASS_SCALED, estimateScaled } from './exam'

/**
 * Indicateurs du tableau de bord. Fonctions pures (aucun accès au store ni au DOM),
 * `now` toujours injectable pour les tests.
 */

export const MAX_SCALED = 150

/* ------------------------------------------------------------------ */
/* Maîtrise par section / chapitre                                     */
/* ------------------------------------------------------------------ */

export interface Bucket {
  total: number
  /** Cartes déjà vues au moins une fois. */
  seen: number
  /** Dernière réponse juste et assumée (swipe droite). */
  mastered: number
  /** Cartes marquées « à revoir » (dernière réponse fausse ou swipe gauche). */
  toReview: number
  /** Cartes dont l'échéance FSRS est passée. */
  due: number
  /** mastered / total (les cartes jamais vues comptent pour 0). */
  ratio: number
}

export interface SectionInsight extends Bucket {
  section: Section
  weight: number
}

export interface ChapterInsight extends Bucket {
  chapter: number
  section: Section
}

function emptyBucket(): Bucket {
  return { total: 0, seen: 0, mastered: 0, toReview: 0, due: 0, ratio: 0 }
}

function add(b: Bucket, st: CardState | undefined, now: Date): void {
  b.total++
  if (!st) return
  b.seen++
  if (st.mastered) b.mastered++
  if (st.flagged) b.toReview++
  if (isDue(st, now)) b.due++
}

function finish<T extends Bucket>(b: T): T {
  b.ratio = b.total ? b.mastered / b.total : 0
  return b
}

export function sectionInsights(
  cards: Card[],
  states: Record<string, CardState>,
  now = new Date(),
): SectionInsight[] {
  const map = new Map<Section, SectionInsight>(
    SECTIONS.map((s) => [s, { ...emptyBucket(), section: s, weight: P2_WEIGHTS[s] }]),
  )
  for (const c of cards) {
    const b = map.get(c.section)
    if (b) add(b, states[c.id], now)
  }
  return SECTIONS.map((s) => finish(map.get(s)!))
}

export function chapterInsights(
  cards: Card[],
  states: Record<string, CardState>,
  now = new Date(),
): ChapterInsight[] {
  const map = new Map<number, ChapterInsight>()
  for (const c of cards) {
    let b = map.get(c.chapter)
    if (!b) {
      b = { ...emptyBucket(), chapter: c.chapter, section: c.section }
      map.set(c.chapter, b)
    }
    add(b, states[c.id], now)
  }
  return [...map.values()].map(finish).sort((a, b) => a.chapter - b.chapter)
}

/* ------------------------------------------------------------------ */
/* Score de préparation estimé /150                                    */
/* ------------------------------------------------------------------ */

export interface ReadinessPart {
  section: Section
  weight: number
  /** Maîtrise retenue pour la section, 0-1. */
  mastery: number
  /** Points obtenus sur 150. */
  points: number
  /** Points maximum de la section sur 150. */
  max: number
  /** Précision moyenne aux derniers examens blancs (null si aucun). */
  examAccuracy: number | null
}

export interface Readiness {
  /** Estimation NON officielle sur 150. */
  scaled: number
  pass: number
  max: number
  /** Part des cartes déjà vues, 0-1 (fiabilité de l'estimation). */
  coverage: number
  reliability: 'faible' | 'moyenne' | 'bonne'
  parts: ReadinessPart[]
}

/** Précision moyenne par section sur les `lastN` derniers examens blancs. */
export function examAccuracyBySection(exams: ExamRecord[], lastN = 3): Partial<Record<Section, number>> {
  const recent = [...exams].sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(-lastN)
  const out: Partial<Record<Section, number>> = {}
  for (const s of SECTIONS) {
    let ok = 0
    let n = 0
    for (const e of recent) {
      const r = e.by_section?.[s]
      if (r && r.total > 0) {
        ok += r.correct
        n += r.total
      }
    }
    if (n) out[s] = ok / n
  }
  return out
}

/**
 * Score de préparation : 150 × Σ poids(section) × maîtrise(section).
 * Maîtrise = cartes maîtrisées / cartes de la section, mélangée à 50/50 avec la
 * précision des 3 derniers examens blancs quand elle existe.
 */
export function readiness(sections: SectionInsight[], exams: ExamRecord[] = []): Readiness {
  const examAcc = examAccuracyBySection(exams)
  const parts = sections.map<ReadinessPart>((s) => {
    const acc = examAcc[s.section] ?? null
    const mastery = acc == null ? s.ratio : 0.5 * s.ratio + 0.5 * acc
    const max = MAX_SCALED * s.weight
    return { section: s.section, weight: s.weight, mastery, points: max * mastery, max, examAccuracy: acc }
  })
  const total = sections.reduce((n, s) => n + s.total, 0)
  const seen = sections.reduce((n, s) => n + s.seen, 0)
  const coverage = total ? seen / total : 0
  const hasExam = Object.keys(examAcc).length > 0
  const reliability = coverage >= 0.6 || (hasExam && coverage >= 0.3) ? 'bonne' : coverage >= 0.25 || hasExam ? 'moyenne' : 'faible'
  return {
    scaled: Math.round(parts.reduce((n, p) => n + p.points, 0)),
    pass: PASS_SCALED,
    max: MAX_SCALED,
    coverage,
    reliability,
    parts,
  }
}

/* ------------------------------------------------------------------ */
/* Points faibles                                                      */
/* ------------------------------------------------------------------ */

export interface WeakSpot {
  chapter: number
  section: string
  topic: string
  attempts: number
  errors: number
  accuracy: number
}

/**
 * Thèmes les plus ratés, calculés sur les `recent` dernières tentatives de chaque
 * thème (pour que les progrès récents fassent sortir un thème de la liste).
 */
export function weakSpots(
  cardById: Map<string, Card>,
  attempts: Attempt[],
  { limit = 5, min = 3, recent = 20, threshold = 0.8 } = {},
): WeakSpot[] {
  const groups = new Map<string, { chapter: number; section: string; topic: string; list: boolean[] }>()
  const sorted = [...attempts].sort((a, b) => a.created_at.localeCompare(b.created_at))
  for (const a of sorted) {
    const c = cardById.get(a.card_id)
    const chapter = c?.chapter ?? a.chapter
    const topic = c?.topic ?? `Chapitre ${chapter}`
    const key = `${chapter}|${topic}`
    const g = groups.get(key) ?? { chapter, section: c?.section ?? a.section, topic, list: [] }
    g.list.push(a.correct)
    groups.set(key, g)
  }
  return [...groups.values()]
    .map((g) => {
      const last = g.list.slice(-recent)
      const errors = last.filter((x) => !x).length
      return {
        chapter: g.chapter,
        section: g.section,
        topic: g.topic,
        attempts: last.length,
        errors,
        accuracy: last.length ? (last.length - errors) / last.length : 0,
      }
    })
    .filter((w) => w.attempts >= min && w.errors > 0 && w.accuracy < threshold)
    .sort((a, b) => a.accuracy - b.accuracy || b.errors - a.errors || a.chapter - b.chapter)
    .slice(0, limit)
}

/* ------------------------------------------------------------------ */
/* Erreurs avec certitude                                              */
/* ------------------------------------------------------------------ */

export interface ConfidentMistake {
  card_id: string
  chapter: number
  topic: string
  /** Nombre d'erreurs sûres de soi sur cette carte. */
  count: number
  last: string
  /** Une réponse juste a suivi la dernière erreur. */
  fixed: boolean
}

export interface ConfidentSummary {
  /** Au moins une tentative porte une confiance (la fonction est utilisée). */
  available: boolean
  /** Nombre total d'erreurs sûres de soi. */
  total: number
  /** Part des réponses « confiance ≥ 4 » qui étaient fausses, 0-1. */
  overconfidence: number
  items: ConfidentMistake[]
}

export function confidentSummary(cardById: Map<string, Card>, attempts: Attempt[], limit = 5): ConfidentSummary {
  const rated = attempts.filter((a) => a.confidence != null)
  const sure = rated.filter((a) => (a.confidence ?? 0) >= 4)
  const errs = confidentErrors(attempts)
  const lastCorrect = new Map<string, string>()
  for (const a of attempts) {
    if (a.correct && (lastCorrect.get(a.card_id) ?? '') < a.created_at) lastCorrect.set(a.card_id, a.created_at)
  }
  const map = new Map<string, ConfidentMistake>()
  for (const a of errs) {
    const c = cardById.get(a.card_id)
    const m = map.get(a.card_id) ?? {
      card_id: a.card_id,
      chapter: c?.chapter ?? a.chapter,
      topic: c?.topic ?? `Chapitre ${a.chapter}`,
      count: 0,
      last: a.created_at,
      fixed: false,
    }
    m.count++
    if (a.created_at > m.last) m.last = a.created_at
    map.set(a.card_id, m)
  }
  const items = [...map.values()].map((m) => ({ ...m, fixed: (lastCorrect.get(m.card_id) ?? '') > m.last }))
  items.sort((a, b) => Number(a.fixed) - Number(b.fixed) || b.last.localeCompare(a.last))
  return {
    available: rated.length > 0,
    total: errs.length,
    overconfidence: sure.length ? errs.length / sure.length : 0,
    items: items.slice(0, limit),
  }
}

/* ------------------------------------------------------------------ */
/* Examens blancs                                                      */
/* ------------------------------------------------------------------ */

export interface ExamPoint {
  id: string
  date: string
  pct: number
  scaled: number
  passed: boolean
}

export function examTrend(exams: ExamRecord[]): ExamPoint[] {
  return [...exams]
    .filter((e) => e.total > 0)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((e) => {
      const scaled = estimateScaled(e.correct, e.total)
      return { id: e.id, date: e.created_at, pct: e.correct / e.total, scaled, passed: scaled >= PASS_SCALED }
    })
}

/* ------------------------------------------------------------------ */
/* Activité, temps, série                                              */
/* ------------------------------------------------------------------ */

export interface ActivityDay {
  key: string
  date: Date
  count: number
  /** Intensité 0-4 (0 = rien). */
  level: 0 | 1 | 2 | 3 | 4
}

/** `days` derniers jours, du plus ancien à aujourd'hui inclus. Les examens comptent leurs questions. */
export function activity(attempts: Attempt[], days = 30, now = new Date()): ActivityDay[] {
  const counts = new Map<string, number>()
  for (const a of attempts) {
    const k = dayKey(a.created_at)
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  const out: ActivityDay[] = []
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
    const key = dayKey(d)
    out.push({ key, date: d, count: counts.get(key) ?? 0, level: 0 })
  }
  const max = Math.max(0, ...out.map((d) => d.count))
  for (const d of out) {
    d.level = d.count === 0 ? 0 : (Math.min(4, Math.max(1, Math.ceil((4 * d.count) / max))) as ActivityDay['level'])
  }
  return out
}

/** Temps passé sur les `days` derniers jours (révision + examens). */
export function timeSpentSince(attempts: Attempt[], exams: ExamRecord[], days: number, now = new Date()): number {
  const since = now.getTime() - days * 86400e3
  const recent = <T extends { created_at: string }>(xs: T[]) => xs.filter((x) => new Date(x.created_at).getTime() >= since)
  return timeSpentMs(recent(attempts), recent(exams))
}

/** Plus longue série (jours consécutifs stricts) de l'historique. */
export function bestStreak(attempts: Attempt[]): number {
  const days = [...new Set(attempts.map((a) => dayKey(a.created_at)))].sort()
  let best = 0
  let run = 0
  let prev: Date | null = null
  for (const k of days) {
    const [y, m, d] = k.split('-').map(Number)
    const cur = new Date(y, m - 1, d)
    run = prev && Math.round((cur.getTime() - prev.getTime()) / 86400e3) === 1 ? run + 1 : 1
    best = Math.max(best, run)
    prev = cur
  }
  return best
}

/** Retire la mise en forme Markdown pour un aperçu d'une ligne. */
export function excerpt(md: string, max = 90): string {
  const text = md
    .split('\n')
    .filter((l) => !l.trim().startsWith('|'))
    .join(' ')
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

/* ------------------------------------------------------------------ */
/* Compte à rebours examen et objectif quotidien                       */
/* ------------------------------------------------------------------ */

export interface ExamPlan {
  /** Jours calendaires restants (0 = jour J, négatif = date passée). */
  days: number
  /** Cartes à travailler par jour : non maîtrisées / jours restants, au moins `min`. */
  dailyGoal: number
}

/** `examDate` au format AAAA-MM-JJ (heure locale). Null si absente ou invalide. */
export function examPlan(examDate: string | null, unmastered: number, now = new Date(), min = 20): ExamPlan | null {
  const m = examDate ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(examDate) : null
  if (!m) return null
  const exam = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  if (Number.isNaN(exam.getTime())) return null
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const days = Math.round((exam.getTime() - today.getTime()) / 86_400_000)
  const dailyGoal = Math.max(min, days > 0 ? Math.ceil(unmastered / days) : unmastered)
  return { days, dailyGoal }
}

/* ------------------------------------------------------------------ */
/* Lacunes par thème et cartes jamais vues                             */
/* ------------------------------------------------------------------ */

export interface TopicGap {
  topic: string
  chapter: number
  section: Section
  attempts: number
  errors: number
  /** Taux de réussite, 0-1. */
  accuracy: number
  /** Taux d'erreur, 0-1. */
  errorRate: number
}

/**
 * Tous les thèmes (`card.topic`) travaillés au moins `min` fois, triés par taux
 * d'erreur décroissant (puis nombre d'erreurs, puis chapitre). Sur tout l'historique.
 * Les tentatives sur des cartes inconnues sont ignorées. Un thème présent dans
 * plusieurs chapitres prend le chapitre le plus fréquent dans ses tentatives.
 */
export function topicGaps(cardById: Map<string, Card>, attempts: Attempt[], { min = 2 } = {}): TopicGap[] {
  const groups = new Map<string, { n: number; errors: number; chapters: Map<number, { n: number; section: Section }> }>()
  for (const a of attempts) {
    const c = cardById.get(a.card_id)
    if (!c?.topic) continue
    const g = groups.get(c.topic) ?? { n: 0, errors: 0, chapters: new Map() }
    g.n++
    if (!a.correct) g.errors++
    const ch = g.chapters.get(c.chapter) ?? { n: 0, section: c.section }
    ch.n++
    g.chapters.set(c.chapter, ch)
    groups.set(c.topic, g)
  }
  const out: TopicGap[] = []
  for (const [topic, g] of groups) {
    if (g.n < min) continue
    const [chapter, ch] = [...g.chapters].sort((x, y) => y[1].n - x[1].n || x[0] - y[0])[0]
    out.push({
      topic,
      chapter,
      section: ch.section,
      attempts: g.n,
      errors: g.errors,
      accuracy: (g.n - g.errors) / g.n,
      errorRate: g.errors / g.n,
    })
  }
  return out.sort(
    (a, b) => b.errorRate - a.errorRate || b.errors - a.errors || a.chapter - b.chapter || a.topic.localeCompare(b.topic),
  )
}

export interface UnseenChapter {
  chapter: number
  section: Section
  /** Cartes jamais vues (aucun état FSRS). */
  unseen: number
  total: number
}

/** Cartes jamais vues par chapitre (chapitres entièrement vus exclus), triées par chapitre. */
export function unseenByChapter(cards: Card[], states: Record<string, CardState>): UnseenChapter[] {
  const map = new Map<number, UnseenChapter>()
  for (const c of cards) {
    const b = map.get(c.chapter) ?? { chapter: c.chapter, section: c.section, unseen: 0, total: 0 }
    b.total++
    if (!states[c.id]) b.unseen++
    map.set(c.chapter, b)
  }
  return [...map.values()].filter((b) => b.unseen > 0).sort((a, b) => a.chapter - b.chapter)
}
