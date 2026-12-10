import { useState, type FormEvent } from 'react'
import { useAuth } from '../state/auth'
import { Button } from '../components/ui'
import { Icon } from '../components/Icon'
import { PasswordField } from '../components/profile/fields'
import { passwordStrength } from '../lib/profile'

/** Vrai si le mot de passe est acceptable et confirmé ; sinon message d'erreur. */
export function checkNewPassword(password: string, confirm: string): string | null {
  if (!passwordStrength(password).ok) return 'Le mot de passe doit contenir au moins 8 caractères.'
  if (password !== confirm) return 'Les deux mots de passe ne correspondent pas.'
  return null
}

/** Formulaire « nouveau mot de passe + confirmation », partagé avec le profil. */
export function NewPasswordForm({ onDone, submitLabel = 'Enregistrer le mot de passe' }: { onDone: () => void; submitLabel?: string }) {
  const { updatePassword } = useAuth()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const invalid = checkNewPassword(password, confirm)
    if (invalid) return setError(invalid)
    setError(null)
    setBusy(true)
    const err = await updatePassword(password)
    setBusy(false)
    if (err) return setError(err)
    setPassword('')
    setConfirm('')
    onDone()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <PasswordField label="Nouveau mot de passe" value={password} onChange={setPassword} autoComplete="new-password" meter />
      <PasswordField label="Confirmer le mot de passe" value={confirm} onChange={setConfirm} autoComplete="new-password" />
      {error && (
        <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2 text-sm text-bad">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={busy || !password || !confirm}>
        {busy ? 'Enregistrement…' : submitLabel}
      </Button>
    </form>
  )
}

/**
 * Écran affiché au retour d'un lien « mot de passe oublié », avant le routage
 * (rendu par AuthProvider à la place de l'app). Ne dépend pas du routeur.
 */
export default function ResetPassword() {
  const { ready, session, recoveryLinkError, finishRecovery, signOut } = useAuth()

  let body
  if (!ready) {
    body = (
      <div className="grid place-items-center py-8" role="status" aria-label="Vérification du lien">
        <div className="size-10 animate-spin rounded-full border-4 border-accent-soft border-t-accent" />
      </div>
    )
  } else if (!session) {
    body = (
      <div className="space-y-4">
        <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2 text-sm text-bad">
          Ce lien n’est plus valide : il a expiré, a déjà servi, ou a été ouvert dans un autre navigateur que celui de la demande.
        </p>
        {recoveryLinkError && <p className="text-xs text-muted">Détail : {recoveryLinkError}</p>}
        <p className="text-sm text-muted">Redemande un lien depuis « Mot de passe oublié ? » et ouvre-le sur le même appareil.</p>
        <Button className="w-full" onClick={finishRecovery}>
          Retour à la connexion
        </Button>
      </div>
    )
  } else {
    body = (
      <div className="space-y-4">
        <p className="text-sm text-muted">
          Choisis un nouveau mot de passe pour <span className="font-medium text-fg">{session.user.email}</span>.
        </p>
        <NewPasswordForm onDone={finishRecovery} submitLabel="Enregistrer et continuer" />
        <button
          type="button"
          className="w-full text-center text-sm text-muted underline-offset-4 hover:underline"
          onClick={() => {
            finishRecovery()
            void signOut()
          }}
        >
          Annuler
        </button>
      </div>
    )
  }

  return (
    <main className="grid min-h-full place-items-center px-4 pb-safe pt-safe">
      <section aria-labelledby="reset-title" className="w-full max-w-md py-8">
        <div className="mb-6 flex items-center gap-2 text-lg font-bold">
          <span className="grid size-10 place-items-center rounded-2xl bg-accent text-accent-fg shadow-card">
            <Icon name="cards" size={22} />
          </span>
          Révision CIMA
        </div>
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6">
          <h1 id="reset-title" className="mb-4 text-xl font-bold">
            Nouveau mot de passe
          </h1>
          {body}
        </div>
      </section>
    </main>
  )
}
