import { describe, expect, it } from 'vitest'
import { autoPlan, needWeight, type PlanSubject } from '../../src/shared/auto-plan'

// Monday 7 December 2026, local time.
const monday = new Date(2026, 11, 7).getTime()
const at = (dayOffset: number, hour: number, minute = 0): number =>
  new Date(2026, 11, 7 + dayOffset, hour, minute).getTime()

const subject = (id: string, extra: Partial<PlanSubject> = {}): PlanSubject => ({
  id,
  name: id,
  nextAssessment: null,
  weekSeconds: 0,
  ...extra,
})

describe('plan my week', () => {
  it('fills weekday evenings with two blocks and weekends with three', () => {
    const blocks = autoPlan({ weekStart: monday, now: monday, subjects: [subject('a')], busy: [] })
    expect(blocks).toHaveLength(5 * 2 + 2 * 3)
    expect(blocks[0]).toMatchObject({ startsAt: at(0, 16), endsAt: at(0, 16, 45) })
    expect(blocks[1]?.startsAt).toBe(at(0, 17))
    expect(blocks[10]?.startsAt).toBe(at(5, 10))
  })

  it('skips the past and anything already booked', () => {
    const blocks = autoPlan({
      weekStart: monday,
      now: at(4, 12),
      subjects: [subject('a')],
      busy: [{ startsAt: at(4, 16), endsAt: at(4, 17) }],
    })
    expect(blocks[0]?.startsAt).toBe(at(4, 17))
    expect(blocks.every((b) => b.startsAt >= at(4, 12))).toBe(true)
  })

  it('gives more blocks to the subject with an exam this week', () => {
    const blocks = autoPlan({
      weekStart: monday,
      now: monday,
      subjects: [subject('chem', { nextAssessment: at(3, 9) }), subject('eng')],
      busy: [],
    })
    const chem = blocks.filter((b) => b.subjectId === 'chem').length
    const eng = blocks.filter((b) => b.subjectId === 'eng').length
    expect(chem).toBeGreaterThan(eng)
    expect(eng).toBeGreaterThan(0)
  })

  it('weights by need', () => {
    expect(needWeight(subject('a', { nextAssessment: 3 * 86_400_000 }), 0, 0)).toBe(4)
    expect(needWeight(subject('a', { weekSeconds: 0 }), 0, 3600)).toBe(2)
    expect(needWeight(subject('a', { weekSeconds: 3600 }), 0, 3600)).toBe(1)
  })

  it('plans nothing without subjects', () => {
    expect(autoPlan({ weekStart: monday, now: monday, subjects: [], busy: [] })).toEqual([])
  })
})
