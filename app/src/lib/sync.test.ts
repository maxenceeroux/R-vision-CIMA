import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  attemptKey,
  backoffDelay,
  createSyncEngine,
  mergeLatest,
  mergeLessonRow,
  mergeLessons,
  mergeLww,
  mergeQueue,
  mergeSettings,
  type CardStateRow,
  type LessonProgressRow,
  type McsDraftRow,
  type KV,
  type SyncItem,
  type SyncStore,
} from './sync'

/* ─── Faux client Supabase (en mémoire) ──────────────────────────────────── */

type Row = Record<string, unknown>
interface Call {
  table: string
  op: 'select' | 'insert' | 'upsert' | 'update'
  rows?: Row[]
}

function fakeSupabase(init: Record<string, Row[]> = {}) {
  const db: Record<string, Row[]> = {
    card_states: [],
    attempts: [],
    exam_sessions: [],
    lesson_progress: [],
    mcs_drafts: [],
    profiles: [],
    ...init,
  }
  const calls: Call[] = []
  const failures: Record<string, number> = {} // `${table}:${op}` -> nb d'échecs restants

  const fail = (table: string, op: string) => {
    const k = `${table}:${op}`
    if (failures[k]) {
      failures[k]--
      return { message: 'network down' }
    }
    return null
  }

  function from(table: string) {
    const filters: ((r: Row) => boolean)[] = []
    let range: [number, number] | null = null
    const q = {
      select() {
        calls.push({ table, op: 'select' })
        return q
      },
      eq(col: string, v: unknown) {
        filters.push((r) => r[col] === v)
        return q
      },
      in(col: string, vs: unknown[]) {
        filters.push((r) => vs.includes(r[col]))
        return q
      },
      order() {
        return q
      },
      limit() {
        return q
      },
      gte(col: string, v: string) {
        filters.push((r) => typeof r[col] !== 'string' || Date.parse(r[col] as string) >= Date.parse(v))
        return q
      },
      range(a: number, b: number) {
        range = [a, b]
        return q
      },
      then(res: (v: { data: Row[] | null; error: unknown }) => unknown, rej?: (e: unknown) => unknown) {
        const error = fail(table, 'select')
        let data = error ? null : db[table].filter((r) => filters.every((f) => f(r)))
        if (data && range) data = data.slice(range[0], range[1] + 1)
        return Promise.resolve({ data, error }).then(res, rej)
      },
      update(values: Row) {
        const where: ((r: Row) => boolean)[] = []
        const chain = {
          eq(col: string, v: unknown) {
            where.push((r) => r[col] === v)
            return chain
          },
          then(res: (v: { error: unknown }) => unknown, rej?: (e: unknown) => unknown) {
            calls.push({ table, op: 'update', rows: [values] })
            const error = fail(table, 'update')
            if (!error) db[table].filter((r) => where.every((f) => f(r))).forEach((r) => Object.assign(r, values))
            return Promise.resolve({ error }).then(res, rej)
          },
        }
        return chain
      },
      insert(rows: Row[]) {
        calls.push({ table, op: 'insert', rows })
        const error = fail(table, 'insert')
        if (!error) db[table].push(...rows)
        return Promise.resolve({ error })
      },
      upsert(rows: Row[], opts: { onConflict: string; ignoreDuplicates?: boolean }) {
        calls.push({ table, op: 'upsert', rows })
        const error = fail(table, 'upsert')
        if (!error) {
          const cols = opts.onConflict.split(',')
          for (const r of rows) {
            const i = db[table].findIndex((x) => cols.every((c) => x[c] === r[c]))
            if (i < 0) db[table].push(r)
            else if (!opts.ignoreDuplicates) db[table][i] = { ...db[table][i], ...r }
          }
        }
        return Promise.resolve({ error })
      },
    }
    return q
  }

  const client = { from } as unknown as SupabaseClient
  return { client, db, calls, failures }
}

function memStorage(): KV & { map: Map<string, string> } {
  const map = new Map<string, string>()
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) }
}

const U = 'user-1'
const state = (card_id: string, updated_at: string, extra: Partial<CardStateRow> = {}): CardStateRow => ({
  card_id,
  subject: 'P2',
  state: { reps: 1 },
  due: updated_at,
  flagged: false,
  mastered: false,
  updated_at,
  ...extra,
})
const attempt = (card_id: string, created_at: string) => ({
  card_id,
  subject: 'P2',
  chapter: 1,
  section: 'A',
  correct: true,
  mode: 'swipe' as const,
  ms: 1200,
  created_at,
  confidence: 4 as number | null,
})

function setup(opts: { online?: boolean; store?: Partial<SyncStore>; init?: Record<string, Row[]> } = {}) {
  const sb = fakeSupabase(opts.init)
  const storage = memStorage()
  const timers: { fn: () => void; ms: number }[] = []
  let online = opts.online ?? true
  const store: SyncStore = { currentUser: () => U, ...opts.store }
  const engine = createSyncEngine({
    supabase: sb.client,
    store,
    storage,
    isOnline: () => online,
    random: () => 0.5,
    setTimer: (fn, ms) => timers.push({ fn, ms }),
    clearTimer: () => {},
  })
  return { engine, sb, storage, timers, store, setOnline: (v: boolean) => (online = v) }
}

const tick = () => new Promise((r) => setTimeout(r, 0))

/* ─── Logique pure ───────────────────────────────────────────────────────── */

describe('mergeQueue', () => {
  let n = 0
  const id = () => `q${n++}`

  it('garde un seul card_state par carte, le plus récent', () => {
    const items: SyncItem[] = [
      { table: 'card_states', row: state('c1', '2026-12-10T10:00:00Z') },
      { table: 'card_states', row: state('c1', '2026-12-10T12:00:00Z', { flagged: true }) },
      { table: 'card_states', row: state('c1', '2026-12-10T11:00:00Z') },
    ]
    const q = mergeQueue([], items, id)
    expect(q).toHaveLength(1)
    expect((q[0].row as CardStateRow).flagged).toBe(true)
  })

  it('déduplique les attempts par clé client (formats horaires équivalents)', () => {
    const q = mergeQueue(
      [],
      [
        { table: 'attempts', row: attempt('c1', '2026-12-10T10:00:00.000Z') },
        { table: 'attempts', row: attempt('c1', '2026-12-10T10:00:00+00:00') },
        { table: 'attempts', row: attempt('c2', '2026-12-10T10:00:00.000Z') },
      ],
      id,
    )
    expect(q.map((e) => e.key)).toEqual([`at:${attemptKey(attempt('c1', '2026-12-10T10:00:00Z'))}`, expect.stringContaining('c2')])
  })

  it('déduplique les examens par id', () => {
    const ex = { id: 'e1', subject: 'P2', total: 10, correct: 7, by_section: {}, duration_s: 60, created_at: '2026-12-10T10:00:00Z' }
    expect(mergeQueue([], [{ table: 'exam_sessions', row: ex }, { table: 'exam_sessions', row: ex }], id)).toHaveLength(1)
  })
})

describe('mergeLatest', () => {
  it('le plus récent gagne dans les deux sens', () => {
    const local = {
      a: state('a', '2026-12-10T10:00:00Z'),
      b: state('b', '2026-12-10T12:00:00Z'),
      c: state('c', '2026-12-10T09:00:00Z'),
      d: state('d', '2026-12-10T09:00:00Z'), // absent à distance
    }
    const remote = [
      state('a', '2026-12-10T11:00:00+00:00'), // distant plus récent
      state('b', '2026-12-10T11:00:00Z'), // local plus récent
      state('c', '2026-12-10T09:00:00.000Z'), // égal : rien
      state('e', '2026-12-10T08:00:00Z'), // absent localement
    ]
    const { toApply, toPush } = mergeLatest(local, remote)
    expect(toApply.map((r) => r.card_id).sort()).toEqual(['a', 'e'])
    expect(toPush.map((r) => r.card_id).sort()).toEqual(['b', 'd'])
  })
})

describe('backoffDelay', () => {
  it('croît exponentiellement et plafonne', () => {
    const mid = () => 0.5
    expect(backoffDelay(1, 1000, 60_000, mid)).toBe(750)
    expect(backoffDelay(2, 1000, 60_000, mid)).toBe(1500)
    expect(backoffDelay(3, 1000, 60_000, mid)).toBe(3000)
    expect(backoffDelay(20, 1000, 60_000, mid)).toBe(45_000)
  })
})

/* ─── Moteur ─────────────────────────────────────────────────────────────── */

describe('createSyncEngine', () => {
  it("n'a aucun effet sans client Supabase", async () => {
    const storage = memStorage()
    const eng = createSyncEngine({ supabase: null, store: { currentUser: () => U }, storage })
    eng.enqueue({ table: 'attempts', row: attempt('c1', '2026-12-10T10:00:00Z') })
    await eng.flush()
    expect(storage.map.size).toBe(0)
    expect(eng.getStatus()).toBe('idle')
  })

  it("n'a aucun effet en mode invité", async () => {
    const { engine, sb, storage } = setup({ store: { currentUser: () => 'guest' } })
    await engine.onUser(null)
    engine.enqueue({ table: 'attempts', row: attempt('c1', '2026-12-10T10:00:00Z') })
    await engine.flush()
    expect(sb.calls).toHaveLength(0)
    expect(storage.map.size).toBe(0)
  })

  it('envoie card_states (upsert), examens et attempts, en ne gardant que les colonnes du contrat', async () => {
    const { engine, sb, storage } = setup()
    engine.enqueue([
      { table: 'card_states', row: state('c1', '2026-12-10T10:00:00Z') },
      { table: 'attempts', row: attempt('c1', '2026-12-10T10:00:00Z') },
      { table: 'exam_sessions', row: { id: 'e1', subject: 'P2', total: 2, correct: 1, by_section: {}, duration_s: 30, created_at: '2026-12-10T10:00:00Z' } },
    ])
    await engine.flush()
    expect(sb.db.card_states).toEqual([expect.objectContaining({ card_id: 'c1', user_id: U })])
    expect(sb.db.attempts).toHaveLength(1)
    expect(sb.db.attempts[0]).toMatchObject({ confidence: 4, client_id: attemptKey(attempt('c1', '2026-12-10T10:00:00Z')), user_id: U })
    expect(sb.calls.find((c) => c.table === 'attempts' && c.op === 'upsert')).toBeTruthy()
    expect(sb.calls.some((c) => c.table === 'attempts' && c.op === 'insert')).toBe(false)
    expect(sb.db.exam_sessions).toHaveLength(1)
    expect(JSON.parse(storage.map.get(`cima:v1:sync:${U}:queue`)!)).toEqual([])
    expect(engine.getStatus()).toBe('idle')
  })

  it('persiste la file hors ligne puis la vide au retour en ligne', async () => {
    const t = setup({ online: false })
    t.engine.enqueue({ table: 'attempts', row: attempt('c1', '2026-12-10T10:00:00Z') })
    await t.engine.flush()
    expect(t.engine.getStatus()).toBe('offline')
    expect(t.engine.pendingCount()).toBe(1)
    expect(t.sb.calls).toHaveLength(0)

    // relecture depuis le stockage par un nouveau moteur (rechargement de page)
    const reloaded = createSyncEngine({ supabase: t.sb.client, store: t.store, storage: t.storage, isOnline: () => true })
    expect(reloaded.pendingCount()).toBe(1)

    t.setOnline(true)
    t.engine.onOnline()
    await tick()
    await t.engine.flush()
    expect(t.sb.db.attempts).toHaveLength(1)
    expect(t.engine.pendingCount()).toBe(0)
  })

  it("réessaie avec backoff exponentiel après une erreur et n'insère pas de doublon", async () => {
    const { engine, sb, timers } = setup()
    sb.failures['attempts:upsert'] = 2
    engine.enqueue({ table: 'attempts', row: attempt('c1', '2026-12-10T10:00:00Z') })
    await engine.flush()
    expect(engine.getStatus()).toBe('error')
    expect(timers.map((t) => t.ms)).toEqual([1500])

    timers.shift()!.fn()
    await engine.flush()
    expect(timers.map((t) => t.ms)).toEqual([3000])

    timers.shift()!.fn()
    await engine.flush()
    expect(engine.getStatus()).toBe('idle')
    expect(sb.db.attempts).toHaveLength(1)
    expect(engine.pendingCount()).toBe(0)
  })

  it("est idempotent si l'attempt est déjà en base (réponse perdue)", async () => {
    const created = '2026-12-10T10:00:00Z'
    const { engine, sb } = setup({
      init: { attempts: [{ ...attempt('c1', created), user_id: U, client_id: attemptKey(attempt('c1', created)) }] },
    })
    // même tentative, format horaire équivalent renvoyé par Postgres : même client_id
    engine.enqueue({ table: 'attempts', row: attempt('c1', '2026-12-10T10:00:00.000+00:00') })
    await engine.flush()
    expect(sb.db.attempts).toHaveLength(1)
    expect(sb.calls.some((c) => c.op === 'select')).toBe(false) // plus de vérification applicative
    expect(engine.pendingCount()).toBe(0)
  })

  it('envoie une confiance null si elle est absente ou hors 1-5, et respecte un client_id fourni', async () => {
    const { engine, sb } = setup()
    engine.enqueue([
      { table: 'attempts', row: { ...attempt('c1', '2026-12-10T10:00:00Z'), confidence: 7 } },
      { table: 'attempts', row: { ...attempt('c2', '2026-12-10T10:00:00Z'), confidence: null } },
      { table: 'attempts', row: { ...attempt('c3', '2026-12-10T10:00:00Z'), client_id: 'custom-1' } },
    ])
    await engine.flush()
    expect(sb.db.attempts.map((r) => [r.card_id, r.confidence, r.client_id])).toEqual([
      ['c1', null, 'c1|1796896800000'],
      ['c2', null, 'c2|1796896800000'],
      ['c3', 4, 'custom-1'],
    ])
  })

  it("n'écrase pas un card_state distant plus récent", async () => {
    const { engine, sb } = setup({
      init: { card_states: [{ ...state('c1', '2026-12-10T12:00:00Z', { flagged: true }), user_id: U }] },
    })
    engine.enqueue({ table: 'card_states', row: state('c1', '2026-12-10T10:00:00Z') })
    await engine.flush()
    expect(sb.db.card_states[0].flagged).toBe(true)
    expect(engine.pendingCount()).toBe(0)
  })

  it('envoie par lots', async () => {
    const sb = fakeSupabase()
    const eng = createSyncEngine({ supabase: sb.client, store: { currentUser: () => U }, storage: memStorage(), isOnline: () => true, batchSize: 2 })
    eng.enqueue(['a', 'b', 'c', 'd', 'e'].map((id) => ({ table: 'card_states' as const, row: state(id, '2026-12-10T10:00:00Z') })))
    await eng.flush()
    const upserts = sb.calls.filter((c) => c.op === 'upsert')
    expect(upserts.map((c) => c.rows!.length)).toEqual([2, 2, 1])
    expect(sb.db.card_states).toHaveLength(5)
  })

  it('pull initial : applique le distant plus récent et renvoie le local plus récent', async () => {
    const local: Record<string, CardStateRow> = {
      a: state('a', '2026-12-10T10:00:00Z'),
      b: state('b', '2026-12-10T12:00:00Z', { mastered: true }),
    }
    const applied = vi.fn()
    const { engine, sb } = setup({
      store: { getCardStates: () => local, applyRemoteStates: applied },
      init: {
        card_states: [
          { ...state('a', '2026-12-10T11:00:00Z', { flagged: true }), user_id: U },
          { ...state('b', '2026-12-10T09:00:00Z'), user_id: U },
          { ...state('z', '2026-12-10T09:00:00Z'), user_id: 'other' }, // autre utilisateur : ignoré
        ],
      },
    })
    await engine.onUser(U)
    expect(applied).toHaveBeenCalledTimes(1)
    expect(applied.mock.calls[0][0].map((r: CardStateRow) => r.card_id)).toEqual(['a'])
    expect(sb.db.card_states.find((r) => r.card_id === 'b' && r.user_id === U)!.mastered).toBe(true)
    expect(engine.pendingCount()).toBe(0)
  })

  it("rattache les écritures faites avant la connaissance de la session, ou les jette en invité", async () => {
    let id = 'guest'
    const a = setup({ store: { currentUser: () => id } })
    a.engine.enqueue({ table: 'attempts', row: attempt('c1', '2026-12-10T10:00:00Z') })
    id = U
    await a.engine.onUser(U)
    expect(a.sb.db.attempts).toHaveLength(1)

    const b = setup({ store: { currentUser: () => 'guest' } })
    b.engine.enqueue({ table: 'attempts', row: attempt('c1', '2026-12-10T10:00:00Z') })
    await b.engine.onUser(null)
    expect(b.sb.calls).toHaveLength(0)
  })

  it('notifie les changements de statut', async () => {
    const { engine } = setup({ online: false })
    const seen: string[] = []
    engine.subscribe(() => seen.push(engine.getStatus()))
    engine.enqueue({ table: 'attempts', row: attempt('c1', '2026-12-10T10:00:00Z') })
    await engine.flush()
    expect(seen).toContain('offline')
  })
})

/* ─── v3 : leçons, réglages, brouillons MCS, détails d'examen ────────────── */

const lesson = (lesson_id: string, extra: Partial<LessonProgressRow> = {}): LessonProgressRow => ({
  lesson_id,
  subject: 'P2',
  chapter: 1,
  stars: 1,
  best_score: 2,
  quiz_total: 5,
  xp: 40,
  attempts_count: 1,
  completed_at: '2026-12-10T10:00:00.000Z',
  updated_at: '2026-12-10T10:00:00.000Z',
  ...extra,
})
const draft = (task_id: string, updated_at: string, text = 'draft'): McsDraftRow => ({
  task_id,
  text,
  self_marks: [0],
  elapsed_s: 60,
  started_at: '2026-12-10T09:00:00.000Z',
  submitted_at: null,
  updated_at,
})

describe('fusion v3 (pure)', () => {
  it('mergeLessonRow garde le meilleur score, les étoiles max et les dates les plus récentes', () => {
    const a = lesson('l1', { stars: 3, best_score: 5, attempts_count: 2, completed_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' })
    const b = lesson('l1', { stars: 1, best_score: 2, attempts_count: 3, xp: 90, completed_at: '2026-12-05T10:00:00Z', updated_at: '2026-12-05T10:00:00Z' })
    const m = mergeLessonRow(a, b)
    expect(m).toMatchObject({ stars: 3, best_score: 5, attempts_count: 3, xp: 90 })
    expect(Date.parse(m.completed_at!)).toBe(Date.parse('2026-12-05T10:00:00Z'))
    expect(Date.parse(m.updated_at)).toBe(Date.parse('2026-12-05T10:00:00Z'))
    expect(mergeLessonRow(b, a)).toEqual(m) // commutatif
    expect(mergeLessonRow(undefined, a)).toBe(a)
  })

  it('mergeLessons : applique le meilleur localement, renvoie le meilleur au serveur, rien si égal', () => {
    const local = {
      up: lesson('up', { stars: 3, best_score: 5 }), // local meilleur → à envoyer
      down: lesson('down', { stars: 1 }), // distant meilleur → à appliquer
      same: lesson('same'),
      only_local: lesson('only_local'),
    }
    const remote = [
      lesson('up', { stars: 2, best_score: 4 }),
      lesson('down', { stars: 3, best_score: 5, updated_at: '2026-12-11T10:00:00+00:00' }),
      lesson('same', { updated_at: '2026-12-10T10:00:00Z' }), // même instant, autre format
      lesson('only_remote'),
    ]
    const { toApply, toPush } = mergeLessons(local, remote)
    expect(toApply.map((r) => r.lesson_id).sort()).toEqual(['down', 'only_remote'])
    expect(toPush.map((r) => r.lesson_id).sort()).toEqual(['only_local', 'up'])
    expect(toApply.find((r) => r.lesson_id === 'down')!.stars).toBe(3)
    expect(toPush.find((r) => r.lesson_id === 'up')!.best_score).toBe(5)
  })

  it('mergeLww : le plus récent gagne (brouillons MCS)', () => {
    const local = { t1: draft('t1', '2026-12-10T12:00:00Z', 'local'), t2: draft('t2', '2026-12-10T08:00:00Z') }
    const remote = [draft('t1', '2026-12-10T11:00:00Z', 'remote'), draft('t2', '2026-12-10T09:00:00Z', 'remote'), draft('t3', '2026-12-10T09:00:00Z')]
    const { toApply, toPush } = mergeLww(local, remote, (r) => r.task_id)
    expect(toApply.map((r) => r.task_id)).toEqual(['t2', 't3'])
    expect(toPush.map((r) => r.text)).toEqual(['local'])
  })

  it('mergeSettings : le plus récent gagne, un objet sans date perd toujours', () => {
    const l = { updated_at: '2026-12-10T10:00:00.000Z', questionLang: 'fr' }
    expect(mergeSettings(l, { updated_at: '2026-12-11T10:00:00.000Z', questionLang: 'en' })).toEqual({
      apply: { updated_at: '2026-12-11T10:00:00.000Z', questionLang: 'en' },
      push: null,
    })
    expect(mergeSettings(l, { updated_at: '2026-12-09T10:00:00.000Z' })).toEqual({ apply: null, push: l })
    expect(mergeSettings(l, {})).toEqual({ apply: null, push: l })
    expect(mergeSettings(null, {})).toEqual({ apply: null, push: null })
    expect(mergeSettings(l, l)).toEqual({ apply: null, push: null })
  })

  it('mergeQueue : une entrée par leçon (fusionnée), par brouillon (le plus récent), un seul objet réglages', () => {
    let n = 0
    const id = () => `q${n++}`
    const q = mergeQueue(
      [],
      [
        { table: 'lesson_progress', row: lesson('l1', { stars: 3, best_score: 5, attempts_count: 1 }) },
        { table: 'lesson_progress', row: lesson('l1', { stars: 1, best_score: 1, attempts_count: 2, updated_at: '2026-12-11T10:00:00Z' }) },
        { table: 'mcs_drafts', row: draft('t1', '2026-12-10T12:00:00Z', 'new') },
        { table: 'mcs_drafts', row: draft('t1', '2026-12-10T11:00:00Z', 'old') },
        { table: 'profile_settings', row: { updated_at: '2026-12-10T10:00:00Z', questionLang: 'fr' } },
        { table: 'profile_settings', row: { updated_at: '2026-12-10T11:00:00Z', questionLang: 'en' } },
        { table: 'exam_details', row: { id: 'e1', details: { card_ids: ['a'] } } },
        { table: 'exam_details', row: { id: 'e1', details: { card_ids: ['b'] } } },
      ],
      id,
    )
    expect(q.map((e) => e.key)).toEqual(['lp:l1', 'mcs:t1', 'settings', 'exd:e1'])
    expect(q[0].row).toMatchObject({ stars: 3, best_score: 5, attempts_count: 2 })
    expect((q[1].row as McsDraftRow).text).toBe('new')
    expect(q[2].row).toMatchObject({ questionLang: 'en' })
    expect(q[3].row).toMatchObject({ details: { card_ids: ['b'] } })
  })
})

describe('moteur v3', () => {
  it('envoie leçons (upsert), réglages (update du profil), brouillons (upsert) et détails (update)', async () => {
    const { engine, sb } = setup({ init: { profiles: [{ id: U, settings: {} }], exam_sessions: [{ id: 'e0', user_id: U, details: null }] } })
    engine.enqueue([
      { table: 'lesson_progress', row: { ...lesson('l1'), extra_local: 1 } as LessonProgressRow },
      { table: 'profile_settings', row: { updated_at: '2026-12-10T10:00:00.000Z', questionLang: 'fr' } },
      { table: 'mcs_drafts', row: draft('t1', '2026-12-10T10:00:00Z') },
      { table: 'exam_details', row: { id: 'e0', details: { card_ids: ['c1'], responses: [null], flags: [false] } } },
    ])
    await engine.flush()
    expect(sb.db.lesson_progress).toEqual([{ ...lesson('l1'), user_id: U }]) // champs locaux non envoyés
    expect(sb.db.profiles[0].settings).toEqual({ updated_at: '2026-12-10T10:00:00.000Z', questionLang: 'fr' })
    expect(sb.db.mcs_drafts).toEqual([{ ...draft('t1', '2026-12-10T10:00:00Z'), user_id: U }])
    expect(sb.db.exam_sessions[0].details).toEqual({ card_ids: ['c1'], responses: [null], flags: [false] })
    expect(sb.calls.filter((c) => c.op === 'update').map((c) => c.table).sort()).toEqual(['exam_sessions', 'profiles'])
    expect(engine.pendingCount()).toBe(0)
  })

  it('garde les entrées v3 en file après une erreur et les renvoie sans doublon', async () => {
    const { engine, sb, timers } = setup()
    sb.failures['lesson_progress:upsert'] = 1
    engine.enqueue({ table: 'lesson_progress', row: lesson('l1') })
    engine.enqueue({ table: 'lesson_progress', row: lesson('l1', { stars: 3 }) }) // même leçon : fusionnée
    await engine.flush()
    expect(engine.getStatus()).toBe('error')
    expect(engine.pendingCount()).toBe(1)
    timers.shift()!.fn()
    await engine.flush()
    expect(sb.db.lesson_progress).toHaveLength(1)
    expect(sb.db.lesson_progress[0].stars).toBe(3)
    expect(engine.pendingCount()).toBe(0)
  })

  it('pull complet au login : leçons, réglages, brouillons, examens avec détails, et complète les anciens examens', async () => {
    const appliedLessons = vi.fn()
    const appliedSettings = vi.fn()
    const appliedDrafts = vi.fn()
    const history = vi.fn()
    const { engine, sb } = setup({
      store: {
        getLessonRows: () => ({ mine: lesson('mine', { stars: 3, best_score: 5 }) }),
        applyRemoteLessons: appliedLessons,
        getSettingsRow: () => ({ updated_at: '2026-12-09T10:00:00.000Z', questionLang: 'en' }),
        applyRemoteSettings: appliedSettings,
        getMcsDrafts: () => ({ t1: draft('t1', '2026-12-10T12:00:00Z', 'local plus récent') }),
        applyRemoteMcsDrafts: appliedDrafts,
        applyRemoteHistory: history,
        getExamDetails: () => ({ old: { card_ids: ['c9'], responses: [1], flags: [false] } }),
      },
      init: {
        lesson_progress: [
          { ...lesson('mine', { stars: 2, best_score: 3 }), user_id: U },
          { ...lesson('other_device'), user_id: U },
          { ...lesson('foreign'), user_id: 'someone-else' },
        ],
        profiles: [{ id: U, settings: { updated_at: '2026-12-10T10:00:00.000Z', questionLang: 'fr' } }],
        mcs_drafts: [
          { ...draft('t1', '2026-12-10T11:00:00Z', 'distant ancien'), user_id: U },
          { ...draft('t2', '2026-12-10T11:00:00Z', 'distant'), user_id: U },
        ],
        exam_sessions: [
          { id: 'new', user_id: U, subject: 'P2', total: 1, correct: 1, created_at: '2026-12-10T10:00:00Z', details: { card_ids: ['c1'] } },
          { id: 'old', user_id: U, subject: 'P2', total: 1, correct: 0, created_at: '2026-12-01T10:00:00Z', details: null },
        ],
      },
    })
    await engine.onUser(U)
    expect(appliedLessons.mock.calls[0][0].map((r: LessonProgressRow) => r.lesson_id).sort()).toEqual(['other_device'])
    expect(appliedSettings).toHaveBeenCalledWith({ updated_at: '2026-12-10T10:00:00.000Z', questionLang: 'fr' })
    expect(appliedDrafts.mock.calls[0][0].map((r: McsDraftRow) => r.task_id)).toEqual(['t2'])
    expect(history.mock.calls[0][1].find((x: Row) => x.id === 'new').details).toEqual({ card_ids: ['c1'] })
    // envoyés après le pull : meilleur résultat local, brouillon local plus récent, détails manquants
    expect(sb.db.lesson_progress.find((r) => r.lesson_id === 'mine' && r.user_id === U)).toMatchObject({ stars: 3, best_score: 5 })
    expect(sb.db.mcs_drafts.find((r) => r.task_id === 't1')!.text).toBe('local plus récent')
    expect(sb.db.exam_sessions.find((r) => r.id === 'old')!.details).toEqual({ card_ids: ['c9'], responses: [1], flags: [false] })
    expect(sb.db.lesson_progress.find((r) => r.lesson_id === 'foreign')!.user_id).toBe('someone-else')
    expect(engine.pendingCount()).toBe(0)
  })

  it('refait un pull complet après déconnexion puis reconnexion du même compte', async () => {
    const applied = vi.fn()
    const { engine } = setup({ store: { applyRemoteLessons: applied }, init: { lesson_progress: [{ ...lesson('l1'), user_id: U }] } })
    await engine.onUser(U)
    await engine.onUser(U) // même session : pas de second pull
    expect(applied).toHaveBeenCalledTimes(1)
    await engine.onUser(null)
    await engine.onUser(U)
    expect(applied).toHaveBeenCalledTimes(2)
  })

  it("une partie du pull en échec n'empêche pas les autres et le pull est rejoué", async () => {
    const lessonsApplied = vi.fn()
    const draftsApplied = vi.fn()
    const { engine, sb } = setup({
      store: { applyRemoteLessons: lessonsApplied, applyRemoteMcsDrafts: draftsApplied },
      init: { lesson_progress: [{ ...lesson('l1'), user_id: U }], mcs_drafts: [{ ...draft('t1', '2026-12-10T10:00:00Z'), user_id: U }] },
    })
    sb.failures['lesson_progress:select'] = 1
    await engine.onUser(U)
    expect(lessonsApplied).not.toHaveBeenCalled()
    expect(draftsApplied).toHaveBeenCalledTimes(1)
    engine.onOnline() // pull rejoué (pulledFor non positionné)
    await tick()
    await tick()
    expect(lessonsApplied).toHaveBeenCalledTimes(1)
  })

  it('isole les files par compte', async () => {
    let who = U
    const { engine, storage } = setup({ online: false, store: { currentUser: () => who } })
    await engine.onUser(U)
    engine.enqueue({ table: 'lesson_progress', row: lesson('a') })
    who = 'user-2'
    await engine.onUser('user-2')
    engine.enqueue({ table: 'lesson_progress', row: lesson('b') })
    const qa = JSON.parse(storage.map.get(`cima:v1:sync:${U}:queue`)!) as { key: string }[]
    const qb = JSON.parse(storage.map.get('cima:v1:sync:user-2:queue')!) as { key: string }[]
    expect(qa.map((e) => e.key)).toEqual(['lp:a'])
    expect(qb.map((e) => e.key)).toEqual(['lp:b'])
  })
})
