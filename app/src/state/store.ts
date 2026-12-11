/**
 * STORE LOCAL-FIRST — API STABLE (lecture seule pour les autres modules)
 * =====================================================================
 * Données de l'utilisateur courant (id Supabase ou 'guest'), en mémoire + localStorage
 * (clés `cima:v1:<uid>:…`). Toute écriture est locale et immédiate, puis poussée
 * vers Supabase par le moteur lib/sync.ts (file `cima:v1:sync:<uid>:queue`, hors-ligne d'abord).
 * Depuis la v3, TOUTE la progression et les préférences suivent le compte (docs/DATA.md, section v3).
 *
 * Lecture :
 *   useData(): LocalData          hook React, ré-rend à chaque changement
 *   getData(): LocalData          instantané hors React
 *   subscribe(fn): () => void     abonnement brut (renvoie la désinscription)
 *   currentUser(): string         'guest' ou id Supabase
 *   useSyncStatus()               'idle' | 'syncing' | 'offline' | 'error'
 *   useSettings() / getSettings() réglages DU COMPTE (confiance, langue, matière…) → profiles.settings
 *   setExamDate(d) / syncExamDate()  date d'examen locale + profiles.exam_date si connecté
 *   loadExamDetail(id)            réponses détaillées d'un examen (→ exam_sessions.details)
 *   loadMcsDraft(id) / saveMcsDraft(id, d)  brouillons MCS (→ mcs_drafts)
 *   useGuestImportOffer() / importGuestProgress() / declineGuestImport()  progression invitée de l'appareil
 *
 * LocalData :
 *   states:   Record<card_id, CardState>  (miroir de card_states)
 *   attempts: Attempt[]   (miroir d'attempts, modes swipe | exam | lesson)
 *   exams:    ExamRecord[] (miroir d'exam_sessions ; by_section = {A:{correct,total},…})
 *   lessons:  ProgressMap  (miroir de lesson_progress)
 *
 * Écriture : recordSwipe, recordExam, toggleFlag, recordLessonAnswer, putLessonResult, saveMcsDraft, updateSettings.
 *
 * Comptes : les données d'un compte ne sont jamais mélangées à celles d'un autre. À la déconnexion
 * (événement SIGNED_OUT) les données locales du compte sont effacées (sa file d'envoi non vide est gardée
 * et repartira à sa prochaine connexion) ; les données invitées et celles des autres comptes restent.
 */
import { useSyncExternalStore } from 'react'
import type { Card } from '../content/types'
import { reviewCard, type CardState, type Swipe } from '../lib/srs'
import type { Attempt, ExamRecord } from '../lib/stats'
import type { LessonResult, ProgressMap } from '../lib/lessons'
import type { Response } from '../lib/scoring'
import { supabase } from '../lib/supabase'
import {
  attemptKey,
  clearQueue,
  enqueue as syncEnqueue,
  flushNow,
  mergeLessonRow,
  mergeLww,
  startSync,
  useSyncStatus as useSyncEngineStatus,
  type CardStateRow,
  type LessonProgressRow,
  type McsDraftRow,
  type SettingsRow,
  type SyncItem,
  type SyncStore,
} from '../lib/sync'

export interface LocalData {
  states: Record<string, CardState>
  attempts: Attempt[]
  exams: ExamRecord[]
  /** Progression du parcours « Apprendre » (lesson_progress). */
  lessons: ProgressMap
}

type QueueItem = SyncItem

const PREFIX = 'cima:v1'
export const GUEST = 'guest'
const SUBJECTS = ['P2', 'E2', 'F2', 'MCS']

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}
function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* quota ou stockage indisponible */
  }
}
function remove(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    /* ignore */
  }
}
/** Clés localStorage commençant par `prefix` (vide si stockage indisponible). */
function keysWithPrefix(prefix: string): string[] {
  const out: string[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith(prefix)) out.push(k)
    }
  } catch {
    /* ignore */
  }
  return out
}

const userPrefix = (id: string) => `${PREFIX}:${id}:`
const empty = (): LocalData => ({ states: {}, attempts: [], exams: [], lessons: {} })
const nowIso = () => new Date().toISOString()

let uid = GUEST
/** Dernier compte connecté (pour effacer ses données à la déconnexion). */
let lastAccount: string | null = null
const listeners = new Set<() => void>()
const userListeners = new Set<() => void>()

/** Données d'un utilisateur ; reprend la progression des leçons de l'ancienne clé `…:lessons`. */
function load(id: string): LocalData {
  const raw = read<Partial<LocalData> | null>(`${PREFIX}:${id}:data`, null)
  const out: LocalData = { ...empty(), ...(raw ?? {}) }
  if (!raw?.lessons) {
    const legacy = read<{ lessons?: ProgressMap } | null>(`${PREFIX}:${id}:lessons`, null)
    if (legacy?.lessons) out.lessons = legacy.lessons
  }
  return out
}
let data: LocalData = load(GUEST)

function persist(): void {
  write(`${PREFIX}:${uid}:data`, data)
}
function emit(): void {
  listeners.forEach((l) => l())
}
function enqueue(items: QueueItem[]): void {
  if (uid === GUEST) return
  syncEnqueue(items) // sans effet si la synchro n'est pas démarrée (Supabase non configuré)
}
/** Ancienne file (avant lib/sync.ts) : reprise une fois puis vidée. */
function migrateLegacyQueue(): void {
  const key = `${PREFIX}:${uid}:queue`
  const legacy = read<QueueItem[]>(key, [])
  if (!legacy.length) return
  enqueue(legacy)
  remove(key)
}

export function currentUser(): string {
  return uid
}

/** Efface toutes les données locales d'un compte (pas sa file d'envoi : rien n'est perdu). */
function clearAccountLocal(id: string): void {
  if (!id || id === GUEST) return
  for (const k of keysWithPrefix(userPrefix(id))) remove(k)
  // Caches du classement de sa classe (non indexés par compte) : jamais montrés au compte suivant.
  for (const k of ACCOUNT_CACHES) remove(k)
}
const ACCOUNT_CACHES = [`${PREFIX}:lb-cache`, `${PREFIX}:lb-winners`]

/** Bascule de compte : chaque compte a ses propres données ; jamais de fusion implicite. */
export function switchUser(id: string): void {
  if (id === uid) return
  flushMcsTimers() // les brouillons en attente partent dans la file du compte qui les a écrits
  const prev = uid
  uid = id
  data = load(id)
  settings = loadSettings(id)
  // Changement direct de compte A → B : les données de A ne restent pas sur l'appareil.
  if (prev !== GUEST && id !== GUEST) clearAccountLocal(prev)
  if (id !== GUEST) lastAccount = id
  userListeners.forEach((l) => l()) // la synchro suit l'utilisateur avant toute écriture en file
  if (id !== GUEST) migrateLegacyQueue()
  refreshOffer()
  emit()
  notifySettings()
  notifyMcs()
}

/** Déconnexion explicite : retour en invité et effacement des données locales du compte. */
function onSignedOut(): void {
  const prev = lastAccount
  switchUser(GUEST)
  if (prev) clearAccountLocal(prev)
  lastAccount = null
}

/* ─── Écritures : révision, examens ────────────────────────────────────────── */

export async function recordSwipe(
  card: Card,
  correct: boolean,
  swipe: Swipe,
  ms: number,
  confidence: number | null = null,
): Promise<void> {
  const st = await reviewCard(data.states[card.id], card.id, card.subject, swipe, correct, confidence)
  const attempt: Attempt = {
    card_id: card.id,
    subject: card.subject,
    chapter: card.chapter,
    section: card.section,
    correct,
    mode: 'swipe',
    ms: Math.round(ms),
    created_at: nowIso(),
    confidence,
  }
  data = { ...data, states: { ...data.states, [card.id]: st }, attempts: [...data.attempts, attempt] }
  persist()
  emit()
  enqueue([
    { table: 'card_states', row: st },
    { table: 'attempts', row: attempt },
  ])
}

/** Enregistre un examen ; ses réponses détaillées (saveExamDetail juste avant) partent avec lui. */
export function recordExam(exam: ExamRecord, attempts: Attempt[]): void {
  data = { ...data, exams: [...data.exams, exam], attempts: [...data.attempts, ...attempts] }
  persist()
  emit()
  enqueue([
    { table: 'exam_sessions', row: { ...exam, details: loadExamDetail(exam.id) ?? undefined } },
    ...attempts.map((row) => ({ table: 'attempts' as const, row })),
  ])
}

export function toggleFlag(card: Card): void {
  const prev = data.states[card.id]
  if (!prev) return
  const st: CardState = { ...prev, flagged: !prev.flagged, updated_at: nowIso() }
  data = { ...data, states: { ...data.states, [card.id]: st } }
  persist()
  emit()
  enqueue([{ table: 'card_states', row: st }])
}

export function resetLocal(): void {
  data = empty()
  persist()
  clearQueue()
  emit()
}

/* ─── Leçons ───────────────────────────────────────────────────────────────── */

export interface LessonAnswer {
  /** `<lesson_id>-<écran>` : identifiant stable de la question de leçon. */
  card_id: string
  subject: string
  chapter: number
  section: string
  correct: boolean
  ms: number
}

/** Réponse à un quiz / une vérification / une mise en situation de leçon : attempt mode 'lesson' (XP, série, classements). */
export function recordLessonAnswer(a: LessonAnswer): void {
  const attempt: Attempt = { ...a, mode: 'lesson', ms: Math.max(0, Math.round(a.ms)), created_at: nowIso(), confidence: null }
  data = { ...data, attempts: [...data.attempts, attempt] }
  persist()
  emit()
  enqueue([{ table: 'attempts', row: attempt }])
}

const EPOCH = '1970-01-01T00:00:00.000Z'

export function lessonRow(id: string, r: LessonResult): LessonProgressRow {
  const subject = r.subject && SUBJECTS.includes(r.subject) ? r.subject : null
  return {
    lesson_id: id,
    subject,
    chapter: r.chapter ?? null,
    stars: Math.max(0, Math.min(3, Math.round(r.stars || 0))),
    best_score: Math.max(0, Math.round(r.best || 0)),
    quiz_total: r.total ?? null,
    xp: Math.max(0, Math.round(r.xp || 0)),
    attempts_count: Math.max(0, r.attempts ?? (r.done ? 1 : 0)),
    completed_at: r.completed_at,
    updated_at: r.updated_at ?? r.completed_at ?? EPOCH,
  }
}

export function lessonFromRow(row: LessonProgressRow): LessonResult {
  return {
    done: !!row.completed_at || row.stars > 0,
    stars: row.stars,
    best: row.best_score,
    total: row.quiz_total ?? 0,
    xp: row.xp ?? 0,
    completed_at: row.completed_at,
    attempts: row.attempts_count,
    updated_at: row.updated_at,
    subject: row.subject ?? undefined,
    chapter: row.chapter ?? undefined,
  }
}

/** Écrit le résultat (déjà fusionné par lib/lessonProgress) d'une leçon et l'envoie. */
export function putLessonResult(id: string, r: LessonResult): void {
  const next: LessonResult = { ...r, updated_at: nowIso() }
  data = { ...data, lessons: { ...data.lessons, [id]: next } }
  persist()
  emit()
  enqueue([{ table: 'lesson_progress', row: lessonRow(id, next) }])
}

function lessonRows(lessons: ProgressMap): Record<string, LessonProgressRow> {
  return Object.fromEntries(Object.entries(lessons).map(([id, r]) => [id, lessonRow(id, r)]))
}

/* ─── Réponses détaillées des examens ─────────────────────────────────────── */

export interface ExamDetail {
  card_ids: string[]
  responses: (Response | null)[]
  flags: boolean[]
  /** Questions affichées en français au moins une fois pendant l'épreuve. */
  translated?: boolean[]
}
const examKey = (id: string, examId: string) => `${PREFIX}:${id}:exam:${examId}`

export function saveExamDetail(id: string, d: ExamDetail): void {
  write(examKey(uid, id), d)
}
export function loadExamDetail(id: string): ExamDetail | null {
  return read<ExamDetail | null>(examKey(uid, id), null)
}
function isExamDetail(v: unknown): v is ExamDetail {
  const d = v as ExamDetail | null
  return !!d && typeof d === 'object' && Array.isArray(d.card_ids) && Array.isArray(d.responses)
}
function listExamDetails(id: string): Record<string, ExamDetail> {
  const prefix = `${PREFIX}:${id}:exam:`
  const out: Record<string, ExamDetail> = {}
  for (const k of keysWithPrefix(prefix)) {
    const d = read<unknown>(k, null)
    if (isExamDetail(d)) out[k.slice(prefix.length)] = d
  }
  return out
}

/* ─── Brouillons MCS ──────────────────────────────────────────────────────── */

export interface McsDraft {
  draft: string
  startedAt: number | null
  submittedAt: number | null
  checked: number[]
  updated_at?: string
}
const mcsKey = (id: string, taskId: string) => `${PREFIX}:${id}:mcs:${taskId}`
const mcsListeners = new Set<() => void>()
const mcsTimers = new Map<string, { timer: ReturnType<typeof setTimeout>; user: string }>()
const MCS_DEBOUNCE_MS = 1500

function notifyMcs(): void {
  mcsListeners.forEach((l) => l())
}
export function subscribeMcsDrafts(fn: () => void): () => void {
  mcsListeners.add(fn)
  return () => {
    mcsListeners.delete(fn)
  }
}

export function loadMcsDraft(taskId: string): McsDraft | null {
  return read<McsDraft | null>(mcsKey(uid, taskId), null)
}

const isoOrNull = (t: number | null) => (t ? new Date(t).toISOString() : null)
const msOrNull = (s: string | null | undefined) => {
  const t = s ? Date.parse(s) : NaN
  return Number.isFinite(t) ? t : null
}

export function mcsRow(taskId: string, d: McsDraft): McsDraftRow {
  const end = d.submittedAt ?? Date.now()
  return {
    task_id: taskId,
    text: d.draft ?? '',
    self_marks: (d.checked ?? []).filter((i) => Number.isInteger(i) && i >= 0),
    elapsed_s: d.startedAt ? Math.max(0, Math.round((end - d.startedAt) / 1000)) : 0,
    started_at: isoOrNull(d.startedAt),
    submitted_at: isoOrNull(d.submittedAt),
    updated_at: d.updated_at ?? EPOCH,
  }
}
export function mcsFromRow(r: McsDraftRow): McsDraft {
  return {
    draft: r.text ?? '',
    startedAt: msOrNull(r.started_at),
    submittedAt: msOrNull(r.submitted_at),
    checked: Array.isArray(r.self_marks) ? r.self_marks : [],
    updated_at: r.updated_at,
  }
}
function listMcsDrafts(id: string): Record<string, McsDraft> {
  const prefix = `${PREFIX}:${id}:mcs:`
  const out: Record<string, McsDraft> = {}
  for (const k of keysWithPrefix(prefix)) {
    const d = read<McsDraft | null>(k, null)
    if (d && typeof d === 'object') out[k.slice(prefix.length)] = d
  }
  return out
}

function sendMcs(taskId: string, user: string): void {
  mcsTimers.delete(taskId)
  if (user !== uid) return
  const d = read<McsDraft | null>(mcsKey(user, taskId), null)
  if (d) enqueue([{ table: 'mcs_drafts', row: mcsRow(taskId, d) }])
}
/** Envoie tout de suite les brouillons en attente (changement de compte, page masquée). */
function flushMcsTimers(): void {
  for (const [taskId, t] of [...mcsTimers]) {
    clearTimeout(t.timer)
    sendMcs(taskId, t.user)
  }
}

/** Sauvegarde locale immédiate ; envoi groupé (anti-rebond) pour ne pas envoyer chaque frappe. `null` = recommencer. */
export function saveMcsDraft(taskId: string, d: McsDraft | null): void {
  const next: McsDraft = { ...(d ?? { draft: '', startedAt: null, submittedAt: null, checked: [] }), updated_at: nowIso() }
  write(mcsKey(uid, taskId), next)
  const prev = mcsTimers.get(taskId)
  if (prev) clearTimeout(prev.timer)
  const user = uid
  mcsTimers.set(taskId, { timer: setTimeout(() => sendMcs(taskId, user), MCS_DEBOUNCE_MS), user })
}

/* ─── Progression invitée de l'appareil → compte (sur proposition) ─────────── */

const declinedKey = (id: string) => `${PREFIX}:guest-import-declined:${id}`
let offer = false
const offerListeners = new Set<() => void>()

function guestHasProgress(): boolean {
  const g = load(GUEST)
  if (g.attempts.length || g.exams.length || Object.keys(g.states).length || Object.keys(g.lessons).length) return true
  return Object.values(listMcsDrafts(GUEST)).some((d) => d.draft?.trim() || d.startedAt)
}

function refreshOffer(): void {
  const next =
    uid !== GUEST &&
    !read<boolean>(`${PREFIX}:guest-imported`, false) && // import automatique d'avant la v3 : déjà fait
    !read<boolean>(declinedKey(uid), false) &&
    guestHasProgress()
  if (next !== offer) {
    offer = next
    offerListeners.forEach((l) => l())
  }
}

/** Vrai quand le compte connecté peut importer la progression invitée de cet appareil. */
export function guestImportOffered(): boolean {
  return offer
}

export function useGuestImportOffer(): boolean {
  return useSyncExternalStore(
    (l) => {
      offerListeners.add(l)
      return () => offerListeners.delete(l)
    },
    () => offer,
  )
}

/** Fusion pure des données invitées dans celles du compte (rien n'est perdu, rien n'est dupliqué). */
export function mergeLocalData(account: LocalData, guest: LocalData): LocalData {
  const { toApply } = mergeLww(
    account.states as unknown as Record<string, CardStateRow>,
    Object.values(guest.states) as unknown as CardStateRow[],
    (r) => r.card_id,
  )
  const states = { ...account.states }
  for (const r of toApply) states[r.card_id] = r as unknown as CardState
  const seen = new Set(account.attempts.map(attemptKey))
  const attempts = [...account.attempts, ...guest.attempts.filter((a) => !seen.has(attemptKey(a)))].sort((x, y) =>
    x.created_at.localeCompare(y.created_at),
  )
  const examIds = new Set(account.exams.map((e) => e.id))
  const exams = [...account.exams, ...guest.exams.filter((e) => !examIds.has(e.id))].sort((x, y) => x.created_at.localeCompare(y.created_at))
  const lessons = { ...account.lessons }
  for (const [id, r] of Object.entries(guest.lessons)) {
    lessons[id] = lessonFromRow(mergeLessonRow(account.lessons[id] ? lessonRow(id, account.lessons[id]) : undefined, lessonRow(id, r)))
  }
  return { states, attempts, exams, lessons }
}

/** Importe la progression invitée de l'appareil dans le compte connecté, puis l'efface de l'invité. */
export function importGuestProgress(): void {
  if (uid === GUEST) return
  const guest = load(GUEST)
  data = mergeLocalData(data, guest)
  persist()
  // Réponses d'examens et brouillons MCS invités
  for (const [id, d] of Object.entries(listExamDetails(GUEST))) if (!read(examKey(uid, id), null)) write(examKey(uid, id), d)
  const mine = listMcsDrafts(uid)
  const guestMcs = listMcsDrafts(GUEST)
  const { toApply } = mergeLww(
    Object.fromEntries(Object.entries(mine).map(([k, d]) => [k, mcsRow(k, d)])),
    Object.entries(guestMcs).map(([k, d]) => mcsRow(k, d)),
    (r) => r.task_id,
  )
  for (const r of toApply) write(mcsKey(uid, r.task_id), guestMcs[r.task_id])
  enqueue([
    ...Object.values(guest.states).map((row) => ({ table: 'card_states' as const, row })),
    ...guest.attempts.map((row) => ({ table: 'attempts' as const, row })),
    ...guest.exams.map((row) => ({ table: 'exam_sessions' as const, row: { ...row, details: loadExamDetail(row.id) ?? undefined } })),
    ...Object.entries(guest.lessons).map(([id, r]) => ({ table: 'lesson_progress' as const, row: lessonRow(id, data.lessons[id] ?? r) })),
    ...toApply.map((row) => ({ table: 'mcs_drafts' as const, row })),
  ])
  // La progression invitée appartient désormais au compte : elle ne pourra pas être importée ailleurs.
  for (const k of keysWithPrefix(userPrefix(GUEST))) if (!k.endsWith(':settings')) remove(k)
  refreshOffer()
  emit()
  notifyMcs()
}

/** Garde la progression invitée sur l'appareil, sans la proposer à nouveau à ce compte. */
export function declineGuestImport(): void {
  if (uid === GUEST) return
  write(declinedKey(uid), true)
  refreshOffer()
}

/* ─── Synchronisation Supabase (moteur : lib/sync.ts) ─────────────────────── */

/** Remplace les états locaux par les versions distantes plus récentes (déjà filtrées par sync). */
function applyRemoteStates(rows: CardStateRow[]): void {
  const states = { ...data.states }
  for (const r of rows) states[r.card_id] = r as CardState
  data = { ...data, states }
  persist()
  emit()
}

/** Ajoute l'historique distant absent localement (autre appareil), avec les réponses d'examen. */
function applyRemoteHistory(remoteAttempts: Attempt[], remoteExams: (ExamRecord & { details?: unknown })[]): void {
  let detailsAdded = false
  for (const x of remoteExams) {
    if (isExamDetail(x.details) && !loadExamDetail(x.id)) {
      saveExamDetail(x.id, x.details)
      detailsAdded = true
    }
  }
  const examIds = new Set(data.exams.map((x) => x.id))
  const seen = new Set(data.attempts.map(attemptKey))
  const newExams = remoteExams.filter((x) => !examIds.has(x.id)).map(({ details: _d, ...x }) => x as ExamRecord)
  const newAttempts = remoteAttempts.filter((x) => !seen.has(attemptKey(x)))
  if (!newExams.length && !newAttempts.length) {
    if (detailsAdded) emit()
    return
  }
  const attempts = [...data.attempts, ...newAttempts].sort((x, y) => x.created_at.localeCompare(y.created_at))
  const exams = [...data.exams, ...newExams].sort((x, y) => x.created_at.localeCompare(y.created_at))
  data = { ...data, attempts, exams }
  persist()
  emit()
}

function applyRemoteLessons(rows: LessonProgressRow[]): void {
  const lessons = { ...data.lessons }
  for (const r of rows) lessons[r.lesson_id] = lessonFromRow(r)
  data = { ...data, lessons }
  persist()
  emit()
}

function applyRemoteMcsDrafts(rows: McsDraftRow[]): void {
  for (const r of rows) write(mcsKey(uid, r.task_id), mcsFromRow(r))
  notifyMcs()
}

const syncAdapter: SyncStore = {
  currentUser: () => uid,
  getCardStates: () => data.states,
  applyRemoteStates,
  applyRemoteHistory: (a, e) => applyRemoteHistory(a as Attempt[], e as (ExamRecord & { details?: unknown })[]),
  getExamDetails: () => listExamDetails(uid),
  getLessonRows: () => lessonRows(data.lessons),
  applyRemoteLessons,
  getSettingsRow: () => (settings.updated_at ? settingsRow(settings) : null),
  applyRemoteSettings: (row) => applyRemoteSettings(row),
  afterSettingsPull: () => reconcileOnboarding(),
  getMcsDrafts: () => Object.fromEntries(Object.entries(listMcsDrafts(uid)).map(([k, d]) => [k, mcsRow(k, d)])),
  applyRemoteMcsDrafts,
  subscribeUser: (fn) => {
    userListeners.add(fn)
    return () => {
      userListeners.delete(fn)
    }
  },
}

let authWatch = false
/** Démarre la synchro (idempotent). Sans Supabase configuré : aucun effet. */
export function startBackgroundSync(): void {
  startSync(syncAdapter, supabase)
  if (authWatch || !supabase) return
  authWatch = true
  supabase.auth.onAuthStateChange((event) => {
    // différé : ne pas rappeler Supabase dans le callback d'auth (verrou interne)
    if (event === 'SIGNED_OUT') setTimeout(onSignedOut, 0)
  })
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', flushMcsTimers)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushMcsTimers()
    })
  }
}

/** Force l'envoi de la file. */
export function flush(): Promise<void> {
  flushMcsTimers()
  return flushNow()
}

export function getData(): LocalData {
  return data
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function useData(): LocalData {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => data,
  )
}

export const useSyncStatus = useSyncEngineStatus

/* ─── Réglages du compte (profiles.settings ; invité : cet appareil) ───────── */
export interface Settings {
  confidence: boolean
  sessionSize: number
  /** Date d'examen P2 (AAAA-MM-JJ) ou null → profiles.exam_date (mécanisme dédié). */
  examDate: string | null
  /** Modifiée localement sans avoir encore été envoyée à profiles.exam_date. */
  examDateDirty: boolean
  /** Langue d'affichage par défaut des questions (si la carte a une traduction). */
  questionLang: 'en' | 'fr'
  /** Matière sélectionnée (révision, fiches, examen). */
  subject: string
  /** Dernière matière ouverte dans le parcours « Apprendre ». */
  learnSubject: string | null
  /** Présentation déjà vue. */
  onboardingSeen: boolean
  /** Horodatage des réglages synchronisés ('' = jamais modifiés : le compte fait foi). */
  updated_at: string
}

/** Réglages partagés entre appareils (profiles.settings). examDate a sa propre colonne. */
const SYNCED_KEYS = ['confidence', 'sessionSize', 'questionLang', 'subject', 'learnSubject', 'onboardingSeen'] as const
type SyncedKey = (typeof SYNCED_KEYS)[number]

const DEFAULT_SETTINGS: Settings = {
  confidence: true,
  sessionSize: 20,
  examDate: null,
  examDateDirty: false,
  questionLang: 'en',
  subject: 'P2',
  learnSubject: null,
  onboardingSeen: false,
  updated_at: '',
}

/** Garde uniquement les valeurs valides (les réglages distants ne sont pas fiables a priori). */
export function cleanSettings(src: Record<string, unknown>): Partial<Settings> {
  const out: Partial<Settings> = {}
  if (typeof src.confidence === 'boolean') out.confidence = src.confidence
  if (typeof src.sessionSize === 'number' && Number.isInteger(src.sessionSize) && src.sessionSize >= 5 && src.sessionSize <= 200)
    out.sessionSize = src.sessionSize
  if (src.questionLang === 'en' || src.questionLang === 'fr') out.questionLang = src.questionLang
  if (typeof src.subject === 'string' && SUBJECTS.includes(src.subject)) out.subject = src.subject
  if (src.learnSubject === null || (typeof src.learnSubject === 'string' && src.learnSubject.length <= 10)) out.learnSubject = src.learnSubject
  if (typeof src.onboardingSeen === 'boolean') out.onboardingSeen = src.onboardingSeen
  if (typeof src.examDate === 'string' || src.examDate === null) out.examDate = src.examDate as string | null
  if (typeof src.examDateDirty === 'boolean') out.examDateDirty = src.examDateDirty
  if (typeof src.updated_at === 'string') out.updated_at = src.updated_at
  return out
}

function settingsRow(s: Settings): SettingsRow {
  const row: SettingsRow = { updated_at: s.updated_at }
  for (const k of SYNCED_KEYS) row[k] = s[k]
  return row
}

const settingsKey = (id: string) => `${PREFIX}:${id}:settings`

/**
 * Réglages d'avant la v3 (globaux à l'appareil : `cima:v1:settings`, `cima:v1:subject`) : repris une fois
 * par l'invité et par le premier compte chargé sans réglages, puis supprimés.
 */
let legacySeed: Partial<Settings> | null = (() => {
  const g = read<Record<string, unknown> | null>(`${PREFIX}:settings`, null)
  let subj: string | null = null
  try {
    subj = localStorage.getItem(`${PREFIX}:subject`)
  } catch {
    /* ignore */
  }
  if (!g && !subj) return null
  const seed = cleanSettings({ ...(g ?? {}), ...(subj ? { subject: subj } : {}) })
  delete seed.updated_at
  remove(`${PREFIX}:settings`)
  remove(`${PREFIX}:subject`)
  return seed
})()

function loadSettings(id: string): Settings {
  const stored = read<Record<string, unknown> | null>(settingsKey(id), null)
  if (stored) return { ...DEFAULT_SETTINGS, ...cleanSettings(stored) }
  let s: Settings = { ...DEFAULT_SETTINGS }
  if (legacySeed) {
    s = { ...s, ...legacySeed }
    if (id !== GUEST) legacySeed = null
  }
  // Dernière matière du parcours, autrefois dans `…:lessons`
  const legacyLessons = read<{ lastSubject?: string | null } | null>(`${PREFIX}:${id}:lessons`, null)
  if (legacyLessons?.lastSubject && !s.learnSubject) s.learnSubject = legacyLessons.lastSubject
  write(settingsKey(id), s)
  return s
}

let settings: Settings = loadSettings(GUEST)
const settingsListeners = new Set<() => void>()
function notifySettings(): void {
  settingsListeners.forEach((l) => l())
}

/** Met à jour les réglages ; ceux du compte partent vers profiles.settings (le plus récent gagne). */
export function updateSettings(patch: Partial<Settings>): void {
  const synced = SYNCED_KEYS.some((k: SyncedKey) => k in patch && patch[k] !== settings[k])
  settings = { ...settings, ...patch, ...(synced ? { updated_at: nowIso() } : {}) }
  write(settingsKey(uid), settings)
  notifySettings()
  if (synced) enqueue([{ table: 'profile_settings', row: settingsRow(settings) }])
}

function applyRemoteSettings(row: Record<string, unknown>): void {
  const clean = cleanSettings(row)
  delete clean.examDate // propre colonne (profiles.exam_date)
  delete clean.examDateDirty
  settings = { ...settings, ...clean }
  write(settingsKey(uid), settings)
  notifySettings()
}

/** Drapeau d'appareil « présentation vue » (posé avant la connexion : l'écran précède l'inscription). */
export const DEVICE_ONBOARDING_KEY = 'cima.onboarding.v1'

function deviceOnboardingSeen(): boolean {
  try {
    return localStorage.getItem(DEVICE_ONBOARDING_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Après le pull des réglages d'un compte : une présentation vue sur cet appareil (avant l'inscription)
 * est recopiée dans profiles.settings ; à l'inverse un compte qui l'a déjà vue repose le drapeau d'appareil.
 */
function reconcileOnboarding(): void {
  if (uid === GUEST) return
  if (settings.onboardingSeen) {
    try {
      localStorage.setItem(DEVICE_ONBOARDING_KEY, '1')
    } catch {
      /* stockage indisponible */
    }
  } else if (deviceOnboardingSeen()) updateSettings({ onboardingSeen: true })
}

export function getSettings(): Settings {
  return settings
}

export function subscribeSettings(fn: () => void): () => void {
  settingsListeners.add(fn)
  return () => {
    settingsListeners.delete(fn)
  }
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribeSettings, () => settings)
}

/* Date d'examen : locale d'abord, copiée dans profiles.exam_date quand on est connecté */
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

async function pushExamDate(id: string, date: string | null): Promise<void> {
  if (!supabase || id === GUEST) return
  const { error } = await supabase.from('profiles').update({ exam_date: date }).eq('id', id)
  if (!error && uid === id && settings.examDate === date) updateSettings({ examDateDirty: false })
}

export function setExamDate(date: string | null): void {
  const d = date && DATE_RE.test(date) ? date : null
  updateSettings({ examDate: d, examDateDirty: true })
  void pushExamDate(uid, d).catch(() => {
    /* hors ligne : renvoyée à la prochaine connexion */
  })
}

/**
 * À la connexion : une modification locale non envoyée (ou un profil sans date) part vers le serveur,
 * sinon la date du profil (autre appareil) devient la date locale.
 */
export async function syncExamDate(id: string): Promise<void> {
  if (!supabase || id === GUEST) return
  const { data: row, error } = await supabase.from('profiles').select('exam_date').eq('id', id).maybeSingle()
  if (error || uid !== id) return
  const remote = (row?.exam_date as string | null | undefined) ?? null
  if (settings.examDateDirty || (!remote && settings.examDate)) await pushExamDate(id, settings.examDate)
  else if (remote !== settings.examDate) updateSettings({ examDate: remote })
}
