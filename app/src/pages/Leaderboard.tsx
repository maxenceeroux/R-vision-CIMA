import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, type PanInfo } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../state/auth'
import { useData } from '../state/store'
import { Icon } from '../components/Icon'
import { Button, PageHeader, Panel } from '../components/ui'
import { BadgeGrid } from '../components/leaderboard/BadgeGrid'
import { ChallengeCard } from '../components/leaderboard/ChallengeCard'
import { Podium } from '../components/leaderboard/Podium'
import { RankList, RankRow, UnrankedList } from '../components/leaderboard/RankList'
import { useLeaderboard } from '../components/leaderboard/useLeaderboard'
import {
  BRAIN_MIN_ANSWERS,
  CATEGORIES,
  formatCountdown,
  isEmptyRanking,
  lastWeekWinners,
  missingLabel,
  nextReset,
  rankCategory,
  ROCKET_MIN_ANSWERS,
  type CategoryId,
} from '../lib/leaderboard'

const TAB_KEY = 'cima:v1:lb-tab'
const SWIPE_PX = 60

function readTab(): number {
  try {
    const i = CATEGORIES.findIndex((c) => c.id === localStorage.getItem(TAB_KEY))
    return i >= 0 ? i : 2
  } catch {
    return 2
  }
}

/** Compte à rebours jusqu'au lundi 00:00 Paris, rafraîchi chaque minute. */
function useCountdown(): string {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(t)
  }, [])
  return formatCountdown(nextReset(now).getTime() - now.getTime())
}

const EMPTY: Record<CategoryId, string> = {
  brain: `Personne n’a encore ${BRAIN_MIN_ANSWERS} réponses cette semaine. Le premier à les atteindre prend la tête !`,
  marathon: 'Aucune série en cours. Révise aujourd’hui pour lancer la tienne 🔥',
  machine: 'Aucun XP cette semaine : 10 XP par bonne réponse, 2 XP par erreur.',
  sniper: 'Aucun examen blanc cette semaine. Tente-en un pour viser le podium 🎯',
  rocket: `Il faut ${ROCKET_MIN_ANSWERS} réponses cette semaine et la précédente pour mesurer ta progression.`,
}

const UNRANKED_REASON: Record<CategoryId, string> = {
  brain: '',
  marathon: '',
  machine: '',
  sniper: 'pas d’examen blanc cette semaine',
  rocket: `${ROCKET_MIN_ANSWERS} réponses / semaine requises`,
}

export default function Leaderboard() {
  const { session, enabled, classCode, signOut } = useAuth()
  const me = session?.user.id
  const { rows, challenge, state, offline, refreshing, updatedAt, refresh } = useLeaderboard(supabase, !!session, classCode)
  const countdown = useCountdown()
  const [[tab, dir], setTab] = useState<[number, number]>(() => [readTab(), 0])

  const go = useCallback((i: number) => {
    const next = (i + CATEGORIES.length) % CATEGORIES.length
    setTab(([cur]) => [next, next > cur ? 1 : -1])
    try {
      localStorage.setItem(TAB_KEY, CATEGORIES[next].id)
    } catch {
      /* stockage indisponible */
    }
  }, [])

  // Onglet actif toujours visible dans la barre défilante (swipe ou onglet mémorisé hors écran sur mobile).
  useEffect(() => {
    if (state !== 'ready') return
    document.getElementById(`tab-${CATEGORIES[tab].id}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [tab, state])

  if (!session) return <GuestView canSignUp={enabled} onSignUp={() => void signOut()} />

  const cat = CATEGORIES[tab]
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x < -SWIPE_PX) go(tab + 1)
    else if (info.offset.x > SWIPE_PX) go(tab - 1)
  }

  return (
    <div>
      <PageHeader
        title="Classement"
        subtitle={`${classCode ? `Classe ${classCode} · ` : ''}remise à zéro lundi dans ${countdown}`}
        right={
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={refreshing || offline}
            aria-label="Rafraîchir le classement"
            className="grid size-11 place-items-center rounded-full border border-line text-muted hover:bg-surface-2 disabled:opacity-60"
          >
            <Icon name="repeat" size={20} className={refreshing ? 'animate-spin' : ''} />
          </button>
        }
      />

      {offline && state === 'ready' && (
        <p className="mb-4 flex items-center gap-2 rounded-2xl bg-warn-soft px-4 py-2.5 text-sm text-warn" role="status">
          <Icon name="cloud" size={18} />
          Hors ligne · classement de {updatedAt ? updatedAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : 'la dernière visite'}
        </p>
      )}

      {state === 'loading' && <Skeleton />}

      {state === 'offline' && (
        <StatePanel emoji="📡" title="Tu es hors ligne" text="Le classement s’affichera dès le retour du réseau. Tes révisions, elles, sont bien enregistrées." />
      )}

      {state === 'error' && (
        <StatePanel emoji="😵" title="Classement indisponible" text="Petit souci côté serveur. Réessaie dans un instant.">
          <Button variant="secondary" className="mt-4" onClick={() => void refresh()}>
            Réessayer
          </Button>
        </StatePanel>
      )}

      {state === 'ready' && (
        <div className="space-y-5">
          <ChallengeCard challenge={challenge} />

          <div role="tablist" aria-label="Catégories" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {CATEGORIES.map((c, i) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                id={`tab-${c.id}`}
                aria-selected={i === tab}
                aria-controls="lb-panel"
                onClick={() => go(i)}
                className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition ${
                  i === tab ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface text-muted hover:bg-surface-2'
                }`}
              >
                <span aria-hidden>{c.emoji}</span>
                {c.title}
              </button>
            ))}
          </div>

          <AnimatePresence mode="wait" initial={false} custom={dir}>
            <motion.div
              key={cat.id}
              id="lb-panel"
              role="tabpanel"
              aria-labelledby={`tab-${cat.id}`}
              custom={dir}
              initial={{ opacity: 0, x: dir * 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: dir * -40 }}
              transition={{ duration: 0.2 }}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.25}
              dragDirectionLock
              onDragEnd={onDragEnd}
              className="touch-pan-y"
            >
              <CategoryPanel cat={cat.id} rows={rows} me={me} />
            </motion.div>
          </AnimatePresence>

          <p className="text-center text-xs text-muted">
            Glisse pour changer de catégorie
            {updatedAt && ` · mis à jour à ${updatedAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`}
          </p>
        </div>
      )}

      <div className="mt-6">
        <BadgeGrid userId={me} />
      </div>
    </div>
  )
}

function CategoryPanel({ cat, rows, me }: { cat: CategoryId; rows: Parameters<typeof rankCategory>[0]; me: string | undefined }) {
  const info = CATEGORIES.find((c) => c.id === cat)!
  const ranking = useMemo(() => rankCategory(rows, cat), [rows, cat])
  const winner = useMemo(() => lastWeekWinners()[cat], [cat])
  const data = useData()
  const empty = isEmptyRanking(ranking, cat)
  const mine = ranking.ranked.find((e) => e.user_id === me)
  const myUnranked = ranking.unranked.find((u) => u.user_id === me)
  const top = ranking.ranked.slice(0, 3)
  const rest = ranking.ranked.slice(3)

  // Ta ligne : collée en bas de l'écran quand elle est hors champ.
  const [myEl, setMyEl] = useState<HTMLLIElement | null>(null)
  const [myVisible, setMyVisible] = useState(true)
  useEffect(() => {
    if (!myEl || typeof IntersectionObserver === 'undefined') return setMyVisible(true)
    const io = new IntersectionObserver(([e]) => setMyVisible(e.isIntersecting), { rootMargin: '0px 0px -80px 0px' })
    io.observe(myEl)
    return () => io.disconnect()
  }, [myEl])

  const localBest = cat === 'sniper' && !mine && data.exams.length ? Math.max(...data.exams.map((e) => Math.round((100 * e.correct) / Math.max(1, e.total)))) : null

  return (
    <Panel>
      <div className="mb-1 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">
            {info.emoji} {info.title}
          </h2>
          <p className="text-sm text-muted">{info.blurb}</p>
        </div>
      </div>
      {winner && (
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-warn-soft px-3 py-1 text-xs font-semibold text-warn">
          👑 {info.winnerTitle} de la semaine dernière : {winner}
        </p>
      )}

      {empty ? (
        <div className="py-8 text-center">
          <p className="text-4xl" aria-hidden>
            {info.emoji}
          </p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted">{EMPTY[cat]}</p>
        </div>
      ) : (
        <>
          <Podium top={top} me={me} cat={cat} />
          <div className="-mx-2 mt-1 border-t border-line pt-2">
            <RankList entries={rest} cat={cat} me={me} myRef={setMyEl} />
          </div>
        </>
      )}

      <UnrankedList list={ranking.unranked} me={me} reason={UNRANKED_REASON[cat]} />

      {localBest !== null && (
        <p className="mt-2 text-xs text-muted">Ton record perso (tous temps) : {localBest} %. Refais un examen blanc cette semaine pour entrer au classement.</p>
      )}

      <AnimatePresence>
        {mine && mine.rank > 3 && !myVisible && (
          <PinnedBar key="me">
            <ol>
              <RankRow e={mine} cat={cat} isMe pinned />
            </ol>
          </PinnedBar>
        )}
        {!mine && myUnranked && myUnranked.missing > 0 && (
          <PinnedBar key="missing">
            <p className="rounded-2xl border border-accent/40 bg-accent-soft px-4 py-3 text-sm font-semibold text-accent shadow-card">
              🧠 Toi : {missingLabel(myUnranked.missing)}
            </p>
          </PinnedBar>
        )}
      </AnimatePresence>
    </Panel>
  )
}

function PinnedBar({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 20 }}
      className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] z-20 px-4 md:bottom-4 md:left-64 md:px-8"
      aria-label="Ta position"
    >
      <div className="pointer-events-auto mx-auto max-w-3xl rounded-2xl bg-surface/90 backdrop-blur-xl">{children}</div>
    </motion.div>
  )
}

function GuestView({ canSignUp, onSignUp }: { canSignUp: boolean; onSignUp: () => void }) {
  const navigate = useNavigate()
  return (
    <div>
      <PageHeader title="Classement" subtitle="La classe, semaine après semaine" />
      <Panel className="text-center">
        <p className="text-5xl" aria-hidden>
          🏆
        </p>
        <h2 className="mt-3 text-lg font-semibold">Crée un compte pour entrer dans la compétition</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">
          Cerveau, Marathonien, Machine, Sniper, Fusée : mesure-toi à ta classe chaque semaine. En mode invité, ta progression reste sur cet appareil.
        </p>
        {canSignUp ? (
          <Button className="mt-5 w-full sm:w-auto" onClick={onSignUp}>
            Créer mon compte
          </Button>
        ) : (
          <Button variant="secondary" className="mt-5 w-full sm:w-auto" onClick={() => navigate('/')}>
            Retour à l’accueil
          </Button>
        )}
      </Panel>
      <div className="mt-6">
        <BadgeGrid />
      </div>
    </div>
  )
}

function StatePanel({ emoji, title, text, children }: { emoji: string; title: string; text: string; children?: ReactNode }) {
  return (
    <Panel className="text-center">
      <p className="text-4xl" aria-hidden>
        {emoji}
      </p>
      <p className="mt-2 font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted">{text}</p>
      {children}
    </Panel>
  )
}

function Skeleton() {
  return (
    <div className="space-y-3" role="status" aria-label="Chargement du classement">
      <div className="h-24 animate-pulse rounded-3xl bg-surface-2" />
      <div className="flex gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-11 w-32 animate-pulse rounded-full bg-surface-2" />
        ))}
      </div>
      <div className="h-56 animate-pulse rounded-3xl bg-surface-2" />
    </div>
  )
}
