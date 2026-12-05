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

const ExamCreate = z.object({
  type: z.literal('exam.create'),
  /** Subject name, as the student calls it ("Methods", "Chemistry"). */
  subject: z.string().min(1).max(80),
  /** Which paper when the subject has more than one ("Exam 1", "Exam 2"). */
  paper: z.string().max(40).optional(),
  topics: z.array(z.string().min(1).max(120)).max(20).optional(),
  concepts: z.string().max(500).optional(),
  difficulty: z.enum(['easier', 'exam', 'harder']).optional(),
  length: z.enum(['full', 'half', 'custom']).optional(),
  minutes: z.number().int().min(5).max(300).optional(),
  marks: z.number().int().min(1).max(200).optional(),
  mc: z.number().int().min(0).max(60).optional(),
  figures: z.enum(['any', 'more', 'none']).optional(),
  styles: z.array(z.string().max(20)).max(8).optional(),
  sources: z.enum(['past', 'new', 'mix']).optional(),
})

/** Builder link for an exam.create action, once its subject is resolved to an id. */
export function examBuilderLink(a: z.infer<typeof ExamCreate>, subjectId: string): string {
  const q = new URLSearchParams({ subject: subjectId, go: '1' })
  if (a.paper) q.set('paper', a.paper)
  if (a.topics?.length) q.set('topics', a.topics.join('|'))
  if (a.concepts) q.set('concepts', a.concepts)
  if (a.difficulty) q.set('difficulty', a.difficulty)
  if (a.length) q.set('length', a.length)
  if (a.minutes) q.set('minutes', String(a.minutes))
  if (a.marks) q.set('marks', String(a.marks))
  if (a.mc !== undefined) q.set('mc', String(a.mc))
  if (a.figures) q.set('figures', a.figures)
  if (a.styles?.length) q.set('styles', a.styles.join('|'))
  if (a.sources) q.set('sources', a.sources)
  return `/exam-builder?${q.toString()}`
}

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
  ExamCreate,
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
    case 'exam.create': {
      const bits = [
        a.paper,
        a.length === 'half' ? 'half paper' : a.length === 'full' ? 'full paper' : null,
        a.minutes ? `${a.minutes} min` : null,
        a.difficulty === 'harder' ? 'harder' : a.difficulty === 'easier' ? 'easier' : null,
        a.topics?.length
          ? a.topics.slice(0, 3).join(', ') + (a.topics.length > 3 ? '…' : '')
          : null,
      ].filter(Boolean)
      return `Make a ${a.subject} practice exam with solutions${bits.length ? ` (${bits.join(' · ')})` : ''}`
    }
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
Types: event.add {title,start,end?,kind: lesson|sac|exam|due|event|study_block,notes?}; event.move {title (of an existing event), start, end?}; todo.add {title,due?}; cards.create {cards:[{front,back}]}; exam.create {subject, paper?: "Exam 1"|"Exam 2", topics?: [topic names], concepts?, difficulty?: easier|exam|harder, length?: full|half|custom, minutes?, marks?, mc? (multiple-choice count), figures?: any|more|none, styles?: [context|multistep|data|calc|explain|proof|sketch|unfamiliar], sources?: past|new|mix} (builds a practice exam laid out like the VCAA paper, with a full solutions and marking guide; use it whenever the student asks for an exam, test, practice paper or set of exam questions, instead of writing the exam in the chat); handoff {to, why} (pass the student to a better-suited specialist).
Times are local, written YYYY-MM-DDTHH:MM. Today is ${today} (${now.toLocaleDateString('en-AU', { weekday: 'long' })}). Planner events get a reminder 10 minutes before (SACs and exams the day before and an hour before), so a "remind me" is an event.add.
Say in one line what the card will do; never claim it is done. When planning around school, keep lessons, tutoring and other commitments from the schedule clear.
The team (refer the student on with a handoff when another specialist fits better):
${team}`
}
