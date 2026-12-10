import { useCallback, useEffect, useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { Markdown } from '../../components/Markdown'
import { Dialog } from '../../components/Dialog'
import { Button, Chip, PageHeader, Panel, ProgressBar, toneFor } from '../../components/ui'
import { Icon } from '../../components/Icon'
import { subscribeMcsDrafts } from '../../state/store'
import { MCS_TASKS, loadAttempt, saveAttempt, selfScore, wordCount, type McsAttempt, type McsTask } from './tasks'

function fmt(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(s / 60)
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export default function McsTaskPage() {
  const { id = '' } = useParams()
  const task = MCS_TASKS.find((t) => t.id === decodeURIComponent(id))
  if (!task) return <Navigate to="/mcs" replace />
  return <TaskView key={task.id} task={task} />
}

function TaskView({ task }: { task: McsTask }) {
  const [a, setA] = useState<McsAttempt>(() => loadAttempt(task.id))
  const [now, setNow] = useState(Date.now())
  const [fr, setFr] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [reset, setReset] = useState(false)
  const hasFr = !!(task.context_fr || task.task_fr || task.model_fr)

  const update = useCallback(
    (patch: Partial<McsAttempt>) =>
      setA((prev) => {
        const next = { ...prev, ...patch }
        saveAttempt(task.id, next)
        return next
      }),
    [task.id],
  )

  // Version plus récente arrivée d'un autre appareil (pull, le plus récent gagne) ou changement de compte.
  useEffect(() => subscribeMcsDrafts(() => setA(loadAttempt(task.id))), [task.id])

  const phase = a.submittedAt ? 'review' : a.startedAt ? 'writing' : 'brief'
  const durationMs = task.minutes * 60_000
  const remaining = a.startedAt ? a.startedAt + durationMs - now : durationMs
  const low = remaining < 5 * 60_000

  useEffect(() => {
    if (phase !== 'writing') return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [phase])
  // temps écoulé : la tâche est verrouillée, comme à l'examen
  useEffect(() => {
    if (phase === 'writing' && remaining <= 0) update({ submittedAt: Date.now() })
  }, [phase, remaining, update])

  const score = selfScore(task, a.checked)
  const ratio = task.totalMarks ? score / task.totalMarks : 0
  const toggle = (i: number) => update({ checked: a.checked.includes(i) ? a.checked.filter((x) => x !== i) : [...a.checked, i].sort((x, y) => x - y) })
  const used = a.startedAt && a.submittedAt ? Math.min(durationMs, a.submittedAt - a.startedAt) : 0

  return (
    <div className="space-y-5">
      <PageHeader
        back="/mcs"
        title={task.title}
        subtitle={`MCS · ${task.minutes} min${task.totalMarks ? ` · ${task.totalMarks} points` : ''}${task.activity ? ` · activité ${task.activity}` : ''}`}
        right={
          hasFr ? (
            <Chip active={fr} onClick={() => setFr(!fr)} label="Afficher en français">
              FR
            </Chip>
          ) : undefined
        }
      />

      {phase === 'writing' && (
        <div
          className={`sticky top-2 z-20 flex min-h-11 items-center justify-between gap-3 rounded-full px-4 font-bold tabular-nums shadow-card ${low ? 'bg-bad-soft text-bad' : 'bg-surface-2'}`}
          role="timer"
          aria-label={`Temps restant ${fmt(remaining)}`}
        >
          <span className="flex items-center gap-1.5">
            <Icon name="timer" size={18} /> {fmt(remaining)}
          </span>
          <span className="text-sm font-medium text-muted">{wordCount(a.draft)} mots</span>
        </div>
      )}

      {task.context && (
        <Panel>
          <h2 className="mb-2 font-semibold">Contexte</h2>
          <Markdown>{fr && task.context_fr ? task.context_fr : task.context}</Markdown>
        </Panel>
      )}
      <Panel>
        <h2 className="mb-2 font-semibold">Tâche</h2>
        <Markdown>{fr && task.task_fr ? task.task_fr : task.task}</Markdown>
      </Panel>

      {phase === 'brief' && (
        <Button className="w-full" onClick={() => update({ startedAt: Date.now() })}>
          <Icon name="timer" /> Lancer le minuteur ({task.minutes} min)
        </Button>
      )}

      {phase === 'writing' && (
        <>
          <label className="block">
            <span className="mb-2 block font-semibold">Ta réponse</span>
            <textarea
              value={a.draft}
              onChange={(e) => update({ draft: e.target.value })}
              rows={16}
              autoFocus
              spellCheck
              lang="en"
              placeholder="Rédige en anglais, comme le jour J : titres courts, paragraphes appliqués au cas, recommandation claire."
              className="w-full rounded-3xl border border-line bg-surface p-4 leading-relaxed shadow-card outline-none focus:border-accent"
            />
            <span className="mt-1 block text-xs text-muted">Sauvegarde automatique, synchronisée avec ton compte.</span>
          </label>
          <Button className="w-full" onClick={() => setConfirm(true)}>
            Soumettre et voir le corrigé
          </Button>
        </>
      )}

      {phase === 'review' && (
        <>
          <Panel>
            <h2 className="mb-2 font-semibold">Ta réponse</h2>
            <p className="mb-2 text-sm text-muted">
              {wordCount(a.draft)} mots · {Math.round(used / 60_000)} min utilisées sur {task.minutes}
            </p>
            {a.draft.trim() ? (
              <p className="whitespace-pre-wrap rounded-2xl bg-surface-2 p-4 text-sm leading-relaxed">{a.draft}</p>
            ) : (
              <p className="text-muted">Aucune réponse rédigée.</p>
            )}
          </Panel>

          {task.marking.length > 0 && (
            <Panel>
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h2 className="font-semibold">Barème : auto-évaluation</h2>
                <span className="font-bold tabular-nums">
                  {score}/{task.totalMarks}
                </span>
              </div>
              <ProgressBar value={ratio} label="Score auto-évalué" tone={toneFor(ratio)} />
              <p className="mb-3 mt-3 text-sm text-muted">Coche un point seulement si ta copie le développe et l'applique au cas.</p>
              <ul className="space-y-2">
                {task.marking.map((p, i) => (
                  <li key={i}>
                    <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-3 hover:bg-surface-2">
                      <input type="checkbox" className="mt-1 size-5 shrink-0 accent-[var(--accent)]" checked={a.checked.includes(i)} onChange={() => toggle(i)} />
                      <span className="flex-1 text-sm">
                        <Markdown>{p.text}</Markdown>
                      </span>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-muted">
                        {p.marks} pt{p.marks > 1 ? 's' : ''}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {task.model && (
            <Panel>
              <h2 className="mb-2 font-semibold">Réponse modèle</h2>
              <Markdown>{fr && task.model_fr ? task.model_fr : task.model}</Markdown>
            </Panel>
          )}

          <Button variant="secondary" className="w-full" onClick={() => setReset(true)}>
            <Icon name="repeat" /> Recommencer cet exercice
          </Button>
        </>
      )}

      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Soumettre ?">
        <p>Comme à l'examen, la tâche sera verrouillée : tu ne pourras plus modifier ta réponse.</p>
        <div className="mt-5 grid gap-2">
          <Button
            onClick={() => {
              setConfirm(false)
              update({ submittedAt: Date.now() })
            }}
          >
            Oui, soumettre
          </Button>
          <Button variant="ghost" onClick={() => setConfirm(false)}>
            Continuer à rédiger
          </Button>
        </div>
      </Dialog>
      <Dialog open={reset} onClose={() => setReset(false)} title="Recommencer ?">
        <p>Ta réponse et ton auto-évaluation seront effacées.</p>
        <div className="mt-5 grid gap-2">
          <Button
            onClick={() => {
              setReset(false)
              saveAttempt(task.id, null)
              setA(loadAttempt(task.id))
            }}
          >
            Oui, effacer
          </Button>
          <Button variant="ghost" onClick={() => setReset(false)}>
            Annuler
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
