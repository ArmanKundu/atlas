import { describe, expect, it } from 'vitest'
import { findQuestions, readReport, reportKey, type PageText } from '@shared/autopaper'

/** A made-up A4 page: each entry is [text, x, baseline y, font size]. */
const page = (n: number, rows: [string, number, number, number?][]): PageText => ({
  page: n,
  width: 595,
  height: 842,
  items: rows.map(([str, x, y, fs = 10]) => ({ str, x, y, w: str.length * fs * 0.5, fs })),
})

const paper = [
  page(1, [
    ['SECTION A – Multiple-choice questions', 60, 80, 14],
    ['Question 1', 60, 120, 11],
    ['Which colour is the sky on a clear day?', 60, 136],
    ['A. green', 60, 152],
    ['B. blue', 60, 166],
    ['C. red', 60, 180],
    ['D. yellow', 60, 194],
    ['Question 2', 60, 240, 11],
    ['Which number is even?', 60, 256],
    ['A. 1', 60, 272],
    ['B. 3', 60, 286],
    ['C. 4', 60, 300],
    ['D. 7', 60, 314],
  ]),
  page(2, [
    ['SECTION B', 60, 80, 14],
    ['Question 1 (4 marks)', 60, 120, 11],
    ['A ball is dropped from a height.', 60, 136],
    ['a. Describe its motion. 1 mark', 60, 160],
    ['b. Explain why it speeds up. 3 marks', 60, 400],
  ]),
]

describe('findQuestions', () => {
  const found = findQuestions(paper)

  it('finds each question with its section, type and marks', () => {
    expect(found.map((q) => `${q.section}${q.number}:${q.qtype}:${q.marks}`)).toEqual([
      'A1:mc:1',
      'A2:mc:1',
      'B1:written:4',
    ])
  })

  it('reads the options and parts', () => {
    expect(found[0]?.options).toEqual(['A', 'B', 'C', 'D'])
    expect(found[2]?.parts.map((p) => [p.part, p.marks])).toEqual([
      ['a', 1],
      ['b', 3],
    ])
  })

  it('boxes questions as page fractions, in order down the page', () => {
    const [a, b] = found
    expect(a?.regions[0]?.page).toBe(1)
    expect(a?.regions[0]?.y).toBeLessThan(b?.regions[0]?.y ?? 0)
    for (const r of found.flatMap((q) => q.regions)) {
      expect(r.x).toBeGreaterThanOrEqual(0)
      expect(r.x + r.w).toBeLessThanOrEqual(1)
      expect(r.y + r.h).toBeLessThanOrEqual(1)
    }
  })

  it('finds nothing on a page with no questions', () => {
    expect(findQuestions([page(1, [['Some notes about cells', 60, 120]])])).toEqual([])
  })
})

describe('readReport', () => {
  const report = [
    page(1, [
      ['Section A', 60, 80, 16],
      ['Question % A % B % C % D Comments', 60, 110],
      ['1 B 5 90 3 2', 60, 126],
      ['2 C 10 20 60 10 Some students chose B.', 60, 142],
      ['Section B', 60, 200, 16],
      ['Question 1a.', 60, 230, 12],
      ['Marks 0 1 Average', 60, 250],
      ['% 30 70 0.7', 60, 264],
      ['The ball falls with increasing speed.', 60, 284],
    ]),
  ]
  const links = readReport(report, findQuestions(paper))

  it('reads the multiple-choice answer and percentages', () => {
    const one = links.get(reportKey({ section: 'A', number: '1' }))
    expect(one?.mc?.answer).toBe('B')
    expect(one?.mc?.pct?.B).toBe(90)
    expect(one?.stateAverage).toBe(90)
  })

  it('reads the mark table for a written part', () => {
    const b1 = links.get(reportKey({ section: 'B', number: '1' }))
    const a = b1?.parts.find((p) => p.part === 'a')
    expect(a?.stats?.labels).toEqual(['0', '1', 'Average'])
    expect(a?.text).toContain('increasing speed')
    expect(b1?.reportRegions.length).toBeGreaterThan(0)
  })
})
