import { useRef, useState, type TouchEvent } from 'react'
import { motion } from 'motion/react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../state/auth'
import { Icon } from '../components/Icon'
import { Button, PageHeader, Panel } from '../components/ui'
import { Podium } from '../components/leaderboard/Podium'
import { RankList, RankRow } from '../components/leaderboard/RankList'
import { useLeaderboard } from '../components/leaderboard/useLeaderboard'

const PULL_TRIGGER = 70

export default function Leaderboard() {
  const { session, enabled, classCode, signOut } = useAuth()
  const me = session?.user.id
  const { entries, state, refreshing, updatedAt, refresh } = useLeaderboard(supabase, !!session)

  // Tirer pour rafraîchir (mobile) : actif seulement en haut de page.
  const [pull, setPull] = useState(0)
  const startY = useRef<number | null>(null)
  const onTouchStart = (e: TouchEvent) => {
    startY.current = window.scrollY <= 0 ? e.touches[0].clientY : null
  }
  const onTouchMove = (e: TouchEvent) => {
    if (startY.current === null) return
    const dy = e.touches[0].clientY - startY.current
    setPull(dy > 0 ? Math.min(110, dy * 0.5) : 0)
  }
  const onTouchEnd = () => {
    if (pull >= PULL_TRIGGER && !refreshing) void refresh()
    startY.current = null
    setPull(0)
  }

  if (!session) {
    return (
      <div>
        <PageHeader title="Classement" subtitle="La classe, semaine après semaine" />
        <Panel className="text-center">
          <div className="mx-auto mb-3 grid size-14 place-items-center rounded-full bg-accent-soft text-accent">
            <Icon name="trophy" size={26} />
          </div>
          <h2 className="text-lg font-semibold">Connecte-toi pour voir le classement</h2>
          <p className="mt-1 text-sm text-muted">
            En mode invité, ta progression reste sur cet appareil et n'apparaît pas au classement de la classe.
          </p>
          {enabled && (
            <Button className="mt-5 w-full sm:w-auto" onClick={() => void signOut()}>
              Se connecter
            </Button>
          )}
        </Panel>
      </div>
    )
  }

  const top = entries.slice(0, 3)
  const rest = entries.slice(3)
  const mine = entries.find((e) => e.user_id === me)
  const alone = entries.length <= 1
  const allZero = entries.every((e) => e.xp === 0)

  return (
    <div onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
      <motion.div
        aria-hidden
        animate={{ height: refreshing && pull === 0 ? 0 : pull, opacity: pull > 10 ? 1 : 0 }}
        transition={{ duration: pull ? 0 : 0.2 }}
        className="flex items-end justify-center overflow-hidden text-muted"
      >
        <motion.span animate={{ rotate: pull * 3 }} className={pull >= PULL_TRIGGER ? 'text-accent' : ''}>
          <Icon name="repeat" size={20} />
        </motion.span>
      </motion.div>

      <PageHeader
        title="Classement"
        subtitle={`Cette semaine${classCode ? ` · classe ${classCode}` : ''}`}
        right={
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={refreshing}
            aria-label="Rafraîchir le classement"
            className="grid size-11 place-items-center rounded-full border border-line text-muted hover:bg-surface-2 disabled:opacity-60"
          >
            <Icon name="repeat" size={20} className={refreshing ? 'animate-spin' : ''} />
          </button>
        }
      />

      {state === 'loading' && <Skeleton />}

      {state === 'error' && (
        <Panel className="text-center">
          <p className="font-semibold">Classement indisponible</p>
          <p className="mt-1 text-sm text-muted">Vérifie ta connexion puis réessaie.</p>
          <Button variant="secondary" className="mt-4" onClick={() => void refresh()}>
            Réessayer
          </Button>
        </Panel>
      )}

      {state === 'ready' && (alone || allZero) && (
        <Panel className="mb-5 text-center">
          <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-surface-2 text-muted">
            <Icon name="user" />
          </div>
          <p className="font-semibold">{alone ? 'Personne d’autre pour l’instant' : 'Aucun point cette semaine'}</p>
          <p className="mt-1 text-sm text-muted">
            {alone
              ? classCode
                ? `Partage le code de classe ${classCode} pour lancer la compétition.`
                : 'Ajoute un code de classe à ton profil pour te mesurer aux autres.'
              : 'Révise quelques cartes : 10 XP par bonne réponse, 2 XP par erreur.'}
          </p>
        </Panel>
      )}

      {state === 'ready' && entries.length > 0 && !allZero && (
        <div className="space-y-5">
          <Panel>
            <Podium top={top} me={me} />
          </Panel>

          {mine && mine.rank > 3 && (
            <section aria-label="Ta position">
              <ol>
                <RankRow e={mine} isMe />
              </ol>
            </section>
          )}

          {rest.length > 0 && (
            <Panel className="p-2 sm:p-3">
              <RankList entries={rest} me={me} />
            </Panel>
          )}
        </div>
      )}

      {state === 'ready' && entries.length > 0 && allZero && !alone && (
        <Panel className="p-2 sm:p-3">
          <RankList entries={entries} me={me} />
        </Panel>
      )}

      {updatedAt && (
        <p className="mt-4 text-center text-xs text-muted">
          XP des 7 derniers jours · mis à jour à {updatedAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
        </p>
      )}
    </div>
  )
}

function Skeleton() {
  return (
    <div className="space-y-3" role="status" aria-label="Chargement du classement">
      <div className="h-48 animate-pulse rounded-3xl bg-surface-2" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-12 animate-pulse rounded-2xl bg-surface-2" />
      ))}
    </div>
  )
}
