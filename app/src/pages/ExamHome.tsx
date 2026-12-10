import { Link, useNavigate } from 'react-router-dom'
import { CARDS, cardsOf } from '../content/load'
import { allocate, drawSubjectExam, estimateScaled, examDurationMs, examFormat, examWeights, PASS_SCALED } from '../lib/exam'
import { sectionsOf, subjectConfig, useSubject } from '../lib/subjects'
import { SubjectPicker } from '../components/SubjectPicker'
import { useData } from '../state/store'
import { loadRunning, saveRunning, uuid } from '../state/exam'
import { Button, PageHeader, Panel } from '../components/ui'
import { Icon } from '../components/Icon'

export default function ExamHome() {
  const nav = useNavigate()
  const data = useData()
  const running = loadRunning()
  const [subject, setSubject] = useSubject()
  const cfg = subjectConfig(subject)
  const header = <PageHeader title="Examen blanc" subtitle={cfg.exam ? `Simulation de l'Objective Test ${subject}.` : `${subject} : épreuve rédigée, sans Objective Test.`} />
  const picker = <SubjectPicker value={subject} onChange={setSubject} />

  if (!cfg.exam) {
    return (
      <div className="space-y-5">
        {header}
        {picker}
        <Panel>
          <p>
            Le {cfg.name} est un cas rédigé de 3 heures corrigé par un humain : pas de QCM. Entraîne-toi sur des exercices chronométrés avec
            barème et réponse modèle.
          </p>
          <Link to="/mcs" className="mt-4 flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-accent font-semibold text-accent-fg">
            <Icon name="timer" /> Entraînement MCS
          </Link>
        </Panel>
      </div>
    )
  }

  const pool = cardsOf(subject)
  const fmt = examFormat(subject)
  const n = Math.min(fmt.questions, pool.length)
  const quotas = allocate(n, examWeights(subject))
  const tools = cfg.tables.length ? 'calculatrice, tables' : 'calculatrice'

  function start() {
    const cards = drawSubjectExam(CARDS, subject)
    saveRunning({
      id: uuid(),
      subject,
      card_ids: cards.map((c) => c.id),
      responses: cards.map(() => null),
      flags: cards.map(() => false),
      startedAt: Date.now(),
      durationMs: examDurationMs(subject, cards.length),
      current: 0,
    })
    nav('/examen/epreuve')
  }

  const history = [...data.exams].filter((e) => e.subject === subject).reverse()

  return (
    <div className="space-y-5">
      {header}
      {picker}
      <Panel>
        <ul className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
          <Fact icon="timer" label="Durée" value={`${fmt.minutes} min`} />
          <Fact icon="cards" label="Questions" value={String(n)} />
          <Fact icon="flag" label="Navigation" value="libre + drapeaux" />
          <Fact icon="calc" label="Outils" value={tools} />
        </ul>
        <p className="mt-4 text-sm text-muted">
          Tirage par section (blueprint 2026-27) : {sectionsOf(subject).map((s) => `${s} ${quotas[s] ?? 0}`).join(' · ')}. Aucun feedback pendant
          l'épreuve, pas de crédit partiel. Correction détaillée à la fin.
        </p>
        {n < fmt.questions && (
          <p className="mt-2 text-sm text-warn">
            {pool.length === 0
              ? `Aucune carte ${subject} pour l'instant : l'examen sera disponible dès la publication du contenu.`
              : `Seulement ${pool.length} carte(s) ${subject} disponibles : examen raccourci, durée proportionnelle.`}
          </p>
        )}
        {running && running.subject !== subject && (
          <p className="mt-4 text-sm text-muted">Un examen {running.subject} est déjà en cours : le recommencer l'abandonne.</p>
        )}
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {running && (
            <Button onClick={() => nav('/examen/epreuve')}>
              <Icon name="timer" /> Reprendre l'examen {running.subject} en cours
            </Button>
          )}
          <Button variant={running ? 'secondary' : 'primary'} onClick={start} disabled={pool.length === 0}>
            {running ? 'Recommencer un nouvel examen' : "Commencer l'examen"}
          </Button>
        </div>
      </Panel>

      <section aria-labelledby="hist">
        <h2 id="hist" className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
          Historique
        </h2>
        {history.length === 0 ? (
          <p className="text-muted">Aucun examen blanc pour l'instant.</p>
        ) : (
          <ul className="space-y-2">
            {history.map((e) => {
              const pct = e.total ? e.correct / e.total : 0
              const scaled = estimateScaled(e.correct, e.total)
              return (
                <li key={e.id}>
                  <Link to={`/examen/resultat/${e.id}`} className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 hover:border-accent">
                    <span className={`grid size-12 place-items-center rounded-2xl font-bold tabular-nums ${scaled >= PASS_SCALED ? 'bg-ok-soft text-ok' : 'bg-bad-soft text-bad'}`}>
                      {Math.round(pct * 100)}%
                    </span>
                    <div className="flex-1">
                      <p className="font-semibold">
                        {e.correct}/{e.total} · ≈ {scaled}/150
                      </p>
                      <p className="text-sm text-muted">
                        {new Date(e.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} ·{' '}
                        {Math.round(e.duration_s / 60)} min
                      </p>
                    </div>
                    <Icon name="right" className="text-muted" />
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}

function Fact({ icon, label, value }: { icon: 'timer' | 'cards' | 'flag' | 'calc'; label: string; value: string }) {
  return (
    <li className="rounded-2xl bg-surface-2 p-3">
      <Icon name={icon} size={18} className="text-accent" />
      <p className="mt-1 text-xs text-muted">{label}</p>
      <p className="font-semibold">{value}</p>
    </li>
  )
}
