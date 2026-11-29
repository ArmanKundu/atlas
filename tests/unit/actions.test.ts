import { describe, expect, it } from 'vitest'
import { actionRules, describeAction, parseActions, parseWhen } from '@shared/actions'
import { CHARACTERS, characterForHelper, teamDirectory } from '@shared/characters'

describe('assistant actions', () => {
  it('reads one action or a list, dropping bad items', () => {
    const list = parseActions(
      JSON.stringify([
        { type: 'event.add', title: 'Methods revision', start: '2026-12-01T16:00' },
        { type: 'todo.add', title: 'Chem worksheet' },
        { type: 'launch.rocket' },
        { type: 'handoff', to: 'maths', why: 'a calculus question' },
      ]),
    )
    expect(list.map((a) => a.type)).toEqual(['event.add', 'todo.add', 'handoff'])
    expect(parseActions('{"type":"note.create","title":"T","body":"B"}')).toHaveLength(1)
    expect(parseActions('not json')).toEqual([])
  })

  it('describes what tapping will do', () => {
    const [add, handoff] = parseActions(
      JSON.stringify([
        { type: 'event.add', title: 'Methods revision', start: '2026-12-01T16:00' },
        { type: 'handoff', to: 'maths' },
      ]),
    )
    expect(add && describeAction(add)).toMatch(/^Add “Methods revision” to your calendar, /)
    expect(handoff && describeAction(handoff)).toBe('Hand over to Maths')
    expect(parseWhen('nope')).toBeNull()
  })

  it('teaches the model today and the team', () => {
    const rules = actionRules(new Date(2026, 11, 1, 9), teamDirectory())
    expect(rules).toContain('Today is 2026-12-01')
    expect(rules).toContain('- Examiner (examiner)')
  })
})

describe('the team', () => {
  it('gives every helper one character', () => {
    const helpers = CHARACTERS.flatMap((c) => c.helpers)
    expect(new Set(helpers).size).toBe(helpers.length)
    expect(characterForHelper('marker').id).toBe('examiner')
    expect(characterForHelper('auto').id).toBe('atlas')
  })
})
