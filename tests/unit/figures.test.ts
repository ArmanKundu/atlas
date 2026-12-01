import { describe, expect, it } from 'vitest'
import {
  leastSquares,
  niceAxis,
  parseChartSpec,
  parseNetworkSpec,
  safeSvgValue,
} from '../../src/shared/figures'
import { cropBlock, stateDifficulty, type PoolQuestion } from '../../src/shared/exam-compose'

describe('exam figures', () => {
  it('reads a chart and fills defaults', () => {
    const chart = parseChartSpec(
      '{"type":"scatter","series":[{"points":[[1,2],[3,4]],"fit":true}]}',
    )
    expect(chart?.series[0]?.style).toBe('solid')
    expect(chart?.grid).toBe(true)
    expect(parseChartSpec('{"type":"pie"}')).toBeNull()
    expect(parseChartSpec('not json')).toBeNull()
  })

  it('reads a network and rejects positions off the canvas', () => {
    expect(parseNetworkSpec('{"nodes":[{"id":"A","x":10,"y":20}]}')?.aspect).toBe(0.55)
    expect(parseNetworkSpec('{"nodes":[{"id":"A","x":120,"y":20}]}')).toBeNull()
  })

  it('fits a least-squares line', () => {
    const fit = leastSquares([
      [0, 1],
      [1, 3],
      [2, 5],
    ])
    expect(fit?.a).toBeCloseTo(1)
    expect(fit?.b).toBeCloseTo(2)
    expect(leastSquares([[1, 1]])).toBeNull()
  })

  it('rounds axes to tidy ticks', () => {
    expect(niceAxis(3, 97)).toEqual({ min: 0, max: 100, step: 20 })
    expect(niceAxis(0, 10, { min: -5 }).min).toBe(-5)
  })

  it('keeps SVG free of scripts and outside links', () => {
    expect(safeSvgValue('fill', 'none')).toBe(true)
    expect(safeSvgValue('href', '#arrow')).toBe(true)
    expect(safeSvgValue('href', 'https://x.test/a.png')).toBe(false)
    expect(safeSvgValue('fill', 'url(https://x.test)')).toBe(false)
    expect(safeSvgValue('d', 'javascript:alert(1)')).toBe(false)
  })
})

const pool = (extra: Partial<PoolQuestion>): PoolQuestion => ({
  id: 'q',
  year: 2023,
  paper: 'Exam',
  number: '1',
  marks: 4,
  stemMd: 'Stem',
  parts: [],
  topicIds: [],
  qtype: null,
  mc: {},
  sampleMd: null,
  ...extra,
})

describe('past questions in a practice paper', () => {
  it('rates difficulty from how the state went', () => {
    expect(stateDifficulty(pool({ mc: { answer: 'B', pct: { A: 10, B: 82 } } }))).toBe('easy')
    expect(stateDifficulty(pool({ stateAverage: 55 }))).toBe('medium')
    expect(stateDifficulty(pool({ stateAverage: 27 }))).toBe('hard')
    expect(stateDifficulty(pool({}))).toBeNull()
  })

  it('shows the question as crops of the original pages when it has them', () => {
    const regions = [{ page: 3, x: 0.1, y: 0.2, w: 0.8, h: 0.3 }]
    expect(cropBlock(pool({ sourceId: 's1', regions }))).toContain('```crop')
    expect(cropBlock(pool({ sourceId: 's1', regions: [] }))).toBeNull()
  })
})
