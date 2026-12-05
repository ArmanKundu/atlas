import { describe, expect, it } from 'vitest'
import { eventColour, spareColours } from '../../src/shared/event-colour'

describe('eventColour', () => {
  it('uses the subject colour when there is one', () => {
    expect(eventColour({ title: 'Maths', kind: 'lesson', subjectColour: 'blue' })).toBe('blue')
  })

  it('makes assessments without a subject red', () => {
    expect(eventColour({ title: 'SAC', kind: 'sac' })).toBe('red')
    expect(eventColour({ title: 'Exam', kind: 'exam' })).toBe('red')
  })

  it('gives the same title the same colour, ignoring case and spacing', () => {
    const a = eventColour({ title: 'Chemistry  tuition', kind: 'event' })
    expect(eventColour({ title: 'chemistry tuition', kind: 'event' })).toBe(a)
    expect(a).not.toBe('red')
  })

  it('spreads different titles across colours', () => {
    const titles = ['Maths tuition', 'Chem tuition', 'Piano', 'Soccer', 'Bio tuition', 'Work']
    const colours = new Set(titles.map((title) => eventColour({ title, kind: 'event' })))
    expect(colours.size).toBeGreaterThan(2)
  })

  it('gives every untitled-subject event its own colour, away from subject colours', () => {
    const spare = spareColours(['Piano', 'Chemistry tuition', 'Maths tuition', 'piano'], ['purple'])
    const got = ['Piano', 'Chemistry tuition', 'Maths tuition'].map((title) =>
      eventColour({ title, kind: 'event', spare }),
    )
    expect(new Set(got).size).toBe(3)
    expect(got).not.toContain('purple')
    expect(got).not.toContain('blue')
    expect(eventColour({ title: 'Study', kind: 'study_block', spare })).toBe('blue')
  })
})
