/**
 * Profil utilisateur (contrat docs/DATA_V2.md) : validation, lecture/écriture de `profiles`,
 * photo de profil (recadrage carré + compression en canvas, bucket `avatars`).
 */
import { supabase } from './supabase'

export const DAILY_GOALS = [5, 10, 15, 20, 30] as const
export type DailyGoal = (typeof DAILY_GOALS)[number]
export const DEFAULT_DAILY_GOAL: DailyGoal = 15

export interface Profile {
  id: string
  first_name: string | null
  username: string | null
  display_name: string | null
  avatar_url: string | null
  daily_goal_min: number | null
  class_code: string | null
}

export type ProfilePatch = Partial<Pick<Profile, 'first_name' | 'username' | 'avatar_url' | 'daily_goal_min'>>

const PROFILE_COLUMNS = 'id,first_name,username,display_name,avatar_url,daily_goal_min,class_code'

/* ---------- Validation ---------- */

export const USERNAME_RULES = '3 à 20 caractères : lettres minuscules, chiffres, « _ », « . » ou « - ».'

export function normalizeUsername(s: string): string {
  return s.trim().toLowerCase()
}

/** Message d'erreur si le pseudo ne respecte pas le contrat, sinon null. */
export function validateUsername(raw: string): string | null {
  const s = normalizeUsername(raw)
  if (s.length < 3) return 'Au moins 3 caractères.'
  if (s.length > 20) return '20 caractères maximum.'
  if (!/^[a-z0-9_.-]+$/.test(s)) return 'Uniquement lettres minuscules sans accent, chiffres, « _ », « . » ou « - ».'
  return null
}

export function normalizeClassCode(s: string): string {
  return s.trim().toUpperCase()
}

export function isDailyGoal(n: unknown): n is DailyGoal {
  return typeof n === 'number' && (DAILY_GOALS as readonly number[]).includes(n)
}

export interface Strength {
  /** 0 (vide) à 4 (fort) */
  score: 0 | 1 | 2 | 3 | 4
  label: string
  ok: boolean
}

/** Force du mot de passe : ≥ 8 caractères obligatoire, bonus longueur et variété. */
export function passwordStrength(pw: string): Strength {
  if (!pw) return { score: 0, label: '', ok: false }
  if (pw.length < 8) return { score: 1, label: 'Trop court (8 caractères minimum)', ok: false }
  let variety = 0
  if (/[a-z]/.test(pw)) variety++
  if (/[A-Z]/.test(pw)) variety++
  if (/\d/.test(pw)) variety++
  if (/[^A-Za-z0-9]/.test(pw)) variety++
  let pts = variety + (pw.length >= 12 ? 1 : 0) + (pw.length >= 16 ? 1 : 0)
  if (/^(.)\1+$/.test(pw) || /^(?:12345678|password|motdepasse|azertyuiop?|qwertyuiop?)/i.test(pw)) pts = 0
  if (pts <= 2) return { score: 2, label: 'Faible', ok: true }
  if (pts <= 3) return { score: 3, label: 'Correct', ok: true }
  return { score: 4, label: 'Fort', ok: true }
}

/** Traduit les erreurs Supabase Auth en messages clairs. */
export function authErrorMessage(message: string, context: 'signin' | 'signup'): string {
  const m = message.toLowerCase()
  if (m.includes('invalid login credentials')) return 'Email ou mot de passe incorrect.'
  if (m.includes('email not confirmed')) return 'Compte pas encore activé : contacte l’admin de la classe.'
  if (m.includes('already registered') || m.includes('already been registered') || m.includes('user already exists'))
    return 'Un compte existe déjà avec cet email. Connecte-toi plutôt.'
  if (m.includes('password should') || m.includes('weak password')) return 'Mot de passe trop faible (8 caractères minimum).'
  if (m.includes('invalid email') || m.includes('unable to validate email')) return 'Adresse email invalide.'
  if (m.includes('rate limit') || m.includes('too many')) return 'Trop de tentatives. Réessaie dans quelques minutes.'
  if (m.includes('fetch') || m.includes('network')) return 'Pas de connexion internet. Réessaie une fois en ligne.'
  if (context === 'signup' && (m.includes('database error') || m.includes('class') || m.includes('unexpected_failure')))
    return 'Code de classe invalide ou inactif (ou pseudo déjà pris). Vérifie le code donné par ton enseignant.'
  return message
}

/* ---------- Accès Supabase ---------- */

export async function fetchProfile(uid: string): Promise<Profile | null> {
  if (!supabase) return null
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', uid).maybeSingle()
  if (error) {
    // colonnes v2 absentes (migration pas encore passée) : repli sur le schéma v1
    const v1 = await supabase.from('profiles').select('id,display_name,class_code').eq('id', uid).maybeSingle()
    if (v1.error || !v1.data) return null
    return { first_name: null, username: null, avatar_url: null, daily_goal_min: null, ...(v1.data as Pick<Profile, 'id' | 'display_name' | 'class_code'>) }
  }
  return (data as Profile | null) ?? null
}

export async function updateProfile(uid: string, patch: ProfilePatch): Promise<string | null> {
  if (!supabase) return 'Supabase non configuré'
  const body: ProfilePatch & { display_name?: string } = { ...patch }
  if (patch.username) {
    body.username = normalizeUsername(patch.username)
    body.display_name = body.username // compat v1 (classement, accueil)
  }
  const { error } = await supabase.from('profiles').update(body).eq('id', uid)
  if (!error) return null
  if (error.code === '23505') return 'Ce pseudo est déjà pris.'
  if (error.code === '23514') return 'Valeur refusée : vérifie le pseudo et l’objectif.'
  return error.message
}

export type Availability = 'available' | 'taken' | 'unknown'

/**
 * Disponibilité d'un pseudo. Utilise la RPC `username_available(name text) returns boolean`
 * (security definer, appelable par anon) ; sans elle, repli sur une lecture de `profiles`
 * (souvent bloquée par la RLS) puis « unknown » : l'unicité reste garantie par la base.
 */
export async function checkUsername(raw: string, selfId?: string): Promise<Availability> {
  if (!supabase) return 'unknown'
  const name = normalizeUsername(raw)
  const rpc = await supabase.rpc('username_available', { name })
  if (!rpc.error && typeof rpc.data === 'boolean') return rpc.data ? 'available' : 'taken'
  const { data, error } = await supabase.from('profiles').select('id').ilike('username', name).limit(1)
  if (error) return 'unknown'
  if (!data || data.length === 0) return selfId ? 'available' : 'unknown'
  return data.every((r) => r.id === selfId) ? 'available' : 'taken'
}

/** Nombre de badges obtenus, ou null si la table n'existe pas encore. */
export async function countBadges(uid: string): Promise<number | null> {
  if (!supabase) return null
  const { count, error } = await supabase.from('badges').select('badge', { count: 'exact', head: true }).eq('user_id', uid)
  return error ? null : (count ?? 0)
}

/* ---------- Photo de profil ---------- */

export const AVATAR_SIZE = 512
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024

/** Zone source carrée (pixels de l'image) à partir d'un zoom ≥ 1 et d'un décalage normalisé -1..1. */
export function cropRect(w: number, h: number, zoom: number, dx: number, dy: number) {
  const side = Math.min(w, h) / Math.max(1, zoom)
  const clamp = (v: number) => Math.max(-1, Math.min(1, v))
  const cx = w / 2 + (clamp(dx) * (w - side)) / 2
  const cy = h / 2 + (clamp(dy) * (h - side)) / 2
  return { sx: cx - side / 2, sy: cy - side / 2, side }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

/** Recadre en carré, réduit à 512 px max et compresse (webp, sinon jpeg) sous 2 Mo. */
export async function renderAvatar(img: CanvasImageSource & { width: number; height: number }, zoom: number, dx: number, dy: number): Promise<Blob> {
  const { sx, sy, side } = cropRect(img.width, img.height, zoom, dx, dy)
  const out = Math.max(1, Math.min(AVATAR_SIZE, Math.round(side)))
  const canvas = document.createElement('canvas')
  canvas.width = out
  canvas.height = out
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas indisponible')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out)
  for (const q of [0.86, 0.75, 0.6, 0.45]) {
    let blob = await toBlob(canvas, 'image/webp', q)
    if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', q)
    if (blob && blob.size <= AVATAR_MAX_BYTES) return blob
  }
  throw new Error('Image trop lourde après compression')
}

/** Charge un fichier image (orientation EXIF appliquée par le navigateur). */
export async function loadImage(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (!file.type.startsWith('image/')) throw new Error('Choisis un fichier image.')
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      /* format non géré (HEIC…) : repli sur <img> */
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return img
  } catch {
    throw new Error('Format d’image non pris en charge. Essaie une photo JPEG ou PNG.')
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Envoie l'avatar dans `avatars/<uid>/avatar.<ext>`, met à jour le profil, renvoie l'URL (cache-busting). */
export async function uploadAvatar(uid: string, blob: Blob): Promise<string> {
  if (!supabase) throw new Error('Supabase non configuré')
  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg'
  const other = ext === 'webp' ? 'jpg' : 'webp'
  const path = `${uid}/avatar.${ext}`
  const { error } = await supabase.storage.from('avatars').upload(path, blob, { upsert: true, contentType: blob.type, cacheControl: '3600' })
  if (error) throw new Error(error.message)
  // retire une éventuelle ancienne version dans l'autre format (sans bloquer)
  void supabase.storage.from('avatars').remove([`${uid}/avatar.${other}`]).catch(() => undefined)
  const { data } = supabase.storage.from('avatars').getPublicUrl(path)
  const url = `${data.publicUrl}?v=${Date.now()}`
  const err = await updateProfile(uid, { avatar_url: url })
  if (err) throw new Error(err)
  return url
}

export async function removeAvatar(uid: string): Promise<string | null> {
  if (!supabase) return 'Supabase non configuré'
  await supabase.storage.from('avatars').remove([`${uid}/avatar.webp`, `${uid}/avatar.jpg`])
  return updateProfile(uid, { avatar_url: null })
}
