export type CardType = 'mcq' | 'multi' | 'numeric' | 'truefalse'
/** Sections du syllabus. P2 et E2 vont de A à D (E2 : A à C), F2 va jusqu'à E. */
export type Section = 'A' | 'B' | 'C' | 'D' | 'E'
/** Sections P2 (historique : utilisé par le dashboard et les insights P2). */
export type P2Section = 'A' | 'B' | 'C' | 'D'
export const SECTIONS: P2Section[] = ['A', 'B', 'C', 'D']
/** Toutes les sections possibles, toutes matières confondues. */
export const ALL_SECTIONS: Section[] = ['A', 'B', 'C', 'D', 'E']

export interface Card {
  id: string
  subject: string
  chapter: number
  section: Section
  topic: string
  type: CardType
  difficulty: 1 | 2 | 3
  question: string
  options?: string[]
  /** Traduction française facultative de `question` (aide, l'examen réel est en anglais). */
  question_fr?: string
  /** Traduction des options, même ordre et mêmes index que `options`. */
  options_fr?: string[]
  answer: number[]
  tolerance?: number
  unit?: string
  explanation_en: string
  explanation_fr: string
  trap?: string
}

export interface Fiche {
  subject: string
  chapter: number
  section: string
  title: string
  body: string
}

/** Libellés des sections du syllabus CIMA P2 (2019). */
export const P2_SECTION_LABELS: Record<Section, string> = {
  A: 'Managing the costs of creating value',
  B: 'Capital investment decision-making',
  C: 'Managing and controlling the performance of organisational units',
  D: 'Risk and control',
  E: '',
}

export type QuestionLang = 'en' | 'fr'

/** Vrai si la carte a une traduction utilisable (options traduites au complet le cas échéant). */
export function hasFrench(c: Card): boolean {
  if (!c.question_fr?.trim()) return false
  if (c.type === 'numeric' || !c.options) return true
  return Array.isArray(c.options_fr) && c.options_fr.length === c.options.length
}
