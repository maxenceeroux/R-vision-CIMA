import { useEffect, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { checkUsername, DAILY_GOALS, normalizeUsername, passwordStrength, USERNAME_RULES, validateUsername, type DailyGoal } from '../../lib/profile'

export const inputClass =
  'mt-1.5 block min-h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base text-fg placeholder:text-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 aria-[invalid=true]:border-bad'

/** Champ texte labellisé avec aide / erreur reliées par aria-describedby. */
export function Field({
  label,
  hint,
  error,
  children,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; hint?: ReactNode; error?: string | null; children?: ReactNode }) {
  const id = useId()
  const hintId = `${id}-hint`
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <input id={id} {...rest} aria-invalid={error ? true : undefined} aria-describedby={hint || error ? hintId : undefined} className={`${inputClass} ${rest.className ?? ''}`} />
      {children}
      {(error || hint) && (
        <p id={hintId} className={`mt-1.5 text-xs ${error ? 'text-bad' : 'text-muted'}`}>
          {error || hint}
        </p>
      )}
    </div>
  )
}

export type UsernameStatus = 'idle' | 'invalid' | 'checking' | 'available' | 'taken' | 'unknown'

/** Vérifie en direct (debounce 400 ms) la validité puis la disponibilité d'un pseudo. */
export function useUsernameCheck(value: string, selfId?: string, current?: string | null): { status: UsernameStatus; message: string } {
  const norm = normalizeUsername(value)
  const invalid = norm ? validateUsername(norm) : null
  const unchanged = !!current && norm === current
  const [remote, setRemote] = useState<{ name: string; status: UsernameStatus }>({ name: '', status: 'idle' })

  useEffect(() => {
    if (!norm || invalid || unchanged) return
    let alive = true
    const t = setTimeout(() => {
      checkUsername(norm, selfId)
        .then((r) => alive && setRemote({ name: norm, status: r }))
        .catch(() => alive && setRemote({ name: norm, status: 'unknown' }))
    }, 400)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [norm, invalid, unchanged, selfId])

  if (!norm) return { status: 'idle', message: USERNAME_RULES }
  if (invalid) return { status: 'invalid', message: invalid }
  if (unchanged) return { status: 'available', message: 'Ton pseudo actuel.' }
  if (remote.name !== norm) return { status: 'checking', message: 'Vérification…' }
  const msg: Record<UsernameStatus, string> = {
    idle: USERNAME_RULES,
    invalid: '',
    checking: 'Vérification…',
    available: `« ${norm} » est disponible.`,
    taken: `« ${norm} » est déjà pris.`,
    unknown: 'Disponibilité vérifiée à l’enregistrement.',
  }
  return { status: remote.status, message: msg[remote.status] }
}

export function UsernameField({ value, onChange, selfId, current }: { value: string; onChange: (v: string) => void; selfId?: string; current?: string | null }) {
  const { status, message } = useUsernameCheck(value, selfId, current)
  const id = useId()
  const tone = status === 'invalid' || status === 'taken' ? 'text-bad' : status === 'available' ? 'text-ok' : 'text-muted'
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        Pseudo <span className="font-normal text-muted">(affiché au classement)</span>
      </label>
      <div className="relative">
        <span className="pointer-events-none absolute left-4 top-1/2 mt-0.75 -translate-y-1/2 text-muted" aria-hidden="true">
          @
        </span>
        <input
          id={id}
          className={`${inputClass} pl-9`}
          value={value}
          onChange={(e) => onChange(e.target.value.toLowerCase().replace(/\s/g, ''))}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={20}
          required
          aria-invalid={status === 'invalid' || status === 'taken' ? true : undefined}
          aria-describedby={`${id}-msg`}
        />
      </div>
      <p id={`${id}-msg`} className={`mt-1.5 text-xs ${tone}`} aria-live="polite">
        {message}
      </p>
    </div>
  )
}

export function usernameBlocking(status: UsernameStatus): boolean {
  return status === 'invalid' || status === 'taken' || status === 'idle'
}

export function StrengthMeter({ password }: { password: string }) {
  const s = passwordStrength(password)
  if (!password) return null
  const color = ['bg-line', 'bg-bad', 'bg-warn', 'bg-accent', 'bg-ok'][s.score]
  const text = ['', 'text-bad', 'text-warn', 'text-accent', 'text-ok'][s.score]
  return (
    <div className="mt-2" aria-live="polite">
      <div className="flex gap-1" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i <= s.score ? color : 'bg-surface-2'}`} />
        ))}
      </div>
      <p className={`mt-1 text-xs ${text}`}>Force : {s.label}</p>
    </div>
  )
}

export function PasswordField({
  value,
  onChange,
  label = 'Mot de passe',
  autoComplete,
  meter = false,
}: {
  value: string
  onChange: (v: string) => void
  label?: string
  autoComplete: 'current-password' | 'new-password'
  meter?: boolean
}) {
  const id = useId()
  const [show, setShow] = useState(false)
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={show ? 'text' : 'password'}
          className={`${inputClass} pr-24`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          minLength={autoComplete === 'new-password' ? 8 : undefined}
          required
          aria-describedby={meter ? `${id}-rule` : undefined}
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-pressed={show}
          className="absolute right-2 top-1/2 mt-0.75 -translate-y-1/2 rounded-xl px-3 py-2 text-sm font-medium text-accent hover:bg-surface-2"
        >
          {show ? 'Masquer' : 'Afficher'}
        </button>
      </div>
      {meter && (
        <>
          <p id={`${id}-rule`} className="mt-1.5 text-xs text-muted">
            8 caractères minimum. Mélange lettres, chiffres et symboles.
          </p>
          <StrengthMeter password={value} />
        </>
      )}
    </div>
  )
}

export function GoalPicker({ value, onChange, legend = 'Objectif quotidien' }: { value: DailyGoal; onChange: (v: DailyGoal) => void; legend?: string }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="mt-2 grid grid-cols-5 gap-2">
        {DAILY_GOALS.map((g) => {
          const active = g === value
          return (
            <button
              key={g}
              type="button"
              aria-pressed={active}
              aria-label={`${g} minutes par jour`}
              onClick={() => onChange(g)}
              className={`flex min-h-14 flex-col items-center justify-center rounded-2xl border text-sm font-semibold transition ${
                active ? 'border-accent bg-accent text-accent-fg shadow-card' : 'border-line bg-surface text-fg hover:bg-surface-2'
              }`}
            >
              {g}
              <span className={`text-[11px] font-medium ${active ? 'opacity-90' : 'text-muted'}`}>min</span>
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
