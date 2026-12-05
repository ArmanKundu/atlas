import { useState } from 'react'
import { useNavigate } from 'react-router'
import {
  CalendarPlus,
  CalendarClock,
  Check,
  FileText,
  ListPlus,
  Layers,
  NotebookPen,
  Undo2,
} from 'lucide-react'
import {
  describeAction,
  examBuilderLink,
  parseActions,
  parseWhen,
  type AtlasAction,
} from '@shared/actions'
import type { Subject } from '@shared/models'
import { character } from '@shared/characters'
import { Button } from '@/design/Button'
import { useToast } from '@/design/Toast'
import { db } from '@/lib/api'
import { AgentAvatar } from './AgentAvatar'

const HOUR = 3_600_000

/** Fired when the student accepts a handoff; the chat switches who is answering. */
export const HANDOFF_EVENT = 'atlas:handoff'

type Undo = () => Promise<void>

/** Does one action and returns how to take it back, or a message when it can't be done. */
async function run(a: AtlasAction): Promise<Undo | string> {
  switch (a.type) {
    case 'event.add': {
      const start = parseWhen(a.start)
      if (start === null) return 'That time could not be read.'
      const row = await db.create('calendarEvents', {
        title: a.title,
        startsAt: start,
        endsAt: parseWhen(a.end) ?? start + HOUR,
        kind: a.kind,
        notes: a.notes ?? null,
        source: 'planner',
      })
      return () => db.remove('calendarEvents', row.id)
    }
    case 'event.move': {
      const start = parseWhen(a.start)
      if (start === null) return 'That time could not be read.'
      const needle = a.title.toLowerCase()
      const events = await db.list('calendarEvents', { orderBy: 'startsAt' })
      const now = Date.now()
      const matches = events.filter((e) => e.title.toLowerCase().includes(needle))
      const target =
        matches.find((e) => e.startsAt >= now - HOUR) ?? matches[matches.length - 1] ?? null
      if (!target) return `No event called “${a.title}” in your calendar.`
      const before = { startsAt: target.startsAt, endsAt: target.endsAt }
      const length = target.endsAt - target.startsAt
      await db.update('calendarEvents', target.id, {
        startsAt: start,
        endsAt: parseWhen(a.end) ?? start + length,
      })
      return () => db.update('calendarEvents', target.id, before).then(() => undefined)
    }
    case 'todo.add': {
      const row = await db.create('todos', { title: a.title, dueAt: parseWhen(a.due) })
      return () => db.remove('todos', row.id)
    }
    case 'note.create': {
      const row = await db.create('notes', { title: a.title, bodyMd: a.body })
      return () => db.remove('notes', row.id)
    }
    case 'cards.create': {
      const rows = await Promise.all(
        a.cards.map((c) =>
          db.create('flashcards', { frontMd: c.front, backMd: c.back, origin: 'ai' }),
        ),
      )
      return async () => {
        await Promise.all(rows.map((r) => db.remove('flashcards', r.id)))
      }
    }
    case 'exam.create': {
      const subjects = (await db.list('subjects')) as Subject[]
      const want = a.subject.toLowerCase()
      const short = (name: string): string =>
        name
          .toLowerCase()
          .replace(/^mathematical\s+/, '')
          .replace(/\s+mathematics$/, '')
      const match =
        subjects.find((s) => s.name.toLowerCase() === want) ??
        subjects.find((s) => short(s.name) === short(want)) ??
        subjects.find((s) => s.name.toLowerCase().includes(want) || want.includes(short(s.name)))
      if (!match) return `Add ${a.subject} to your subjects first, then ask again.`
      window.location.hash = `#${examBuilderLink(a, match.id)}`
      return async () => undefined
    }
    case 'handoff': {
      const who = character(a.to)
      window.dispatchEvent(new CustomEvent(HANDOFF_EVENT, { detail: who.helpers[0] ?? null }))
      return async () => undefined
    }
  }
}

const ICON = {
  'event.add': CalendarPlus,
  'event.move': CalendarClock,
  'todo.add': ListPlus,
  'note.create': NotebookPen,
  'cards.create': Layers,
  'exam.create': FileText,
} as const

const WHERE: Partial<Record<AtlasAction['type'], string>> = {
  'event.add': '/planner',
  'event.move': '/planner',
  'todo.add': '/planner',
  'cards.create': '/flashcards',
  'exam.create': '/exam-builder',
}

function ActionRow({ action }: { action: AtlasAction }) {
  const toast = useToast()
  const navigate = useNavigate()
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const [undo, setUndo] = useState<Undo | null>(null)
  const go = async (): Promise<void> => {
    setState('busy')
    try {
      const result = await run(action)
      if (typeof result === 'string') {
        toast({ title: result, tone: 'info' })
        setState('idle')
        return
      }
      setUndo(() => result)
      setState('done')
    } catch {
      toast({ title: 'That didn’t work. Try again.', tone: 'info' })
      setState('idle')
    }
  }
  const back = async (): Promise<void> => {
    if (!undo) return
    await undo()
    setUndo(null)
    setState('idle')
  }
  const where = WHERE[action.type]
  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      {action.type === 'handoff' ? (
        <AgentAvatar id={action.to} size={22} />
      ) : (
        (() => {
          const Icon = ICON[action.type]
          return <Icon className="size-4 shrink-0 text-blue" aria-hidden />
        })()
      )}
      <p className="min-w-0 flex-1 text-ink">{describeAction(action)}</p>
      {state === 'done' ? (
        <div className="flex items-center gap-1">
          <span className="flex items-center gap-1 text-2xs font-medium text-success">
            <Check className="size-3.5" aria-hidden /> Done
          </span>
          {where ? (
            <Button size="sm" variant="ghost" onClick={() => void navigate(where)}>
              Open
            </Button>
          ) : null}
          {action.type === 'handoff' || action.type === 'exam.create' ? null : (
            <Button
              size="sm"
              variant="ghost"
              icon={<Undo2 className="size-3.5" aria-hidden />}
              onClick={() => void back()}
            >
              Undo
            </Button>
          )}
        </div>
      ) : (
        <Button
          size="sm"
          variant="primary"
          disabled={state === 'busy'}
          onPointerDown={() => void (state === 'idle' && go())}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') void go()
          }}
        >
          {action.type === 'handoff'
            ? 'Switch'
            : action.type === 'exam.create'
              ? 'Make it'
              : 'Do it'}
        </Button>
      )}
    </div>
  )
}

/** The assistant's proposed actions, one row each. Nothing happens until the student taps. */
export function ActionCard({ code }: { code: string }) {
  const actions = parseActions(code)
  if (!actions.length) return null
  return (
    <div className="my-2 divide-y divide-line overflow-hidden rounded-xl bg-surface shadow-pill">
      {actions.map((a, i) => (
        <ActionRow key={i} action={a} />
      ))}
    </div>
  )
}
