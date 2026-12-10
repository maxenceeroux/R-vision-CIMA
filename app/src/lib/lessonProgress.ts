/**
 * Progression du parcours « Apprendre ».
 * - Résultats des leçons : dans le store (LocalData.lessons), synchronisés avec `lesson_progress` (v3).
 * - Dernière matière ouverte : réglage du compte (`learnSubject`, profiles.settings).
 * - Points de reprise d'une leçon en cours : locaux à l'appareil (`cima:v1:<uid>:lesson-resume`),
 *   comme l'examen en cours : un état d'écran transitoire, pas une progression acquise.
 */
import { useSyncExternalStore } from 'react'
import {
  currentUser,
  getData,
  getSettings,
  putLessonResult,
  subscribe as subscribeStore,
  subscribeSettings,
  updateSettings,
} from '../state/store'
import { findLesson, mergeResult, type LessonResult, type ProgressMap } from './lessons'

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
  /** Leçons commencées puis quittées (cet appareil). */
  resume: Record<string, ResumePoint>
  /** Dernière matière ouverte dans le parcours. */
  lastSubject: string | null
}

const resumeKey = (uid: string) => `cima:v1:${uid}:lesson-resume`
const legacyKey = (uid: string) => `cima:v1:${uid}:lessons`

function readResume(uid: string): Record<string, ResumePoint> {
  try {
    const raw = localStorage.getItem(resumeKey(uid))
    if (raw) return JSON.parse(raw) as Record<string, ResumePoint>
    const legacy = localStorage.getItem(legacyKey(uid)) // avant la v3
    return legacy ? ((JSON.parse(legacy) as { resume?: Record<string, ResumePoint> }).resume ?? {}) : {}
  } catch {
    return {}
  }
}

let resumeUid = ''
let resume: Record<string, ResumePoint> = {}
let snap: LessonProgressData = { lessons: {}, resume: {}, lastSubject: null }
const listeners = new Set<() => void>()

function current(): LessonProgressData {
  const u = currentUser()
  if (u !== resumeUid) {
    resumeUid = u
    resume = readResume(u)
  }
  const lessons = getData().lessons
  const lastSubject = getSettings().learnSubject
  if (snap.lessons !== lessons || snap.resume !== resume || snap.lastSubject !== lastSubject) snap = { lessons, resume, lastSubject }
  return snap
}

function saveResumeMap(next: Record<string, ResumePoint>): void {
  current()
  resume = next
  try {
    localStorage.setItem(resumeKey(resumeUid), JSON.stringify(next))
  } catch {
    /* stockage indisponible : la reprise reste en mémoire */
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
      const off = subscribeStore(l) // résultats, changement d'utilisateur
      const offSettings = subscribeSettings(l)
      return () => {
        listeners.delete(l)
        off()
        offSettings()
      }
    },
    current,
  )
}

export function completeLesson(id: string, result: LessonResult): void {
  const d = current()
  const prev = d.lessons[id]
  const ref = findLesson(id)
  const merged = mergeResult(prev, result)
  putLessonResult(id, {
    ...merged,
    attempts: (prev?.attempts ?? (prev?.done ? 1 : 0)) + 1,
    subject: ref?.subject ?? prev?.subject,
    chapter: ref?.chapter ?? prev?.chapter,
  })
  if (d.resume[id]) {
    const next = { ...d.resume }
    delete next[id]
    saveResumeMap(next)
  }
}

export function saveResume(p: ResumePoint): void {
  const d = current()
  saveResumeMap({ ...d.resume, [p.lessonId]: p })
}

export function clearResume(id: string): void {
  const d = current()
  if (!d.resume[id]) return
  const next = { ...d.resume }
  delete next[id]
  saveResumeMap(next)
}

export function setLastSubject(s: string): void {
  if (getSettings().learnSubject !== s) updateSettings({ learnSubject: s })
}

/** Leçons terminées aujourd'hui (pour la session du jour). */
export function lessonsDoneOn(progress: ProgressMap, day: Date): string[] {
  const k = day.toDateString()
  return Object.entries(progress)
    .filter(([, r]) => r.done && r.completed_at && new Date(r.completed_at).toDateString() === k)
    .map(([id]) => id)
}

/* Objectif quotidien : cache local du profil, par compte (affichage hors ligne avant le chargement du profil). */
const goalKey = () => `cima:v1:${currentUser()}:daily-goal-min`
export const GOAL_CHOICES = [5, 10, 15, 20, 30] as const

export function readLocalGoal(): number | null {
  try {
    const n = Number(localStorage.getItem(goalKey()))
    return GOAL_CHOICES.includes(n as (typeof GOAL_CHOICES)[number]) ? n : null
  } catch {
    return null
  }
}

export function writeLocalGoal(n: number): void {
  try {
    localStorage.setItem(goalKey(), String(n))
  } catch {
    /* ignore */
  }
}
