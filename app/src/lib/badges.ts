/**
 * Catalogue des badges. Chaque condition se calcule côté client à partir du store local
 * (tentatives + examens). La source de vérité serveur est la table `badges`
 * (`award_badges()`, docs/DATA_V2.md) : les identifiants ci-dessous sont ceux écrits en base.
 * Affichage : badge obtenu si le serveur l'a attribué OU si le calcul local le donne
 * (le serveur peut avoir un temps de retard sur la file de synchro).
 */
import { estimateScaled, PASS_SCALED } from './exam'
import { dayKey, type Attempt, type ExamRecord } from './stats'

export interface BadgeContext {
  attempts: Attempt[]
  exams: ExamRecord[]
  /** Couples « matière:section » disponibles dans le contenu (pour Polyglotte). */
  coverage?: string[]
}

export interface Progress {
  current: number
  target: number
}

export interface Badge {
  id: string
  emoji: string
  name: string
  description: string
  /** Avancement vers le badge (current ≥ target = obtenu). */
  progress: (ctx: BadgeContext) => Progress
}

/** Séances : tentatives espacées de moins de 30 min. */
export const SESSION_GAP_MS = 30 * 60e3

function sorted(attempts: Attempt[]): Attempt[] {
  return [...attempts].sort((a, b) => a.created_at.localeCompare(b.created_at))
}

/** Découpe les tentatives (hors examen) en séances. */
export function sessionsOf(attempts: Attempt[]): Attempt[][] {
  const out: Attempt[][] = []
  let cur: Attempt[] = []
  let last = -Infinity
  for (const a of sorted(attempts.filter((x) => x.mode === 'swipe'))) {
    const t = new Date(a.created_at).getTime()
    if (t - last > SESSION_GAP_MS && cur.length) {
      out.push(cur)
      cur = []
    }
    cur.push(a)
    last = t
  }
  if (cur.length) out.push(cur)
  return out
}

/** Plus longue série tolérante (un jour manqué ne casse pas la série), sur tout l'historique. */
export function bestStreak(attempts: Attempt[]): number {
  const days = [...new Set(attempts.map((a) => dayKey(a.created_at)))].sort()
  let best = 0
  let run = 0
  let prev: Date | null = null
  for (const k of days) {
    const [y, m, d] = k.split('-').map(Number)
    const cur = new Date(y, m - 1, d)
    const gap = prev ? Math.round((cur.getTime() - prev.getTime()) / 86400e3) : 1
    run = gap <= 2 ? run + 1 : 1
    best = Math.max(best, run)
    prev = cur
  }
  return best
}

/** Une carte ratée au moins 3 fois puis réussie. */
export function hasRevenge(attempts: Attempt[]): boolean {
  const fails = new Map<string, number>()
  for (const a of sorted(attempts)) {
    const f = fails.get(a.card_id) ?? 0
    if (!a.correct) fails.set(a.card_id, f + 1)
    else if (f >= 3) return true
  }
  return false
}

const hour = (a: Attempt) => new Date(a.created_at).getHours()
const count = (current: number, target: number): Progress => ({ current: Math.min(current, target), target })
const flag = (ok: boolean): Progress => ({ current: ok ? 1 : 0, target: 1 })
const correctCount = (ctx: BadgeContext) => ctx.attempts.filter((a) => a.correct).length
const bestScaled = (ctx: BadgeContext) => Math.max(0, ...ctx.exams.map((e) => estimateScaled(e.correct, e.total)))

export const BADGES: Badge[] = [
  {
    id: 'first_step',
    emoji: '🐣',
    name: 'Premiers pas',
    description: 'Répondre à ta toute première carte.',
    progress: (c) => count(c.attempts.length, 1),
  },
  {
    id: 'early_bird',
    emoji: '🌅',
    name: 'Lève-tôt',
    description: 'Réviser avant 8 h du matin.',
    progress: (c) => flag(c.attempts.some((a) => hour(a) >= 4 && hour(a) < 8)),
  },
  {
    id: 'night_owl',
    emoji: '🦉',
    name: 'Noctambule',
    description: 'Réviser après 23 h.',
    progress: (c) => flag(c.attempts.some((a) => hour(a) >= 23 || hour(a) < 4)),
  },
  {
    id: 'sniper',
    emoji: '🎯',
    name: 'Sniper',
    description: '100 % de bonnes réponses sur une séance d’au moins 10 cartes.',
    progress: (c) => flag(sessionsOf(c.attempts).some((s) => s.length >= 10 && s.every((a) => a.correct))),
  },
  {
    id: 'streak_7',
    emoji: '🔥',
    name: 'Inarrêtable',
    description: 'Une série de 7 jours de révision.',
    progress: (c) => count(bestStreak(c.attempts), 7),
  },
  {
    id: 'streak_30',
    emoji: '🌋',
    name: 'Inarrêtable ×30',
    description: 'Une série de 30 jours. Légendaire.',
    progress: (c) => count(bestStreak(c.attempts), 30),
  },
  {
    id: 'polyglot',
    emoji: '🌍',
    name: 'Polyglotte',
    description: 'Réviser toutes les matières, chaque section comprise.',
    progress: (c) => {
      const need = c.coverage?.length ? c.coverage : ['P2:A', 'P2:B', 'P2:C', 'P2:D']
      const seen = new Set(c.attempts.map((a) => `${a.subject}:${a.section}`))
      return count(need.filter((k) => seen.has(k)).length, need.length)
    },
  },
  {
    id: 'revenge',
    emoji: '🥊',
    name: 'Revanche',
    description: 'Réussir une carte ratée au moins 3 fois.',
    progress: (c) => flag(hasRevenge(c.attempts)),
  },
  {
    id: 'centurion',
    emoji: '💯',
    name: 'Centurion',
    description: '100 bonnes réponses au total.',
    progress: (c) => count(correctCount(c), 100),
  },
  {
    id: 'thousand',
    emoji: '🏛️',
    name: 'Bibliothèque vivante',
    description: '1 000 bonnes réponses au total.',
    progress: (c) => count(correctCount(c), 1000),
  },
  {
    id: 'turbo_day',
    emoji: '⚡',
    name: 'Turbo',
    description: '100 réponses dans la même journée.',
    progress: (c) => {
      const perDay = new Map<string, number>()
      for (const a of c.attempts) perDay.set(dayKey(a.created_at), (perDay.get(dayKey(a.created_at)) ?? 0) + 1)
      return count(Math.max(0, ...perDay.values()), 100)
    },
  },
  {
    id: 'lightning',
    emoji: '⏱️',
    name: 'Éclair',
    description: '25 bonnes réponses en moins de 10 secondes chacune.',
    progress: (c) => count(c.attempts.filter((a) => a.correct && a.ms > 0 && a.ms < 10_000).length, 25),
  },
  {
    id: 'zen',
    emoji: '🧘',
    name: 'Sûr de soi',
    description: '50 bonnes réponses données avec une confiance de 4 ou 5.',
    progress: (c) => count(c.attempts.filter((a) => a.correct && (a.confidence ?? 0) >= 4).length, 50),
  },
  {
    id: 'weekend_warrior',
    emoji: '🛋️',
    name: 'Guerrier du week-end',
    description: 'Réviser le samedi et le dimanche du même week-end.',
    progress: (c) => {
      const days = new Set(c.attempts.map((a) => dayKey(a.created_at)))
      const ok = c.attempts.some((a) => {
        const d = new Date(a.created_at)
        if (d.getDay() !== 6) return false
        const sun = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
        return days.has(dayKey(sun))
      })
      return flag(ok)
    },
  },
  {
    id: 'first_mock',
    emoji: '📝',
    name: 'Baptême du feu',
    description: 'Terminer un premier examen blanc.',
    progress: (c) => count(c.exams.length, 1),
  },
  {
    id: 'mock_pass',
    emoji: '🏆',
    name: 'Cap des 100',
    description: `Un examen blanc estimé à ${PASS_SCALED}/150 ou plus.`,
    progress: (c) => count(bestScaled(c), PASS_SCALED),
  },
]

export const BADGE_BY_ID = new Map(BADGES.map((b) => [b.id, b]))

/** Ligne de la table `badges`. */
export interface ServerBadge {
  badge: string
  earned_at: string
}

export interface BadgeStatus {
  badge: Badge
  earned: boolean
  earnedAt: string | null
  progress: Progress
}

/**
 * État de chaque badge : obtenu si attribué par le serveur ou calculé localement.
 * Tri : obtenus d'abord (plus récents en tête), puis les plus avancés.
 */
export function badgeStatuses(ctx: BadgeContext, server: ServerBadge[] | null = null): BadgeStatus[] {
  const srv = new Map((server ?? []).map((s) => [s.badge, s.earned_at]))
  const list = BADGES.map((badge) => {
    const progress = badge.progress(ctx)
    const earnedAt = srv.get(badge.id) ?? null
    const earned = earnedAt !== null || progress.current >= progress.target
    return { badge, earned, earnedAt, progress: earned ? { ...progress, current: progress.target } : progress }
  })
  const ratio = (s: BadgeStatus) => s.progress.current / s.progress.target
  return list
    .map((s, i) => ({ s, i }))
    .sort(
      (a, b) =>
        Number(b.s.earned) - Number(a.s.earned) ||
        (b.s.earnedAt ?? '').localeCompare(a.s.earnedAt ?? '') ||
        (a.s.earned ? 0 : ratio(b.s) - ratio(a.s)) ||
        a.i - b.i,
    )
    .map((x) => x.s)
}

/** Identifiants obtenus (calcul local). */
export function earnedBadgeIds(ctx: BadgeContext): string[] {
  return BADGES.filter((b) => {
    const p = b.progress(ctx)
    return p.current >= p.target
  }).map((b) => b.id)
}
