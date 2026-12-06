import { describe, expect, it } from 'vitest'
import { fuzzyScore, indexWords, words } from '@shared/fuzzy'

describe('fuzzy search', () => {
  const index = indexWords(
    'Find the area using $\\int_0^2 x^2\\,dx$ by integration. Equilibrium shifts.',
  )

  it('drops LaTeX commands and punctuation from words', () => {
    expect(words('$\\frac{1}{2}$ dx, Area!')).toEqual(['1', '2', 'dx', 'area'])
  })

  it('scores exact words highest', () => {
    expect(fuzzyScore('integration area', index)).toBe(100)
  })

  it('matches prefixes and single typos', () => {
    expect(fuzzyScore('integ', index)).toBe(80)
    expect(fuzzyScore('equilibrum', index)).toBe(60)
  })

  it('needs every word', () => {
    expect(fuzzyScore('integration titration', index)).toBe(0)
  })

  it('ignores stop words', () => {
    expect(fuzzyScore('the area', index)).toBe(100)
    expect(fuzzyScore('the', index)).toBe(0)
  })
})
