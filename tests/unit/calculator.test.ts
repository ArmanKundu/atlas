import { describe, expect, it } from 'vitest'
import { evaluate, formatNumber } from '../../src/shared/calculator'

const value = (s: string, mode: 'deg' | 'rad' = 'deg', ans = 0): number => {
  const r = evaluate(s, mode, ans)
  if (!r.ok) throw new Error(r.error)
  return r.value
}

describe('scientific calculator', () => {
  it('follows the order of operations', () => {
    expect(value('2 + 3 × 4')).toBe(14)
    expect(value('(2 + 3) × 4')).toBe(20)
    expect(value('2^3^2')).toBe(512)
    expect(value('-3^2')).toBe(-9)
    expect(value('10 ÷ 4')).toBe(2.5)
  })

  it('handles degrees and radians', () => {
    expect(value('sin 30')).toBeCloseTo(0.5)
    expect(value('sin(180)')).toBe(0)
    expect(value('cos(π)', 'rad')).toBeCloseTo(-1)
    expect(value('asin(0.5)')).toBeCloseTo(30)
    expect(evaluate('tan 90').ok).toBe(false)
  })

  it('knows functions, constants and implicit multiplication', () => {
    expect(value('2π')).toBeCloseTo(2 * Math.PI)
    expect(value('√16 + 1')).toBe(5)
    expect(value('log 1000')).toBeCloseTo(3)
    expect(value('log(8, 2)')).toBeCloseTo(3)
    expect(value('ln e')).toBeCloseTo(1)
    expect(value('5!')).toBe(120)
    expect(value('nCr(5, 2)')).toBe(10)
    expect(value('nPr(5, 2)')).toBe(20)
    expect(value('50%')).toBe(0.5)
    expect(value('0.5 NA')).toBeCloseTo(3.01e23, -20)
    expect(value('6.02E23 / 2')).toBeCloseTo(3.01e23, -20)
  })

  it('carries on from the last answer', () => {
    expect(value('Ans × 2', 'deg', 21)).toBe(42)
    expect(value('+ 1', 'deg', 41)).toBe(42)
  })

  it('says what is wrong', () => {
    expect(evaluate('(1 + 2').ok).toBe(false)
    expect(evaluate('2 +').ok).toBe(false)
    expect(evaluate('sqrt(-1)').ok).toBe(false)
    expect(evaluate('foo(2)').ok).toBe(false)
  })

  it('formats results like a calculator', () => {
    expect(formatNumber(0.1 + 0.2)).toBe('0.3')
    expect(formatNumber(6.02e23)).toBe('6.02 × 10^23')
    expect(formatNumber(1e-14)).toBe('1 × 10^-14')
    expect(formatNumber(1 / 3)).toBe('0.3333333333')
  })
})
