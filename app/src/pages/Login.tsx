import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { motion } from 'motion/react'
import { useAuth } from '../state/auth'
import { Button } from '../components/ui'
import { Icon, type IconName } from '../components/Icon'
import { Field, GoalPicker, PasswordField, UsernameField, useUsernameCheck } from '../components/profile/fields'
import { DEFAULT_DAILY_GOAL, normalizeClassCode, passwordStrength, type DailyGoal } from '../lib/profile'

type Tab = 'signin' | 'signup'

const PERKS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'cards', title: 'Cartes intelligentes', text: 'La répétition espacée te remontre au bon moment ce que tu allais oublier.' },
  { icon: 'timer', title: 'Examens blancs', text: '60 questions en 90 min, au format P2, corrigées par section.' },
  { icon: 'trophy', title: 'Motivation de classe', text: 'Séries, XP et classement hebdo avec ta promo.' },
]

/** Carte de démo qui se retourne en boucle (statique si « réduire les animations »). */
function FlipPreview() {
  return (
    <div className="mx-auto w-full max-w-[18rem] [perspective:1200px]" aria-hidden="true">
      <motion.div
        className="relative h-44 [transform-style:preserve-3d]"
        initial={{ rotateY: 0 }}
        animate={{ rotateY: [0, 0, 180, 180, 360] }}
        transition={{ duration: 7, times: [0, 0.35, 0.5, 0.85, 1], ease: 'easeInOut', repeat: Infinity }}
      >
        <div className="backface-hidden absolute inset-0 flex flex-col rounded-3xl border border-line bg-surface p-5 shadow-card">
          <span className="w-fit rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-accent">P2 · Section A</span>
          <p className="mt-3 text-[15px] font-semibold leading-snug">Target cost = target selling price − … ?</p>
          <div className="mt-auto flex gap-2 text-xs text-muted">
            <span className="rounded-lg border border-line px-2 py-1">Toucher pour répondre</span>
          </div>
        </div>
        <div className="backface-hidden absolute inset-0 flex flex-col rounded-3xl border border-ok/30 bg-ok-soft p-5 shadow-card [transform:rotateY(180deg)]">
          <span className="flex items-center gap-1.5 text-sm font-semibold text-ok">
            <Icon name="check" size={18} /> Bonne réponse
          </span>
          <p className="mt-3 text-[15px] font-semibold leading-snug text-fg">Target profit margin</p>
          <p className="mt-auto text-xs text-muted">+10 XP · revue dans 4 jours</p>
        </div>
      </motion.div>
    </div>
  )
}

const RESET_COOLDOWN_S = 60
const RESET_KEY = 'cima:v1:reset-sent-at'

function readLastReset(): number {
  try {
    return Number(localStorage.getItem(RESET_KEY)) || 0
  } catch {
    return 0
  }
}

/** Secondes restantes avant de pouvoir redemander un lien (anti-spam côté client). */
function useCooldown(): [number, () => void] {
  const [last, setLast] = useState(readLastReset)
  const [now, setNow] = useState(() => Date.now())
  const left = Math.max(0, Math.ceil((last + RESET_COOLDOWN_S * 1000 - now) / 1000))
  useEffect(() => {
    if (left <= 0) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [left])
  function start() {
    const t = Date.now()
    try {
      localStorage.setItem(RESET_KEY, String(t))
    } catch {
      /* ignore */
    }
    setLast(t)
    setNow(t)
  }
  return [left, start]
}

function ForgotPassword({ initialEmail }: { initialEmail: string }) {
  const { requestPasswordReset } = useAuth()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState(initialEmail)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [left, startCooldown] = useCooldown()

  function toggle() {
    if (!open) setEmail((v) => v || initialEmail)
    setOpen((v) => !v)
  }

  async function send(e: FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (left > 0 || !email.trim()) return
    setBusy(true)
    setError(null)
    const err = await requestPasswordReset(email)
    setBusy(false)
    if (err) return setError(err)
    startCooldown()
    setSent(true)
  }

  return (
    <div className="text-center">
      <button type="button" className="text-sm font-medium text-accent underline-offset-4 hover:underline" aria-expanded={open} aria-controls="forgot-panel" onClick={toggle}>
        Mot de passe oublié ?
      </button>
      {open && (
        <form id="forgot-panel" onSubmit={send} className="mt-3 space-y-3 rounded-2xl bg-surface-2 p-4 text-left">
          <p className="text-sm text-muted">Indique l’email de ton compte : tu recevras un lien pour choisir un nouveau mot de passe.</p>
          <Field label="Email" type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="prenom.nom@ecole.fr" />
          {sent && (
            <p role="status" className="rounded-xl bg-ok-soft px-3 py-2 text-sm text-ok">
              Si un compte existe avec cette adresse, un email vient d’être envoyé. Ouvre le lien sur cet appareil (pense aux spams).
            </p>
          )}
          <ErrorBox error={error} />
          <Button type="submit" variant="secondary" className="w-full" disabled={busy || left > 0 || !email.trim()}>
            {busy ? 'Envoi…' : left > 0 ? `Renvoyer dans ${left} s` : sent ? 'Renvoyer le lien' : 'Recevoir le lien'}
          </Button>
        </form>
      )}
    </div>
  )
}

function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2 text-sm text-bad">
      {error}
    </p>
  )
}

function SignInForm() {
  const { signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const err = await signIn(email, password)
    setBusy(false)
    if (err) setError(err)
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email" type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="prenom.nom@ecole.fr" />
        <PasswordField value={password} onChange={setPassword} autoComplete="current-password" />
        <ErrorBox error={error} />
        <Button type="submit" className="w-full" disabled={busy || !email || !password}>
          {busy ? 'Connexion…' : 'Se connecter'}
        </Button>
      </form>
      <ForgotPassword initialEmail={email} />
    </div>
  )
}

function SignUpForm() {
  const { signUp } = useAuth()
  const [firstName, setFirstName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [classCode, setClassCode] = useState('')
  const [goal, setGoal] = useState<DailyGoal>(DEFAULT_DAILY_GOAL)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { status } = useUsernameCheck(username)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!firstName.trim()) return setError('Indique ton prénom.')
    if (status === 'invalid' || status === 'idle') return setError('Choisis un pseudo valide.')
    if (status === 'taken') return setError('Ce pseudo est déjà pris, choisis-en un autre.')
    if (!passwordStrength(password).ok) return setError('Le mot de passe doit contenir au moins 8 caractères.')
    if (!normalizeClassCode(classCode)) return setError('Le code de classe est obligatoire. Demande-le à ton enseignant.')
    setBusy(true)
    const err = await signUp({ firstName, username, email, password, classCode, dailyGoal: goal })
    setBusy(false)
    if (err) setError(err)
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Prénom" required autoComplete="given-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={40} />
      <UsernameField value={username} onChange={setUsername} />
      <Field label="Email" type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="prenom.nom@ecole.fr" hint="Sert uniquement à te connecter. Jamais affiché." />
      <PasswordField value={password} onChange={setPassword} autoComplete="new-password" meter />
      <Field
        label="Code de classe"
        required
        value={classCode}
        onChange={(e) => setClassCode(e.target.value.toUpperCase())}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        maxLength={24}
        className="uppercase tracking-widest"
        hint="Donné par ton enseignant. Sans code valide, l’inscription est refusée."
      />
      <GoalPicker value={goal} onChange={setGoal} legend="Objectif quotidien (modifiable plus tard)" />
      <ErrorBox error={error} />
      <Button type="submit" className="w-full" disabled={busy || status === 'taken' || status === 'invalid'}>
        {busy ? 'Création…' : 'Créer mon compte'}
      </Button>
    </form>
  )
}

function AuthCard() {
  const [tab, setTab] = useState<Tab>('signin')
  const refs = useRef<Record<Tab, HTMLButtonElement | null>>({ signin: null, signup: null })
  const tabs: { id: Tab; label: string }[] = [
    { id: 'signin', label: 'Se connecter' },
    { id: 'signup', label: 'Créer mon compte' },
  ]
  function onKey(e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    const next: Tab = tab === 'signin' ? 'signup' : 'signin'
    setTab(next)
    refs.current[next]?.focus()
  }
  return (
    <div className="rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6">
      <div role="tablist" aria-label="Compte" className="mb-5 grid grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1" onKeyDown={onKey}>
        {tabs.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el
            }}
            id={`tab-${t.id}`}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            className={`min-h-11 rounded-xl text-sm font-semibold transition ${tab === t.id ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'signin' ? <SignInForm /> : <SignUpForm />}
      </div>
    </div>
  )
}

export default function Login() {
  const { continueAsGuest, enabled } = useAuth()

  return (
    <main className="min-h-full overflow-x-hidden px-4 pb-safe pt-safe">
      <div className="mx-auto grid w-full max-w-5xl gap-10 py-8 md:grid-cols-[1.1fr_1fr] md:items-center md:py-16">
        <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} aria-labelledby="landing-title">
          <div className="flex items-center gap-2 text-lg font-bold">
            <span className="grid size-10 place-items-center rounded-2xl bg-accent text-accent-fg shadow-card">
              <Icon name="cards" size={22} />
            </span>
            Révision CIMA
          </div>
          <h1 id="landing-title" className="mt-6 text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl">
            Réviser le CIMA <span className="text-accent">en 10 min</span> par jour
          </h1>
          <p className="mt-4 max-w-md text-lg text-muted">Des cartes à retourner, des fiches claires et des examens blancs pour décrocher le P2, à ton rythme.</p>

          <div className="mt-8">
            <FlipPreview />
          </div>

          <ul className="mt-8 grid gap-3 sm:grid-cols-3 md:grid-cols-1 lg:grid-cols-3">
            {PERKS.map((p, i) => (
              <motion.li
                key={p.title}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 + i * 0.08 }}
                className="flex gap-3 rounded-2xl border border-line bg-surface p-4 lg:flex-col"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                  <Icon name={p.icon} size={20} />
                </span>
                <div>
                  <h2 className="font-semibold">{p.title}</h2>
                  <p className="mt-0.5 text-sm text-muted">{p.text}</p>
                </div>
              </motion.li>
            ))}
          </ul>
        </motion.section>

        <motion.section initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} aria-label="Connexion" className="w-full md:max-w-md md:justify-self-end">
          {enabled ? (
            <AuthCard />
          ) : (
            <div className="rounded-3xl border border-line bg-surface p-5 text-sm text-muted shadow-card">Comptes indisponibles sur cette version : ta progression reste sur cet appareil.</div>
          )}
          <div className="mt-5 text-center">
            <Button variant="ghost" className="w-full" onClick={continueAsGuest}>
              Continuer sans compte
              <Icon name="right" size={18} />
            </Button>
            <p className="mt-1 text-xs text-muted">Progression gardée sur cet appareil uniquement, sans classement.</p>
          </div>
        </motion.section>
      </div>
    </main>
  )
}
