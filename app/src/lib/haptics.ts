export function haptic(kind: 'tap' | 'success' | 'error' | 'swipe' = 'tap'): void {
  try {
    if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const p = { tap: 8, swipe: 12, success: [10, 40, 18], error: [30, 50, 30] }[kind]
    navigator.vibrate(p)
  } catch {
    /* pas de vibration disponible */
  }
}
