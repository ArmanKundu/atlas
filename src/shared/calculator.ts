/**
 * The scientific calculator's evaluator. A small recursive-descent parser: nothing typed is ever
 * run as code. Supports + − × ÷ ^, brackets, implicit multiplication (2π, 3sin 30), postfix !
 * and %, scientific notation (6.02E23), Ans, degrees or radians, and the VCE data-book constants.
 */

export type AngleMode = 'deg' | 'rad'

/** Constants from the VCE Chemistry data book, plus π and e. Names are case-sensitive. */
export const CONSTANTS: { name: string; value: number; label: string }[] = [
  { name: 'π', value: Math.PI, label: 'Pi' },
  { name: 'e', value: Math.E, label: "Euler's number" },
  { name: 'NA', value: 6.02e23, label: 'Avogadro constant (mol⁻¹)' },
  { name: 'R', value: 8.31, label: 'Gas constant (J K⁻¹ mol⁻¹)' },
  { name: 'F', value: 96500, label: 'Faraday constant (C mol⁻¹)' },
  { name: 'Vm', value: 24.8, label: 'Molar gas volume at SLC (L mol⁻¹)' },
  { name: 'Kw', value: 1.0e-14, label: 'Ionisation constant of water at 25 °C' },
  { name: 'cw', value: 4.18, label: 'Specific heat capacity of water (J g⁻¹ K⁻¹)' },
]

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0) return NaN
  if (n > 170) return Infinity
  let out = 1
  for (let i = 2; i <= n; i++) out *= i
  return out
}

function choose(n: number, r: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0 || n < 0 || r > n) return NaN
  let out = 1
  for (let i = 1; i <= Math.min(r, n - r); i++) out = (out * (n - i + 1)) / i
  return Math.round(out)
}

type Fn = (args: number[], mode: AngleMode) => number
const toRad = (v: number, mode: AngleMode): number => (mode === 'deg' ? (v * Math.PI) / 180 : v)
const fromRad = (v: number, mode: AngleMode): number => (mode === 'deg' ? (v * 180) / Math.PI : v)
/** Exact zeros for sin 180°, cos 90° and friends, instead of 1.2e-16. */
const tidy = (v: number): number => (Math.abs(v) < 1e-12 ? 0 : v)

const FUNCS: Record<string, Fn> = {
  sin: ([a = 0], m) => tidy(Math.sin(toRad(a, m))),
  cos: ([a = 0], m) => tidy(Math.cos(toRad(a, m))),
  tan: ([a = 0], m) => {
    const c = tidy(Math.cos(toRad(a, m)))
    return c === 0 ? NaN : tidy(Math.sin(toRad(a, m))) / c
  },
  asin: ([a = 0], m) => fromRad(Math.asin(a), m),
  acos: ([a = 0], m) => fromRad(Math.acos(a), m),
  atan: ([a = 0], m) => fromRad(Math.atan(a), m),
  sqrt: ([a = 0]) => Math.sqrt(a),
  cbrt: ([a = 0]) => Math.cbrt(a),
  abs: ([a = 0]) => Math.abs(a),
  ln: ([a = 0]) => Math.log(a),
  log: ([a = 0, base]) => (base === undefined ? Math.log10(a) : Math.log(a) / Math.log(base)),
  exp: ([a = 0]) => Math.exp(a),
  round: ([a = 0, dp = 0]) => Math.round(a * 10 ** dp) / 10 ** dp,
  ncr: ([n = 0, r = 0]) => choose(n, r),
  npr: ([n = 0, r = 0]) => choose(n, r) * factorial(r),
}
const ALIASES: Record<string, string> = {
  arcsin: 'asin',
  arccos: 'acos',
  arctan: 'atan',
  '√': 'sqrt',
  '∛': 'cbrt',
}

export type CalcResult = { ok: true; value: number } | { ok: false; error: string }

function tokenize(source: string): string[] {
  const text = source
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–]/g, '-')
    .replace(/\*\*/g, '^')
    .replace(/pi/gi, 'π')
  const re = /(\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?|[A-Za-z]+|[√∛π]|[-+*/^()!%,]|\S/g
  return text.match(re) ?? []
}

/** Evaluates one line. `ans` is the previous answer, used for "Ans" and a leading operator. */
export function evaluate(source: string, mode: AngleMode = 'deg', ans = 0): CalcResult {
  let tokens = tokenize(source)
  if (!tokens.length) return { ok: false, error: 'Type a calculation' }
  // "+ 5" or "× 2" carries on from the last answer, as on a handheld calculator.
  if (['+', '*', '/', '^'].includes(tokens[0] ?? '')) tokens = ['Ans', ...tokens]
  let i = 0
  const peek = (): string | undefined => tokens[i]
  const next = (): string | undefined => tokens[i++]
  const constant = (t: string): number | undefined => {
    if (t === 'Ans' || t === 'ans') return ans
    return CONSTANTS.find((c) => c.name === t)?.value
  }
  const funcName = (t: string): string | undefined => {
    const key = ALIASES[t] ?? t.toLowerCase()
    return key in FUNCS ? key : undefined
  }
  const startsFactor = (t: string | undefined): boolean =>
    t !== undefined &&
    (t === '(' || /^[\d.]/.test(t) || constant(t) !== undefined || funcName(t) !== undefined)

  function expr(): number {
    let v = term()
    for (;;) {
      if (peek() === '+') {
        next()
        v += term()
      } else if (peek() === '-') {
        next()
        v -= term()
      } else return v
    }
  }
  function term(): number {
    let v = unary()
    for (;;) {
      if (peek() === '*') {
        next()
        v *= unary()
      } else if (peek() === '/') {
        next()
        v /= unary()
      } else if (startsFactor(peek())) v *= unary()
      else return v
    }
  }
  function unary(): number {
    if (peek() === '-') {
      next()
      return -unary()
    }
    if (peek() === '+') next()
    return power()
  }
  function power(): number {
    const base = postfix()
    if (peek() === '^') {
      next()
      return base ** unary()
    }
    return base
  }
  function postfix(): number {
    let v = atom()
    for (;;) {
      if (peek() === '!') {
        next()
        v = factorial(v)
      } else if (peek() === '%') {
        next()
        v = v / 100
      } else return v
    }
  }
  function atom(): number {
    const t = next()
    if (t === undefined) throw new Error('The calculation ends too soon')
    if (t === '(') {
      const v = expr()
      if (next() !== ')') throw new Error('A bracket is not closed')
      return v
    }
    if (/^[\d.]/.test(t)) return Number(t)
    const c = constant(t)
    if (c !== undefined) return c
    const f = funcName(t)
    if (f) {
      const fn = FUNCS[f] as Fn
      if (peek() === '(') {
        next()
        const args = [expr()]
        while (peek() === ',') {
          next()
          args.push(expr())
        }
        if (next() !== ')') throw new Error('A bracket is not closed')
        return fn(args, mode)
      }
      // sin 30, √2: the function applies to the next factor.
      return fn([power()], mode)
    }
    throw new Error(`I don't know "${t}"`)
  }

  try {
    const value = expr()
    if (i < tokens.length) return { ok: false, error: `Unexpected "${tokens[i]}"` }
    if (Number.isNaN(value)) return { ok: false, error: 'Maths error (not a real number)' }
    return { ok: true, value }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Syntax error' }
  }
}

/** Calculator-style display: up to 10 significant figures, scientific notation when huge or tiny. */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return value > 0 ? '∞' : value < 0 ? '−∞' : 'Error'
  if (value === 0) return '0'
  const abs = Math.abs(value)
  if (abs >= 1e10 || abs < 1e-6) {
    const [m = '0', e = '0'] = value.toExponential(9).split('e')
    const mantissa = m.replace(/\.?0+$/, '')
    return `${mantissa} × 10^${Number(e)}`
  }
  return String(Number(value.toPrecision(10)))
}
