/**
 * STORE LOCAL-FIRST — API STABLE (lecture seule pour les autres modules)
 * =====================================================================
 * Données de l'utilisateur courant (id Supabase ou 'guest'), en mémoire + localStorage
 * (clé `cima:v1:<uid>:data`). Toute écriture est locale et immédiate, puis poussée
 * vers Supabase par le moteur lib/sync.ts (file `cima:v1:sync:<uid>:queue`, hors-ligne d'abord).
 *
 * Lecture :
 *   useData(): LocalData          hook React, ré-rend à chaque changement
 *   getData(): LocalData          instantané hors React
 *   subscribe(fn): () => void     abonnement brut (renvoie la désinscription)
 *   currentUser(): string         'guest' ou id Supabase
 *   useSyncStatus()               'idle' | 'syncing' | 'offline' | 'error'
 *   useSettings(): Settings       réglages appareil (confiance 1-5, taille de session, date d'examen)
 *   setExamDate(d) / syncExamDate()  date d'examen locale + profiles.exam_date si connecté
 *   loadExamDetail(id)            réponses détaillées d'un examen (local uniquement)
 *
 * LocalData :
 *   states:   Record<card_id, CardState>  (miroir de card_states : state jsonb ts-fsrs,
 *             due ISO, flagged = « à revoir », mastered, updated_at)
 *   attempts: Attempt[]   (miroir d'attempts ; champ local en plus : confidence 1-5 | null)
 *   exams:    ExamRecord[] (miroir d'exam_sessions ; by_section = {A:{correct,total},…})
 * Types : CardState dans lib/srs.ts, Attempt et ExamRecord dans lib/stats.ts
 * (stats.ts fournit aussi streak, weeklyXp, masteryBy, weakPoints, confidentErrors…).
 *
 * Écriture (réservée aux pages révision/examen) : recordSwipe, recordExam, toggleFlag.
 * Besoin d'un nouveau champ ? Le demander au propriétaire du store plutôt que modifier ici.
 */
import { useSyncExternalStore } from 'react'
import type { Card } from '../content/types'
import { reviewCard, type CardState, type Swipe } from '../lib/srs'
import type { Attempt, ExamRecord } from '../lib/stats'
import { supabase } from '../lib/supabase'
import {
  attemptKey,
  clearQueue,
  enqueue as syncEnqueue,
  flushNow,
  startSync,
  useSyncStatus as useSyncEngineStatus,
  type CardStateRow,
  type SyncItem,
  type SyncStore,
} from '../lib/sync'

/**
 * Store local-first : chaque écriture part d'abord dans localStorage (optimiste),
 * puis une file d'attente est synchronisée avec Supabase en arrière-plan.
 */

export interface LocalData {
  states: Record<string, CardState>
  attempts: Attempt[]
  exams: ExamRecord[]
}

type QueueItem = SyncItem

const PREFIX = 'cima:v1'
export const GUEST = 'guest'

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

const empty = (): LocalData => ({ states: {}, attempts: [], exams: [] })

let uid = GUEST
let data: LocalData = load(GUEST)
const listeners = new Set<() => void>()
const userListeners = new Set<() => void>()

function load(id: string): LocalData {
  return { ...empty(), ...read<LocalData>(`${PREFIX}:${id}:data`, empty()) }
}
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
  try {
    localStorage.removeItem(key)
  } catch {
    /* ignore */
  }
}

export function currentUser(): string {
  return uid
}

/** Bascule de compte. Le premier passage invité → compte importe la progression invitée. */
export function switchUser(id: string): void {
  if (id === uid) return
  uid = id
  data = load(id)
  userListeners.forEach((l) => l()) // la synchro suit l'utilisateur avant toute écriture en file
  if (id !== GUEST) {
    migrateLegacyQueue()
    const guest = load(GUEST)
    const isEmpty = !data.attempts.length && !Object.keys(data.states).length && !data.exams.length
    const hasGuest = guest.attempts.length || Object.keys(guest.states).length || guest.exams.length
    if (isEmpty && hasGuest && !read<boolean>(`${PREFIX}:guest-imported`, false)) {
      data = guest
      write(`${PREFIX}:guest-imported`, true)
      persist()
      enqueue([
        ...Object.values(guest.states).map((row) => ({ table: 'card_states' as const, row })),
        ...guest.attempts.map((row) => ({ table: 'attempts' as const, row })),
        ...guest.exams.map((row) => ({ table: 'exam_sessions' as const, row })),
      ])
    }
  }
  emit()
}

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
    created_at: new Date().toISOString(),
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

export function recordExam(exam: ExamRecord, attempts: Attempt[]): void {
  data = { ...data, exams: [...data.exams, exam], attempts: [...data.attempts, ...attempts] }
  persist()
  emit()
  enqueue([{ table: 'exam_sessions', row: exam }, ...attempts.map((row) => ({ table: 'attempts' as const, row }))])
}

export function toggleFlag(card: Card): void {
  const prev = data.states[card.id]
  if (!prev) return
  const st: CardState = { ...prev, flagged: !prev.flagged, updated_at: new Date().toISOString() }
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

/* ─── Synchronisation Supabase (moteur : lib/sync.ts) ─────────────────────── */

/** Remplace les états locaux par les versions distantes plus récentes (déjà filtrées par sync). */
function applyRemoteStates(rows: CardStateRow[]): void {
  const states = { ...data.states }
  for (const r of rows) states[r.card_id] = r as CardState
  data = { ...data, states }
  persist()
  emit()
}

/** Ajoute l'historique distant absent localement (autre appareil). */
function applyRemoteHistory(remoteAttempts: Attempt[], remoteExams: ExamRecord[]): void {
  const examIds = new Set(data.exams.map((x) => x.id))
  const seen = new Set(data.attempts.map(attemptKey))
  const newExams = remoteExams.filter((x) => !examIds.has(x.id))
  const newAttempts = remoteAttempts.filter((x) => !seen.has(attemptKey(x)))
  if (!newExams.length && !newAttempts.length) return
  const attempts = [...data.attempts, ...newAttempts].sort((x, y) => x.created_at.localeCompare(y.created_at))
  const exams = [...data.exams, ...newExams].sort((x, y) => x.created_at.localeCompare(y.created_at))
  data = { ...data, attempts, exams }
  persist()
  emit()
}

const syncAdapter: SyncStore = {
  currentUser: () => uid,
  getCardStates: () => data.states,
  applyRemoteStates,
  applyRemoteHistory: (a, e) => applyRemoteHistory(a as Attempt[], e as ExamRecord[]),
  subscribeUser: (fn) => {
    userListeners.add(fn)
    return () => {
      userListeners.delete(fn)
    }
  },
}

/** Démarre la synchro (idempotent). Sans Supabase configuré : aucun effet. */
export function startBackgroundSync(): void {
  startSync(syncAdapter, supabase)
}

/** Force l'envoi de la file. */
export function flush(): Promise<void> {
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

/* Réglages locaux (par appareil) */
export interface Settings {
  confidence: boolean
  sessionSize: number
  /** Date d'examen P2 (AAAA-MM-JJ) ou null. */
  examDate: string | null
  /** Modifiée localement sans avoir encore été envoyée à profiles.exam_date. */
  examDateDirty: boolean
  /** Langue d'affichage par défaut des questions (si la carte a une traduction). */
  questionLang: 'en' | 'fr'
}
const SETTINGS_KEY = `${PREFIX}:settings`
let settings: Settings = {
  confidence: true,
  sessionSize: 20,
  examDate: null,
  examDateDirty: false,
  questionLang: 'en',
  ...read<Partial<Settings>>(SETTINGS_KEY, {}),
}
const settingsListeners = new Set<() => void>()
export function updateSettings(patch: Partial<Settings>): void {
  settings = { ...settings, ...patch }
  write(SETTINGS_KEY, settings)
  settingsListeners.forEach((l) => l())
}
export function useSettings(): Settings {
  return useSyncExternalStore(
    (l) => {
      settingsListeners.add(l)
      return () => settingsListeners.delete(l)
    },
    () => settings,
  )
}

/* Détail local d'un examen (réponses), pour la correction détaillée */
export interface ExamDetail {
  card_ids: string[]
  responses: (import('../lib/scoring').Response | null)[]
  flags: boolean[]
  /** Questions affichées en français au moins une fois pendant l'épreuve. */
  translated?: boolean[]
}
export function saveExamDetail(id: string, d: ExamDetail): void {
  write(`${PREFIX}:${uid}:exam:${id}`, d)
}
export function loadExamDetail(id: string): ExamDetail | null {
  return read<ExamDetail | null>(`${PREFIX}:${uid}:exam:${id}`, null)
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
