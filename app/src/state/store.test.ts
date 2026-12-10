import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Card } from '../content/types'

/* localStorage en mémoire (environnement node) : chaque test repart d'un appareil vierge. */
function memoryStorage(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed))
  return {
    map,
    get length() {
      return map.size
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  }
}

let storage: ReturnType<typeof memoryStorage>
async function freshStore(seed: Record<string, string> = {}) {
  storage = memoryStorage(seed)
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true })
  vi.resetModules()
  return import('./store')
}

const card = { id: 'p2-c1', subject: 'P2', chapter: 1, section: 'A' } as Card
const keysOf = (uid: string) => [...storage.map.keys()].filter((k) => k.startsWith(`cima:v1:${uid}:`))

describe('store : progression par compte', () => {
  beforeEach(() => {
    vi.useRealTimers()
  })

  it('isole les comptes : A → B sans mélange, les données de A quittent l’appareil, l’invité reste', async () => {
    const s = await freshStore()
    s.recordLessonAnswer({ card_id: 'g-q1', subject: 'P2', chapter: 1, section: 'A', correct: true, ms: 900 })
    s.switchUser('user-a')
    s.updateSettings({ questionLang: 'fr', subject: 'F2' })
    await s.recordSwipe(card, true, 'right', 1200)
    s.putLessonResult('p2-1-1', { done: true, stars: 3, best: 5, total: 5, xp: 80, completed_at: new Date().toISOString(), subject: 'P2', chapter: 1 })
    s.saveMcsDraft('mcs-1', { draft: 'A answer', startedAt: Date.now(), submittedAt: null, checked: [] })
    expect(s.getData().attempts).toHaveLength(1) // pas la réponse invitée
    expect(keysOf('user-a').length).toBeGreaterThan(0)

    s.switchUser('user-b')
    expect(s.getData()).toEqual({ states: {}, attempts: [], exams: [], lessons: {} })
    expect(s.getSettings().questionLang).toBe('en')
    expect(s.getSettings().subject).toBe('P2')
    expect(s.loadMcsDraft('mcs-1')).toBeNull()
    expect(keysOf('user-a')).toEqual([]) // effacées de l'appareil
    expect(keysOf('guest').length).toBeGreaterThan(0) // invité intact
  })

  it('un passage transitoire en invité (session perdue hors ligne) ne détruit pas les données du compte', async () => {
    const s = await freshStore()
    s.switchUser('user-a')
    await s.recordSwipe(card, false, 'left', 1000)
    s.switchUser(s.GUEST)
    s.switchUser('user-a')
    expect(s.getData().attempts).toHaveLength(1)
  })

  it('propose l’import de la progression invitée, puis la fusionne sans doublon et la retire de l’invité', async () => {
    const s = await freshStore()
    await s.recordSwipe(card, true, 'right', 1000)
    s.putLessonResult('p2-1-1', { done: true, stars: 2, best: 3, total: 5, xp: 50, completed_at: '2026-12-01T10:00:00.000Z', subject: 'P2', chapter: 1 })
    s.saveMcsDraft('mcs-1', { draft: 'guest draft', startedAt: Date.now(), submittedAt: null, checked: [1] })
    const guestAttempts = s.getData().attempts

    s.switchUser('user-c')
    s.putLessonResult('p2-1-1', { done: true, stars: 3, best: 4, total: 5, xp: 60, completed_at: '2026-12-02T10:00:00.000Z', subject: 'P2', chapter: 1 })
    expect(s.guestImportOffered()).toBe(true)
    s.importGuestProgress()
    expect(s.guestImportOffered()).toBe(false)
    const d = s.getData()
    expect(d.attempts).toEqual(guestAttempts)
    expect(Object.keys(d.states)).toEqual(['p2-c1'])
    expect(d.lessons['p2-1-1']).toMatchObject({ stars: 3, best: 4 }) // meilleur des deux
    expect(s.loadMcsDraft('mcs-1')?.draft).toBe('guest draft')
    s.importGuestProgress() // idempotent
    expect(s.getData().attempts).toHaveLength(1)
    // la progression invitée a été transférée : un autre compte ne peut plus l'importer
    s.switchUser('user-d')
    expect(s.guestImportOffered()).toBe(false)
    s.importGuestProgress()
    expect(s.getData().attempts).toHaveLength(0)
  })

  it('refuser l’import garde la progression invitée sur l’appareil', async () => {
    const s = await freshStore()
    await s.recordSwipe(card, true, 'right', 1000)
    s.switchUser('user-e')
    expect(s.guestImportOffered()).toBe(true)
    s.declineGuestImport()
    expect(s.guestImportOffered()).toBe(false)
    expect(storage.map.get('cima:v1:guest-import-declined:user-e')).toBe('true')
    s.switchUser(s.GUEST)
    expect(s.getData().attempts).toHaveLength(1)
  })

  it('les réglages suivent le compte et reprennent une seule fois les anciens réglages de l’appareil', async () => {
    const s = await freshStore({
      'cima:v1:settings': JSON.stringify({ confidence: false, questionLang: 'fr', sessionSize: 30 }),
      'cima:v1:subject': 'E2',
    })
    expect(s.getSettings()).toMatchObject({ confidence: false, questionLang: 'fr', subject: 'E2', updated_at: '' })
    expect(storage.map.has('cima:v1:settings')).toBe(false)
    s.switchUser('user-f')
    expect(s.getSettings()).toMatchObject({ questionLang: 'fr', subject: 'E2' }) // premier compte : repris
    s.updateSettings({ questionLang: 'en' })
    expect(s.getSettings().updated_at).not.toBe('')
    s.switchUser('user-g')
    expect(s.getSettings()).toMatchObject({ questionLang: 'en', subject: 'P2', confidence: true }) // défauts
  })

  it('reprend la progression des leçons stockée avant la v3', async () => {
    const s = await freshStore({
      'cima:v1:user-h:lessons': JSON.stringify({
        lessons: { 'p2-1-1': { done: true, stars: 2, best: 3, total: 5, xp: 40, completed_at: '2026-12-01T10:00:00.000Z' } },
        resume: {},
        lastSubject: 'F2',
      }),
    })
    s.switchUser('user-h')
    expect(s.getData().lessons['p2-1-1']).toMatchObject({ stars: 2 })
    expect(s.getSettings().learnSubject).toBe('F2')
  })

  it('mergeLocalData : états le plus récent, tentatives et examens dédupliqués', async () => {
    const s = await freshStore()
    const st = (u: string, flagged = false) => ({ card_id: 'c1', subject: 'P2', state: {}, due: u, flagged, mastered: false, updated_at: u }) as never
    const at = (t: string) => ({ card_id: 'c1', subject: 'P2', chapter: 1, section: 'A', correct: true, mode: 'swipe' as const, ms: 1, created_at: t })
    const ex = { id: 'e1', subject: 'P2', total: 1, correct: 1, by_section: {}, duration_s: 1, created_at: '2026-12-01T10:00:00Z' }
    const m = s.mergeLocalData(
      { states: { c1: st('2026-12-02T10:00:00Z') }, attempts: [at('2026-12-01T10:00:00.000Z')], exams: [ex], lessons: {} },
      { states: { c1: st('2026-12-03T10:00:00Z', true) }, attempts: [at('2026-12-01T10:00:00Z'), at('2026-12-01T11:00:00Z')], exams: [ex], lessons: {} },
    )
    expect((m.states.c1 as unknown as { flagged: boolean }).flagged).toBe(true)
    expect(m.attempts).toHaveLength(2)
    expect(m.exams).toHaveLength(1)
  })
})
