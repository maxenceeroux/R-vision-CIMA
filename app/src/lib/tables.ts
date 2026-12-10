/** Tables d'examen CIMA générées par formule (pas de PDF). */

export const RATES = Array.from({ length: 20 }, (_, i) => i + 1) // 1..20 %
export const PERIODS = Array.from({ length: 20 }, (_, i) => i + 1) // 1..20

/** Facteur d'actualisation (1 + r)^-n */
export function discountFactor(ratePct: number, n: number): number {
  return Math.pow(1 + ratePct / 100, -n)
}

/** Facteur d'annuité [1 − (1 + r)^-n] / r */
export function annuityFactor(ratePct: number, n: number): number {
  const r = ratePct / 100
  return (1 - Math.pow(1 + r, -n)) / r
}

/** erf, Abramowitz & Stegun 7.1.26 (erreur < 1.5e-7). */
export function erf(x: number): number {
  const sign = x < 0 ? -1 : 1
  const ax = Math.abs(x)
  const t = 1 / (1 + 0.3275911 * ax)
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-ax * ax)
  return sign * y
}

/** Aire sous la loi normale entre la moyenne et z (format des tables CIMA). */
export function normalArea(z: number): number {
  return 0.5 * erf(z / Math.SQRT2)
}

/** Lignes z = 0.0 … 3.0, colonnes 0.00 … 0.09. */
export function normalTable(): { z: number; values: number[] }[] {
  const rows: { z: number; values: number[] }[] = []
  for (let i = 0; i <= 30; i++) {
    const z = i / 10
    rows.push({ z, values: Array.from({ length: 10 }, (_, j) => normalArea(z + j / 100)) })
  }
  return rows
}
