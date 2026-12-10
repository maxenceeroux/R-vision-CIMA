import type { Card, CardType, Fiche, Section } from './types'
import { chapterTitle } from '../lib/subjects'
import fixtureCards from '../dev-fixtures/cards.json'

const TYPES: CardType[] = ['mcq', 'multi', 'numeric', 'truefalse']
const SECTION_SET = new Set(['A', 'B', 'C', 'D', 'E'])

// Contenu produit dans /content (hors de app/), embarqué au build.
const cardModules = import.meta.glob<unknown>('../../../content/*/cards/*.json', {
  eager: true,
  import: 'default',
})
const ficheModules = import.meta.glob<string>('../../../content/*/fiches/*.md', {
  eager: true,
  query: '?raw',
  import: 'default',
})
const fixtureFiches = import.meta.glob<string>('../dev-fixtures/*.md', {
  eager: true,
  query: '?raw',
  import: 'default',
})

export function isValidCard(c: unknown): c is Card {
  if (!c || typeof c !== 'object') return false
  const o = c as Record<string, unknown>
  if (typeof o.id !== 'string' || typeof o.question !== 'string') return false
  if (!TYPES.includes(o.type as CardType)) return false
  if (!Array.isArray(o.answer) || o.answer.length === 0) return false
  if (typeof o.chapter !== 'number' || !SECTION_SET.has(o.section as string)) return false
  if (o.type !== 'numeric' && (!Array.isArray(o.options) || o.options.length < 2)) return false
  return true
}

function collectCards(mods: Record<string, unknown>): Card[] {
  const out: Card[] = []
  const seen = new Set<string>()
  for (const path of Object.keys(mods).sort()) {
    const arr = mods[path]
    // matière déduite du dossier (content/<matière>/cards) si la carte ne la précise pas
    const dirSubject = /content\/([^/]+)\/cards/.exec(path)?.[1]
    if (!Array.isArray(arr)) continue
    for (const raw of arr) {
      if (!isValidCard(raw) || seen.has(raw.id)) continue
      seen.add(raw.id)
      out.push({
        ...raw,
        subject: (raw.subject || dirSubject || 'P2').toUpperCase(),
        section: raw.section as Section,
        explanation_en: raw.explanation_en ?? '',
        explanation_fr: raw.explanation_fr ?? '',
      })
    }
  }
  return out
}

export function parseFrontmatter(src: string): { meta: Record<string, string>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(src)
  if (!m) return { meta: {}, body: src }
  const meta: Record<string, string> = {}
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':')
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '')
  }
  return { meta, body: src.slice(m[0].length) }
}

function collectFiches(mods: Record<string, string>): Fiche[] {
  return Object.entries(mods)
    .map(([path, src]) => {
      const { meta, body } = parseFrontmatter(src)
      const subj = /content\/([^/]+)\/fiches/.exec(path)?.[1] ?? 'p2'
      const chFromName = Number(/ch(\d+)/.exec(path)?.[1] ?? 0)
      const chapter = Number(meta.chapter) || chFromName
      return {
        subject: subj.toUpperCase(),
        chapter,
        section: meta.section ?? '',
        title: meta.title ?? `Chapitre ${chapter}`,
        body,
      }
    })
    .sort((a, b) => a.subject.localeCompare(b.subject) || a.chapter - b.chapter)
}

const realCards = collectCards(cardModules)
const realFiches = collectFiches(ficheModules)

export const usingFixtures = realCards.length === 0
export const CARDS: Card[] = usingFixtures ? collectCards({ fixtures: fixtureCards }) : realCards
export const FICHES: Fiche[] = realFiches.length ? realFiches : collectFiches(fixtureFiches)
export const CARD_BY_ID = new Map(CARDS.map((c) => [c.id, c]))

export function cardsOf(subject: string): Card[] {
  const id = subject.toUpperCase()
  return CARDS.filter((c) => c.subject === id)
}

export function fichesOf(subject: string): Fiche[] {
  const id = subject.toUpperCase()
  return FICHES.filter((f) => f.subject === id)
}

/** Nombre de cartes et de fiches par matière. */
export function contentCounts(subject: string): { cards: number; fiches: number } {
  return { cards: cardsOf(subject).length, fiches: fichesOf(subject).length }
}

export function chaptersOf(subject = 'P2'): number[] {
  const set = new Set<number>()
  for (const c of CARDS) if (c.subject === subject) set.add(c.chapter)
  for (const f of FICHES) if (f.subject === subject) set.add(f.chapter)
  return [...set].sort((a, b) => a - b)
}

export function chapterTopic(chapter: number, subject = 'P2'): string {
  const f = FICHES.find((x) => x.subject === subject && x.chapter === chapter)
  if (f) return f.title
  const c = CARDS.find((x) => x.subject === subject && x.chapter === chapter)
  return chapterTitle(subject, chapter) ?? c?.topic ?? `Chapitre ${chapter}`
}
