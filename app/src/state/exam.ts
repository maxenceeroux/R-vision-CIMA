import type { Response } from '../lib/scoring'
import { currentUser } from './store'

/** Examen en cours, persisté pour survivre à un rechargement. */
export interface RunningExam {
  id: string
  subject: string
  card_ids: string[]
  responses: (Response | null)[]
  flags: boolean[]
  startedAt: number
  durationMs: number
  current: number
  /** Langue choisie par question (absente = réglage par défaut). */
  langs?: ('en' | 'fr' | null)[]
  /** Questions affichées en français au moins une fois. */
  translated?: boolean[]
}

const key = () => `cima:v1:${currentUser()}:exam-running`

export function loadRunning(): RunningExam | null {
  try {
    const raw = localStorage.getItem(key())
    return raw ? (JSON.parse(raw) as RunningExam) : null
  } catch {
    return null
  }
}

export function saveRunning(e: RunningExam | null): void {
  try {
    if (e) localStorage.setItem(key(), JSON.stringify(e))
    else localStorage.removeItem(key())
  } catch {
    /* ignore */
  }
}

export function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}
