/**
 * Exercices d'entraînement MCS : `content/mcs/tasks.json` (facultatif, embarqué au build).
 *
 * Format attendu (tolérant : alias acceptés entre parenthèses) :
 * [ { "id": "mcs-t01", "title": "...", "title_fr"?: "...",
 *     "minutes": 45 (time_minutes, duration_min),
 *     "core_activity"?: "A" (section),
 *     "context_md": "..." (context, scenario, scenario_md, pre_seen), "context_fr_md"?,
 *     "task_md": "..." (task, requirement(s), question, prompt ; chaîne ou liste), "task_fr_md"?,
 *     "marking": [ { "point": "...", "marks": 2 } ] (marking_scheme, rubric, marking_guide ;
 *        point : criterion, text, description, label ; marks : max, points),
 *     "model_answer_md": "..." (model_answer, model, answer), "model_answer_fr_md"? } ]
 * Le fichier peut aussi être { "tasks": [...] }.
 */
import { currentUser } from '../../state/store'

export interface McsPoint {
  text: string
  marks: number
}

export interface McsTask {
  id: string
  title: string
  title_fr?: string
  minutes: number
  activity?: string
  context: string
  context_fr?: string
  task: string
  task_fr?: string
  marking: McsPoint[]
  totalMarks: number
  model: string
  model_fr?: string
}

const mods = import.meta.glob<unknown>('../../../../content/mcs/tasks.json', { eager: true, import: 'default' })

type Raw = Record<string, unknown>

function str(o: Raw, ...keys: string[]): string | undefined {
  for (const k of keys) {
    const v = o[k]
    if (typeof v === 'string' && v.trim()) return v
    if (Array.isArray(v) && v.length && v.every((x) => typeof x === 'string')) return (v as string[]).map((x) => `- ${x}`).join('\n')
  }
  return undefined
}

function num(o: Raw, ...keys: string[]): number | undefined {
  for (const k of keys) {
    const v = Number(o[k])
    if (o[k] != null && Number.isFinite(v) && v > 0) return v
  }
  return undefined
}

function points(o: Raw): McsPoint[] {
  let v = o.marking ?? o.marking_scheme ?? o.rubric ?? o.marking_guide
  if (v && !Array.isArray(v) && typeof v === 'object') v = (v as Raw).items ?? (v as Raw).points
  if (!Array.isArray(v)) return []
  return v.flatMap((p): McsPoint[] => {
    if (typeof p === 'string') return p.trim() ? [{ text: p, marks: 1 }] : []
    if (!p || typeof p !== 'object') return []
    const r = p as Raw
    const text = str(r, 'point', 'criterion', 'text', 'description', 'label', 'en')
    return text ? [{ text, marks: num(r, 'marks', 'max', 'points', 'mark') ?? 1 }] : []
  })
}

export function normalizeTask(raw: unknown, i: number): McsTask | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Raw
  const task = str(o, 'task_md', 'task', 'requirement_md', 'requirement', 'requirements', 'question', 'prompt')
  const title = str(o, 'title', 'title_en', 'title_fr')
  if (!task && !title) return null
  const marking = points(o)
  return {
    id: typeof o.id === 'string' && o.id ? o.id : `mcs-t${String(i + 1).padStart(2, '0')}`,
    title: title ?? `Exercice ${i + 1}`,
    title_fr: str(o, 'title_fr'),
    minutes: num(o, 'minutes', 'time_minutes', 'duration_min', 'time') ?? 45,
    activity: str(o, 'core_activity', 'activity', 'section'),
    context: str(o, 'context_md', 'context', 'scenario_md', 'scenario', 'pre_seen', 'background') ?? '',
    context_fr: str(o, 'context_fr_md', 'context_fr', 'scenario_fr_md', 'scenario_fr'),
    task: task ?? '',
    task_fr: str(o, 'task_fr_md', 'task_fr', 'requirement_fr', 'question_fr'),
    marking,
    totalMarks: num(o, 'total_marks', 'marks') ?? marking.reduce((s, p) => s + p.marks, 0),
    model: str(o, 'model_answer_md', 'model_answer', 'model', 'answer_md', 'answer') ?? '',
    model_fr: str(o, 'model_answer_fr_md', 'model_answer_fr', 'answer_fr'),
  }
}

export function parseTasks(data: unknown): McsTask[] {
  const list = Array.isArray(data) ? data : data && typeof data === 'object' ? (data as Raw).tasks : null
  if (!Array.isArray(list)) return []
  const seen = new Set<string>()
  const out: McsTask[] = []
  list.forEach((r, i) => {
    const t = normalizeTask(r, i)
    if (t && !seen.has(t.id)) {
      seen.add(t.id)
      out.push(t)
    }
  })
  return out
}

export const MCS_TASKS: McsTask[] = Object.values(mods).flatMap(parseTasks)

// ---------- brouillon et auto-évaluation (local uniquement) ----------

export interface McsAttempt {
  draft: string
  startedAt: number | null
  submittedAt: number | null
  checked: number[]
}

const key = (id: string) => `cima:v1:${currentUser()}:mcs:${id}`
const EMPTY: McsAttempt = { draft: '', startedAt: null, submittedAt: null, checked: [] }

export function loadAttempt(id: string): McsAttempt {
  try {
    const raw = localStorage.getItem(key(id))
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<McsAttempt>) } : { ...EMPTY }
  } catch {
    return { ...EMPTY }
  }
}

export function saveAttempt(id: string, a: McsAttempt | null): void {
  try {
    if (a) localStorage.setItem(key(id), JSON.stringify(a))
    else localStorage.removeItem(key(id))
  } catch {
    /* stockage indisponible */
  }
}

/** Score auto-évalué : somme des points cochés. */
export function selfScore(t: McsTask, checked: number[]): number {
  return checked.reduce((s, i) => s + (t.marking[i]?.marks ?? 0), 0)
}

export function wordCount(s: string): number {
  return s.trim() ? s.trim().split(/\s+/).length : 0
}
