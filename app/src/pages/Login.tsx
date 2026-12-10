import { useState, type FormEvent } from 'react'
import { motion } from 'motion/react'
import { useAuth } from '../state/auth'
import { Button } from '../components/ui'
import { Icon } from '../components/Icon'

export default function Login() {
  const { sendLink, verifyCode, continueAsGuest, enabled } = useAuth()
  const [email, setEmail] = useState('')
  const [classCode, setClassCode] = useState('')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'form' | 'sent'>('form')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const err = await sendLink(email.trim(), classCode, name)
    setBusy(false)
    if (err) setError(err)
    else setStep('sent')
  }

  async function submitCode(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const err = await verifyCode(email.trim(), code)
    setBusy(false)
    if (err) setError(err)
  }

  const input =
    'mt-1.5 block min-h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base text-fg placeholder:text-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30'

  return (
    <main className="flex min-h-full items-center justify-center px-4 pb-safe pt-safe">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm py-10">
        <div className="mb-8 text-center">
          <span className="mx-auto mb-4 grid size-16 place-items-center rounded-3xl bg-accent text-accent-fg shadow-card">
            <Icon name="cards" size={32} />
          </span>
          <h1 className="text-3xl font-bold tracking-tight">Révision CIMA</h1>
          <p className="mt-2 text-muted">Cartes, fiches et examens blancs pour la classe.</p>
        </div>

        {enabled && step === 'form' && (
          <form onSubmit={submit} className="space-y-4">
            <label className="block text-sm font-medium">
              Email
              <input className={input} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="prenom.nom@ecole.fr" />
            </label>
            <label className="block text-sm font-medium">
              Prénom ou pseudo <span className="font-normal text-muted">(affiché au classement)</span>
              <input className={input} autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} maxLength={32} />
            </label>
            <label className="block text-sm font-medium">
              Code de classe <span className="font-normal text-muted">(première connexion)</span>
              <input className={`${input} uppercase tracking-widest`} value={classCode} onChange={(e) => setClassCode(e.target.value)} autoCapitalize="characters" maxLength={16} />
            </label>
            {error && (
              <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2 text-sm text-bad">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? 'Envoi…' : 'Recevoir le lien de connexion'}
            </Button>
          </form>
        )}

        {enabled && step === 'sent' && (
          <form onSubmit={submitCode} className="space-y-4">
            <div className="rounded-2xl bg-accent-soft p-4 text-sm" role="status">
              Lien envoyé à <strong>{email}</strong>. Ouvre-le sur cet appareil, ou saisis le code reçu dans l'email.
            </div>
            <label className="block text-sm font-medium">
              Code à 6 chiffres
              <input className={`${input} text-center text-xl tracking-[0.4em]`} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} maxLength={8} />
            </label>
            {error && (
              <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2 text-sm text-bad">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={busy || code.length < 6}>
              Valider le code
            </Button>
            <Button type="button" variant="ghost" className="w-full" onClick={() => setStep('form')}>
              Changer d'email
            </Button>
          </form>
        )}

        <div className="mt-6 border-t border-line pt-6 text-center">
          <Button variant="secondary" className="w-full" onClick={continueAsGuest}>
            Continuer sans compte
          </Button>
          <p className="mt-3 text-xs text-muted">Progression gardée sur cet appareil uniquement, sans classement.</p>
        </div>
      </motion.div>
    </main>
  )
}
