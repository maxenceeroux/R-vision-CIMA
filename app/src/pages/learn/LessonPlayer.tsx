import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import type { QuestionLang } from '../../content/types'
import { recordLessonAnswer, useSettings } from '../../state/store'
import { Icon } from '../../components/Icon'
import { ProgressBar } from '../../components/ui'
import { QuestionStep } from '../../components/lesson/QuestionStep'
import { WorkedStep } from '../../components/lesson/WorkedStep'
import { ConceptStep, RecapStep } from '../../components/lesson/InfoSteps'
import { EndScreen } from '../../components/lesson/EndScreen'
import { LangSwitch, pick } from '../../components/lesson/kit'
import {
  findLesson,
  isUnlocked,
  lessonAfter,
  lessonPath,
  lessonXp,
  starsFor,
  type LessonQuestion,
  type LessonStep,
} from '../../lib/lessons'
import { clearResume, completeLesson, getLessonProgress, saveResume, setLastSubject, useLessonProgress } from '../../lib/lessonProgress'

type Screen = { kind: 'step'; step: LessonStep; key: string } | { kind: 'quiz'; q: LessonQuestion; n: number; total: number; key: string }

function flatten(steps: LessonStep[]): Screen[] {
  const out: Screen[] = []
  steps.forEach((step, i) => {
    if (step.type === 'quiz') step.questions.forEach((q, n) => out.push({ kind: 'quiz', q, n, total: step.questions.length, key: `${i}-${n}` }))
    else out.push({ kind: 'step', step, key: String(i) })
  })
  return out
}

interface Counters {
  correct: number
  wrong: number
  quizCorrect: number
}

/** Remonte le lecteur à chaque leçon (état propre pour « leçon suivante »). */
export default function LessonPlayerRoute() {
  const { lessonId = '' } = useParams()
  return <LessonPlayer key={lessonId} lessonId={lessonId} />
}

function LessonPlayer({ lessonId }: { lessonId: string }) {
  const [params] = useSearchParams()
  const fromSession = params.get('session') === '1'
  const navigate = useNavigate()
  const progress = useLessonProgress()
  const ref = useMemo(() => findLesson(lessonId), [lessonId])
  const screens = useMemo(() => (ref ? flatten(ref.lesson.steps) : []), [ref])
  const { questionLang } = useSettings()
  const [lang, setLang] = useState<QuestionLang>(questionLang)
  // Leçon ouverte (aussi depuis la session du jour ou un lien direct) = dernière matière étudiée
  useEffect(() => {
    if (ref) setLastSubject(ref.subject)
  }, [ref])

  // Reprise là où on s'était arrêté
  const resume = useRef(getLessonProgress().resume[lessonId])
  const [i, setI] = useState(() => Math.min(resume.current?.screen ?? 0, Math.max(0, screens.length - 1)))
  const [c, setC] = useState<Counters>(() => ({
    correct: resume.current?.correct ?? 0,
    wrong: resume.current?.wrong ?? 0,
    quizCorrect: resume.current?.quizCorrect ?? 0,
  }))
  const [finished, setFinished] = useState<{ stars: number; xp: number } | null>(null)
  // Début d'affichage de l'écran courant (temps de réponse des attempts « lesson »)
  const shownAt = useRef(Date.now())
  useEffect(() => {
    shownAt.current = Date.now()
  }, [i])

  // Échap = quitter (avec sauvegarde)
  const quitRef = useRef<() => void>(() => {})
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') quitRef.current()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  if (!ref) {
    return <Blocked title="Leçon introuvable" text="Cette leçon n’existe pas ou plus." />
  }
  if (!isUnlocked(ref.lesson.id, progress.lessons) && !progress.lessons[ref.lesson.id]?.done) {
    return <Blocked title="Leçon verrouillée" text="Termine d’abord les leçons précédentes du parcours." subject={ref.subject} />
  }

  const lesson = ref.lesson
  const subjectPath = `/apprendre/${ref.subject.toLowerCase()}`
  const quizTotal = screens.filter((s) => s.kind === 'quiz').length

  function quit() {
    if (!finished && (i > 0 || c.correct || c.wrong)) {
      saveResume({ lessonId: lesson.id, screen: i, ...c, saved_at: new Date().toISOString() })
    }
    navigate(fromSession ? '/apprendre/session' : subjectPath)
  }
  quitRef.current = quit

  function advance(delta: Partial<Counters> = {}) {
    const next: Counters = {
      correct: c.correct + (delta.correct ?? 0),
      wrong: c.wrong + (delta.wrong ?? 0),
      quizCorrect: c.quizCorrect + (delta.quizCorrect ?? 0),
    }
    setC(next)
    if (i + 1 < screens.length) {
      setI(i + 1)
      saveResume({ lessonId: lesson.id, screen: i + 1, ...next, saved_at: new Date().toISOString() })
      return
    }
    const stars = starsFor(next.quizCorrect, quizTotal)
    const xp = lessonXp(next.correct, next.wrong)
    completeLesson(lesson.id, {
      done: true,
      stars,
      best: next.quizCorrect,
      total: quizTotal,
      xp,
      completed_at: new Date().toISOString(),
    })
    setFinished({ stars, xp })
  }

  const answered = (correct: boolean, quiz = false, scored = true) => {
    // Quiz, vérifications et mises en situation : attempt mode 'lesson' (XP, série, classements du compte)
    if (scored)
      recordLessonAnswer({
        card_id: `${lesson.id}-${screens[i].key}`,
        subject: ref.subject,
        chapter: ref.chapter,
        section: ref.chapterData.section,
        correct,
        ms: Date.now() - shownAt.current,
      })
    advance(scored ? { correct: correct ? 1 : 0, wrong: correct ? 0 : 1, quizCorrect: quiz && correct ? 1 : 0 } : {})
  }

  const nextRef = lessonAfter(lesson.id)
  const restart = () => {
    clearResume(lesson.id)
    setI(0)
    setC({ correct: 0, wrong: 0, quizCorrect: 0 })
  }

  if (finished) {
    return (
      <Overlay>
        <EndScreen
          title={pick(lang, lesson.title, lesson.title_fr)}
          stars={finished.stars}
          xp={finished.xp}
          quizCorrect={c.quizCorrect}
          quizTotal={quizTotal}
          correct={c.correct}
          continueLabel={fromSession ? 'Suite de ma session' : nextRef ? 'Leçon suivante' : 'Retour au parcours'}
          onContinue={() => navigate(fromSession ? '/apprendre/session' : nextRef ? lessonPath(nextRef) : subjectPath)}
          onBack={() => navigate(subjectPath)}
        />
      </Overlay>
    )
  }

  const screen = screens[i]
  const nextIsQuiz = screens[i + 1]?.kind === 'quiz'
  const id = `${lesson.id}-${screen.key}`

  let body
  if (screen.kind === 'quiz') {
    body = (
      <QuestionStep
        q={screen.q}
        id={id}
        kind="quiz"
        lang={lang}
        label={`Quiz final · question ${screen.n + 1}/${screen.total}`}
        onDone={(ok) => answered(ok, true)}
      />
    )
  } else {
    const s = screen.step
    switch (s.type) {
      case 'pretest':
        body = <QuestionStep q={s} id={id} kind="pretest" lang={lang} onDone={() => answered(false, false, false)} />
        break
      case 'check':
        body = <QuestionStep q={s} id={id} kind="check" lang={lang} label="Vérifie" onDone={(ok) => answered(ok)} />
        break
      case 'case':
        body = (
          <QuestionStep
            q={s}
            id={id}
            kind="case"
            lang={lang}
            label="Mise en situation"
            scenario={{ en: s.scenario_md, fr: s.scenario_fr_md }}
            onDone={(ok) => answered(ok)}
          />
        )
        break
      case 'concept':
        body = <ConceptStep step={s} lang={lang} onDone={() => advance()} />
        break
      case 'recap':
        body = <RecapStep step={s} lang={lang} cta={nextIsQuiz ? 'Au quiz !' : 'Continuer'} onDone={() => advance()} />
        break
      case 'worked':
        body = (
          <WorkedStep
            title={pick(lang, s.title, s.title_fr)}
            context={s.context_md ? pick(lang, s.context_md, s.context_fr_md) : undefined}
            rows={s.rows}
            lang={lang}
            onDone={(ok, ko) => advance({ correct: ok, wrong: ko })}
          />
        )
        break
      default:
        body = null
    }
  }

  return (
    <Overlay>
      <header className="sticky top-0 z-20 -mx-4 bg-bg/95 px-4 pb-3 pt-3 backdrop-blur md:-mx-8 md:px-8">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <button
            type="button"
            onClick={quit}
            aria-label="Quitter la leçon (progression sauvegardée)"
            title="Quitter (Échap) : ta progression est sauvegardée"
            className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2"
          >
            <Icon name="close" />
          </button>
          <div className="min-w-0 flex-1">
            <ProgressBar value={i / screens.length} label={`Progression de la leçon : écran ${i + 1} sur ${screens.length}`} tone="ok" />
          </div>
          <span className="hidden text-xs tabular-nums text-muted sm:inline" aria-hidden="true">
            {i + 1}/{screens.length}
          </span>
          <LangSwitch lang={lang} onChange={setLang} />
        </div>
        {i === 0 && (
          <div className="mx-auto mt-3 max-w-2xl">
            <h1 className="text-lg font-bold leading-tight">{pick(lang, lesson.title, lesson.title_fr)}</h1>
            {lesson.objective_fr && <p className="text-sm text-muted">Objectif : {lesson.objective_fr}</p>}
          </div>
        )}
        {i > 0 && resume.current && i === resume.current.screen && (
          <p className="mx-auto mt-2 max-w-2xl text-sm text-muted">
            Reprise là où tu t’étais arrêté.{' '}
            <button type="button" onClick={restart} className="font-semibold text-accent underline-offset-2 hover:underline">
              Recommencer
            </button>
          </p>
        )}
      </header>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={id}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -24 }}
          transition={{ duration: 0.2 }}
          className="mx-auto flex w-full max-w-2xl flex-1 flex-col"
        >
          {body}
        </motion.div>
      </AnimatePresence>
    </Overlay>
  )
}

/** Plein écran au-dessus de la navigation du Shell. */
function Overlay({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-bg pt-safe">
      <div className="flex min-h-full flex-col px-4 md:px-8">{children}</div>
    </div>
  )
}

function Blocked({ title, text, subject }: { title: string; text: string; subject?: string }) {
  return (
    <div className="grid min-h-[60vh] place-items-center text-center">
      <div className="space-y-3">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="text-muted">{text}</p>
        <Link to={subject ? `/apprendre/${subject.toLowerCase()}` : '/apprendre'} className="inline-flex min-h-12 items-center rounded-2xl bg-accent px-5 font-semibold text-accent-fg">
          Voir le parcours
        </Link>
      </div>
    </div>
  )
}
