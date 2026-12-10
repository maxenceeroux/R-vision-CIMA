import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CARDS, chapterTopic, chaptersOf } from '../content/load'
import { P2_SECTION_LABELS, SECTIONS, type Section } from '../content/types'
import { updateSettings, useData, useSettings } from '../state/store'
import { isDue } from '../lib/srs'
import { Button, Chip, PageHeader, Panel, ProgressBar, toneFor } from '../components/ui'
import { Icon } from '../components/Icon'

export default function DeckSetup() {
  const nav = useNavigate()
  const data = useData()
  const settings = useSettings()
  const chapters = chaptersOf('P2')
  const [ch, setCh] = useState<number | null>(null)
  const [sec, setSec] = useState<Section | null>(null)
  const [review, setReview] = useState(false)
  const [mix, setMix] = useState(true)

  const pool = CARDS.filter(
    (c) =>
      c.subject === 'P2' &&
      (ch === null || c.chapter === ch) &&
      (sec === null || c.section === sec) &&
      (!review || data.states[c.id]?.flagged || isDue(data.states[c.id])),
  )

  function start() {
    const q = new URLSearchParams()
    if (ch !== null) q.set('ch', String(ch))
    if (sec) q.set('sec', sec)
    if (review) q.set('review', '1')
    if (mix) q.set('mix', '1')
    nav(`/deck?${q.toString()}`)
  }

  return (
    <div>
      <PageHeader title="Réviser" subtitle="Compose ta session de cartes P2." />

      <div className="space-y-5">
        <Panel>
          <h2 className="mb-3 font-semibold">Section</h2>
          <div className="flex flex-wrap gap-2">
            <Chip active={sec === null} onClick={() => setSec(null)}>
              Toutes
            </Chip>
            {SECTIONS.map((s) => (
              <Chip key={s} active={sec === s} onClick={() => setSec(sec === s ? null : s)} label={`Section ${s} : ${P2_SECTION_LABELS[s]}`}>
                {s}
              </Chip>
            ))}
          </div>
          {sec && <p className="mt-2 text-sm text-muted">{P2_SECTION_LABELS[sec]}</p>}

          <h2 className="mb-3 mt-5 font-semibold">Options</h2>
          <div className="flex flex-wrap gap-2">
            <Chip active={review} onClick={() => setReview(!review)}>
              À revoir seulement
            </Chip>
            <Chip active={mix} onClick={() => setMix(!mix)}>
              Mélangé (interleaving)
            </Chip>
            <Chip active={settings.confidence} onClick={() => updateSettings({ confidence: !settings.confidence })}>
              Confiance 1-5
            </Chip>
          </div>
        </Panel>

        <section aria-labelledby="chap">
          <h2 id="chap" className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
            Chapitre
          </h2>
          <ul className="grid gap-2 md:grid-cols-2">
            <li>
              <ChapterRow active={ch === null} onClick={() => setCh(null)} title="Tous les chapitres" ratio={null} count={CARDS.filter((c) => c.subject === 'P2').length} />
            </li>
            {chapters.map((n) => {
              const cs = CARDS.filter((c) => c.subject === 'P2' && c.chapter === n)
              const m = cs.filter((c) => data.states[c.id]?.mastered).length
              return (
                <li key={n}>
                  <ChapterRow
                    active={ch === n}
                    onClick={() => setCh(ch === n ? null : n)}
                    title={`${n}. ${chapterTopic(n)}`}
                    ratio={cs.length ? m / cs.length : 0}
                    count={cs.length}
                  />
                </li>
              )
            })}
          </ul>
        </section>
      </div>

      <div className="sticky bottom-20 z-10 mt-6 md:bottom-6">
        <Button className="w-full shadow-card" onClick={start} disabled={pool.length === 0}>
          <Icon name="cards" />
          {pool.length === 0 ? 'Aucune carte pour ces filtres' : `Lancer (${Math.min(pool.length, settings.sessionSize)} carte${Math.min(pool.length, settings.sessionSize) > 1 ? 's' : ''})`}
        </Button>
      </div>
    </div>
  )
}

function ChapterRow({ active, onClick, title, ratio, count }: { active: boolean; onClick: () => void; title: string; ratio: number | null; count: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`w-full rounded-2xl border p-4 text-left transition ${active ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:bg-surface-2'}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium">{title}</span>
        <span className="shrink-0 text-sm text-muted tabular-nums">{count} carte{count > 1 ? 's' : ''}</span>
      </div>
      {ratio !== null && (
        <div className="mt-2">
          <ProgressBar value={ratio} label={`Maîtrise ${title}`} tone={toneFor(ratio)} />
        </div>
      )}
    </button>
  )
}
