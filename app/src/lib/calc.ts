/** Évaluateur d'expressions sûr (pas d'eval) : + − × ÷ ^ ( ) % et décimales. */
export function evaluate(expr: string): number {
  const src = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '.').replace(/\s+/g, '')
  let i = 0
  const peek = () => src[i]
  const eat = (ch: string) => {
    if (src[i] === ch) {
      i++
      return true
    }
    return false
  }
  function primary(): number {
    if (eat('(')) {
      const v = sum()
      if (!eat(')')) throw new Error('Parenthèse manquante')
      return postfix(v)
    }
    if (eat('-')) return -primary()
    if (eat('+')) return primary()
    const m = /^\d*\.?\d+(e[+-]?\d+)?|^\d+\./i.exec(src.slice(i))
    if (!m) throw new Error('Expression invalide')
    i += m[0].length
    return postfix(Number(m[0]))
  }
  function postfix(v: number): number {
    while (peek() === '%') {
      i++
      v = v / 100
    }
    return v
  }
  function power(): number {
    const b = primary()
    if (eat('^')) return Math.pow(b, power())
    return b
  }
  function product(): number {
    let v = power()
    for (;;) {
      if (eat('*')) v *= power()
      else if (eat('/')) v /= power()
      else return v
    }
  }
  function sum(): number {
    let v = product()
    for (;;) {
      if (eat('+')) v += product()
      else if (eat('-')) v -= product()
      else return v
    }
  }
  if (!src) return 0
  const v = sum()
  if (i < src.length) throw new Error('Expression invalide')
  if (!Number.isFinite(v)) throw new Error('Résultat non défini')
  return v
}
