import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from './Icon'

/** Boîte de dialogue native (<dialog>) : piège du focus et Échap gérés par le navigateur. */
export function Dialog({ open, onClose, title, children, wide = false }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      // showModal place le focus sur « Fermer » : un enfant peut le réclamer via data-autofocus.
      d.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    }
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
      aria-label={title}
      className={`m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] ${wide ? 'max-w-3xl' : 'max-w-sm'} overflow-hidden rounded-3xl border border-line bg-surface p-0 text-fg shadow-card backdrop:bg-black/50 backdrop:backdrop-blur-sm`}
    >
      {open && (
        <div className="flex max-h-[90dvh] flex-col">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h2 className="font-semibold">{title}</h2>
            <button onClick={onClose} aria-label="Fermer" className="rounded-full p-2 text-muted hover:bg-surface-2">
              <Icon name="close" size={20} />
            </button>
          </div>
          <div className="overflow-auto p-4">{children}</div>
        </div>
      )}
    </dialog>
  )
}
