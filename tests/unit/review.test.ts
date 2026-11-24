import { describe, expect, it } from 'vitest'
import { dueLabel, reviewOutcome } from '../../src/shared/review'

const DAY = 86_400_000

describe('spaced review of mistakes', () => {
  it('steps 7 then 21 days, then counts as fixed', () => {
    expect(reviewOutcome(0, true, 0)).toEqual({
      status: 'open',
      reviewDue: 7 * DAY,
      reviewCount: 1,
    })
    expect(reviewOutcome(1, true, 0)).toEqual({
      status: 'open',
      reviewDue: 21 * DAY,
      reviewCount: 2,
    })
    expect(reviewOutcome(2, true, 0)).toEqual({ status: 'fixed', reviewDue: null, reviewCount: 3 })
  })

  it('treats a missing count as a first review', () => {
    expect(reviewOutcome(null, true, 0).reviewCount).toBe(1)
  })

  it('starts again tomorrow when wrong', () => {
    expect(reviewOutcome(2, false, 0)).toEqual({ status: 'open', reviewDue: DAY, reviewCount: 0 })
  })

  it('labels due dates', () => {
    expect(dueLabel(0, 10)).toBe('due now')
    expect(dueLabel(DAY, 0)).toBe('due tomorrow')
    expect(dueLabel(3 * DAY - 5, 0)).toBe('due in 3 days')
    expect(dueLabel(null, 0)).toBe('not scheduled')
  })
})
