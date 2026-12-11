/**
 * Parcours « Apprendre » : types du contrat `content/<subject>/lessons/chNN.json`
 * (voir content/SCHEMA.md § Lessons), validation légère, chargement et logique du chemin.
 */
import type { Card, CardType, Section } from '../content/types'
import { isNumericCorrect, parseNumeric } from './scoring'
import fixtureLesson from '../dev-fixtures/lesson.json'

/* ─── Types du contrat ─────────────────────────────────────────────────────── */

export interface LessonQuestion {
  qtype: CardType
  question: string
  question_fr?: string
  options?: string[]
  options_fr?: string[]
  answer: number[]
  tolerance?: number
  unit?: string
  explanation_en: string
  explanation_fr: string
}

export interface WorkedRow {
  label: string
  label_fr?: string
  formula?: string
  value: number
  unit?: string
  explain_fr?: string
  blank?: boolean
  tolerance?: number
}

export type LessonStep =
  | ({ type: 'pretest' } & LessonQuestion)
  | ({ type: 'check' } & LessonQuestion)
  | ({ type: 'case'; scenario_md: string; scenario_fr_md?: string } & LessonQuestion)
  | {
      type: 'concept'
      title: string
      title_fr?: string
      body_md: string
      body_fr_md?: string
      key_terms?: { en: string; fr: string }[]
      analogy_fr?: string
    }
  | {
      type: 'worked'
      title: string
      title_fr?: string
      context_md?: string
      context_fr_md?: string
      rows: WorkedRow[]
    }
  | { type: 'recap'; bullets_en: string[]; bullets_fr?: string[]; trap_fr?: string }
  | { type: 'quiz'; questions: LessonQuestion[] }

export type StepType = LessonStep['type']

export interface Lesson {
  id: string
  title: string
  title_fr?: string
  objective_fr?: string
  minutes: number
  steps: LessonStep[]
}

export interface LessonChapter {
  subject: string
  chapter: number
  section: Section | ''
  title: string
  title_fr?: string
  lessons: Lesson[]
}

/* ─── Progression (persistée par lib/lessonProgress.ts) ───────────────────── */

export interface LessonResult {
  done: boolean
  /** 1-3 selon le meilleur score au quiz final. */
  stars: number
  /** Meilleur score au quiz (bonnes réponses). */
  best: number
  /** Nombre de questions du quiz. */
  total: number
  xp: number
  completed_at: string | null
  /** Nombre de passages terminés (lesson_progress.attempts_count). */
  attempts?: number
  /** Dernière modification (fusion « le plus récent gagne » des métadonnées). */
  updated_at?: string
  subject?: string
  chapter?: number
}
export type ProgressMap = Record<string, LessonResult>

/* ─── Validation ───────────────────────────────────────────────────────────── */

const QTYPES: CardType[] = ['mcq', 'multi', 'numeric', 'truefalse']
const SECTIONS = new Set(['A', 'B', 'C', 'D'])

type Obj = Record<string, unknown>
const isObj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x)
const str = (x: unknown): string => (typeof x === 'string' ? x : '')
const optStr = (x: unknown): string | undefined => (typeof x === 'string' && x.trim() ? x : undefined)
const strArr = (x: unknown): string[] | undefined =>
  Array.isArray(x) && x.every((s) => typeof s === 'string') ? (x as string[]) : undefined

export function parseQuestion(o: unknown): LessonQuestion | null {
  if (!isObj(o)) return null
  const qtype = (o.qtype ?? o.type) as CardType
  if (!QTYPES.includes(qtype) || typeof o.question !== 'string') return null
  const answer = Array.isArray(o.answer) ? o.answer : typeof o.answer === 'number' ? [o.answer] : null
  if (!answer || !answer.length || !answer.every((n) => typeof n === 'number' && Number.isFinite(n))) return null
  let options = strArr(o.options)
  if (qtype === 'truefalse' && !options) options = ['True', 'False']
  if (qtype !== 'numeric') {
    if (!options || options.length < 2) return null
    if (answer.some((i) => !Number.isInteger(i) || i < 0 || i >= options!.length)) return null
  }
  let options_fr = strArr(o.options_fr)
  if (options_fr && options && options_fr.length !== options.length) options_fr = undefined
  if (qtype === 'truefalse' && !options_fr) options_fr = ['Vrai', 'Faux']
  return {
    qtype,
    question: o.question,
    question_fr: optStr(o.question_fr),
    options: qtype === 'numeric' ? undefined : options,
    options_fr: qtype === 'numeric' ? undefined : options_fr,
    answer: answer as number[],
    tolerance: typeof o.tolerance === 'number' ? o.tolerance : undefined,
    unit: optStr(o.unit),
    explanation_en: str(o.explanation_en),
    explanation_fr: str(o.explanation_fr),
  }
}

export function parseStep(o: unknown): LessonStep | null {
  if (!isObj(o)) return null
  switch (o.type) {
    case 'pretest':
    case 'check': {
      const q = parseQuestion({ ...o, type: undefined })
      return q ? { type: o.type, ...q } : null
    }
    case 'case': {
      const q = parseQuestion({ ...o, type: undefined })
      if (!q || typeof o.scenario_md !== 'string') return null
      return { type: 'case', scenario_md: o.scenario_md, scenario_fr_md: optStr(o.scenario_fr_md), ...q }
    }
    case 'concept':
      if (typeof o.body_md !== 'string') return null
      return {
        type: 'concept',
        title: str(o.title),
        title_fr: optStr(o.title_fr),
        body_md: o.body_md,
        body_fr_md: optStr(o.body_fr_md),
        key_terms: Array.isArray(o.key_terms)
          ? o.key_terms.filter((k): k is { en: string; fr: string } => isObj(k) && typeof k.en === 'string' && typeof k.fr === 'string')
          : undefined,
        analogy_fr: optStr(o.analogy_fr),
      }
    case 'worked': {
      if (!Array.isArray(o.rows)) return null
      const rows: WorkedRow[] = []
      for (const r of o.rows) {
        if (!isObj(r) || typeof r.label !== 'string' || typeof r.value !== 'number' || !Number.isFinite(r.value)) continue
        rows.push({
          label: r.label,
          label_fr: optStr(r.label_fr),
          formula: optStr(r.formula),
          value: r.value,
          unit: optStr(r.unit),
          explain_fr: optStr(r.explain_fr),
          blank: r.blank === true,
          tolerance: typeof r.tolerance === 'number' ? r.tolerance : undefined,
        })
      }
      if (!rows.length) return null
      return {
        type: 'worked',
        title: str(o.title),
        title_fr: optStr(o.title_fr),
        context_md: optStr(o.context_md),
        context_fr_md: optStr(o.context_fr_md),
        rows,
      }
    }
    case 'recap': {
      const en = strArr(o.bullets_en)
      if (!en || !en.length) return null
      const fr = strArr(o.bullets_fr)
      return { type: 'recap', bullets_en: en, bullets_fr: fr?.length ? fr : undefined, trap_fr: optStr(o.trap_fr) }
    }
    case 'quiz': {
      if (!Array.isArray(o.questions)) return null
      const questions = o.questions.map(parseQuestion).filter((q): q is LessonQuestion => !!q)
      return questions.length ? { type: 'quiz', questions } : null
    }
    default:
      return null
  }
}

/** Valide un fichier chapitre. Les étapes invalides sont ignorées, les leçons vides écartées. */
export function parseChapter(raw: unknown, path = ''): LessonChapter | null {
  if (!isObj(raw) || !Array.isArray(raw.lessons)) return null
  const chapter = typeof raw.chapter === 'number' ? raw.chapter : Number(/ch(\d+)/.exec(path)?.[1] ?? NaN)
  if (!Number.isFinite(chapter)) return null
  const subject = (str(raw.subject) || /content\/([^/]+)\/lessons/.exec(path)?.[1] || 'P2').toUpperCase()
  const lessons: Lesson[] = []
  for (const l of raw.lessons) {
    if (!isObj(l) || typeof l.id !== 'string' || !Array.isArray(l.steps)) continue
    const steps = l.steps.map(parseStep).filter((s): s is LessonStep => !!s)
    if (!steps.length) continue
    lessons.push({
      id: l.id,
      title: str(l.title) || l.id,
      title_fr: optStr(l.title_fr),
      objective_fr: optStr(l.objective_fr),
      minutes: typeof l.minutes === 'number' && l.minutes > 0 ? l.minutes : 5,
      steps,
    })
  }
  if (!lessons.length) return null
  return {
    subject,
    chapter,
    section: SECTIONS.has(raw.section as string) ? (raw.section as Section) : '',
    title: str(raw.title) || `Chapter ${chapter}`,
    title_fr: optStr(raw.title_fr),
    lessons,
  }
}

/** Trie par matière puis chapitre ; ignore les doublons (chapitre ou id de leçon). */
export function collectChapters(mods: Record<string, unknown>): LessonChapter[] {
  const out: LessonChapter[] = []
  const seenCh = new Set<string>()
  const seenLesson = new Set<string>()
  for (const path of Object.keys(mods).sort()) {
    const ch = parseChapter(mods[path], path)
    if (!ch) continue
    const k = `${ch.subject}:${ch.chapter}`
    if (seenCh.has(k)) continue
    ch.lessons = ch.lessons.filter((l) => !seenLesson.has(l.id) && (seenLesson.add(l.id), true))
    if (!ch.lessons.length) continue
    seenCh.add(k)
    out.push(ch)
  }
  return out.sort((a, b) => a.subject.localeCompare(b.subject) || a.chapter - b.chapter)
}

/* ─── Chargement (contenu embarqué au build, repli sur la fixture) ────────── */

const lessonModules = import.meta.glob<unknown>('../../../content/*/lessons/*.json', { eager: true, import: 'default' })
const realChapters = collectChapters(lessonModules)
export const usingLessonFixtures = realChapters.length === 0
export const LESSON_CHAPTERS: LessonChapter[] = usingLessonFixtures
  ? collectChapters({ 'fixture/p2/lessons/ch01.json': fixtureLesson })
  : realChapters

export const ALL_SUBJECTS = ['P2', 'E2', 'F2', 'MCS'] as const
export const SUBJECT_NAMES: Record<string, string> = {
  P2: 'Advanced Management Accounting',
  E2: 'Managing Performance',
  F2: 'Advanced Financial Reporting',
  MCS: 'Management Case Study',
}

export function subjectsWithLessons(chapters: LessonChapter[] = LESSON_CHAPTERS): string[] {
  return [...new Set(chapters.map((c) => c.subject))]
}

/**
 * Matière du parcours (accueil, Apprendre, session du jour), déterministe : dernière matière étudiée dans
 * Apprendre (`learnSubject`, synchronisé), sinon la matière du sélecteur global, sinon P2.
 */
export function resolveLearnSubject(learnSubject: string | null | undefined, globalSubject: string | null | undefined, available: string[]): string {
  const ls = learnSubject?.toUpperCase()
  if (ls && available.includes(ls)) return ls
  const gs = globalSubject?.toUpperCase()
  if (gs && available.includes(gs)) return gs
  return 'P2'
}

export function chaptersFor(subject: string, chapters: LessonChapter[] = LESSON_CHAPTERS): LessonChapter[] {
  const s = subject.toUpperCase()
  return chapters.filter((c) => c.subject === s)
}

export interface LessonRef {
  subject: string
  chapter: number
  lesson: Lesson
  chapterData: LessonChapter
  /** Position dans le parcours de la matière (0 = première leçon). */
  index: number
}

/** Leçons d'une matière, dans l'ordre du parcours. */
export function flatLessons(subject: string, chapters: LessonChapter[] = LESSON_CHAPTERS): LessonRef[] {
  const out: LessonRef[] = []
  for (const ch of chaptersFor(subject, chapters))
    for (const lesson of ch.lessons)
      out.push({ subject: ch.subject, chapter: ch.chapter, lesson, chapterData: ch, index: out.length })
  return out
}

export function findLesson(id: string, chapters: LessonChapter[] = LESSON_CHAPTERS): LessonRef | null {
  for (const s of subjectsWithLessons(chapters)) {
    const hit = flatLessons(s, chapters).find((r) => r.lesson.id === id)
    if (hit) return hit
  }
  return null
}

export function lessonPath(ref: { subject: string; chapter: number; lesson: { id: string } }): string {
  return `/apprendre/${ref.subject.toLowerCase()}/${ref.chapter}/${ref.lesson.id}`
}

/* ─── Chemin : déblocage séquentiel, étoiles, couronnes ───────────────────── */

export type NodeStatus = 'done' | 'current' | 'locked'

export interface PathNode extends LessonRef {
  status: NodeStatus
  stars: number
}

export interface PathChapter {
  chapter: LessonChapter
  nodes: PathNode[]
  done: number
  /** Toutes les leçons faites. */
  crown: boolean
  /** Toutes les leçons à 3 étoiles. */
  goldCrown: boolean
}

/**
 * Une leçon est débloquée si toutes les précédentes du parcours sont faites.
 * La première non faite est `current` (reprise là où on s'est arrêté).
 */
export function buildPath(subject: string, progress: ProgressMap, chapters: LessonChapter[] = LESSON_CHAPTERS): PathChapter[] {
  let blocked = false
  let idx = 0
  return chaptersFor(subject, chapters).map((ch) => {
    const nodes: PathNode[] = ch.lessons.map((lesson) => {
      const r = progress[lesson.id]
      let status: NodeStatus
      if (r?.done && !blocked) status = 'done'
      else if (!blocked) {
        status = 'current'
        blocked = true
      } else status = r?.done ? 'done' : 'locked'
      return { subject: ch.subject, chapter: ch.chapter, lesson, chapterData: ch, index: idx++, status, stars: r?.done ? r.stars : 0 }
    })
    const done = nodes.filter((n) => n.status === 'done').length
    return {
      chapter: ch,
      nodes,
      done,
      crown: done === nodes.length,
      goldCrown: done === nodes.length && nodes.every((n) => n.stars >= 3),
    }
  })
}

/** Prochaine leçon à faire (première non faite), ou null si le parcours est fini. */
export function nextLesson(subject: string, progress: ProgressMap, chapters: LessonChapter[] = LESSON_CHAPTERS): LessonRef | null {
  return flatLessons(subject, chapters).find((r) => !progress[r.lesson.id]?.done) ?? null
}

/** Leçon suivant `id` dans le parcours de sa matière. */
export function lessonAfter(id: string, chapters: LessonChapter[] = LESSON_CHAPTERS): LessonRef | null {
  const ref = findLesson(id, chapters)
  if (!ref) return null
  return flatLessons(ref.subject, chapters)[ref.index + 1] ?? null
}

/** Vrai si la leçon est accessible (déjà faite ou débloquée). */
export function isUnlocked(id: string, progress: ProgressMap, chapters: LessonChapter[] = LESSON_CHAPTERS): boolean {
  const ref = findLesson(id, chapters)
  if (!ref) return false
  return flatLessons(ref.subject, chapters)
    .slice(0, ref.index)
    .every((r) => progress[r.lesson.id]?.done)
}

/** Chapitres « appris » : première leçon faite (condition pour proposer leurs nouvelles cartes). */
export function learnedChapters(subject: string, progress: ProgressMap, chapters: LessonChapter[] = LESSON_CHAPTERS): Set<number> {
  const out = new Set<number>()
  for (const ch of chaptersFor(subject, chapters)) if (ch.lessons[0] && progress[ch.lessons[0].id]?.done) out.add(ch.chapter)
  return out
}

export function pathProgress(subject: string, progress: ProgressMap, chapters: LessonChapter[] = LESSON_CHAPTERS): { done: number; total: number } {
  const all = flatLessons(subject, chapters)
  return { done: all.filter((r) => progress[r.lesson.id]?.done).length, total: all.length }
}

/* ─── Score et XP ─────────────────────────────────────────────────────────── */

/** 3 étoiles = sans faute au quiz, 2 = au moins 2/3, 1 = leçon terminée. */
export function starsFor(correct: number, total: number): number {
  if (total <= 0) return 3
  const r = correct / total
  if (r >= 1) return 3
  if (r >= 2 / 3) return 2
  return 1
}

export const XP_LESSON = 20
export const XP_CORRECT = 10
export const XP_TRY = 2

/** XP d'une leçon : forfait de fin + 10 par bonne réponse (hors pretest) + 2 par essai raté. Jamais négatif. */
export function lessonXp(correct: number, wrong: number): number {
  return XP_LESSON + Math.max(0, correct) * XP_CORRECT + Math.max(0, wrong) * XP_TRY
}

/** Fusionne un nouveau résultat en gardant le meilleur score. */
export function mergeResult(prev: LessonResult | undefined, next: LessonResult): LessonResult {
  if (!prev?.done) return next
  return {
    done: true,
    stars: Math.max(prev.stars, next.stars),
    best: Math.max(prev.best, next.best),
    total: next.total,
    xp: prev.xp + next.xp,
    completed_at: next.completed_at,
  }
}

/* ─── Questions ───────────────────────────────────────────────────────────── */

/** Adapte une question de leçon en carte pour réutiliser AnswerInput / checkAnswer. */
export function questionCard(q: LessonQuestion, id: string, subject = 'P2', chapter = 0): Card {
  return {
    id,
    subject,
    chapter,
    section: 'A',
    topic: '',
    type: q.qtype,
    difficulty: 2,
    question: q.question,
    question_fr: q.question_fr,
    options: q.options,
    options_fr: q.options_fr,
    answer: q.answer,
    tolerance: q.tolerance,
    unit: q.unit,
    explanation_en: q.explanation_en,
    explanation_fr: q.explanation_fr,
  }
}

/** Vérifie une case à remplir d'un exemple guidé (tolérance de la ligne, sinon 0,5 % de la valeur, min 0,01). */
export function checkBlank(raw: string, row: WorkedRow): boolean {
  const tol = row.tolerance ?? Math.max(0.01, Math.abs(row.value) * 0.005)
  return isNumericCorrect(parseNumeric(raw), row.value, tol)
}

/** Nombre d'écrans d'une leçon (le quiz compte une question par écran). */
export function screenCount(lesson: Lesson): number {
  return lesson.steps.reduce((n, s) => n + (s.type === 'quiz' ? s.questions.length : 1), 0)
}

/** Types d'étapes présents (contrôle de couverture). */
export function stepTypes(lesson: Lesson): Set<StepType> {
  return new Set(lesson.steps.map((s) => s.type))
}
