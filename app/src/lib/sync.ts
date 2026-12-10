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
 * - exam_sessions : idempotents via leur uuid (upsert ignoreDuplicates).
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
  mode?: 'swipe' | 'exam' | null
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
}

export type SyncItem =
  | { table: 'card_states'; row: CardStateRow }
  | { table: 'attempts'; row: AttemptRow }
  | { table: 'exam_sessions'; row: ExamSessionRow }

/** Élément de file persisté : `qid` identifie l'entrée, `key` l'objet métier (idempotence). */
export type QueueEntry = SyncItem & { qid: string; key: string }

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error'

export interface SyncStore {
  /** Identifiant courant ('guest' ou vide = invité). */
  currentUser(): string
  getCardStates?(): Record<string, CardStateRow>
  applyRemoteStates?(rows: CardStateRow[]): void
  /** Historique distant (autre appareil) : le store fusionne en dédupliquant. */
  applyRemoteHistory?(attempts: AttemptRow[], exams: ExamSessionRow[]): void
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
const EXAM_COLS = ['id', 'subject', 'total', 'correct', 'by_section', 'duration_s', 'created_at'] as const

const ms = (iso: string | null | undefined): number => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isFinite(t) ? t : 0
}

/** Clé d'idempotence : même tentative = même clé, quel que soit le format horaire renvoyé par Postgres. */
export function attemptKey(a: { card_id: string; created_at: string }): string {
  return `${a.card_id}|${ms(a.created_at)}`
}

export function itemKey(it: SyncItem): string {
  if (it.table === 'card_states') return `cs:${it.row.card_id}`
  if (it.table === 'attempts') return `at:${attemptKey(it.row)}`
  return `ex:${it.row.id}`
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
 * - card_states : une seule entrée par carte, la plus récente (updated_at) ;
 * - attempts / exam_sessions : une seule entrée par clé métier.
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
    } else if (it.table === 'card_states') {
      const prev = out[i] as QueueEntry & { table: 'card_states' }
      if (ms(it.row.updated_at) >= ms(prev.row.updated_at)) out[i] = { ...prev, row: it.row }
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
  const toApply: CardStateRow[] = []
  const toPush: CardStateRow[] = []
  const seen = new Set<string>()
  for (const r of remote) {
    seen.add(r.card_id)
    const l = local[r.card_id]
    if (!l || ms(r.updated_at) > ms(l.updated_at)) toApply.push(r)
    else if (ms(l.updated_at) > ms(r.updated_at)) toPush.push(l)
  }
  for (const [id, l] of Object.entries(local)) if (!seen.has(id)) toPush.push(l)
  return { toApply, toPush }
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
      await pushAttempts(supabase, u, q.filter((e) => e.table === 'attempts'), sent)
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

  /** Pull initial : card_states (le plus récent gagne) puis historique attempts/examens. */
  async function pull(): Promise<void> {
    const u = user()
    if (!supabase || !u || !isOnline()) return
    if (store.applyRemoteStates) await pullStates(supabase, u, store.applyRemoteStates)
    if (store.applyRemoteHistory) await pullHistory(supabase, u, store.applyRemoteHistory)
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
    apply((a.data ?? []) as unknown as AttemptRow[], (e.data ?? []) as unknown as ExamSessionRow[])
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
    if (toPush.length) writeQueue(u, mergeQueue(readQueue(u), toPush.map((row) => ({ table: 'card_states', row })), newId))
  }

  /** À appeler quand la session change : pull une fois par utilisateur puis flush. */
  async function onUser(id: string | null): Promise<void> {
    sessionKnown = true
    sessionUser = id
    const u = user()
    const buffered = pending
    pending = []
    if (!u) return setStatus('idle')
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
