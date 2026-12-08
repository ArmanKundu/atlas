import { describe, expect, it } from 'vitest'
import {
  DEFAULT_TAGS,
  acceleratorFrom,
  cardReminders,
  dayStart,
  digestLine,
  dueLabel,
  extractJson,
  fallbackSort,
  guessSubject,
  guessTag,
  localDateKey,
  parseDue,
  parseSortReply,
  plannerGroup,
  readTags,
} from '../../src/shared/captures'

// Monday 7 December 2026, 10:00 local time.
const NOW = new Date(2026, 11, 7, 10, 0, 0).getTime()
const key = (t: number | null): string | null => (t === null ? null : localDateKey(t))

const subjects = [
  { id: 's-spec', name: 'Specialist Mathematics' },
  { id: 's-meth', name: 'Mathematical Methods' },
  { id: 's-chem', name: 'Chemistry' },
  { id: 's-eng', name: 'English' },
  { id: 's-acc', name: 'Accounting' },
]

describe('parseDue', () => {
  it('reads today and tomorrow', () => {
    expect(key(parseDue('hand in prac report today', NOW).dueAt)).toBe('2026-12-07')
    expect(key(parseDue('methods ex 4B tmrw', NOW).dueAt)).toBe('2026-12-08')
  })

  it('reads weekdays as the next one, and the same weekday as a week away', () => {
    expect(key(parseDue('essay due thursday', NOW).dueAt)).toBe('2026-12-10')
    expect(key(parseDue('essay due fri', NOW).dueAt)).toBe('2026-12-11')
    expect(key(parseDue('prac mon', NOW).dueAt)).toBe('2026-12-14')
  })

  it('treats "next fri" as the Friday of next week', () => {
    expect(key(parseDue('sac next fri', NOW).dueAt)).toBe('2026-12-18')
  })

  it('reads "in N days/weeks", end of week and next week', () => {
    expect(key(parseDue('test in 3 days', NOW).dueAt)).toBe('2026-12-10')
    expect(key(parseDue('project in 2 weeks', NOW).dueAt)).toBe('2026-12-21')
    expect(key(parseDue('finish by end of week', NOW).dueAt)).toBe('2026-12-11')
    expect(key(parseDue('due next week', NOW).dueAt)).toBe('2026-12-14')
  })

  it('reads dates, day first, rolling into next year when already past', () => {
    expect(key(parseDue('sac 12/12', NOW).dueAt)).toBe('2026-12-12')
    expect(key(parseDue('sac 12 dec', NOW).dueAt)).toBe('2026-12-12')
    expect(key(parseDue('sac dec 12th', NOW).dueAt)).toBe('2026-12-12')
    expect(key(parseDue('exam 3 mar', NOW).dueAt)).toBe('2027-03-03')
    expect(parseDue('thing 31/02', NOW).dueAt).toBeNull()
  })

  it('reads a time and marks the date as timed', () => {
    const due = parseDue('chem prac report fri by 3pm', NOW)
    expect(key(due.dueAt)).toBe('2026-12-11')
    expect(due.allDay).toBe(false)
    expect(new Date(due.dueAt as number).getHours()).toBe(15)
    expect(due.rest).toBe('chem prac report')
  })

  it('stores a day with no time at noon and as all day', () => {
    const due = parseDue('read ch 4 tomorrow', NOW)
    expect(due.allDay).toBe(true)
    expect(new Date(due.dueAt as number).getHours()).toBe(12)
  })

  it('takes the date words out and tidies what is left', () => {
    expect(parseDue('Specialist chapters 4, 5, 6 due thursday', NOW).rest).toBe(
      'Specialist chapters 4, 5, 6',
    )
    expect(parseDue('no date here', NOW)).toMatchObject({ dueAt: null, rest: 'no date here' })
  })
})

describe('guessSubject and guessTag', () => {
  it('matches whole words and short forms, but not when two subjects fit', () => {
    expect(guessSubject('chem prac report', subjects)).toBe('s-chem')
    expect(guessSubject('spec chapters 4 5 6', subjects)).toBe('s-spec')
    expect(guessSubject('methods ex 4B', subjects)).toBe('s-meth')
    expect(guessSubject('maths homework', subjects)).toBeNull()
    expect(guessSubject('buy milk', subjects)).toBeNull()
  })

  it('picks a tag from keywords and falls back to other', () => {
    expect(guessTag('methods SAC friday', DEFAULT_TAGS)).toBe('exam')
    expect(guessTag('tuition at 4:30', DEFAULT_TAGS)).toBe('tuition')
    expect(guessTag('finish worksheet 3', DEFAULT_TAGS)).toBe('homework')
    expect(guessTag('call grandma', DEFAULT_TAGS)).toBe('other')
  })
})

describe('fallbackSort', () => {
  it('makes one card per line with a date, tag and subject', () => {
    const cards = fallbackSort('chem prac report due fri\nspec ex 4B tomorrow\n\n', {
      now: NOW,
      tags: DEFAULT_TAGS,
      subjects,
    })
    expect(cards).toHaveLength(2)
    expect(cards[0]).toMatchObject({
      title: 'Chem prac report',
      tag: 'homework',
      subjectId: 's-chem',
    })
    expect(key(cards[0]?.dueAt ?? null)).toBe('2026-12-11')
    expect(cards[1]).toMatchObject({ subjectId: 's-spec' })
    expect(key(cards[1]?.dueAt ?? null)).toBe('2026-12-08')
  })
})

describe('parseSortReply', () => {
  const ctx = { tags: DEFAULT_TAGS, subjects }

  it('turns the model reply into cards, mapping names to ids and dates to noon', () => {
    const reply = `Here you go:\n\`\`\`json\n${JSON.stringify({
      items: [
        {
          title: 'do specialist chapters 4, 5, 6 and review',
          tag: 'homework',
          subject: 'specialist mathematics',
          due: '2026-12-10',
          time: null,
          subtasks: ['Chapter 4', 'Chapter 5', 'Chapter 6', 'Review'],
          notes: '',
        },
      ],
    })}\n\`\`\``
    const cards = parseSortReply(reply, ctx)
    expect(cards).toHaveLength(1)
    expect(cards?.[0]).toMatchObject({
      title: 'Do specialist chapters 4, 5, 6 and review',
      tag: 'homework',
      subjectId: 's-spec',
      allDay: true,
    })
    expect(key(cards?.[0]?.dueAt ?? null)).toBe('2026-12-10')
    expect(cards?.[0]?.subtasks).toHaveLength(4)
    expect(cards?.[0]?.subtasks[0]).toEqual({ text: 'Chapter 4', done: false })
  })

  it('keeps a time, falls back for unknown tags, and drops impossible dates', () => {
    const cards = parseSortReply(
      JSON.stringify({
        items: [
          { title: 'a', tag: 'nonsense', due: '2026-12-11', time: '15:30' },
          { title: 'b', tag: 'exam', due: '2026-02-31' },
        ],
      }),
      ctx,
    )
    expect(cards?.[0]).toMatchObject({ tag: 'other', allDay: false })
    expect(new Date(cards?.[0]?.dueAt ?? 0).getHours()).toBe(15)
    expect(cards?.[1]?.dueAt).toBeNull()
  })

  it('returns null for replies it cannot use', () => {
    expect(parseSortReply('sorry, I cannot do that', ctx)).toBeNull()
    expect(parseSortReply('{"items":[]}', ctx)).toBeNull()
    expect(parseSortReply('{"items":[{"title":""}]}', ctx)).toBeNull()
  })

  it('extracts JSON from a fenced or chatty reply', () => {
    expect(extractJson('ok {"a":1} thanks')).toEqual({ a: 1 })
    expect(extractJson('no json')).toBeNull()
  })
})

describe('due labels and planner groups', () => {
  it('labels how far away a date is', () => {
    expect(dueLabel(null, NOW).tone).toBe('none')
    expect(
      dueLabel(parseDue('x yesterday', NOW).dueAt ?? dayStart(NOW) - 86_400_000, NOW).tone,
    ).toBe('overdue')
    expect(dueLabel(new Date(2026, 11, 7, 12).getTime(), NOW)).toEqual({
      text: 'Due today',
      tone: 'today',
    })
    expect(dueLabel(new Date(2026, 11, 8, 12).getTime(), NOW).text).toBe('Due tomorrow')
    expect(dueLabel(new Date(2026, 11, 11, 12).getTime(), NOW).tone).toBe('soon')
    expect(dueLabel(new Date(2026, 11, 25, 12).getTime(), NOW).tone).toBe('later')
  })

  it('files a card under the right planner group', () => {
    expect(plannerGroup(null, NOW)).toBe('Unscheduled')
    expect(plannerGroup(new Date(2026, 11, 10, 12).getTime(), NOW)).toBe('This week')
    expect(plannerGroup(new Date(2026, 11, 25, 12).getTime(), NOW)).toBe('This month')
    expect(plannerGroup(new Date(2027, 2, 1, 12).getTime(), NOW)).toBe('Unscheduled')
  })
})

describe('cardReminders and digestLine', () => {
  const card = (over: Partial<Parameters<typeof cardReminders>[0][number]> = {}) => ({
    id: 'c1',
    title: 'Specialist ch 4-6',
    dueAt: new Date(2026, 11, 10, 12).getTime(),
    allDay: true,
    done: false,
    archived: false,
    ...over,
  })

  it('fires the evening before and the morning of, at the chosen times', () => {
    const from = new Date(2026, 11, 8).getTime()
    const to = new Date(2026, 11, 11).getTime()
    const got = cardReminders([card()], from, to)
    expect(got.map((r) => [r.key, r.body])).toEqual([
      ['c1:eve', 'Due tomorrow'],
      ['c1:morn', 'Due today'],
    ])
    expect(new Date(got[0]?.at ?? 0).getHours()).toBe(18)
    expect(new Date(got[1]?.at ?? 0).getHours()).toBe(7)
    expect(new Date(got[1]?.at ?? 0).getMinutes()).toBe(30)
    const custom = cardReminders([card()], from, to, { evening: '20:15', morning: '06:00' })
    expect(new Date(custom[0]?.at ?? 0).getHours()).toBe(20)
    expect(new Date(custom[0]?.at ?? 0).getMinutes()).toBe(15)
  })

  it('adds an hour-before reminder for timed cards', () => {
    const timed = card({ allDay: false, dueAt: new Date(2026, 11, 10, 15).getTime() })
    const got = cardReminders(
      [timed],
      new Date(2026, 11, 10, 8).getTime(),
      new Date(2026, 11, 10, 16).getTime(),
    )
    expect(got.map((r) => r.key)).toEqual(['c1:hour'])
  })

  it('stays quiet for done, archived and undated cards, and outside the window', () => {
    const from = new Date(2026, 11, 8).getTime()
    const to = new Date(2026, 11, 11).getTime()
    expect(
      cardReminders(
        [card({ done: true }), card({ archived: true }), card({ dueAt: null })],
        from,
        to,
      ),
    ).toEqual([])
    expect(cardReminders([card()], from, from + 1000)).toEqual([])
  })

  it('writes a digest of what is overdue, due today and due tomorrow', () => {
    const at = (d: number): number => new Date(2026, 11, d, 12).getTime()
    expect(
      digestLine(
        [
          card({ id: 'a', dueAt: at(6) }),
          card({ id: 'b', dueAt: at(7) }),
          card({ id: 'c', dueAt: at(7) }),
          card({ id: 'd', dueAt: at(8) }),
        ],
        NOW,
      ),
    ).toBe('1 overdue, 2 due today, 1 due tomorrow')
    expect(digestLine([card({ dueAt: at(20) })], NOW)).toBeNull()
  })
})

describe('readTags', () => {
  it('keeps valid saved tags and falls back to the defaults for damaged ones', () => {
    expect(readTags([{ id: 'sac', label: 'SAC', colour: '#aabbcc' }])).toHaveLength(1)
    expect(readTags('nonsense')).toEqual(DEFAULT_TAGS)
    expect(readTags([{ id: 'x', label: 'X', colour: 'red' }])).toEqual(DEFAULT_TAGS)
  })
})

describe('acceleratorFrom', () => {
  const press = (
    code: string,
    mods: Partial<Record<'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey', boolean>> = {},
  ) => ({
    code,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    ...mods,
  })

  it('builds an accelerator from modifiers and a key', () => {
    expect(acceleratorFrom(press('Space', { altKey: true }), true)).toBe('Alt+Space')
    expect(acceleratorFrom(press('KeyN', { ctrlKey: true, shiftKey: true }), true)).toBe(
      'Control+Shift+N',
    )
    expect(acceleratorFrom(press('Digit4', { metaKey: true, shiftKey: true }), true)).toBe(
      'Shift+Command+4',
    )
    expect(acceleratorFrom(press('KeyK', { metaKey: true }), false)).toBe('Super+K')
  })

  it('refuses keys that would steal normal typing', () => {
    expect(acceleratorFrom(press('KeyA'), true)).toBeNull()
    expect(acceleratorFrom(press('KeyA', { shiftKey: true }), true)).toBeNull()
    expect(acceleratorFrom(press('Semicolon', { altKey: true }), true)).toBeNull()
    expect(acceleratorFrom(press('ShiftLeft', { shiftKey: true }), true)).toBeNull()
  })

  it('lets function keys stand alone', () => {
    expect(acceleratorFrom(press('F9'), true)).toBe('F9')
  })
})
