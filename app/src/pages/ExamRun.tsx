import { useCallback, useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { CARD_BY_ID } from '../content/load'
import { hasFrench, type Card, type QuestionLang } from '../content/types'
import { checkAnswer, isAnswered, type Response } from '../lib/scoring'
import { scoreBySection } from '../lib/exam'
import type { Attempt, ExamRecord } from '../lib/stats'
import { loadRunning, saveRunning, type RunningExam } from '../state/exam'
import { recordExam, saveExamDetail, useSettings } from '../state/store'
import { AnswerInput, LangToggle, QuestionText } from '../components/Answer'
import { Calculator } from '../components/Calculator'
import { ExamTables } from '../components/Tables'
import { Dialog } from '../components/Dialog'
import { Button } from '../components/ui'
import { Icon } from '../components/Icon'
import { subjectConfig } from '../lib/subjects'

function fmt(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(s / 60)
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export default function ExamRun() {
  const [exam, setExam] = useState<RunningExam | null>(() => loadRunning())
  if (!exam) return <Navigate to="/examen" replace />
  return <Run exam={exam} setExam={setExam} />
}

function Run({ exam, setExam }: { exam: RunningExam; setExam: (e: RunningExam) => void }) {
  const nav = useNavigate()
  const cards = exam.card_ids.map((id) => CARD_BY_ID.get(id)).filter((c): c is Card => !!c)
  const [now, setNow] = useState(Date.now())
  const [view, setView] = useState<'question' | 'review'>('question')
  const [calc, setCalc] = useState(false)
  const [tables, setTables] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [dir, setDir] = useState(1)
  const { questionLang } = useSettings()
  const hasTables = subjectConfig(exam.subject).tables.length > 0

  const remaining = exam.startedAt + exam.durationMs - now
  const i = Math.min(exam.current, cards.length - 1)
  const card = cards[i]
  const lang: QuestionLang = exam.langs?.[i] ?? questionLang

  const update = useCallback(
    (patch: Partial<RunningExam>) => {
      const next = { ...exam, ...patch }
      saveRunning(next)
      setExam(next)
    },
    [exam, setExam],
  )

  const finish = useCallback(() => {
    const correct = cards.map((c, k) => checkAnswer(c, exam.responses[k]))
    const total = cards.length
    const ok = correct.filter(Boolean).length
    const duration_s = Math.round(Math.min(Date.now() - exam.startedAt, exam.durationMs) / 1000)
    const created_at = new Date().toISOString()
    const record: ExamRecord = {
      id: exam.id,
      subject: exam.subject,
      total,
      correct: ok,
      by_section: scoreBySection(cards, correct),
      duration_s,
      created_at,
    }
    const per = Math.round((duration_s * 1000) / Math.max(1, total))
    // Unanswered questions still count in the exam score, but are not logged as attempts (no XP).
    const answered = (k: number) => {
      const r = exam.responses[k] as unknown
      return r != null && r !== '' && !(Array.isArray(r) && r.length === 0)
    }
    const attempts: Attempt[] = cards.flatMap((c, k) => (answered(k) ? [{
      card_id: c.id,
      subject: c.subject,
      chapter: c.chapter,
      section: c.section,
      correct: correct[k],
      mode: 'exam' as const,
      ms: per,
      created_at,
    }] : []))
    saveExamDetail(exam.id, { card_ids: exam.card_ids, responses: exam.responses, flags: exam.flags, translated: exam.translated ?? [] })
    recordExam(record, attempts)
    saveRunning(null)
    nav(`/examen/resultat/${exam.id}`, { replace: true })
  }, [cards, exam, nav])

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])
  useEffect(() => {
    if (remaining <= 0) finish()
  }, [remaining, finish])
  // compte chaque question affichée en français (bascule ou réglage par défaut)
  useEffect(() => {
    if (card && lang === 'fr' && hasFrench(card) && !exam.translated?.[i]) {
      const translated = (exam.translated ?? []).slice()
      translated[i] = true
      update({ translated })
    }
  }, [card, lang, i, exam.translated, update])

  const go = (k: number) => {
    setDir(k > i ? 1 : -1)
    update({ current: Math.max(0, Math.min(cards.length - 1, k)) })
    setView('question')
    window.scrollTo({ top: 0 })
  }
  const setResponse = (r: Response) => {
    const responses = exam.responses.slice()
    responses[i] = r
    update({ responses })
  }
  const setLang = (l: QuestionLang) => {
    const langs = (exam.langs ?? []).slice()
    langs[i] = l
    update({ langs })
  }
  const toggleFlag = (k = i) => {
    const flags = exam.flags.slice()
    flags[k] = !flags[k]
    update({ flags })
  }

  const answered = exam.responses.filter((r) => isAnswered(r)).length
  const flagged = exam.flags.filter(Boolean).length
  const low = remaining < 5 * 60_000

  if (!card) return <Navigate to="/examen" replace />

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col pb-safe pt-safe">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/90 px-3 py-2 backdrop-blur-xl">
        <div className="flex items-center gap-2">
          <div
            className={`flex min-h-10 items-center gap-1.5 rounded-full px-3 font-bold tabular-nums ${low ? 'bg-bad-soft text-bad' : 'bg-surface-2'}`}
            role="timer"
            aria-label={`Temps restant ${fmt(remaining)}`}
          >
            <Icon name="timer" size={18} />
            {fmt(remaining)}
          </div>
          <div className="ml-auto flex items-center gap-1">
            <ToolButton icon="calc" label="Calculatrice" onClick={() => setCalc(true)} />
            {hasTables && <ToolButton icon="table" label="Tables" onClick={() => setTables(true)} />}
            <ToolButton icon="grid" label="Revue des réponses" onClick={() => setView(view === 'review' ? 'question' : 'review')} active={view === 'review'} />
          </div>
        </div>
      </header>

      {view === 'question' ? (
        <main className="flex-1 px-4 py-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-muted">
              Question {i + 1} / {cards.length}
            </p>
            <span className="ml-auto">
              <LangToggle card={card} lang={lang} onChange={setLang} />
            </span>
            <button
              type="button"
              onClick={() => toggleFlag()}
              aria-pressed={exam.flags[i]}
              className={`flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-sm font-medium ${exam.flags[i] ? 'border-warn bg-warn-soft text-warn' : 'border-line text-muted hover:bg-surface-2'}`}
            >
              <Icon name="flag" size={16} /> {exam.flags[i] ? 'Marquée' : 'Marquer pour revoir'}
            </button>
          </div>
          <AnimatePresence mode="wait" initial={false} custom={dir}>
            <motion.div
              key={card.id}
              custom={dir}
              initial={{ opacity: 0, x: 24 * dir }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 * dir }}
              transition={{ duration: 0.18 }}
              className="space-y-5 rounded-3xl border border-line bg-surface p-5 shadow-card"
            >
              <QuestionText card={card} lang={lang} />
              <AnswerInput card={card} response={exam.responses[i]} onChange={setResponse} idPrefix={`exam-${i}`} lang={lang} />
            </motion.div>
          </AnimatePresence>
        </main>
      ) : (
        <main className="flex-1 px-4 py-4">
          <h1 className="text-xl font-bold">Revue avant soumission</h1>
          <p className="mt-1 text-sm text-muted">
            {answered} répondue{answered > 1 ? 's' : ''} · {cards.length - answered} sans réponse · {flagged} marquée{flagged > 1 ? 's' : ''}. Touchez une case pour y revenir.
          </p>
          <ul className="mt-4 grid grid-cols-6 gap-2 sm:grid-cols-10">
            {cards.map((c, k) => {
              const a = isAnswered(exam.responses[k])
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => go(k)}
                    aria-label={`Question ${k + 1}, ${a ? 'répondue' : 'sans réponse'}${exam.flags[k] ? ', marquée' : ''}`}
                    className={`relative grid aspect-square w-full place-items-center rounded-xl border-2 text-sm font-semibold tabular-nums ${
                      a ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-muted'
                    }`}
                  >
                    {k + 1}
                    {exam.flags[k] && <span className="absolute -right-1 -top-1 size-3 rounded-full bg-warn ring-2 ring-bg" />}
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="mt-4 flex flex-wrap gap-4 text-xs text-muted">
            <span className="flex items-center gap-1.5"><span className="size-3 rounded bg-accent-soft ring-2 ring-accent" /> répondue</span>
            <span className="flex items-center gap-1.5"><span className="size-3 rounded ring-2 ring-line" /> sans réponse</span>
            <span className="flex items-center gap-1.5"><span className="size-3 rounded-full bg-warn" /> marquée</span>
          </div>
          <Button className="mt-6 w-full" onClick={() => setConfirm(true)}>
            Soumettre l'examen
          </Button>
        </main>
      )}

      {view === 'question' && (
        <footer className="sticky bottom-0 z-20 grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-t border-line bg-bg/90 px-3 py-3 backdrop-blur-xl">
          <Button variant="secondary" onClick={() => go(i - 1)} disabled={i === 0} aria-label="Question précédente">
            <Icon name="left" /> <span className="hidden sm:inline">Précédente</span>
          </Button>
          <span className="px-2 text-xs text-muted tabular-nums">{answered}/{cards.length}</span>
          {i < cards.length - 1 ? (
            <Button variant="secondary" onClick={() => go(i + 1)} aria-label="Question suivante">
              <span className="hidden sm:inline">Suivante</span> <Icon name="right" />
            </Button>
          ) : (
            <Button onClick={() => setView('review')}>Revue</Button>
          )}
        </footer>
      )}

      <Dialog open={calc} onClose={() => setCalc(false)} title="Calculatrice">
        <Calculator />
      </Dialog>
      <Dialog open={tables} onClose={() => setTables(false)} title="Tables" wide>
        <ExamTables subject={exam.subject} />
      </Dialog>
      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Soumettre ?">
        <p>
          {cards.length - answered > 0
            ? `${cards.length - answered} question(s) sans réponse : aucune pénalité, mieux vaut tout remplir.`
            : 'Toutes les questions ont une réponse.'}
        </p>
        {flagged > 0 && <p className="mt-2 text-sm text-muted">{flagged} question(s) encore marquée(s).</p>}
        <div className="mt-5 grid gap-2">
          <Button onClick={finish}>Oui, soumettre</Button>
          <Button variant="ghost" onClick={() => setConfirm(false)}>
            Continuer l'épreuve
          </Button>
        </div>
      </Dialog>
    </div>
  )
}

function ToolButton({ icon, label, onClick, active }: { icon: 'calc' | 'table' | 'grid'; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={`grid size-11 place-items-center rounded-full ${active ? 'bg-accent text-accent-fg' : 'text-fg hover:bg-surface-2'}`}
    >
      <Icon name={icon} />
    </button>
  )
}
