import { describe, expect, it } from 'vitest'
import {
  needsTime,
  percentOf,
  summarise,
  timeVsResults,
  type GradeItem,
} from '../../src/shared/results'

const item = (
  id: string,
  score: number | null,
  max: number | null,
  weight: number | null = null,
): GradeItem => ({
  id,
  score,
  max,
  weight,
})

describe('grade tracker', () => {
  it('turns a mark into a percentage, or null when unmarked', () => {
    expect(percentOf(item('a', 42, 50))).toBe(84)
    expect(percentOf(item('a', null, 50))).toBeNull()
    expect(percentOf(item('a', 5, 0))).toBeNull()
  })

  it('weights the marks so far', () => {
    const s = summarise([item('a', 80, 100, 20), item('b', 60, 100, 30), item('c', null, 100, 50)])
    // (80×20 + 60×30) / 50 = 68
    expect(s.current).toBe(68)
    expect(s.done).toBeCloseTo(0.5)
    // Unmarked items are projected at the current average.
    expect(s.projected).toBe(68)
  })

  it('counts items without a weight equally', () => {
    expect(summarise([item('a', 9, 10), item('b', 7, 10)]).current).toBe(80)
  })

  it('uses what-if scores for the items still to come', () => {
    const items = [item('a', 80, 100, 50), item('b', null, 100, 50)]
    expect(summarise(items, { b: 100 }).projected).toBe(90)
    expect(summarise(items, { b: 0 }).projected).toBe(40)
  })

  it('works out the average needed for a goal', () => {
    const items = [item('a', 70, 100, 50), item('b', null, 100, 50)]
    const s = summarise(items, {}, 80)
    expect(s.needed).toBe(90)
    expect(s.outOfReach).toBe(false)
    expect(summarise(items, {}, 90).outOfReach).toBe(true)
    expect(summarise(items, {}, 30).secured).toBe(true)
  })

  it('handles an empty tracker', () => {
    const s = summarise([], {}, 80)
    expect(s.current).toBeNull()
    expect(s.projected).toBeNull()
    expect(s.needed).toBeNull()
  })
})

describe('time and results', () => {
  it('adds up hours per subject and spots the one that needs time', () => {
    const rows = timeVsResults(
      ['bio', 'chem', 'eng'],
      [
        { subjectId: 'bio', seconds: 7200 },
        { subjectId: 'bio', seconds: 3600 },
        { subjectId: 'chem', seconds: 1800 },
        { subjectId: null, seconds: 9999 },
      ],
      { bio: 82, chem: 61, eng: null },
    )
    expect(rows).toEqual([
      { subjectId: 'bio', hours: 3, result: 82 },
      { subjectId: 'chem', hours: 0.5, result: 61 },
      { subjectId: 'eng', hours: 0, result: null },
    ])
    expect(needsTime(rows)).toBe('chem')
  })

  it('says nothing with fewer than two marked subjects', () => {
    expect(needsTime([{ subjectId: 'a', hours: 1, result: 50 }])).toBeNull()
  })
})
