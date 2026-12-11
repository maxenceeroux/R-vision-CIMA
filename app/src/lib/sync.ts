/**
 * Moteur de synchronisation « hors-ligne d'abord » (app ↔ Supabase, contrat docs/DATA.md).
 *
 * ─── Branchement ─────────────────────────────────────────────────────────────
 * Déjà branché par state/store.ts : `startBackgroundSync()` (appelé par auth.tsx) exécute
 *   startSync(syncAdapter, supabase)
 * et les écritures du store passent par `enqueue([...])`. Pour un autre store, la ligne est :
 *   startSync(store, supabase)   // store : cf. `SyncStore`, seule `currentUser()` est requise
 *
 * Options du store (toutes facultatives) :
 *   - `getCardStates()` + `applyRemoteStates(rows)` : pull initial des card_states (le plus récent gagne) ;
 *   - `applyRemoteHistory(attempts, exams)` : pull de l'historique (autre appareil) ;
 *   - `subscribeUser(fn)` : le moteur suit l'utilisateur du store (sinon la session Supabase).
 *
 * ─── Garanties ───────────────────────────────────────────────────────────────
 * - Aucun effet si Supabase n'est pas configuré (client null) ou en mode invité (pas de session).
 * - File persistée en localStorage par utilisateur (try/catch : stockage indisponible = file en mémoire).
 * - card_states : dédupliqués par carte (le plus récent gagne), upsert par lots ; une ligne distante
 *   plus récente n'est jamais écrasée (le pull la ramènera).
 * - attempts : idempotents via `client_id` (= `card_id|created_at ms`, cf. attemptKey) : upsert
 *   ON CONFLICT (user_id, client_id) DO NOTHING, contrainte unique côté serveur.
 * - exam_sessions : idempotents via leur uuid (upsert ignoreDuplicates) ; `details` (réponses) part avec
 *   l'examen, ou plus tard via `exam_details` (UPDATE de la seule colonne details) pour les anciens examens.
 * - lesson_progress (v3) : upsert par leçon ; fusion « meilleur résultat » côté client (mergeLessonRow) ET
 *   côté serveur (trigger), donc un appareil en retard ne fait jamais baisser étoiles / score.
 * - profile_settings (v3) : profiles.settings, objet entier, le plus récent (`updated_at`) gagne (trigger serveur).
 * - mcs_drafts (v3) : brouillons MCS, le plus récent gagne (trigger serveur : écriture plus ancienne ignorée).
 * - Pull complet à chaque connexion (y compris reconnexion du même compte après déconnexion).
 * - Retry avec backoff exponentiel + gigue ; flush à l'événement `online` et au retour au premier plan.
 */
import { useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

/* ─── Types ───────────────────────────────────────────────────────────────── */

export interface CardStateRow {
  card_id: string
  subject?: string | null
  state?: unknown
  due?: string | null
  flagged?: boolean
  mastered?: boolean
  updated_at: string
}

export interface AttemptRow {
  card_id: string
  subject?: string | null
  chapter?: number | null
  section?: string | null
  correct: boolean
  mode?: 'swipe' | 'exam' | 'lesson' | null
  ms?: number | null
  created_at: string
  /** Confiance 1-5 déclarée avant de répondre (null si échelle désactivée ou examen). */
  confidence?: number | null
  /** Clé d'idempotence ; à défaut, dérivée de attemptKey(). */
  client_id?: string | null
}

export interface ExamSessionRow {
  id: string
  subject?: string | null
  total?: number | null
  correct?: number | null
  by_section?: unknown
  duration_s?: number | null
  created_at: string
  /** Réponses détaillées {card_ids, responses, flags, translated} (v3), null si inconnues. */
  details?: unknown
}

/** Progression d'une leçon (table lesson_progress, v3). */
export interface LessonProgressRow {
  lesson_id: string
  subject?: string | null
  chapter?: number | null
  stars: number
  best_score: number
  quiz_total?: number | null
  xp?: number | null
  attempts_count: number
  completed_at: string | null
  updated_at: string
}

/** profiles.settings (v3) : objet libre, horodaté par `updated_at` (ISO). */
export type SettingsRow = { updated_at: string } & Record<string, unknown>

/** Brouillon MCS (table mcs_drafts, v3). `self_marks` = indices des points du barème cochés. */
export interface McsDraftRow {
  task_id: string
  text: string
  self_marks: number[]
  elapsed_s: number
  started_at: string | null
  submitted_at: string | null
  updated_at: string
}

/** Complément tardif des réponses d'un examen déjà envoyé (UPDATE exam_sessions.details). */
export interface ExamDetailsRow {
  id: string
  details: unknown
}

export type SyncItem =
  | { table: 'card_states'; row: CardStateRow }
  | { table: 'attempts'; row: AttemptRow }
  | { table: 'exam_sessions'; row: ExamSessionRow }
  | { table: 'exam_details'; row: ExamDetailsRow }
  | { table: 'lesson_progress'; row: LessonProgressRow }
  | { table: 'profile_settings'; row: SettingsRow }
  | { table: 'mcs_drafts'; row: McsDraftRow }

/** Élément de file persisté : `qid` identifie l'entrée, `key` l'objet métier (idempotence). */
export type QueueEntry = SyncItem & { qid: string; key: string }

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error'

export interface SyncStore {
  /** Identifiant courant ('guest' ou vide = invité). */
  currentUser(): string
  getCardStates?(): Record<string, CardStateRow>
  applyRemoteStates?(rows: CardStateRow[]): void
  /** Historique distant (autre appareil) : le store fusionne en dédupliquant (examens avec `details`). */
  applyRemoteHistory?(attempts: AttemptRow[], exams: ExamSessionRow[]): void
  /** Réponses détaillées connues localement, par id d'examen (complément des examens distants sans détails). */
  getExamDetails?(): Record<string, unknown>
  getLessonRows?(): Record<string, LessonProgressRow>
  applyRemoteLessons?(rows: LessonProgressRow[]): void
  getSettingsRow?(): SettingsRow | null
  applyRemoteSettings?(row: SettingsRow): void
  /** Après chaque pull des réglages réussi (réglages fusionnés) : réconciliation des drapeaux d'appareil. */
  afterSettingsPull?(): void
  getMcsDrafts?(): Record<string, McsDraftRow>
  applyRemoteMcsDrafts?(rows: McsDraftRow[]): void
  /** Notifie les changements d'utilisateur ; s'il existe, il fait foi (sinon : session Supabase). */
  subscribeUser?(listener: () => void): () => void
}

export interface KV {
  getItem(k: string): string | null
  setItem(k: string, v: string): void
}

export interface EngineOptions {
  supabase: SupabaseClient | null
  store: SyncStore
  storage?: KV | null
  isOnline?: () => boolean
  random?: () => number
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (h: unknown) => void
  batchSize?: number
  baseDelayMs?: number
  maxDelayMs?: number
}

/* ─── Logique pure (testée) ───────────────────────────────────────────────── */

const STATE_COLS = ['card_id', 'subject', 'state', 'due', 'flagged', 'mastered', 'updated_at'] as const
const ATTEMPT_COLS = ['card_id', 'subject', 'chapter', 'section', 'correct', 'mode', 'ms', 'created_at', 'confidence'] as const
const EXAM_COLS = ['id', 'subject', 'total', 'correct', 'by_section', 'duration_s', 'created_at', 'details'] as const
const LESSON_COLS = [
  'lesson_id', 'subject', 'chapter', 'stars', 'best_score', 'quiz_total', 'xp', 'attempts_count', 'completed_at', 'updated_at',
] as const
const MCS_COLS = ['task_id', 'text', 'self_marks', 'elapsed_s', 'started_at', 'submitted_at', 'updated_at'] as const

const ms = (iso: string | null | undefined): number => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isFinite(t) ? t : 0
}

/** Clé d'idempotence : même tentative = même clé, quel que soit le format horaire renvoyé par Postgres. */
export function attemptKey(a: { card_id: string; created_at: string }): string {
  return `${a.card_id}|${ms(a.created_at)}`
}

export function itemKey(it: SyncItem): string {
  switch (it.table) {
    case 'card_states':
      return `cs:${it.row.card_id}`
    case 'attempts':
      return `at:${attemptKey(it.row)}`
    case 'exam_sessions':
      return `ex:${it.row.id}`
    case 'exam_details':
      return `exd:${it.row.id}`
    case 'lesson_progress':
      return `lp:${it.row.lesson_id}`
    case 'profile_settings':
      return 'settings'
    case 'mcs_drafts':
      return `mcs:${it.row.task_id}`
  }
}

/* ─── Fusions v3 ──────────────────────────────────────────────────────────── */

const maxIso = (a: string | null | undefined, b: string | null | undefined): string | null => {
  if (!a) return b ?? null
  if (!b) return a
  return ms(b) > ms(a) ? b : a
}

/**
 * Fusion de deux résultats d'une même leçon : meilleur score et étoiles max, nombre de passages max
 * (jamais additionné : deux appareils peuvent compter le même passage), dates les plus récentes.
 * Même règle que le trigger serveur `lesson_progress_keep_best`.
 */
export function mergeLessonRow(a: LessonProgressRow | undefined, b: LessonProgressRow | undefined): LessonProgressRow {
  if (!a) return b!
  if (!b) return a
  const newer = ms(b.updated_at) >= ms(a.updated_at) ? b : a
  return {
    lesson_id: a.lesson_id,
    subject: newer.subject ?? a.subject ?? b.subject ?? null,
    chapter: newer.chapter ?? a.chapter ?? b.chapter ?? null,
    stars: Math.max(a.stars ?? 0, b.stars ?? 0),
    best_score: Math.max(a.best_score ?? 0, b.best_score ?? 0),
    quiz_total: newer.quiz_total ?? a.quiz_total ?? b.quiz_total ?? null,
    xp: Math.max(a.xp ?? 0, b.xp ?? 0),
    attempts_count: Math.max(a.attempts_count ?? 0, b.attempts_count ?? 0),
    completed_at: maxIso(a.completed_at, b.completed_at),
    updated_at: maxIso(a.updated_at, b.updated_at) ?? a.updated_at,
  }
}

function sameLesson(a: LessonProgressRow | undefined, b: LessonProgressRow | undefined): boolean {
  if (!a || !b) return false
  return (
    a.stars === b.stars &&
    a.best_score === b.best_score &&
    (a.xp ?? 0) === (b.xp ?? 0) &&
    a.attempts_count === b.attempts_count &&
    ms(a.completed_at) === ms(b.completed_at) &&
    ms(a.updated_at) === ms(b.updated_at)
  )
}

/**
 * Fusion des progressions de leçons locale et distante :
 * - `toApply` : résultat fusionné à écrire localement (différent du local) ;
 * - `toPush`  : résultat fusionné à envoyer (différent du distant).
 */
export function mergeLessons(
  local: Record<string, LessonProgressRow>,
  remote: LessonProgressRow[],
): { toApply: LessonProgressRow[]; toPush: LessonProgressRow[] } {
  const remoteBy = new Map(remote.map((r) => [r.lesson_id, r]))
  const ids = new Set([...Object.keys(local), ...remoteBy.keys()])
  const toApply: LessonProgressRow[] = []
  const toPush: LessonProgressRow[] = []
  for (const id of ids) {
    const l = local[id]
    const r = remoteBy.get(id)
    const m = mergeLessonRow(l, r)
    if (!sameLesson(m, l)) toApply.push(m)
    if (!sameLesson(m, r)) toPush.push(m)
  }
  return { toApply, toPush }
}

/** « Le plus récent gagne » générique sur une clé (card_states, mcs_drafts). Égalité : rien ne bouge. */
export function mergeLww<T extends { updated_at: string }>(
  local: Record<string, T>,
  remote: T[],
  keyOf: (row: T) => string,
): { toApply: T[]; toPush: T[] } {
  const toApply: T[] = []
  const toPush: T[] = []
  const seen = new Set<string>()
  for (const r of remote) {
    const k = keyOf(r)
    seen.add(k)
    const l = local[k]
    if (!l || ms(r.updated_at) > ms(l.updated_at)) toApply.push(r)
    else if (ms(l.updated_at) > ms(r.updated_at)) toPush.push(l)
  }
  for (const [k, l] of Object.entries(local)) if (!seen.has(k)) toPush.push(l)
  return { toApply, toPush }
}

/** Réglages du compte : le plus récent gagne. Un objet sans `updated_at` (défauts, `{}`) perd toujours. */
export function mergeSettings(
  local: SettingsRow | null,
  remote: Record<string, unknown> | null,
): { apply: SettingsRow | null; push: SettingsRow | null } {
  const l = ms(local?.updated_at)
  const r = ms(remote?.updated_at as string | undefined)
  if (r > l) return { apply: remote as SettingsRow, push: null }
  if (l > r && local) return { apply: null, push: local }
  return { apply: null, push: null }
}

/** Confiance valide (entier 1-5) ou null : la contrainte CHECK serveur rejetterait tout le lot. */
export function cleanConfidence(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5 ? v : null
}

/** Ligne attempts envoyée au serveur : colonnes du contrat + client_id + user_id. */
export function attemptPayload(row: AttemptRow, userId: string): Record<string, unknown> {
  return {
    ...pickCols(row, ATTEMPT_COLS),
    confidence: cleanConfidence(row.confidence),
    client_id: row.client_id || attemptKey(row),
    user_id: userId,
  }
}

/** Ne garde que les colonnes du contrat (les champs purement locaux ne partent pas). */
export function pickCols(row: object, cols: readonly string[]): Record<string, unknown> {
  const src = row as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const c of cols) if (src[c] !== undefined) out[c] = src[c]
  return out
}

/**
 * Ajoute des éléments à la file en dédupliquant :
 * - card_states, mcs_drafts, profile_settings : une seule entrée par clé, la plus récente (updated_at) ;
 * - lesson_progress : une seule entrée par leçon, fusionnée (meilleur résultat) ;
 * - exam_details : la dernière version ;
 * - attempts / exam_sessions : une seule entrée par clé métier (la première).
 */
export function mergeQueue(queue: QueueEntry[], items: SyncItem[], newId: () => string): QueueEntry[] {
  const out = queue.slice()
  const index = new Map(out.map((e, i) => [e.key, i]))
  for (const it of items) {
    const key = itemKey(it)
    const i = index.get(key)
    if (i === undefined) {
      index.set(key, out.length)
      out.push({ ...it, key, qid: newId() } as QueueEntry)
      continue
    }
    const prev = out[i]
    if (it.table === 'card_states' || it.table === 'mcs_drafts' || it.table === 'profile_settings') {
      const p = prev.row as { updated_at: string }
      if (ms(it.row.updated_at) >= ms(p.updated_at)) out[i] = { ...prev, row: it.row } as QueueEntry
    } else if (it.table === 'lesson_progress') {
      out[i] = { ...prev, row: mergeLessonRow(prev.row as LessonProgressRow, it.row) } as QueueEntry
    } else if (it.table === 'exam_details') {
      out[i] = { ...prev, row: it.row } as QueueEntry
    }
  }
  return out
}

/**
 * Fusion « le plus récent gagne » entre états locaux et distants.
 * - `toApply` : lignes distantes plus récentes (ou absentes localement) à écrire dans le store ;
 * - `toPush`  : lignes locales plus récentes (ou absentes à distance) à renvoyer au serveur.
 */
export function mergeLatest(
  local: Record<string, CardStateRow>,
  remote: CardStateRow[],
): { toApply: CardStateRow[]; toPush: CardStateRow[] } {
  return mergeLww(local, remote, (r) => r.card_id)
}

export function backoffDelay(failures: number, base: number, max: number, random: () => number): number {
  const exp = Math.min(max, base * 2 ** Math.max(0, failures - 1))
  return Math.round(exp / 2 + (random() * exp) / 2) // gigue « égale » : [exp/2, exp]
}

function chunks<T>(arr: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}

/* ─── Moteur ──────────────────────────────────────────────────────────────── */

const PREFIX = 'cima:v1:sync'
const GUESTS = new Set(['', 'guest'])

function defaultStorage(): KV | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function createSyncEngine(opts: EngineOptions) {
  const {
    supabase,
    store,
    isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
    random = Math.random,
    setTimer = (fn, d) => setTimeout(fn, d),
    clearTimer = (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    batchSize = 200,
    baseDelayMs = 2_000,
    maxDelayMs = 5 * 60_000,
  } = opts
  const storage = opts.storage === undefined ? defaultStorage() : opts.storage

  let status: SyncStatus = 'idle'
  const listeners = new Set<() => void>()
  const memory = new Map<string, QueueEntry[]>() // repli si localStorage indisponible
  let running: Promise<void> | null = null
  let again = false
  let failures = 0
  let timer: unknown = null
  let seq = 0
  let pulledFor = ''
  let sessionUser: string | null = null
  let sessionKnown = false
  let pending: SyncItem[] = [] // enqueue avant que la session soit connue

  const newId = () => `${Date.now().toString(36)}-${(seq++).toString(36)}-${random().toString(36).slice(2, 8)}`

  function setStatus(s: SyncStatus) {
    if (s === status) return
    status = s
    listeners.forEach((l) => l())
  }

  /** Utilisateur connecté (session Supabase si connue, sinon store), null en invité. */
  function user(): string | null {
    if (!supabase) return null
    const id = sessionKnown ? sessionUser : store.currentUser()
    return id && !GUESTS.has(id) ? id : null
  }

  const qKey = (u: string) => `${PREFIX}:${u}:queue`
  function readQueue(u: string): QueueEntry[] {
    try {
      const raw = storage?.getItem(qKey(u))
      if (raw) return JSON.parse(raw) as QueueEntry[]
    } catch {
      /* stockage corrompu ou indisponible */
    }
    return memory.get(u) ?? []
  }
  function writeQueue(u: string, q: QueueEntry[]) {
    memory.set(u, q)
    try {
      storage?.setItem(qKey(u), JSON.stringify(q))
    } catch {
      /* quota : la copie mémoire reste */
    }
  }
  function removeSent(u: string, qids: Set<string>) {
    if (qids.size) writeQueue(u, readQueue(u).filter((e) => !qids.has(e.qid)))
  }

  function enqueue(items: SyncItem | SyncItem[]): void {
    if (!supabase) return
    const list = Array.isArray(items) ? items : [items]
    if (!list.length) return
    if (!sessionKnown && GUESTS.has(store.currentUser())) {
      pending = pending.concat(list) // tranché au premier événement d'auth
      return
    }
    const u = user()
    if (!u) return // invité : rien à synchroniser
    writeQueue(u, mergeQueue(readQueue(u), list, newId))
    void flush()
  }

  function schedule(delay: number) {
    if (timer !== null) clearTimer(timer)
    timer = setTimer(() => {
      timer = null
      void flush()
    }, delay)
  }

  async function pushStates(sb: SupabaseClient, u: string, entries: QueueEntry[], sent: Set<string>) {
    for (const batch of chunks(entries, batchSize)) {
      const rows = batch.map((e) => e.row as CardStateRow)
      // Ne pas écraser une version distante plus récente (autre appareil).
      const { data: remote, error: e1 } = await sb
        .from('card_states')
        .select('card_id,updated_at')
        .eq('user_id', u)
        .in('card_id', rows.map((r) => r.card_id))
      if (e1) throw e1
      const remoteAt = new Map(((remote ?? []) as { card_id: string; updated_at: string }[]).map((r) => [r.card_id, ms(r.updated_at)]))
      const fresh = batch.filter((e) => {
        const r = remoteAt.get((e.row as CardStateRow).card_id)
        return r === undefined || ms((e.row as CardStateRow).updated_at) >= r
      })
      if (fresh.length) {
        const { error } = await sb
          .from('card_states')
          .upsert(
            fresh.map((e) => ({ ...pickCols(e.row, STATE_COLS), user_id: u })),
            { onConflict: 'user_id,card_id' },
          )
        if (error) throw error
      }
      batch.forEach((e) => sent.add(e.qid))
      removeSent(u, sent)
    }
  }

  async function pushExams(sb: SupabaseClient, u: string, entries: QueueEntry[], sent: Set<string>) {
    for (const batch of chunks(entries, batchSize)) {
      const { error } = await sb
        .from('exam_sessions')
        .upsert(
          batch.map((e) => ({ ...pickCols(e.row, EXAM_COLS), user_id: u })),
          { onConflict: 'id', ignoreDuplicates: true },
        )
      if (error) throw error
      batch.forEach((e) => sent.add(e.qid))
      removeSent(u, sent)
    }
  }

  async function pushAttempts(sb: SupabaseClient, u: string, entries: QueueEntry[], sent: Set<string>) {
    for (const batch of chunks(entries, batchSize)) {
      // Idempotence serveur : une tentative déjà insérée (réponse perdue, autre onglet) est ignorée.
      const { error } = await sb
        .from('attempts')
        .upsert(
          batch.map((e) => attemptPayload(e.row as AttemptRow, u)),
          { onConflict: 'user_id,client_id', ignoreDuplicates: true },
        )
      if (error) throw error
      batch.forEach((e) => sent.add(e.qid))
      removeSent(u, sent)
    }
  }

  async function pushExamDetails(sb: SupabaseClient, u: string, entries: QueueEntry[], sent: Set<string>) {
    for (const e of entries) {
      const row = e.row as ExamDetailsRow
      // Seule la colonne details est modifiable par le client (grant colonne, migration v3).
      const { error } = await sb.from('exam_sessions').update({ details: row.details }).eq('id', row.id).eq('user_id', u)
      if (error) throw error
      sent.add(e.qid)
      removeSent(u, sent)
    }
  }

  async function pushLessons(sb: SupabaseClient, u: string, entries: QueueEntry[], sent: Set<string>) {
    for (const batch of chunks(entries, batchSize)) {
      // Le trigger serveur garde le meilleur résultat : un renvoi ou un appareil en retard est sans risque.
      const { error } = await sb
        .from('lesson_progress')
        .upsert(
          batch.map((e) => ({ ...pickCols(e.row, LESSON_COLS), user_id: u })),
          { onConflict: 'user_id,lesson_id' },
        )
      if (error) throw error
      batch.forEach((e) => sent.add(e.qid))
      removeSent(u, sent)
    }
  }

  async function pushSettings(sb: SupabaseClient, u: string, entries: QueueEntry[], sent: Set<string>) {
    const last = entries[entries.length - 1]
    if (!last) return
    // Le trigger serveur ignore un objet plus ancien que celui en base (autre appareil).
    const { error } = await sb.from('profiles').update({ settings: last.row }).eq('id', u)
    if (error) throw error
    entries.forEach((e) => sent.add(e.qid))
    removeSent(u, sent)
  }

  async function pushMcs(sb: SupabaseClient, u: string, entries: QueueEntry[], sent: Set<string>) {
    for (const batch of chunks(entries, batchSize)) {
      const { error } = await sb
        .from('mcs_drafts')
        .upsert(
          batch.map((e) => ({ ...pickCols(e.row, MCS_COLS), user_id: u })),
          { onConflict: 'user_id,task_id' },
        )
      if (error) throw error
      batch.forEach((e) => sent.add(e.qid))
      removeSent(u, sent)
    }
  }

  async function runFlush(): Promise<void> {
    const u = user()
    if (!supabase || !u) return setStatus('idle')
    if (!isOnline()) return setStatus('offline')
    const q = readQueue(u)
    if (!q.length) {
      failures = 0
      return setStatus('idle')
    }
    setStatus('syncing')
    const sent = new Set<string>()
    try {
      await pushStates(supabase, u, q.filter((e) => e.table === 'card_states'), sent)
      await pushExams(supabase, u, q.filter((e) => e.table === 'exam_sessions'), sent)
      await pushExamDetails(supabase, u, q.filter((e) => e.table === 'exam_details'), sent)
      await pushAttempts(supabase, u, q.filter((e) => e.table === 'attempts'), sent)
      await pushLessons(supabase, u, q.filter((e) => e.table === 'lesson_progress'), sent)
      await pushSettings(supabase, u, q.filter((e) => e.table === 'profile_settings'), sent)
      await pushMcs(supabase, u, q.filter((e) => e.table === 'mcs_drafts'), sent)
      failures = 0
      setStatus('idle')
      if (readQueue(u).length) again = true // ajouts pendant l'envoi
    } catch (err) {
      failures++
      console.warn('[sync]', err)
      setStatus(isOnline() ? 'error' : 'offline')
      schedule(backoffDelay(failures, baseDelayMs, maxDelayMs, random))
    }
  }

  /** Envoie la file. Les appels concurrents sont fusionnés (un seul envoi à la fois). */
  function flush(): Promise<void> {
    if (running) {
      again = true
      return running
    }
    running = (async () => {
      do {
        again = false
        await runFlush()
      } while (again && status !== 'error' && status !== 'offline')
    })().finally(() => {
      running = null
    })
    return running
  }

  /**
   * Pull complet : card_states, historique (attempts, examens + détails), leçons, réglages, brouillons MCS.
   * Chaque partie est indépendante : une erreur n'empêche pas les autres, mais le pull sera rejoué.
   */
  async function pull(): Promise<void> {
    const u = user()
    if (!supabase || !u || !isOnline()) return
    const parts: (() => Promise<void>)[] = []
    if (store.applyRemoteStates) parts.push(() => pullStates(supabase, u, store.applyRemoteStates!))
    if (store.applyRemoteHistory) parts.push(() => pullHistory(supabase, u, store.applyRemoteHistory!))
    if (store.applyRemoteLessons) parts.push(() => pullLessons(supabase, u, store.applyRemoteLessons!))
    if (store.applyRemoteSettings) parts.push(() => pullSettings(supabase, u, store.applyRemoteSettings!))
    if (store.applyRemoteMcsDrafts) parts.push(() => pullMcs(supabase, u, store.applyRemoteMcsDrafts!))
    let failed: unknown = null
    for (const part of parts) {
      try {
        await part()
      } catch (err) {
        failed = failed ?? err
      }
    }
    if (failed) throw failed
  }

  const queueItems = (u: string, items: SyncItem[]) => {
    if (items.length) writeQueue(u, mergeQueue(readQueue(u), items, newId))
  }

  async function pullLessons(sb: SupabaseClient, u: string, apply: NonNullable<SyncStore['applyRemoteLessons']>) {
    const { data, error } = await sb.from('lesson_progress').select(LESSON_COLS.join(',')).eq('user_id', u).limit(10000)
    if (error) throw error
    if (user() !== u) return
    const { toApply, toPush } = mergeLessons(store.getLessonRows?.() ?? {}, (data ?? []) as unknown as LessonProgressRow[])
    if (toApply.length) apply(toApply)
    queueItems(u, toPush.map((row) => ({ table: 'lesson_progress', row })))
  }

  async function pullSettings(sb: SupabaseClient, u: string, apply: NonNullable<SyncStore['applyRemoteSettings']>) {
    const { data, error } = await sb.from('profiles').select('settings').eq('id', u)
    if (error) throw error
    if (user() !== u) return
    const remote = ((data ?? []) as { settings?: Record<string, unknown> | null }[])[0]?.settings ?? null
    const { apply: next, push } = mergeSettings(store.getSettingsRow?.() ?? null, remote)
    if (next) apply(next)
    if (push) queueItems(u, [{ table: 'profile_settings', row: push }])
    store.afterSettingsPull?.()
  }

  async function pullMcs(sb: SupabaseClient, u: string, apply: NonNullable<SyncStore['applyRemoteMcsDrafts']>) {
    const { data, error } = await sb.from('mcs_drafts').select(MCS_COLS.join(',')).eq('user_id', u).limit(1000)
    if (error) throw error
    if (user() !== u) return
    const { toApply, toPush } = mergeLww(store.getMcsDrafts?.() ?? {}, (data ?? []) as unknown as McsDraftRow[], (r) => r.task_id)
    if (toApply.length) apply(toApply)
    queueItems(u, toPush.map((row) => ({ table: 'mcs_drafts', row })))
  }

  async function pullHistory(sb: SupabaseClient, u: string, apply: NonNullable<SyncStore['applyRemoteHistory']>) {
    const since = new Date(Date.now() - 120 * 86400e3).toISOString()
    const [e, a] = await Promise.all([
      sb.from('exam_sessions').select(EXAM_COLS.join(',')).eq('user_id', u),
      sb.from('attempts').select(ATTEMPT_COLS.join(',')).eq('user_id', u).gte('created_at', since).limit(10000),
    ])
    if (e.error) throw e.error
    if (a.error) throw a.error
    if (user() !== u) return
    const exams = (e.data ?? []) as unknown as ExamSessionRow[]
    apply((a.data ?? []) as unknown as AttemptRow[], exams)
    // Examens envoyés avant la v3 (sans détails) : on complète avec la copie locale.
    const local = store.getExamDetails?.() ?? {}
    queueItems(
      u,
      exams
        .filter((x) => x.details == null && local[x.id] != null)
        .map((x) => ({ table: 'exam_details' as const, row: { id: x.id, details: local[x.id] } })),
    )
  }

  async function pullStates(sb: SupabaseClient, u: string, apply: NonNullable<SyncStore['applyRemoteStates']>) {
    const remote: CardStateRow[] = []
    const page = 1000
    for (let from = 0; ; from += page) {
      const { data, error } = await sb
        .from('card_states')
        .select(STATE_COLS.join(','))
        .eq('user_id', u)
        .order('card_id')
        .range(from, from + page - 1)
      if (error) throw error
      const rows = (data ?? []) as unknown as CardStateRow[]
      remote.push(...rows)
      if (rows.length < page) break
    }
    if (user() !== u) return // changement de compte pendant le pull
    const { toApply, toPush } = mergeLatest(store.getCardStates?.() ?? {}, remote)
    if (toApply.length) apply(toApply)
    queueItems(u, toPush.map((row) => ({ table: 'card_states', row })))
  }

  /** À appeler quand la session change : pull une fois par utilisateur puis flush. */
  async function onUser(id: string | null): Promise<void> {
    sessionKnown = true
    sessionUser = id
    const u = user()
    const buffered = pending
    pending = []
    if (!u) {
      pulledFor = '' // déconnexion : la prochaine connexion (même compte) refait un pull complet
      return setStatus('idle')
    }
    if (buffered.length) writeQueue(u, mergeQueue(readQueue(u), buffered, newId))
    if (pulledFor !== u) {
      try {
        await pull()
        pulledFor = u
      } catch (err) {
        console.warn('[sync:pull]', err)
      }
    }
    failures = 0
    await flush()
  }

  function onOnline() {
    failures = 0
    if (pulledFor !== (user() ?? '')) void onUser(sessionKnown ? sessionUser : store.currentUser())
    else void flush()
  }

  function onOffline() {
    if (user()) setStatus('offline')
  }

  function subscribe(l: () => void) {
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }

  return {
    enqueue,
    flush,
    pull,
    onUser,
    onOnline,
    onOffline,
    subscribe,
    getStatus: () => status,
    pendingCount: () => {
      const u = user()
      return u ? readQueue(u).length : 0
    },
    /** Vide la file de l'utilisateur courant (réinitialisation locale). */
    clear() {
      const u = user()
      if (u) writeQueue(u, [])
    },
    stop() {
      if (timer !== null) clearTimer(timer)
      timer = null
    },
  }
}

export type SyncEngine = ReturnType<typeof createSyncEngine>

/* ─── Singleton applicatif ────────────────────────────────────────────────── */

let engine: SyncEngine | null = null
let teardown: (() => void) | null = null
const fallbackStatus: SyncStatus = 'idle'

/**
 * Démarre la synchronisation (idempotent). Sans client Supabase : aucun effet.
 * Retourne une fonction d'arrêt (tests / HMR).
 */
export function startSync(store: SyncStore, supabase: SupabaseClient | null): () => void {
  if (engine || !supabase) return teardown ?? (() => {})
  const eng = createSyncEngine({ supabase, store })
  engine = eng
  const unsubStatus = eng.subscribe(notifyStatus)

  let unsubUser: () => void
  if (store.subscribeUser) {
    // Le store fait foi : la synchro suit exactement l'utilisateur dont il détient les données.
    let last = store.currentUser()
    unsubUser = store.subscribeUser(() => {
      const id = store.currentUser()
      if (id === last) return
      last = id
      void eng.onUser(id)
    })
    void eng.onUser(last)
  } else {
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      // différé : ne pas appeler Supabase à l'intérieur du callback d'auth (verrou interne)
      setTimeout(() => void eng.onUser(session?.user.id ?? null), 0)
    })
    unsubUser = () => sub.subscription.unsubscribe()
    void supabase.auth.getSession().then(({ data }) => eng.onUser(data.session?.user.id ?? null))
  }

  const hasWindow = typeof window !== 'undefined'
  const onVisible = () => {
    if (document.visibilityState === 'visible') void eng.flush()
  }
  const online = () => eng.onOnline()
  const offline = () => eng.onOffline()
  // filet de sécurité (comme l'ancienne synchro du store) : la file vide ne coûte rien
  const interval = setInterval(() => void eng.flush(), 30_000)
  if (hasWindow) {
    window.addEventListener('online', online)
    window.addEventListener('offline', offline)
    document.addEventListener('visibilitychange', onVisible)
  }

  teardown = () => {
    unsubUser()
    unsubStatus()
    clearInterval(interval)
    if (hasWindow) {
      window.removeEventListener('online', online)
      window.removeEventListener('offline', offline)
      document.removeEventListener('visibilitychange', onVisible)
    }
    eng.stop()
    engine = null
    teardown = null
    notifyStatus()
  }
  notifyStatus()
  return teardown
}

/** Ajoute des écritures à envoyer. Sans effet si la synchro n'est pas démarrée ou en invité. */
export function enqueue(items: SyncItem | SyncItem[]): void {
  engine?.enqueue(items)
}

/** Vide la file en attente de l'utilisateur courant. */
export function clearQueue(): void {
  engine?.clear()
}

/** Force un envoi immédiat (ex. bouton « synchroniser »). */
export function flushNow(): Promise<void> {
  return engine?.flush() ?? Promise.resolve()
}

// Relais global : les composants peuvent s'abonner avant le démarrage du moteur.
const statusListeners = new Set<() => void>()
const notifyStatus = () => statusListeners.forEach((l) => l())

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (l) => {
      statusListeners.add(l)
      return () => {
        statusListeners.delete(l)
      }
    },
    () => engine?.getStatus() ?? fallbackStatus,
    () => fallbackStatus,
  )
}
