import { describe, expect, it } from 'vitest'
import {
  configText,
  configuration,
  ELEMENTS,
  searchElements,
  shells,
  shortConfig,
} from '../../src/shared/elements'

const el = (symbol: string) => ELEMENTS.find((e) => e.symbol === symbol)

describe('periodic table', () => {
  it('has all 118 elements in order', () => {
    expect(ELEMENTS).toHaveLength(118)
    expect(ELEMENTS.map((e) => e.number)).toEqual(ELEMENTS.map((_, i) => i + 1))
    expect(new Set(ELEMENTS.map((e) => e.symbol)).size).toBe(118)
    expect(el('Og')?.number).toBe(118)
  })

  it('places elements in the right group and period', () => {
    expect(el('Na')).toMatchObject({ group: 1, period: 3, block: 's' })
    expect(el('Fe')).toMatchObject({ group: 8, period: 4, block: 'd' })
    expect(el('Br')).toMatchObject({ group: 17, period: 4, block: 'p' })
    expect(el('Hf')).toMatchObject({ group: 4, period: 6, col: 4, row: 6 })
    expect(el('Ce')).toMatchObject({ block: 'f', row: 9 })
    expect(el('U')).toMatchObject({ block: 'f', row: 10 })
    expect(el('Rn')).toMatchObject({ group: 18, period: 6 })
    // No two elements share a cell.
    const cells = new Set(ELEMENTS.map((e) => `${e.col},${e.row}`))
    expect(cells.size).toBe(118)
  })

  it('writes electron configurations, with the Cr and Cu exceptions', () => {
    expect(configText(configuration(11))).toBe('1s² 2s² 2p⁶ 3s¹')
    expect(configText(configuration(26))).toBe('1s² 2s² 2p⁶ 3s² 3p⁶ 3d⁶ 4s²')
    expect(shortConfig(24)).toBe('[Ar] 3d⁵ 4s¹')
    expect(shortConfig(29)).toBe('[Ar] 3d¹⁰ 4s¹')
    expect(shells(19)).toEqual([2, 8, 8, 1])
    expect(shells(36)).toEqual([2, 8, 18, 8])
    for (const e of ELEMENTS)
      expect(configuration(e.number).reduce((n, s) => n + s.electrons, 0)).toBe(e.number)
  })

  it('knows states and finds elements', () => {
    expect(el('Br')?.state).toBe('liquid')
    expect(el('Cl')?.state).toBe('gas')
    expect(el('Fe')?.state).toBe('solid')
    expect(searchElements('fe')[0]?.name).toBe('Iron')
    expect(searchElements('6')[0]?.symbol).toBe('C')
    expect(searchElements('oxy')[0]?.symbol).toBe('O')
  })
})
