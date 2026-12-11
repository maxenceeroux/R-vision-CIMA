import { forwardRef, useImperativeHandle, useState } from 'react'
import { animate, motion, useMotionValue, useTransform, type PanInfo } from 'motion/react'
import type { Card, QuestionLang } from '../content/types'
import type { Response } from '../lib/scoring'
import { AnswerInput, Explanation, LangToggle, QuestionText } from './Answer'
import { useSettings } from '../state/store'
import { Icon } from './Icon'
import type { Swipe } from '../lib/srs'

export interface SwipeCardHandle {
  fling: (dir: Swipe) => void
}

const THRESHOLD = 110
const VELOCITY = 500

/**
 * Carte du dessus : recto = question + saisie, verso = correction.
 * Le swipe n'est actif qu'une fois la carte retournée (rappel actif obligatoire).
 */
export const SwipeCard = forwardRef<
  SwipeCardHandle,
  {
    card: Card
    flipped: boolean
    correct: boolean
    response: Response | null
    onResponse: (r: Response) => void
    onSubmit: () => void
    onSwiped: (dir: Swipe) => void
    footer: React.ReactNode
  }
>(function SwipeCard({ card, flipped, correct, response, onResponse, onSubmit, onSwiped, footer }, ref) {
  const x = useMotionValue(0)
  const rotate = useTransform(x, [-240, 240], [-14, 14])
  const rightOpacity = useTransform(x, [20, THRESHOLD], [0, 1])
  const leftOpacity = useTransform(x, [-THRESHOLD, -20], [1, 0])
  const [leaving, setLeaving] = useState(false)
  const { questionLang } = useSettings()
  const [lang, setLang] = useState<QuestionLang>(questionLang)

  function fling(dir: Swipe) {
    if (leaving) return
    setLeaving(true)
    const w = typeof window !== 'undefined' ? window.innerWidth : 800
    void animate(x, dir === 'right' ? w + 200 : -w - 200, { type: 'tween', duration: 0.28, ease: 'easeIn' }).then(() =>
      onSwiped(dir),
    )
  }
  useImperativeHandle(ref, () => ({ fling }))

  function onDragEnd(_: unknown, info: PanInfo) {
    if (info.offset.x > THRESHOLD || info.velocity.x > VELOCITY) fling('right')
    else if (info.offset.x < -THRESHOLD || info.velocity.x < -VELOCITY) fling('left')
    else void animate(x, 0, { type: 'spring', stiffness: 400, damping: 30 })
  }

  return (
    <motion.div
      className="absolute inset-0"
      style={{ x, rotate, touchAction: flipped ? 'pan-y' : 'auto' }}
      drag={flipped && !leaving ? 'x' : false}
      dragDirectionLock
      dragElastic={0.7}
      dragConstraints={{ left: 0, right: 0 }}
      onDragEnd={onDragEnd}
      initial={{ scale: 0.95, opacity: 0, y: 12 }}
      animate={{ scale: 1, opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 30 }}
    >
      <div className="relative h-full w-full" style={{ perspective: 1400 }}>
        <motion.div
          className="relative h-full w-full"
          style={{ transformStyle: 'preserve-3d' }}
          animate={{ rotateY: flipped ? 180 : 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        >
          {/* Recto */}
          <section
            aria-hidden={flipped}
            inert={flipped}
            className="backface-hidden absolute inset-0 flex flex-col overflow-hidden rounded-[28px] border border-line bg-surface shadow-card"
          >
            <CardMeta card={card} lang={lang} onLang={setLang} />
            <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 pb-5">
              <QuestionText card={card} lang={lang} />
              <AnswerInput card={card} response={response} onChange={onResponse} onSubmit={onSubmit} idPrefix={card.id} lang={lang} />
            </div>
            <div className="border-t border-line bg-surface px-4 py-3">{!flipped && footer}</div>
          </section>

          {/* Verso */}
          <section
            aria-hidden={!flipped}
            inert={!flipped}
            className="backface-hidden absolute inset-0 flex flex-col overflow-hidden rounded-[28px] border border-line bg-surface shadow-card"
            style={{ transform: 'rotateY(180deg)' }}
          >
            <div className={`flex items-center gap-2 px-5 py-3 font-bold ${correct ? 'bg-ok-soft text-ok' : 'bg-bad-soft text-bad'}`} role="status">
              <Icon name={correct ? 'check' : 'close'} />
              {correct ? 'Bonne réponse' : 'Pas tout à fait'}
              <span className="ml-auto text-xs font-medium text-muted">{card.topic}</span>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
              <details className="rounded-2xl bg-surface-2 px-4 py-2">
                <summary className="min-h-9 cursor-pointer py-1.5 text-sm font-semibold text-muted">Revoir l'énoncé</summary>
                <QuestionText card={card} small lang={lang} />
              </details>
              <AnswerInput card={card} response={response} reveal idPrefix={`${card.id}-r`} lang={lang} />
              <Explanation card={card} />
            </div>
            <div className="border-t border-line bg-surface px-4 py-3">{flipped && footer}</div>
          </section>
        </motion.div>
      </div>

      {/* Tampons de swipe */}
      <motion.div
        aria-hidden
        style={{ opacity: rightOpacity }}
        className={`pointer-events-none absolute left-5 top-14 -rotate-12 rounded-xl border-4 px-3 py-1 text-xl font-black uppercase ${correct ? 'border-ok text-ok' : 'border-bad text-bad'}`}
      >
        {correct ? 'Maîtrisé' : 'À revoir'}
      </motion.div>
      <motion.div
        aria-hidden
        style={{ opacity: leftOpacity }}
        className="pointer-events-none absolute right-5 top-14 rotate-12 rounded-xl border-4 border-bad px-3 py-1 text-xl font-black uppercase text-bad"
      >
        À revoir
      </motion.div>
    </motion.div>
  )
})

function CardMeta({ card, lang, onLang }: { card: Card; lang: QuestionLang; onLang: (l: QuestionLang) => void }) {
  return (
    <div className="flex items-center gap-2 px-5 pb-3 pt-4 text-xs font-medium text-muted">
      <span className="shrink-0 whitespace-nowrap rounded-full bg-accent-soft px-2.5 py-1 font-semibold text-accent">
        {card.subject} · Ch. {card.chapter} · {card.section}
      </span>
      <span className="min-w-0 truncate">{card.topic}</span>
      <span className="ml-auto flex shrink-0 items-center gap-2">
        <LangToggle card={card} lang={lang} onChange={onLang} />
      </span>
      <span className="shrink-0" aria-label={`Difficulté ${card.difficulty} sur 3`}>
        {'●'.repeat(card.difficulty)}
        <span className="opacity-30">{'●'.repeat(3 - card.difficulty)}</span>
      </span>
    </div>
  )
}
