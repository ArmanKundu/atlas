import { describe, expect, it } from 'vitest'
import {
  ELECTROCHEMICAL_SERIES,
  indicatorsFor,
  predictCell,
  reacts,
} from '../../src/shared/databook'

const half = (oxidant: string) => {
  const h = ELECTROCHEMICAL_SERIES.find((x) => x.oxidant === oxidant)
  if (!h) throw new Error(oxidant)
  return h
}

describe('chemistry data book', () => {
  it('lists the series strongest oxidant first', () => {
    const e0 = ELECTROCHEMICAL_SERIES.map((h) => h.e0)
    expect([...e0].sort((a, b) => b - a)).toEqual(e0)
    expect(half('H⁺').e0).toBe(0)
  })

  it('predicts the Daniell cell', () => {
    const cell = predictCell(half('Zn²⁺'), half('Cu²⁺'))
    expect(cell?.cathode.oxidant).toBe('Cu²⁺')
    expect(cell?.oxidised).toBe('Zn')
    expect(cell?.emf).toBe(1.1)
  })

  it('returns nothing for two identical halves', () => {
    expect(predictCell(half('Ag⁺'), half('Ag⁺'))).toBeNull()
  })

  it('knows which pairs react', () => {
    expect(reacts(half('Cu²⁺'), half('Zn²⁺'))).toBe(true)
    expect(reacts(half('Zn²⁺'), half('Cu²⁺'))).toBe(false)
  })

  it('suggests phenolphthalein for a weak acid–strong base titration', () => {
    expect(indicatorsFor(8.8)[0]?.name).toBe('Phenolphthalein')
    expect(indicatorsFor(8.8).map((i) => i.name)).not.toContain('Litmus')
    expect(indicatorsFor(3.8)[0]?.name).toBe('Methyl orange')
  })
})
