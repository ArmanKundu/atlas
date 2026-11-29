import { z } from 'zod'
import { CHARACTERS } from './characters'

/**
 * Things the assistant can do, not just say. The model writes an `atlas-action` fenced block;
 * the chat shows it as a card and the student taps once to do it (and can undo). Nothing runs
 * without that tap (D-059).
 */

const when = z.string().min(8).max(40)

const EventAdd = z.object({
  type: z.literal('event.add'),
  title: z.string().min(1).max(200),
  start: when,
  end: when.optional(),
  kind: z.enum(['lesson', 'sac', 'exam', 'due', 'event', 'study_block']).default('event'),
  notes: z.string().max(2000).optional(),
})

const EventMove = z.object({
  type: z.literal('event.move'),
  /** Title (or part of it) of the event to move; the nearest upcoming match is used. */
  title: z.string().min(1).max(200),
  start: when,
  end: when.optional(),
})

const TodoAdd = z.object({
  type: z.literal('todo.add'),
  title: z.string().min(1).max(200),
  due: when.optional(),
})

const NoteCreate = z.object({
  type: z.literal('note.create'),
  title: z.string().min(1).max(200),
  body: z.string().min(1).max(20_000),
})

const CardsCreate = z.object({
  type: z.literal('cards.create'),
  cards: z
    .array(z.object({ front: z.string().min(1).max(2000), back: z.string().min(1).max(4000) }))
    .min(1)
    .max(60),
})

const Handoff = z.object({
  type: z.literal('handoff'),
  to: z.enum(CHARACTERS.map((c) => c.id) as [string, ...string[]]),
  why: z.string().max(200).optional(),
})

export const AtlasActionSchema = z.discriminatedUnion('type', [
  EventAdd,
  EventMove,
  TodoAdd,
  NoteCreate,
  CardsCreate,
  Handoff,
])
export type AtlasAction = z.infer<typeof AtlasActionSchema>

/** Reads an `atlas-action` block: one action or a list. Bad items are dropped, not fatal. */
export function parseActions(code: string): AtlasAction[] {
  let raw: unknown
  try {
    raw = JSON.parse(code)
  } catch {
    return []
  }
  const list = Array.isArray(raw) ? raw : [raw]
  return list.flatMap((item) => {
    const parsed = AtlasActionSchema.safeParse(item)
    return parsed.success ? [parsed.data] : []
  })
}

/** A local date-time ("2026-12-01T15:30") to epoch ms; null when unreadable. */
export function parseWhen(value: string | undefined): number | null {
  if (!value) return null
  const t = Date.parse(value)
  return Number.isFinite(t) ? t : null
}

const fmt = (ms: number): string =>
  new Date(ms).toLocaleString('en-AU', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })

/** A short sentence for the card: what tapping will do. */
export function describeAction(a: AtlasAction): string {
  switch (a.type) {
    case 'event.add': {
      const start = parseWhen(a.start)
      return `Add “${a.title}” to your calendar${start ? `, ${fmt(start)}` : ''}`
    }
    case 'event.move': {
      const start = parseWhen(a.start)
      return `Move “${a.title}”${start ? ` to ${fmt(start)}` : ''}`
    }
    case 'todo.add': {
      const due = parseWhen(a.due)
      return `Add to-do “${a.title}”${due ? `, due ${fmt(due)}` : ''}`
    }
    case 'note.create':
      return `Save a note: “${a.title}”`
    case 'cards.create':
      return `Make ${a.cards.length} flashcard${a.cards.length === 1 ? '' : 's'}`
    case 'handoff': {
      const who = CHARACTERS.find((c) => c.id === a.to)
      return `Hand over to ${who?.name ?? a.to}${a.why ? `: ${a.why}` : ''}`
    }
  }
}

/** System-prompt rules that teach the model to act. */
export function actionRules(now: Date, team: string): string {
  const today = now.toLocaleDateString('en-CA')
  return `

Actions: you can change the student's Atlas, not just advise. When the student asks you to schedule, move, remind, plan, save or make something (or clearly would want it done), add ONE fenced block at the end of your reply; Atlas shows it as a card and the student taps to do it.
\`\`\`atlas-action
[{"type": "event.add", "title": "Methods revision: integration", "start": "${today}T16:00", "end": "${today}T17:00", "kind": "study_block"},
 {"type": "todo.add", "title": "Finish Chem worksheet 6", "due": "${today}T20:00"}]
\`\`\`
Types: event.add {title,start,end?,kind: lesson|sac|exam|due|event|study_block,notes?}; event.move {title (of an existing event), start, end?}; todo.add {title,due?}; note.create {title, body (Markdown)}; cards.create {cards:[{front,back}]}; handoff {to, why} (pass the student to a better-suited specialist).
Times are local, written YYYY-MM-DDTHH:MM. Today is ${today} (${now.toLocaleDateString('en-AU', { weekday: 'long' })}). Planner events get a reminder 10 minutes before (SACs and exams the day before and an hour before), so a "remind me" is an event.add.
Say in one line what the card will do; never claim it is done. When planning around school, keep lessons, tutoring and other commitments from the schedule clear.
The team (refer the student on with a handoff when another specialist fits better):
${team}`
}
