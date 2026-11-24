import katex from 'katex'
import { describe, expect, it } from 'vitest'
import { FORMULA_COURSES, FORMULA_SHEETS } from '../../src/shared/formula-sheet'

describe('formula sheets', () => {
  it('has every course with named, renderable formulas', () => {
    for (const course of FORMULA_COURSES) {
      const items = FORMULA_SHEETS[course].flatMap((s) => s.items)
      expect(items.length).toBeGreaterThan(20)
      for (const item of items) {
        expect(item.name.trim()).not.toBe('')
        expect(() =>
          katex.renderToString(item.tex, { throwOnError: true, displayMode: true }),
        ).not.toThrow()
      }
    }
  })
})
