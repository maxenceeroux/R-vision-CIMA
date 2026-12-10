/**
 * Configuration par matière (P2, E2, F2, MCS) et matière sélectionnée (réglage local).
 *
 * Sources : sommaires Kaplan (work/text/<s>/study.txt) et pondérations « Content weighting »
 * des Exam Kits (work/text/<s>/kit.txt), cohérentes avec les CGMA Exam Blueprints 2026-27.
 * Format Objective Test commun : 60 questions, 90 minutes, seuil 100/150.
 */
import { useSyncExternalStore } from 'react'
import type { Section } from '../content/types'

export type SubjectId = 'P2' | 'E2' | 'F2' | 'MCS'
export type TableId = 'pv' | 'annuity' | 'normal' | 'f2formulas'

export interface OtFormat {
  questions: number
  minutes: number
  /** Pondération des sections (somme = 1). */
  weights: Partial<Record<Section, number>>
}

export interface SubjectConfig {
  id: SubjectId
  name: string
  nameFr: string
  /** Couleur d'accent (hex) pour pastilles et badges. */
  color: string
  sections: Partial<Record<Section, string>>
  chapters: { n: number; title: string; section: Section }[]
  /** Format d'Objective Test, null pour MCS (cas rédigé). */
  exam: OtFormat | null
  /** Tables fournies à l'examen. */
  tables: TableId[]
}

export const SUBJECTS: Record<SubjectId, SubjectConfig> = {
  P2: {
    id: 'P2',
    name: 'P2 Advanced Management Accounting',
    nameFr: 'Comptabilité de gestion avancée',
    color: '#2563eb',
    sections: {
      A: 'Managing the costs of creating value',
      B: 'Capital investment decision-making',
      C: 'Managing and controlling the performance of organisational units',
      D: 'Risk and control',
    },
    chapters: [
      { n: 1, title: 'Activity-based costing and activity-based management', section: 'A' },
      { n: 2, title: 'The modern business environment: JIT, TQM, TOC, Kaizen, BPR', section: 'A' },
      { n: 3, title: 'Costing techniques: target costing, value analysis, value chain, life-cycle costing', section: 'A' },
      { n: 4, title: 'Data required for decision-making', section: 'B' },
      { n: 5, title: 'The investment decision-making process', section: 'B' },
      { n: 6, title: 'Investment appraisal – further aspects', section: 'B' },
      { n: 7, title: 'The pricing decision', section: 'B' },
      { n: 8, title: 'Responsibility centres', section: 'C' },
      { n: 9, title: 'Alternative measures of performance', section: 'C' },
      { n: 10, title: 'Transfer pricing', section: 'C' },
      { n: 11, title: 'Risk and uncertainty in decision-making', section: 'D' },
      { n: 12, title: 'Risk management', section: 'D' },
    ],
    exam: { questions: 60, minutes: 90, weights: { A: 0.2, B: 0.35, C: 0.3, D: 0.15 } },
    tables: ['pv', 'annuity', 'normal'],
  },
  E2: {
    id: 'E2',
    name: 'E2 Managing Performance',
    nameFr: 'Pilotage de la performance',
    color: '#059669',
    sections: {
      A: 'Business models and value creation',
      B: 'Managing people performance',
      C: 'Managing projects',
    },
    chapters: [
      { n: 1, title: 'The concept of business ecosystems', section: 'A' },
      { n: 2, title: 'Alternative approaches to business models', section: 'A' },
      { n: 3, title: 'Business models in digital ecosystems', section: 'A' },
      { n: 4, title: 'Leadership and management', section: 'B' },
      { n: 5, title: 'Controlling performance – part 1', section: 'B' },
      { n: 6, title: 'Controlling performance – part 2', section: 'B' },
      { n: 7, title: 'Building, leading and managing teams', section: 'B' },
      { n: 8, title: 'Managing organisational relationships', section: 'B' },
      { n: 9, title: 'The concept of project management', section: 'C' },
      { n: 10, title: 'Project management – tools and techniques', section: 'C' },
      { n: 11, title: 'Project leadership', section: 'C' },
    ],
    exam: { questions: 60, minutes: 90, weights: { A: 0.3, B: 0.4, C: 0.3 } },
    tables: [],
  },
  F2: {
    id: 'F2',
    name: 'F2 Advanced Financial Reporting',
    nameFr: 'Information financière avancée',
    color: '#d97706',
    sections: {
      A: 'Financing capital projects',
      B: 'Financial reporting standards',
      C: 'Group accounts',
      D: 'Integrated reporting and sustainability reporting',
      E: 'Analysing financial statements',
    },
    chapters: [
      { n: 1, title: 'Long-term finance', section: 'A' },
      { n: 2, title: 'Cost of capital', section: 'A' },
      { n: 3, title: 'Financial instruments', section: 'B' },
      { n: 4, title: 'Earnings per share', section: 'C' },
      { n: 5, title: 'Leases', section: 'B' },
      { n: 6, title: 'Revenue from contracts with customers', section: 'B' },
      { n: 7, title: 'Provisions, contingent liabilities and contingent assets', section: 'B' },
      { n: 8, title: 'Intangible assets', section: 'B' },
      { n: 9, title: 'Income taxes', section: 'B' },
      { n: 10, title: 'Foreign currency transactions', section: 'B' },
      { n: 11, title: 'Group accounts – Subsidiaries (CSOFP)', section: 'C' },
      { n: 12, title: 'Group accounts – Subsidiaries (CSPLOCI)', section: 'C' },
      { n: 13, title: 'Group accounts – Associates and joint arrangements', section: 'C' },
      { n: 14, title: 'Consolidated statement of changes in equity', section: 'C' },
      { n: 15, title: 'Consolidated statement of cash flows', section: 'C' },
      { n: 16, title: 'Foreign subsidiaries', section: 'C' },
      { n: 17, title: 'Related party disclosures', section: 'C' },
      { n: 18, title: 'Integrated reporting and sustainability reporting', section: 'D' },
      { n: 19, title: 'Analysis of financial statements', section: 'E' },
    ],
    exam: { questions: 60, minutes: 90, weights: { A: 0.15, B: 0.25, C: 0.25, D: 0.1, E: 0.25 } },
    tables: ['pv', 'annuity', 'f2formulas'],
  },
  MCS: {
    id: 'MCS',
    name: 'Management Case Study',
    nameFr: 'Étude de cas (niveau Management)',
    color: '#9333ea',
    sections: {
      A: 'Format, pre-seen and core activities',
      B: 'Competencies and answer technique',
      C: 'Applying E2, P2 and F2',
      D: 'Exam day',
    },
    chapters: [
      { n: 1, title: 'Introduction to case study exams', section: 'A' },
      { n: 2, title: 'Core activities and assessment outcomes', section: 'A' },
      { n: 3, title: '2019 Prototype exam – pre-seen information', section: 'B' },
      { n: 4, title: '2019 Prototype exam – analysis and summary of the pre-seen', section: 'B' },
      { n: 5, title: 'Exam day techniques', section: 'B' },
      { n: 6, title: 'Prototype exam variant 1 – walkthrough', section: 'B' },
      { n: 7, title: 'Feedback on the real exam and technical P2/F2 tasks', section: 'C' },
    ],
    exam: null,
    tables: [],
  },
}

export const SUBJECT_IDS: SubjectId[] = ['P2', 'E2', 'F2', 'MCS']
/** Matières avec un Objective Test (examen blanc QCM). */
export const OT_SUBJECTS: SubjectId[] = SUBJECT_IDS.filter((s) => SUBJECTS[s].exam)

export function isSubjectId(v: unknown): v is SubjectId {
  return typeof v === 'string' && (SUBJECT_IDS as string[]).includes(v)
}

/** Config d'une matière (insensible à la casse), P2 par défaut. */
export function subjectConfig(id: string | null | undefined): SubjectConfig {
  const up = (id ?? '').toUpperCase()
  return isSubjectId(up) ? SUBJECTS[up] : SUBJECTS.P2
}

/** Sections d'une matière, dans l'ordre. */
export function sectionsOf(id: string): Section[] {
  return Object.keys(subjectConfig(id).sections) as Section[]
}

export function sectionLabel(id: string, s: string): string {
  return subjectConfig(id).sections[s as Section] ?? ''
}

/** Titre officiel d'un chapitre (sommaire Kaplan), si connu. */
export function chapterTitle(id: string, n: number): string | undefined {
  return subjectConfig(id).chapters.find((c) => c.n === n)?.title
}

// ---------- matière sélectionnée (réglage local, par appareil) ----------

const KEY = 'cima:v1:subject'
const listeners = new Set<() => void>()

function readSubject(): SubjectId {
  try {
    const v = localStorage.getItem(KEY)
    return isSubjectId(v) ? v : 'P2'
  } catch {
    return 'P2'
  }
}

let current: SubjectId = readSubject()

export function getSubject(): SubjectId {
  return current
}

export function setSubject(id: SubjectId): void {
  if (id === current) return
  current = id
  try {
    localStorage.setItem(KEY, id)
  } catch {
    /* stockage indisponible : réglage gardé en mémoire */
  }
  listeners.forEach((l) => l())
}

/** Matière sélectionnée, réactive. */
export function useSubject(): [SubjectId, (id: SubjectId) => void] {
  const v = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
  return [v, setSubject]
}
