import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Button } from '../ui'
import { cropRect, renderAvatar } from '../../lib/profile'

type Img = (ImageBitmap | HTMLImageElement) & { width: number; height: number }

const VIEW = 260

/**
 * Recadrage carré maison : glisser pour déplacer, curseur (ou molette / + -) pour zoomer,
 * flèches du clavier pour déplacer. Rendu final 512 px webp/jpeg via lib/profile.
 */
export function AvatarCropper({ image, onCancel, onDone }: { image: Img; onCancel: () => void; onDone: (blob: Blob) => void | Promise<void> }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [zoom, setZoom] = useState(1)
  const [pos, setPos] = useState({ dx: 0, dy: 0 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const drag = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null)

  useEffect(() => {
    const c = canvas.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = VIEW * dpr
    c.height = VIEW * dpr
    const { sx, sy, side } = cropRect(image.width, image.height, zoom, pos.dx, pos.dy)
    ctx.imageSmoothingQuality = 'high'
    ctx.clearRect(0, 0, c.width, c.height)
    ctx.drawImage(image, sx, sy, side, side, 0, 0, c.width, c.height)
  }, [image, zoom, pos])

  // Déplacement en pixels écran -> décalage normalisé (-1..1) selon la marge disponible.
  function moveBy(px: number, py: number, base = pos) {
    const side = Math.min(image.width, image.height) / zoom
    const scale = side / VIEW // pixels image par pixel écran
    const mx = (image.width - side) / 2
    const my = (image.height - side) / 2
    const clamp = (v: number) => Math.max(-1, Math.min(1, v))
    setPos({
      dx: mx > 0 ? clamp(base.dx - (px * scale) / mx) : 0,
      dy: my > 0 ? clamp(base.dy - (py * scale) / my) : 0,
    })
  }

  function onPointerDown(e: PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, ...pos }
  }
  function onPointerMove(e: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current
    if (!d) return
    moveBy(e.clientX - d.x, e.clientY - d.y, { dx: d.dx, dy: d.dy })
  }
  function onKey(e: KeyboardEvent<HTMLCanvasElement>) {
    const step = 12
    const map: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }
    if (map[e.key]) {
      e.preventDefault()
      moveBy(...map[e.key])
    } else if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(4, z + 0.2))
    else if (e.key === '-') setZoom((z) => Math.max(1, z - 0.2))
  }

  async function confirm() {
    setBusy(true)
    setError(null)
    try {
      const blob = await renderAvatar(image, zoom, pos.dx, pos.dy)
      await onDone(blob)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Échec de l’envoi de la photo.')
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="relative mx-auto overflow-hidden rounded-3xl bg-surface-2" style={{ width: VIEW, height: VIEW, maxWidth: '100%' }}>
        <canvas
          ref={canvas}
          tabIndex={0}
          role="img"
          aria-label="Aperçu du recadrage. Glisse ou utilise les flèches pour déplacer, + et - pour zoomer."
          className="block size-full cursor-grab touch-none active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onWheel={(e) => setZoom((z) => Math.max(1, Math.min(4, z - e.deltaY * 0.002)))}
          onKeyDown={onKey}
        />
        {/* masque circulaire : montre le rendu final */}
        <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgb(0_0_0/0.45)] ring-2 ring-white/80" aria-hidden="true" />
      </div>
      <label className="block text-sm font-medium">
        Zoom
        <input type="range" min={1} max={4} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="mt-2 block w-full accent-[var(--accent)]" />
      </label>
      {error && (
        <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2 text-sm text-bad">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={onCancel} disabled={busy}>
          Annuler
        </Button>
        <Button className="flex-1" onClick={() => void confirm()} disabled={busy} data-autofocus>
          {busy ? 'Envoi…' : 'Enregistrer'}
        </Button>
      </div>
    </div>
  )
}
