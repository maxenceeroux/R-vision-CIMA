export type CardType = 'mcq' | 'multi' | 'numeric' | 'truefalse'
export type Section = 'A' | 'B' | 'C' | 'D'
export const SECTIONS: Section[] = ['A', 'B', 'C', 'D']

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
}
