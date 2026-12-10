/**
 * Progression du parcours « Apprendre », locale à l'appareil et par utilisateur
 * (clé `cima:v1:<uid>:lessons`). Le store principal (state/store.ts) n'a pas encore
 * de champ pour les leçons ni de type d'attempt `lesson` : rien n'est synchronisé avec Supabase.
 */
import { useSyncExternalStore } from 'react'
import { currentUser, subscribe as subscribeStore } from '../state/store'
import { mergeResult, type LessonResult, type ProgressMap } from './lessons'

export interface ResumePoint {
  lessonId: string
  /** Index d'écran (étape, ou question du quiz). */
  screen: number
  correct: number
  wrong: number
  quizCorrect: number
  saved_at: string
}

export interface LessonProgressData {
  lessons: ProgressMap
  /** Leçons commencées puis quittées. */
  resume: Record<string, ResumePoint>
  /** Dernière matière ouverte dans le parcours. */
  lastSubject: string | null
}

const empty = (): LessonProgressData => ({ lessons: {}, resume: {}, lastSubject: null })
const key = (uid: string) => `cima:v1:${uid}:lessons`

function read(uid: string): LessonProgressData {
  try {
    const raw = localStorage.getItem(key(uid))
    return raw ? { ...empty(), ...(JSON.parse(raw) as Partial<LessonProgressData>) } : empty()
  } catch {
    return empty()
  }
}

let uid = ''
let snap: LessonProgressData = empty()
const listeners = new Set<() => void>()

function current(): LessonProgressData {
  const u = currentUser()
  if (u !== uid) {
    uid = u
    snap = read(u)
  }
  return snap
}

function save(next: LessonProgressData): void {
  current()
  snap = next
  try {
    localStorage.setItem(key(uid), JSON.stringify(next))
  } catch {
    /* stockage indisponible : la progression reste en mémoire */
  }
  listeners.forEach((l) => l())
}

export function getLessonProgress(): LessonProgressData {
  return current()
}

export function useLessonProgress(): LessonProgressData {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      const off = subscribeStore(l) // changement d'utilisateur
      return () => {
        listeners.delete(l)
        off()
      }
    },
    current,
  )
}

export function completeLesson(id: string, result: LessonResult): void {
  const d = current()
  const resume = { ...d.resume }
  delete resume[id]
  save({ ...d, lessons: { ...d.lessons, [id]: mergeResult(d.lessons[id], result) }, resume })
}

export function saveResume(p: ResumePoint): void {
  const d = current()
  save({ ...d, resume: { ...d.resume, [p.lessonId]: p } })
}

export function clearResume(id: string): void {
  const d = current()
  if (!d.resume[id]) return
  const resume = { ...d.resume }
  delete resume[id]
  save({ ...d, resume })
}

export function setLastSubject(s: string): void {
  const d = current()
  if (d.lastSubject !== s) save({ ...d, lastSubject: s })
}

/** Leçons terminées aujourd'hui (pour la session du jour). */
export function lessonsDoneOn(progress: ProgressMap, day: Date): string[] {
  const k = day.toDateString()
  return Object.entries(progress)
    .filter(([, r]) => r.done && r.completed_at && new Date(r.completed_at).toDateString() === k)
    .map(([id]) => id)
}

/* Objectif quotidien local (repli si le profil n'a pas daily_goal_min). */
const GOAL_KEY = 'cima:v1:daily-goal-min'
export const GOAL_CHOICES = [5, 10, 15, 20, 30] as const

export function readLocalGoal(): number | null {
  try {
    const n = Number(localStorage.getItem(GOAL_KEY))
    return GOAL_CHOICES.includes(n as (typeof GOAL_CHOICES)[number]) ? n : null
  } catch {
    return null
  }
}

export function writeLocalGoal(n: number): void {
  try {
    localStorage.setItem(GOAL_KEY, String(n))
  } catch {
    /* ignore */
  }
}
