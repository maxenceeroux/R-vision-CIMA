import { useId } from 'react'
import { Link } from 'react-router-dom'
import { setExamDate, updateSettings, useSettings } from '../state/store'
import { useAuth } from '../state/auth'
import { Button, Chip, PageHeader, Panel } from '../components/ui'
import { Icon } from '../components/Icon'
import { DEFAULT_EXAM_DATE } from '../config'

export default function Settings() {
  const settings = useSettings()
  const { session, guest, enabled, displayName, classCode, signOut } = useAuth()
  const dateId = useId()
  const examDate = settings.examDate ?? DEFAULT_EXAM_DATE
  const fmtDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <div className="space-y-5">
      <PageHeader title="Réglages" subtitle="Examen, révision et compte." back="/" />

      <Panel>
        <h2 className="font-semibold">Date d’examen P2</h2>
        <p className="mt-1 text-sm text-muted">
          Sert au compte à rebours et à l’objectif quotidien de l’accueil.
          {session ? ' Enregistrée aussi dans ton profil.' : ' Enregistrée sur cet appareil.'}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label htmlFor={dateId} className="sr-only">
            Date d’examen
          </label>
          <input
            id={dateId}
            type="date"
            value={examDate}
            onChange={(e) => setExamDate(e.target.value || null)}
            className="min-h-12 rounded-2xl border border-line bg-surface px-4 text-fg"
          />
          {settings.examDate && settings.examDate !== DEFAULT_EXAM_DATE && (
            <Button variant="ghost" onClick={() => setExamDate(null)}>
              Date par défaut
            </Button>
          )}
        </div>
        {!settings.examDate && (
          <p className="mt-2 text-xs text-muted">Date par défaut : {fmtDate(DEFAULT_EXAM_DATE)}. Modifie-la si ta session est différente.</p>
        )}
      </Panel>

      <Panel>
        <h2 className="font-semibold">Révision</h2>
        <p className="mt-1 text-sm text-muted">
          Indiquer ta confiance (1 à 5) avant de valider repère les erreurs commises avec certitude.
        </p>
        <div className="mt-3">
          <Chip active={settings.confidence} onClick={() => updateSettings({ confidence: !settings.confidence })}>
            Confiance 1-5 {settings.confidence ? 'activée' : 'désactivée'}
          </Chip>
        </div>
      </Panel>

      <Panel>
        <h2 className="font-semibold">Langue des questions</h2>
        <p className="mt-1 text-sm text-muted">
          Langue affichée par défaut quand une carte est traduite. Le bouton 🇬🇧 EN / 🇫🇷 FR de chaque question permet de basculer.
        </p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Langue des questions">
          <Chip active={settings.questionLang === 'en'} onClick={() => updateSettings({ questionLang: 'en' })}>
            🇬🇧 Anglais
          </Chip>
          <Chip active={settings.questionLang === 'fr'} onClick={() => updateSettings({ questionLang: 'fr' })}>
            🇫🇷 Français
          </Chip>
        </div>
        <p className="mt-3 rounded-2xl bg-warn-soft px-4 py-3 text-sm text-warn" role="note">
          À l’examen tout est en anglais : entraîne-toi surtout en anglais.
        </p>
      </Panel>

      <Panel>
        <h2 className="font-semibold">Compte</h2>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted">Pseudo</dt>
          <dd className="font-medium">{displayName}</dd>
          <dt className="text-muted">Code de classe</dt>
          <dd className="font-medium">{session ? classCode || 'Aucun' : 'Mode invité'}</dd>
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            to="/bienvenue"
            className="inline-flex min-h-12 items-center gap-2 rounded-2xl border border-line bg-surface px-5 font-semibold hover:bg-surface-2"
          >
            <Icon name="book" size={18} />
            Revoir la présentation
          </Link>
          {(session || (guest && enabled)) && (
            <Button variant="secondary" onClick={() => void signOut()}>
              <Icon name="user" size={18} />
              {session ? 'Déconnexion' : 'Se connecter'}
            </Button>
          )}
        </div>
      </Panel>
    </div>
  )
}
