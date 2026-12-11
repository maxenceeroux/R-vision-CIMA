import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { CARDS, CARD_BY_ID } from '../content/load'
import type { Card } from '../content/types'
import { checkAnswer, isAnswered, type Response } from '../lib/scoring'
import { buildSession } from '../lib/session'
import type { Swipe } from '../lib/srs'
import { haptic } from '../lib/haptics'
import { recordSwipe, useData, useSettings } from '../state/store'
import { SwipeCard, type SwipeCardHandle } from '../components/SwipeCard'
import { Button, ProgressBar } from '../components/ui'
import { Icon } from '../components/Icon'

interface Result {
  card: Card
  correct: boolean
  swipe: Swipe
  confidence: number | null
}

export default function DeckPage() {
  const [k, setK] = useState(0)
  // La session est figée au montage : changer de filtres (query string) doit recréer le deck.
  const { search } = useLocation()
  return <Deck key={`${search}#${k}`} onRestart={() => setK((x) => x + 1)} />
}

/** Matière : `subject` explicite, sinon celle des cartes `ids`, sinon P2 (liens historiques). */
function deckSubject(params: URLSearchParams): string {
  const explicit = params.get('subject')
  if (explicit) return explicit.toUpperCase()
  const first = params.get('ids')?.split(',').find(Boolean)
  return (first && CARD_BY_ID.get(first)?.subject) || 'P2'
}

function Deck({ onRestart }: { onRestart: () => void }) {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const data = useData()
  const settings = useSettings()

  // la session est figée au montage (les états changent pendant la révision)
  const [queue, setQueue] = useState<Card[]>(() =>
    buildSession(CARDS, data.states, {
      subject: deckSubject(params),
      chapter: params.get('ch') ? Number(params.get('ch')) : null,
      section: params.get('sec'),
      topic: params.get('topic'),
      ids: params.get('ids')?.split(',').filter(Boolean) ?? null,
      reviewOnly: params.get('review') === '1',
      mix: params.get('mix') === '1',
      size: settings.sessionSize,
    }),
  )
  const [initial] = useState(queue.length)
  const [index, setIndex] = useState(0)
  const [response, setResponse] = useState<Response | null>(null)
  const [flipped, setFlipped] = useState(false)
  const [correct, setCorrect] = useState(false)
  const [confidence, setConfidence] = useState<number | null>(null)
  const [results, setResults] = useState<Result[]>([])
  const [requeued] = useState(() => new Set<string>())
  const shownAt = useRef(Date.now())
  const answerMs = useRef(0)
  const cardRef = useRef<SwipeCardHandle>(null)

  const card = queue[index]
  const done = index >= queue.length

  const submit = useCallback(
    (conf: number | null = null) => {
      if (!card || flipped || !isAnswered(response)) return
      const ok = checkAnswer(card, response)
      answerMs.current = Date.now() - shownAt.current
      setConfidence(conf)
      setCorrect(ok)
      setFlipped(true)
      haptic(ok ? 'success' : 'error')
    },
    [card, flipped, response],
  )

  const onResponse = (r: Response) => {
    setResponse(r)
    haptic('tap')
    // QCM / vrai-faux sans échelle de confiance : un tap suffit
    if (!settings.confidence && r.kind === 'choice' && card && card.type !== 'multi') {
      const ok = checkAnswer(card, r)
      answerMs.current = Date.now() - shownAt.current
      setCorrect(ok)
      setFlipped(true)
      haptic(ok ? 'success' : 'error')
    }
  }

  const onSwiped = useCallback(
    (swiped: Swipe) => {
      if (!card) return
      // Après une erreur, les deux directions valent « à revoir » (Again) : pas de « je maîtrise ».
      const dir: Swipe = correct ? swiped : 'left'
      haptic('swipe')
      void recordSwipe(card, correct, dir, answerMs.current, confidence)
      setResults((r) => [...r, { card, correct, swipe: dir, confidence }])
      // une carte ratée revient une fois en fin de session
      if ((dir === 'left' || !correct) && !requeued.has(card.id)) {
        requeued.add(card.id)
        setQueue((q) => [...q, card])
      }
      setIndex((i) => i + 1)
      setResponse(null)
      setFlipped(false)
      setConfidence(null)
      shownAt.current = Date.now()
    },
    [card, correct, confidence, requeued],
  )

  // Clavier : 1-5/A-E options (A-E seulement si confiance active), Entrée ou 1-5 (confiance) valider, ← → swipe
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!card || done) return
      const target = e.target as HTMLElement
      const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA'
      if (flipped) {
        if (e.key === 'ArrowRight') cardRef.current?.fling(correct ? 'right' : 'left')
        else if (e.key === 'ArrowLeft') cardRef.current?.fling('left')
        else if (!correct && e.key === 'Enter' && !typing) {
          e.preventDefault()
          cardRef.current?.fling('left')
        }
        return
      }
      if (e.key === 'Enter' && !typing && isAnswered(response) && !settings.confidence) {
        e.preventDefault()
        submit(null)
        return
      }
      // Confidence mode: once answered, digits 1-5 validate with that confidence; options use letters A-H only.
      if (settings.confidence && !typing && isAnswered(response) && /^[1-5]$/.test(e.key)) {
        e.preventDefault()
        submit(Number(e.key))
        return
      }
      if (typing || card.type === 'numeric') return
      const k = e.key.toLowerCase()
      const idx = !settings.confidence && /^[1-8]$/.test(k) ? Number(k) - 1 : 'abcdefgh'.indexOf(k)
      if (idx >= 0 && idx < (card.options?.length ?? 0)) {
        const cur = response?.kind === 'choice' ? response.indexes : []
        const next = card.type === 'multi' ? (cur.includes(idx) ? cur.filter((x) => x !== idx) : [...cur, idx].sort()) : [idx]
        onResponse({ kind: 'choice', indexes: next })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const footer = useMemo(() => {
    if (!card) return null
    if (flipped && !correct) {
      return (
        <div>
          <p className="mb-2 text-center text-xs font-medium text-muted" role="note">
            Réponse incorrecte : la carte revient en fin de session et plus tôt dans tes révisions.
          </p>
          <Button variant="bad" onClick={() => cardRef.current?.fling('left')} aria-keyshortcuts="ArrowLeft ArrowRight Enter" className="w-full whitespace-nowrap px-3">
            Compris, à revoir <Icon name="right" />
          </Button>
        </div>
      )
    }
    if (flipped) {
      return (
        <div className="grid grid-cols-2 gap-3">
          <Button variant="bad" onClick={() => cardRef.current?.fling('left')} aria-keyshortcuts="ArrowLeft" className="whitespace-nowrap px-3">
            <Icon name="left" /> À revoir
          </Button>
          <Button variant="ok" onClick={() => cardRef.current?.fling('right')} aria-keyshortcuts="ArrowRight" className="whitespace-nowrap px-3">
            Je maîtrise <Icon name="right" />
          </Button>
        </div>
      )
    }
    const ready = isAnswered(response)
    if (settings.confidence) {
      return (
        <div>
          <p className="mb-2 text-center text-xs font-medium text-muted" id="conf-label">
            {ready ? 'Valide avec ta confiance : 1 = au hasard, 5 = certain' : 'Réponds, puis indique ta confiance'}
          </p>
          <div className="grid grid-cols-5 gap-2" role="group" aria-labelledby="conf-label">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                disabled={!ready}
                onClick={() => submit(n)}
                aria-label={`Valider, confiance ${n} sur 5`}
                className="min-h-12 rounded-2xl border-2 border-line bg-surface text-lg font-bold transition enabled:hover:border-accent enabled:hover:bg-accent-soft enabled:active:scale-95 disabled:opacity-40"
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      )
    }
    return (
      <Button className="w-full" disabled={!ready} onClick={() => submit(null)}>
        Valider
      </Button>
    )
  }, [card, flipped, correct, response, settings.confidence, submit])

  if (queue.length === 0) {
    return (
      <Centered>
        <span className="grid size-16 place-items-center rounded-3xl bg-accent-soft text-accent">
          <Icon name="check" size={32} />
        </span>
        <h1 className="mt-4 text-2xl font-bold">Rien à réviser ici</h1>
        <p className="mt-2 text-muted">Aucune carte ne correspond à ces filtres pour le moment.</p>
        <Button className="mt-6" onClick={() => nav('/reviser')}>
          Changer les filtres
        </Button>
      </Centered>
    )
  }

  if (done) return <Summary results={results} onAgain={onRestart} />

  return (
    <div className="mx-auto flex h-dvh max-w-xl flex-col px-3 pb-safe pt-safe md:px-4">
      <header className="flex items-center gap-3 py-3">
        <Link to="/" aria-label="Quitter la session" className="rounded-full p-2 text-muted hover:bg-surface-2">
          <Icon name="close" />
        </Link>
        <div className="flex-1">
          <ProgressBar value={Math.min(results.length, initial) / initial} label="Progression de la session" />
        </div>
        <span className="min-w-12 text-right text-sm font-medium tabular-nums text-muted" aria-live="polite">
          {Math.min(index + 1, queue.length)}/{queue.length}
        </span>
      </header>

      <div className="relative flex-1">
        {/* cartes suivantes en pile */}
        {queue.slice(index + 1, index + 3).map((c, i) => (
          <div
            key={`${c.id}-${index + 1 + i}`}
            aria-hidden
            className="absolute inset-0 rounded-[28px] border border-line bg-surface shadow-card"
            style={{ transform: `translateY(${(i + 1) * 10}px) scale(${1 - (i + 1) * 0.05})`, zIndex: -i - 1, opacity: 1 - (i + 1) * 0.3 }}
          />
        ))}
        <AnimatePresence initial={false}>
          {card && (
            <SwipeCard
              key={`${card.id}-${index}`}
              ref={cardRef}
              card={CARD_BY_ID.get(card.id) ?? card}
              flipped={flipped}
              correct={correct}
              response={response}
              onResponse={onResponse}
              onSubmit={() => (settings.confidence ? undefined : submit(null))}
              onSwiped={onSwiped}
              footer={footer}
            />
          )}
        </AnimatePresence>
      </div>
      <p className="hidden py-3 text-center text-xs text-muted md:block">
        {flipped ? (correct ? '← à revoir · → je maîtrise' : '← → ou Entrée : compris, à revoir') : card?.type === 'numeric' ? 'Saisis ta réponse puis valide' : settings.confidence ? 'Touches A-E pour choisir, puis 1-5 pour valider avec ta confiance' : 'Touches 1-5 ou A-E pour choisir'}
      </p>
      <div className="h-3 md:hidden" />
    </div>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center pt-safe pb-safe">{children}</main>
  )
}

function Summary({ results, onAgain }: { results: Result[]; onAgain: () => void }) {
  const firsts = new Map<string, Result>()
  for (const r of results) if (!firsts.has(r.card.id)) firsts.set(r.card.id, r)
  const list = [...firsts.values()]
  const ok = list.filter((r) => r.correct).length
  const mastered = list.filter((r) => r.correct && r.swipe === 'right').length
  const sure = list.filter((r) => !r.correct && (r.confidence ?? 0) >= 4)
  const xp = results.reduce((s, r) => s + (r.correct ? 10 : 2), 0)
  return (
    <Centered>
      <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="w-full">
        <span className="mx-auto grid size-16 place-items-center rounded-3xl bg-accent text-accent-fg shadow-card">
          <Icon name={ok / Math.max(1, list.length) >= 0.75 ? 'trophy' : 'bolt'} size={32} />
        </span>
        <h1 className="mt-3 text-2xl font-bold">Session terminée</h1>
        <p className="mt-1 text-muted">+{xp} XP</p>
        <div className="mt-6 grid grid-cols-3 gap-3">
          <Big label="Justes" value={`${ok}/${list.length}`} />
          <Big label="Maîtrisées" value={String(mastered)} />
          <Big label="À revoir" value={String(list.length - mastered)} />
        </div>
        {sure.length > 0 && (
          <div className="mt-6 rounded-3xl border border-warn/30 bg-warn-soft p-4 text-left">
            <p className="font-semibold text-warn">Erreurs commises avec certitude</p>
            <p className="mb-2 text-sm text-muted">Les plus utiles à revoir : tu pensais savoir.</p>
            <ul className="space-y-1 text-sm">
              {sure.map((r) => (
                <li key={r.card.id}>
                  Ch. {r.card.chapter} · {r.card.topic}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-8 grid gap-3">
          <Button onClick={onAgain}>Nouvelle session</Button>
          <Link to="/" className="min-h-12 rounded-2xl px-5 py-3 font-semibold text-accent hover:bg-surface-2">
            Retour à l'accueil
          </Link>
        </div>
      </motion.div>
    </Centered>
  )
}

function Big({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-3xl border border-line bg-surface p-3 shadow-card">
      <p className="text-2xl font-bold tabular-nums">{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  )
}
