/**
 * Logique pure des classements de classe (vue `leaderboard_weekly`, docs/DATA_V2.md).
 * Aucune adresse e-mail n'est jamais affichée : seuls pseudo / prénom passent.
 */

/** Ligne brute de la vue `leaderboard_weekly` (toutes les colonnes peuvent être nulles côté client). */
export interface LeaderboardRow {
  user_id: string
  username?: string | null
  first_name?: string | null
  avatar_url?: string | null
  class_code?: string | null
  xp?: number | null
  streak_days?: number | null
  accuracy?: number | null
  answered?: number | null
  best_exam_pct?: number | null
  progress_delta?: number | null
}

export type CategoryId = 'brain' | 'marathon' | 'machine' | 'sniper' | 'rocket'

export interface Category {
  id: CategoryId
  emoji: string
  title: string
  /** Ce qui est mesuré, en une ligne. */
  blurb: string
  /** Titre décerné au premier (« Le Cerveau de la semaine »). */
  winnerTitle: string
}

export const CATEGORIES: Category[] = [
  { id: 'brain', emoji: '🧠', title: 'Le Cerveau', blurb: 'Meilleure précision de la semaine (50 réponses min.)', winnerTitle: 'Cerveau' },
  { id: 'marathon', emoji: '🔥', title: 'Le Marathonien', blurb: 'Plus longue série de jours de révision', winnerTitle: 'Marathonien' },
  { id: 'machine', emoji: '⚡', title: 'La Machine', blurb: 'Le plus d’XP cette semaine', winnerTitle: 'Machine' },
  { id: 'sniper', emoji: '🎯', title: 'Le Sniper', blurb: 'Meilleur examen blanc de la semaine', winnerTitle: 'Sniper' },
  { id: 'rocket', emoji: '🚀', title: 'La Fusée', blurb: 'Plus forte progression vs la semaine dernière', winnerTitle: 'Fusée' },
]

/** Seuil de réponses pour être classé au Cerveau. */
export const BRAIN_MIN_ANSWERS = 50
/** Seuil (chaque semaine) pour la Fusée, appliqué côté serveur ; rappelé dans l'interface. */
export const ROCKET_MIN_ANSWERS = 30

export interface Entry {
  user_id: string
  name: string
  /** Pour les initiales d'avatar (prénom en priorité). */
  first_name?: string | null
  username?: string | null
  avatar_url: string | null
  /** Valeur de classement (pourcentage, jours, XP ou points selon la catégorie). */
  value: number
  rank: number
}

export interface Unranked {
  user_id: string
  name: string
  /** Pour les initiales d'avatar (prénom en priorité). */
  first_name?: string | null
  username?: string | null
  avatar_url: string | null
  /** Réponses manquantes pour entrer au classement (0 si la raison est autre). */
  missing: number
}

export interface CategoryRanking {
  ranked: Entry[]
  unranked: Unranked[]
}

/** Nom affichable : pseudo, sinon prénom, sinon « Anonyme ». Coupe tout ce qui suit un « @ ». */
export function safeName(row: Pick<LeaderboardRow, 'username' | 'first_name'> | string | null | undefined): string {
  const raw = typeof row === 'string' || row == null ? row : row.username?.trim() || row.first_name
  const n = (raw ?? '').split('@')[0].trim()
  return n || 'Anonyme'
}

/**
 * Pourcentage en points 0-100. Tolère une vue qui renvoie un ratio (0-1) ou déjà des points.
 * `signed` : pour un écart (−1..1 en ratio, −100..100 en points).
 */
export function toPct(v: number | null | undefined): number | null {
  if (v == null || !Number.isFinite(v)) return null
  return Math.abs(v) <= 1 ? v * 100 : v
}

/** Valeur de classement d'une ligne, ou null si la personne n'est pas classée dans la catégorie. */
export function metricOf(row: LeaderboardRow, cat: CategoryId): number | null {
  switch (cat) {
    case 'brain':
      return (row.answered ?? 0) >= BRAIN_MIN_ANSWERS ? toPct(row.accuracy) : null
    case 'marathon':
      return row.streak_days ?? 0
    case 'machine':
      return row.xp ?? 0
    case 'sniper':
      return toPct(row.best_exam_pct)
    case 'rocket':
      return toPct(row.progress_delta)
  }
}

/** Valeur arrondie utilisée pour comparer (évite des ex æquo cassés par 0,0001 %). */
function key(v: number): number {
  return Math.round(v * 10) / 10
}

/** Classement d'une catégorie : tri décroissant, rang « olympique » (ex æquo = même rang). */
export function rankCategory(rows: LeaderboardRow[], cat: CategoryId): CategoryRanking {
  const ranked: Entry[] = []
  const unranked: Unranked[] = []
  for (const r of rows) {
    const base = { user_id: r.user_id, name: safeName(r), first_name: r.first_name ?? null, username: r.username ?? null, avatar_url: r.avatar_url ?? null }
    const v = metricOf(r, cat)
    if (v === null) {
      const missing = cat === 'brain' ? Math.max(0, BRAIN_MIN_ANSWERS - (r.answered ?? 0)) : 0
      unranked.push({ ...base, missing })
    } else ranked.push({ ...base, value: v, rank: 0 })
  }
  ranked.sort((a, b) => key(b.value) - key(a.value) || a.name.localeCompare(b.name, 'fr'))
  ranked.forEach((e, i) => {
    const prev = ranked[i - 1]
    e.rank = prev && key(prev.value) === key(e.value) ? prev.rank : i + 1
  })
  unranked.sort((a, b) => a.missing - b.missing || a.name.localeCompare(b.name, 'fr'))
  return { ranked, unranked }
}

/** Une catégorie est « vide » si personne n'a de valeur non nulle. */
export function isEmptyRanking(r: CategoryRanking, cat: CategoryId): boolean {
  if (!r.ranked.length) return true
  if (cat === 'marathon' || cat === 'machine') return r.ranked.every((e) => e.value === 0)
  return false
}

/** Texte de la valeur affichée. */
export function formatValue(cat: CategoryId, v: number): string {
  switch (cat) {
    case 'brain':
    case 'sniper':
      return `${Math.round(v)} %`
    case 'marathon':
      return `${v} j`
    case 'machine':
      return `${v} XP`
    case 'rocket': {
      const r = Math.round(v)
      return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r)} pts`
    }
  }
}

export function missingLabel(n: number): string {
  return `encore ${n} réponse${n > 1 ? 's' : ''} pour être classé`
}

// ---------------------------------------------------------------------------
// Semaine (lundi 00:00 Europe/Paris)

const TZ = 'Europe/Paris'

/** Heure murale à Paris de l'instant `d`, sous forme de champs. */
function parisParts(d: Date): { y: number; m: number; day: number; h: number; min: number; s: number; wd: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '0'
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'))
  return { y: +get('year'), m: +get('month'), day: +get('day'), h: +get('hour'), min: +get('minute'), s: +get('second'), wd }
}

/** Décalage de Paris par rapport à UTC (ms) à l'instant `d`. */
function parisOffset(d: Date): number {
  const p = parisParts(d)
  return Date.UTC(p.y, p.m - 1, p.day, p.h, p.min, p.s) - Math.floor(d.getTime() / 1000) * 1000
}

/** Instant du lundi 00:00 (Paris) qui a ouvert la semaine en cours. */
export function weekStart(now = new Date()): Date {
  const p = parisParts(now)
  const back = (p.wd + 6) % 7 // jours depuis lundi
  const wall = Date.UTC(p.y, p.m - 1, p.day - back, 0, 0, 0)
  let t = wall - parisOffset(now)
  t = wall - parisOffset(new Date(t)) // corrige un changement d'heure dans la semaine
  return new Date(t)
}

/** Prochaine remise à zéro : lundi suivant 00:00 (Paris). */
export function nextReset(now = new Date()): Date {
  const start = weekStart(now)
  const p = parisParts(start)
  const wall = Date.UTC(p.y, p.m - 1, p.day + 7, 0, 0, 0)
  let t = wall - parisOffset(start)
  t = wall - parisOffset(new Date(t))
  return new Date(t)
}

/** Clé AAAA-MM-JJ du lundi de la semaine (Paris). */
export function weekKey(now = new Date()): string {
  const p = parisParts(weekStart(now))
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}

/** « 2j 5h », « 5h 12min », « 12min ». */
export function formatCountdown(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60000))
  const d = Math.floor(totalMin / 1440)
  const h = Math.floor((totalMin % 1440) / 60)
  const m = totalMin % 60
  if (d > 0) return `${d}j ${h}h`
  if (h > 0) return `${h}h ${m}min`
  return `${Math.max(1, m)}min`
}

// ---------------------------------------------------------------------------
// Gagnants de la semaine dernière (mémorisés localement, faute de vue historique)

export type Winners = Partial<Record<CategoryId, string>>
const WINNERS_KEY = 'cima:v1:lb-winners'

/** Premier de chaque catégorie (uniquement si un seul premier et une valeur significative). */
export function winnersOf(rows: LeaderboardRow[]): Winners {
  const out: Winners = {}
  for (const c of CATEGORIES) {
    const r = rankCategory(rows, c.id)
    if (isEmptyRanking(r, c.id)) continue
    const firsts = r.ranked.filter((e) => e.rank === 1)
    if (firsts.length === 1 && !(c.id === 'rocket' && firsts[0].value <= 0)) out[c.id] = firsts[0].name
  }
  return out
}

interface WinnersStore {
  [week: string]: Winners
}

function readWinners(): WinnersStore {
  try {
    return JSON.parse(localStorage.getItem(WINNERS_KEY) ?? '{}') as WinnersStore
  } catch {
    return {}
  }
}

/** Mémorise les leaders de la semaine `week` ; garde au plus 3 semaines. */
export function rememberWinners(week: string, w: Winners): void {
  try {
    const all = readWinners()
    all[week] = w
    const keep = Object.keys(all).sort().slice(-3)
    localStorage.setItem(WINNERS_KEY, JSON.stringify(Object.fromEntries(keep.map((k) => [k, all[k]]))))
  } catch {
    /* stockage indisponible */
  }
}

/** Leaders de la semaine précédant `now`, si on les a vus passer. */
export function lastWeekWinners(now = new Date()): Winners {
  const prev = weekKey(new Date(weekStart(now).getTime() - 3 * 86400e3))
  return readWinners()[prev] ?? {}
}

// ---------------------------------------------------------------------------
// Défi de classe

export interface ClassChallenge {
  class_code?: string | null
  week_start?: string | null
  correct_total?: number | null
  target?: number | null
}

export interface ChallengeView {
  done: number
  target: number
  ratio: number
  remaining: number
  message: string
}

export function challengeView(c: ClassChallenge | null | undefined): ChallengeView | null {
  const target = c?.target ?? 0
  if (!c || target <= 0) return null
  const done = Math.max(0, c.correct_total ?? 0)
  const ratio = Math.min(1, done / target)
  const remaining = Math.max(0, target - done)
  let message: string
  if (ratio >= 1) message = 'Défi relevé ! La classe est en feu cette semaine 🎉'
  else if (ratio >= 0.75) message = `Dernière ligne droite : plus que ${remaining} bonnes réponses !`
  else if (ratio >= 0.5) message = 'Plus de la moitié ! On lâche rien 💪'
  else if (ratio >= 0.25) message = 'Bon rythme, chaque carte compte pour toute la classe.'
  else if (done > 0) message = 'C’est parti ! Quelques cartes chacun et le défi tombe.'
  else message = 'Personne n’a encore marqué : lance la première carte !'
  return { done, target, ratio, remaining, message }
}
