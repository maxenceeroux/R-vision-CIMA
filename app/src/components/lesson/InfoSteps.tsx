import type { QuestionLang } from '../../content/types'
import { Markdown } from '../Markdown'
import { Icon } from '../Icon'
import type { LessonStep } from '../../lib/lessons'
import { ActionBar, BigButton, Kbd, LIcon, pick, useEnter } from './kit'

type Concept = Extract<LessonStep, { type: 'concept' }>
type Recap = Extract<LessonStep, { type: 'recap' }>

export function ConceptStep({ step, lang, onDone }: { step: Concept; lang: QuestionLang; onDone: () => void }) {
  useEnter(onDone)
  const fr = lang === 'fr' && !!step.body_fr_md
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 space-y-4">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">À retenir</p>
        <h2 className="text-2xl font-bold tracking-tight" lang={lang === 'fr' && step.title_fr ? 'fr' : 'en'}>
          {pick(lang, step.title, step.title_fr)}
        </h2>
        <div lang={fr ? 'fr' : 'en'}>
          <Markdown className="text-[17px] leading-relaxed">{fr ? step.body_fr_md! : step.body_md}</Markdown>
        </div>
        {!!step.key_terms?.length && (
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Vocabulaire</p>
            <ul className="flex flex-wrap gap-2">
              {step.key_terms.map((k) => (
                <li key={k.en} className="rounded-full border border-line bg-surface px-3 py-1.5 text-sm">
                  <span className="font-semibold" lang="en">{k.en}</span>
                  <span className="text-muted" lang="fr"> · {k.fr}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {step.analogy_fr && (
          <div className="flex gap-3 rounded-3xl bg-accent-soft p-4" lang="fr">
            <LIcon name="bulb" className="mt-0.5 shrink-0 text-accent" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-accent">Pour visualiser</p>
              <p className="text-[15px]">{step.analogy_fr}</p>
            </div>
          </div>
        )}
      </div>
      <ActionBar>
        <BigButton onClick={onDone}>
          J’ai compris <Kbd>Entrée</Kbd>
        </BigButton>
      </ActionBar>
    </div>
  )
}

export function RecapStep({ step, lang, onDone, cta = 'Continuer' }: { step: Recap; lang: QuestionLang; onDone: () => void; cta?: string }) {
  useEnter(onDone)
  const fr = lang === 'fr' && !!step.bullets_fr
  const bullets = fr ? step.bullets_fr! : step.bullets_en
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 space-y-4">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">Récap</p>
        <h2 className="text-2xl font-bold tracking-tight">L’essentiel en {bullets.length} points</h2>
        <ul className="space-y-2" lang={fr ? 'fr' : 'en'}>
          {bullets.map((b, i) => (
            <li key={i} className="flex gap-3 rounded-2xl border border-line bg-surface p-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ok-soft text-ok">
                <Icon name="check" size={16} />
              </span>
              <Markdown className="text-[15px]">{b}</Markdown>
            </li>
          ))}
        </ul>
        {step.trap_fr && (
          <div className="rounded-2xl border border-warn/30 bg-warn-soft px-4 py-3" lang="fr">
            <p className="mb-0.5 text-xs font-semibold uppercase tracking-wide text-warn">Piège classique</p>
            <Markdown className="text-[15px]">{step.trap_fr}</Markdown>
          </div>
        )}
      </div>
      <ActionBar>
        <BigButton onClick={onDone}>
          {cta} <Kbd>Entrée</Kbd>
        </BigButton>
      </ActionBar>
    </div>
  )
}
