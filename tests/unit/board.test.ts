import { describe, expect, it } from 'vitest'
import { boardExamLabel, pageBatches, questionOrder, replyArray } from '@shared/board'

describe('pageBatches', () => {
  const q = (pages: number[]) => ({ pages })

  it('keeps at most six questions in a batch', () => {
    const items = Array.from({ length: 13 }, () => q([2]))
    expect(pageBatches(items).map((b) => b.length)).toEqual([6, 6, 1])
  })

  it('starts a new batch past six pages or a span of eight', () => {
    const items = [q([1]), q([2]), q([3]), q([4]), q([5]), q([6]), q([7])]
    expect(pageBatches(items, 10).map((b) => b.length)).toEqual([6, 1])
    expect(pageBatches([q([1]), q([12])], 10).map((b) => b.length)).toEqual([1, 1])
  })
})

describe('questionOrder', () => {
  it('sorts by section, then by number as a number', () => {
    const rows = [
      { section: 'B', number: '1' },
      { section: 'A', number: '10' },
      { section: 'A', number: '9' },
      { section: 'A', number: '2b' },
    ]
    expect(rows.sort(questionOrder).map((r) => `${r.section}${r.number}`)).toEqual([
      'A2b',
      'A9',
      'A10',
      'B1',
    ])
  })
})

describe('replyArray', () => {
  it('finds the JSON array inside prose or a code fence', () => {
    expect(replyArray('Here you go:\n```json\n[{"key":"Q1"}]\n```')).toEqual([{ key: 'Q1' }])
  })

  it('throws when there is no array', () => {
    expect(() => replyArray('Sorry, I could not read the page.')).toThrow()
  })
})

describe('boardExamLabel', () => {
  it('names the sitting and exam number', () => {
    expect(boardExamLabel({ year: 2023, sitting: 'nht', examNo: 2 })).toBe('2023 NHT Exam 2')
    expect(boardExamLabel({ year: 2019, sitting: 'nov', examNo: null })).toBe('2019')
  })
})
