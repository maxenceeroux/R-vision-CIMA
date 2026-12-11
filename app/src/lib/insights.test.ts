import { describe, expect, it } from 'vitest'
import type { Card, Section } from '../content/types'
import type { CardState } from './srs'
import type { Attempt, ExamRecord } from './stats'
import {
  activity,
  bestStreak,
  chapterInsights,
  confidentSummary,
  examPlan,
  examTrend,
  excerpt,
  readiness,
  sectionInsights,
  timeSpentSince,
  topicGaps,
  unseenByChapter,
  weakSpots,
} from './insights'

const NOW = new Date(2026, 11, 10, 12)

function card(id: string, chapter: number, section: Section, topic = `T${chapter}`): Card {
  return {
    id,
    subject: 'P2',
    chapter,
    section,
    topic,
    type: 'mcq',
    difficulty: 2,
    question: 'Q',
    options: ['a', 'b'],
    answer: [0],
    explanation_en: '',
    explanation_fr: '',
  }
}

function state(id: string, o: Partial<CardState> = {}): CardState {
  return {
    card_id: id,
    subject: 'P2',
    state: {},
    due: new Date(NOW.getTime() + 86400e3).toISOString(),
    flagged: false,
    mastered: true,
    updated_at: NOW.toISOString(),
    ...o,
  }
}

function attempt(id: string, correct: boolean, daysAgo = 0, o: Partial<Attempt> = {}): Attempt {
  return {
    card_id: id,
    subject: 'P2',
    chapter: 1,
    section: 'A',
    correct,
    mode: 'swipe',
    ms: 30_000,
    created_at: new Date(NOW.getTime() - daysAgo * 86400e3).toISOString(),
    ...o,
  }
}

function exam(id: string, correct: number, total: number, by: ExamRecord['by_section'], daysAgo = 0): ExamRecord {
  return {
    id,
    subject: 'P2',
    total,
    correct,
    by_section: by,
    duration_s: 3600,
    created_at: new Date(NOW.getTime() - daysAgo * 86400e3).toISOString(),
  }
}

const CARDS = [
  card('a1', 1, 'A'),
  card('a2', 1, 'A'),
  card('b1', 5, 'B'),
  card('b2', 5, 'B'),
  card('c1', 8, 'C'),
  card('d1', 11, 'D'),
]
const BY_ID = new Map(CARDS.map((c) => [c.id, c]))

describe('sectionInsights / chapterInsights', () => {
  const states = {
    a1: state('a1'),
    a2: state('a2', { mastered: false, flagged: true, due: new Date(NOW.getTime() - 1000).toISOString() }),
    b1: state('b1'),
  }

  it('compte vues, maîtrisées, à revoir et dues par section', () => {
    const s = sectionInsights(CARDS, states, NOW)
    expect(s.map((x) => x.section)).toEqual(['A', 'B', 'C', 'D'])
    expect(s[0]).toMatchObject({ total: 2, seen: 2, mastered: 1, toReview: 1, due: 1, ratio: 0.5, weight: 0.2 })
    expect(s[1]).toMatchObject({ total: 2, seen: 1, mastered: 1, ratio: 0.5 })
    expect(s[2]).toMatchObject({ total: 1, seen: 0, ratio: 0 })
  })

  it('trie les chapitres', () => {
    const c = chapterInsights(CARDS, states, NOW)
    expect(c.map((x) => x.chapter)).toEqual([1, 5, 8, 11])
    expect(c[0]).toMatchObject({ section: 'A', total: 2, due: 1 })
  })

  it('gère une section vide sans diviser par zéro', () => {
    const s = sectionInsights([], {}, NOW)
    expect(s.every((x) => x.ratio === 0 && x.total === 0)).toBe(true)
  })
})

describe('readiness', () => {
  it('vaut 0 pour un nouvel utilisateur, fiabilité faible', () => {
    const r = readiness(sectionInsights(CARDS, {}, NOW))
    expect(r.scaled).toBe(0)
    expect(r.pass).toBe(100)
    expect(r.max).toBe(150)
    expect(r.reliability).toBe('faible')
  })

  it('vaut 150 si tout est maîtrisé', () => {
    const all = Object.fromEntries(CARDS.map((c) => [c.id, state(c.id)]))
    const r = readiness(sectionInsights(CARDS, all, NOW))
    expect(r.scaled).toBe(150)
    expect(r.coverage).toBe(1)
    expect(r.reliability).toBe('bonne')
  })

  it('pondère A20/B35/C30/D15', () => {
    // seule la section B est maîtrisée → 150 × 0,35 = 52,5
    const r = readiness(sectionInsights(CARDS, { b1: state('b1'), b2: state('b2') }, NOW))
    expect(r.scaled).toBe(53)
    expect(r.parts.find((p) => p.section === 'B')?.max).toBeCloseTo(52.5)
  })

  it('mélange 50/50 avec la précision des derniers examens blancs', () => {
    const ex = [exam('e1', 6, 10, { A: { correct: 6, total: 10 } })]
    const r = readiness(sectionInsights(CARDS, {}, NOW), ex)
    const a = r.parts.find((p) => p.section === 'A')!
    expect(a.examAccuracy).toBeCloseTo(0.6)
    expect(a.mastery).toBeCloseTo(0.3)
    expect(r.scaled).toBe(9) // 30 × 0,3
    expect(r.reliability).toBe('moyenne')
  })
})

describe('weakSpots', () => {
  it('classe les thèmes du plus raté au moins raté, avec un minimum de tentatives', () => {
    const at = [
      attempt('a1', false),
      attempt('a2', false),
      attempt('a1', true),
      attempt('b1', false, 0, { chapter: 5, section: 'B' }),
      attempt('b2', false, 0, { chapter: 5, section: 'B' }),
      attempt('b1', false, 0, { chapter: 5, section: 'B' }),
      attempt('c1', false), // une seule tentative : ignoré
    ]
    const w = weakSpots(BY_ID, at)
    expect(w.map((x) => x.chapter)).toEqual([5, 1])
    expect(w[0]).toMatchObject({ topic: 'T5', attempts: 3, errors: 3, accuracy: 0 })
  })

  it('ne retient que les tentatives récentes du thème', () => {
    const at = [
      ...Array.from({ length: 5 }, (_, i) => attempt('a1', false, 10 + i)),
      ...Array.from({ length: 5 }, () => attempt('a1', true, 0)),
    ]
    expect(weakSpots(BY_ID, at, { recent: 5 })).toEqual([])
    expect(weakSpots(BY_ID, at, { recent: 10 })[0].accuracy).toBe(0.5)
  })

  it('limite à 5 résultats', () => {
    const many = Array.from({ length: 8 }, (_, i) => card(`x${i}`, i + 1, 'A', `topic${i}`))
    const map = new Map(many.map((c) => [c.id, c]))
    const at = many.flatMap((c) => [attempt(c.id, false), attempt(c.id, false), attempt(c.id, false)])
    expect(weakSpots(map, at)).toHaveLength(5)
  })
})

describe('confidentSummary', () => {
  it('indique l’absence de donnée de confiance', () => {
    const s = confidentSummary(BY_ID, [attempt('a1', false)])
    expect(s.available).toBe(false)
    expect(s.total).toBe(0)
  })

  it('regroupe par carte et repère les erreurs corrigées depuis', () => {
    const at = [
      attempt('a1', false, 3, { confidence: 5 }),
      attempt('a1', false, 2, { confidence: 4 }),
      attempt('b1', false, 2, { confidence: 4 }),
      attempt('b1', true, 1, { confidence: 3 }),
      attempt('c1', false, 1, { confidence: 2 }),
      attempt('d1', true, 1, { confidence: 5 }),
    ]
    const s = confidentSummary(BY_ID, at)
    expect(s.available).toBe(true)
    expect(s.total).toBe(3)
    expect(s.overconfidence).toBeCloseTo(3 / 4)
    expect(s.items.map((i) => [i.card_id, i.count, i.fixed])).toEqual([
      ['a1', 2, false],
      ['b1', 1, true],
    ])
  })
})

describe('examTrend', () => {
  it('trie par date et estime le score /150', () => {
    const t = examTrend([exam('late', 45, 60, {}, 1), exam('early', 30, 60, {}, 5), exam('empty', 0, 0, {})])
    expect(t.map((p) => p.id)).toEqual(['early', 'late'])
    expect(t[0]).toMatchObject({ scaled: 75, passed: false, pct: 0.5 })
    expect(t[1]).toMatchObject({ scaled: 113, passed: true })
  })
})

describe('activité, temps, séries', () => {
  it('renvoie 30 jours finissant aujourd’hui avec des niveaux 0-4', () => {
    const at = [attempt('a1', true, 0), ...Array.from({ length: 8 }, () => attempt('a1', true, 2)), attempt('a1', true, 40)]
    const a = activity(at, 30, NOW)
    expect(a).toHaveLength(30)
    expect(a[29].key).toBe('2026-12-10')
    expect(a[29]).toMatchObject({ count: 1, level: 1 })
    expect(a[27]).toMatchObject({ count: 8, level: 4 })
    expect(a.reduce((n, d) => n + d.count, 0)).toBe(9)
  })

  it('niveaux tous à 0 sans activité', () => {
    expect(activity([], 30, NOW).every((d) => d.level === 0)).toBe(true)
  })

  it('compte le temps récent seulement', () => {
    const at = [attempt('a1', true, 1), attempt('a1', true, 20), attempt('a2', true, 2, { mode: 'exam', ms: 10 * 60e3 })]
    // l'attempt d'examen est plafonné à 3 min, celui d'il y a 20 jours est hors période
    expect(timeSpentSince(at, 7, NOW)).toBe(30_000 + 3 * 60e3)
  })

  it('calcule la meilleure série', () => {
    const at = [0, 1, 2, 5, 6, 7, 8, 20].map((d) => attempt('a1', true, d))
    expect(bestStreak(at)).toBe(4)
    expect(bestStreak([])).toBe(0)
  })
})

describe('excerpt', () => {
  it('retire tableaux et Markdown, tronque', () => {
    expect(excerpt('**Bold** text\n\n| a | b |\n|---|---|\nAfter', 100)).toBe('Bold text After')
    expect(excerpt('x'.repeat(200), 10)).toHaveLength(10)
  })
})

describe('examPlan', () => {
  const now = new Date(2026, 11, 10, 22, 30) // 10 déc. au soir, heure locale
  it('compte les jours calendaires et répartit les cartes non maîtrisées (min 20)', () => {
    expect(examPlan('2026-12-20', 400, now)).toEqual({ days: 10, dailyGoal: 40 })
    expect(examPlan('2026-12-20', 50, now)).toEqual({ days: 10, dailyGoal: 20 })
    expect(examPlan('2026-12-11', 7, now)).toEqual({ days: 1, dailyGoal: 20 })
  })
  it('gère le jour J, une date passée et une date absente ou invalide', () => {
    expect(examPlan('2026-12-10', 30, now)).toEqual({ days: 0, dailyGoal: 30 })
    expect(examPlan('2026-12-01', 5, now)?.days).toBe(-9)
    expect(examPlan(null, 10, now)).toBeNull()
    expect(examPlan('10/12/2026', 10, now)).toBeNull()
  })
})

describe('topicGaps', () => {
  const cards = [
    card('t1', 2, 'A', 'ABC'),
    card('t2', 2, 'A', 'ABC'),
    card('t3', 7, 'B', 'NPV'),
    card('t4', 9, 'C', 'Transfer pricing'),
    card('t5', 3, 'A', 'ABC'),
  ]
  const byId = new Map(cards.map((c) => [c.id, c]))

  it('trie par taux d’erreur et exige au moins 2 tentatives', () => {
    const atts = [
      attempt('t1', true),
      attempt('t2', false),
      attempt('t1', true), // ABC : 1/3 erreurs
      attempt('t3', false),
      attempt('t3', false), // NPV : 2/2 erreurs
      attempt('t4', false), // 1 seule tentative : exclu
      attempt('zz', false), // carte inconnue : ignorée
    ]
    const g = topicGaps(byId, atts)
    expect(g.map((x) => x.topic)).toEqual(['NPV', 'ABC'])
    expect(g[0]).toMatchObject({ chapter: 7, section: 'B', attempts: 2, errors: 2, accuracy: 0, errorRate: 1 })
    expect(g[1].attempts).toBe(3)
    expect(g[1].accuracy).toBeCloseTo(2 / 3)
  })

  it('garde les thèmes sans erreur en fin de liste et prend le chapitre majoritaire', () => {
    const atts = [attempt('t1', true), attempt('t5', true), attempt('t5', true), attempt('t3', true), attempt('t3', false)]
    const g = topicGaps(byId, atts)
    expect(g.map((x) => x.topic)).toEqual(['NPV', 'ABC'])
    expect(g[1]).toMatchObject({ chapter: 3, errorRate: 0 })
    expect(topicGaps(byId, atts, { min: 4 })).toEqual([])
  })
})

describe('unseenByChapter', () => {
  it('compte les cartes sans état par chapitre et ignore les chapitres complets', () => {
    const states = { a1: state('a1'), b1: state('b1') }
    const u = unseenByChapter(CARDS, states)
    expect(u.every((x) => x.unseen > 0)).toBe(true)
    const ch1 = u.find((x) => x.chapter === 1)
    expect(ch1).toMatchObject({ unseen: 1, total: 2, section: 'A' })
    expect(u.map((x) => x.chapter)).toEqual([...u.map((x) => x.chapter)].sort((a, b) => a - b))
    expect(unseenByChapter([card('x', 4, 'D')], { x: state('x') })).toEqual([])
  })
})
