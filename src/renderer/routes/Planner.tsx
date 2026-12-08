import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Plus,
  Repeat,
  Trash2,
  Video,
  WandSparkles,
} from 'lucide-react'
import { autoPlan } from '@shared/auto-plan'
import { eventColour, spareColours } from '@shared/event-colour'
import { expandEvents } from '@shared/recurrence'
import type { Todo } from '@shared/models'
import { Button, IconButton } from '@/design/Button'
import { EventDetails } from '@/features/planner/EventDetails'
import { EventEditor, type EditorTarget } from '@/features/planner/EventEditor'
import type { EventOccurrence } from '@/features/planner/series'
import { useToast } from '@/design/Toast'
import { db, useAction, useLive } from '@/lib/api'
import { useSubjects } from '@/lib/app-state'
import { cn } from '@/lib/cn'
import { call } from '@/lib/ipc'

const HOUR_START = 7
const HOUR_END = 22
const HOUR_PX = 52
const DAY = 86_400_000
const GROUPS = ['This week', 'This month', 'Unscheduled', 'Personal']
function startOfWeek(time: number): Date {
  const d = new Date(time)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d
}
const timeLabel = (time: number): string =>
  new Date(time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

/** Week planner (reference 4): a to-do column and a week grid that events and study blocks sit on. */
/** Marks blocks made by "Plan my week", so replanning never removes study blocks you added. */
const AUTO_PLAN_NOTE = 'Auto-planned by Atlas'
const nowMs = (): number => Date.now()

export function Planner() {
  const subjects = useSubjects()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [weekStart, setWeekStart] = useState(() => startOfWeek(Date.now()))
  const [editor, setEditor] = useState<EditorTarget | null>(null)
  const [selectedKey, setSelectedKey] = useState<string | null>(() => params.get('event'))
  const [newTodo, setNewTodo] = useState<Record<string, string>>({})
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const from = weekStart.getTime()
  const events = useLive(['calendarEvents'], () =>
    db.list('calendarEvents', { orderBy: 'startsAt' }),
  )
  const todos = useLive(['todos'], () => db.list('todos', { orderBy: 'createdAt' }))

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(from + i * DAY)), [from])
  // Repeating events appear once per date they fall on this week.
  const weekEvents = useMemo(
    () => expandEvents(events.data ?? [], from, from + 7 * DAY),
    [events.data, from],
  )
  const today = new Date()
  // A notification opens its event ("?event=<key>"); it may be in another week.
  const selected = useMemo((): EventOccurrence | null => {
    if (!selectedKey) return null
    const inWeek = weekEvents.find((e) => e.key === selectedKey)
    if (inWeek) return inWeek
    const [id, date] = selectedKey.split('@')
    const row = events.data?.find((e) => e.id === id)
    if (!row) return null
    const day = date ? new Date(`${date}T00:00:00`).getTime() : row.startsAt
    return expandEvents([row], day - DAY, day + 2 * DAY).find((e) => e.key === selectedKey) ?? null
  }, [selectedKey, weekEvents, events.data])
  // Events without a subject each get their own colour, away from the subjects' colours.
  const spare = spareColours(
    (events.data ?? [])
      .filter(
        (e) => !e.subjectId && e.kind !== 'sac' && e.kind !== 'exam' && e.kind !== 'study_block',
      )
      .map((e) => e.title),
    subjects.map((s) => s.colour),
  )
  const colourOf = (e: { title: string; kind: string; subjectId: string | null }): string => {
    const subject = subjects.find((s) => s.id === e.subjectId)
    return `var(--atlas-subject-${eventColour({ title: e.title, kind: e.kind, subjectColour: subject?.colour ?? null, spare })})`
  }
  const closeDetails = (): void => {
    setSelectedKey(null)
    if (params.get('event')) setParams({}, { replace: true })
  }

  // Auto-planned blocks still to come this week; "Plan my week" replaces these, never your own.
  const plannedAhead = weekEvents.filter(
    (e) =>
      e.source === 'planner' &&
      e.kind === 'study_block' &&
      e.notes === AUTO_PLAN_NOTE &&
      !e.done &&
      e.startsAt > nowMs(),
  )
  const planWeek = useAction(async () => {
    const now = nowMs()
    const stats = await call('stats:summary')
    const all = events.data ?? []
    for (const e of plannedAhead) await db.remove('calendarEvents', e.id)
    const removed = new Set(plannedAhead.map((e) => e.id))
    const blocks = autoPlan({
      weekStart: from,
      now,
      subjects: subjects.map((subject) => {
        const dates = [
          ...subject.examDates.map((x) => x.date),
          ...all
            .filter((e) => e.subjectId === subject.id && (e.kind === 'sac' || e.kind === 'exam'))
            .map((e) => e.startsAt),
        ].filter((d) => d >= now)
        return {
          id: subject.id,
          name: subject.name,
          nextAssessment: dates.length ? Math.min(...dates) : null,
          weekSeconds: stats.weekBySubject[subject.id] ?? 0,
        }
      }),
      busy: weekEvents.filter((e) => !removed.has(e.id) && !e.allDay),
    })
    for (const b of blocks)
      await db.create('calendarEvents', {
        title: b.title,
        kind: 'study_block',
        subjectId: b.subjectId,
        startsAt: b.startsAt,
        endsAt: b.endsAt,
        notes: AUTO_PLAN_NOTE,
        source: 'planner',
      })
    toast({
      title: blocks.length
        ? `Planned ${blocks.length} study block${blocks.length === 1 ? '' : 's'}`
        : 'No free time left this week',
      description: blocks.length
        ? 'More time goes to subjects with an assessment soon or little study so far.'
        : undefined,
      tone: blocks.length ? 'success' : undefined,
    })
  })
  const clearPlan = useAction(async () => {
    for (const e of plannedAhead) await db.remove('calendarEvents', e.id)
  })

  const openNew = (
    start: number,
    minutes = 60,
    title = '',
    kind: EventOccurrence['kind'] = 'event',
  ): void => setEditor({ mode: 'new', start, minutes, title, kind })

  const slotTime = (day: Date, clientY: number, top: number): number => {
    const minutes = Math.round((((clientY - top) / HOUR_PX) * 60) / 15) * 15
    const d = new Date(day)
    d.setHours(HOUR_START, 0, 0, 0)
    return d.getTime() + Math.max(0, minutes) * 60_000
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-end justify-between gap-4 px-8 pt-7 pb-5">
        <div>
          <h1 className="text-[1.625rem] leading-8 font-semibold tracking-[-0.02em]">
            {/* The month most of the week is in (its Thursday's). */}
            {new Date(from + 3 * DAY).toLocaleDateString(undefined, {
              month: 'long',
              year: 'numeric',
            })}
          </h1>
        </div>
        <div className="flex items-center gap-1.5">
          {plannedAhead.length ? (
            <Button
              variant="ghost"
              disabled={clearPlan.pending}
              onClick={() => void clearPlan.run()}
            >
              Clear plan
            </Button>
          ) : null}
          <Button
            disabled={planWeek.pending || subjects.length === 0}
            title={subjects.length ? undefined : 'Add a subject first'}
            icon={<WandSparkles className="size-3.5" aria-hidden />}
            onClick={() => void planWeek.run()}
          >
            {planWeek.pending ? 'Planning…' : plannedAhead.length ? 'Replan week' : 'Plan my week'}
          </Button>
          <Button onClick={() => setWeekStart(startOfWeek(Date.now()))}>Today</Button>
          <IconButton label="Previous week" onClick={() => setWeekStart(new Date(from - 7 * DAY))}>
            <ChevronLeft className="size-4" aria-hidden />
          </IconButton>
          <IconButton label="Next week" onClick={() => setWeekStart(new Date(from + 7 * DAY))}>
            <ChevronRight className="size-4" aria-hidden />
          </IconButton>
          <button
            type="button"
            aria-label="New event"
            onClick={() => {
              const d = new Date()
              d.setMinutes(0, 0, 0)
              openNew(d.getTime() + 3_600_000)
            }}
            className="ml-1 flex size-8 items-center justify-center rounded-md bg-accent text-accent-fg hover:bg-accent-hover"
          >
            <Plus className="size-4" aria-hidden />
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 border-t border-line">
        <aside className="w-[236px] shrink-0 overflow-y-auto border-r border-line p-3">
          <p className="px-1 pb-2 font-semibold text-ink">To-do</p>
          {GROUPS.map((group) => {
            const items = (todos.data ?? []).filter((t) => t.groupName === group)
            const closed = collapsed[group]
            return (
              <div key={group} className="mb-3">
                <button
                  type="button"
                  aria-expanded={!closed}
                  onClick={() => setCollapsed((c) => ({ ...c, [group]: !closed }))}
                  className="flex h-7 w-full items-center gap-1 rounded-md px-1 text-2xs font-medium text-ink-3 hover:bg-hover"
                >
                  <ChevronDown
                    className={cn('size-3.5 transition-transform', closed && '-rotate-90')}
                    aria-hidden
                  />
                  {group}
                  <span className="ml-auto tabular-nums">
                    {items.filter((t) => !t.done).length}
                  </span>
                </button>
                {closed ? null : (
                  <>
                    {items.map((todo: Todo) => (
                      <div
                        key={todo.id}
                        draggable
                        onDragStart={(e) =>
                          e.dataTransfer.setData(
                            'text/atlas-todo',
                            JSON.stringify({ id: todo.id, title: todo.title }),
                          )
                        }
                        className="group flex cursor-grab items-start gap-2 rounded-md px-1 py-1 hover:bg-hover"
                      >
                        <input
                          type="checkbox"
                          checked={todo.done}
                          aria-label={todo.title}
                          onChange={() => void db.update('todos', todo.id, { done: !todo.done })}
                          className="mt-0.5 size-3.5 accent-[var(--atlas-accent)]"
                        />
                        <span
                          className={cn(
                            'min-w-0 flex-1 leading-5',
                            todo.done && 'text-ink-3 line-through',
                          )}
                        >
                          {todo.title}
                        </span>
                        <button
                          type="button"
                          aria-label={`Delete ${todo.title}`}
                          onClick={() => void db.remove('todos', todo.id)}
                          className="hidden text-ink-3 group-hover:block hover:text-ink"
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                        </button>
                      </div>
                    ))}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        const title = (newTodo[group] ?? '').trim()
                        if (!title) return
                        void db.create('todos', { title, groupName: group })
                        setNewTodo((n) => ({ ...n, [group]: '' }))
                      }}
                    >
                      <input
                        value={newTodo[group] ?? ''}
                        onChange={(e) => setNewTodo((n) => ({ ...n, [group]: e.target.value }))}
                        placeholder="Add a task"
                        aria-label={`Add a task to ${group}`}
                        className="mt-0.5 h-7 w-full rounded-md bg-transparent px-1 text-ink outline-none placeholder:text-ink-3 focus:bg-hover"
                      />
                    </form>
                  </>
                )}
              </div>
            )
          })}
          <p className="px-1 pt-2 text-2xs text-ink-3">
            Drag a task onto the week to block out time for it.
          </p>
        </aside>

        <div className="min-w-0 flex-1 overflow-auto">
          <div className="sticky top-0 z-10 grid grid-cols-[56px_repeat(7,minmax(96px,1fr))] border-b border-line bg-surface">
            <span />
            {days.map((day) => {
              const isToday = day.toDateString() === today.toDateString()
              return (
                <div
                  key={day.getTime()}
                  className="flex items-center justify-center gap-1.5 py-2.5"
                >
                  <span className="text-2xs font-medium tracking-wide text-ink-3 uppercase">
                    {day.toLocaleDateString(undefined, { weekday: 'short' })}
                  </span>
                  <span
                    className={cn(
                      'flex size-7 items-center justify-center rounded-full text-[0.9375rem] tabular-nums',
                      isToday ? 'bg-[#f2443a] font-semibold text-white' : 'text-ink',
                    )}
                  >
                    {day.getDate()}
                  </span>
                </div>
              )
            })}
          </div>
          {weekEvents.some((e) => e.allDay) ? (
            // All-day items (homework due, exams from Capture) sit above the hours, not on them.
            <div className="grid grid-cols-[56px_repeat(7,minmax(96px,1fr))] border-b border-line">
              <span className="pt-1.5 pr-2 text-right text-2xs text-ink-3">all day</span>
              {days.map((day) => {
                const from = new Date(day).setHours(0, 0, 0, 0)
                return (
                  <div
                    key={day.getTime()}
                    className="flex flex-col gap-0.5 border-l border-line p-0.5"
                  >
                    {weekEvents
                      .filter((e) => e.allDay && e.startsAt >= from && e.startsAt < from + DAY)
                      .map((event) => {
                        const colour = colourOf(event)
                        return (
                          <button
                            key={event.key}
                            type="button"
                            onClick={() => setSelectedKey(event.key)}
                            style={{
                              background: `color-mix(in srgb, ${colour} 22%, var(--atlas-surface))`,
                              color: `color-mix(in srgb, ${colour} 70%, var(--atlas-ink))`,
                            }}
                            className={cn(
                              'truncate rounded-md px-2 py-0.5 text-left text-2xs font-semibold hover:brightness-[0.97]',
                              event.done && 'line-through opacity-55',
                            )}
                          >
                            {event.title}
                          </button>
                        )
                      })}
                  </div>
                )
              })}
            </div>
          ) : null}
          <div className="grid grid-cols-[56px_repeat(7,minmax(96px,1fr))]">
            <div>
              {Array.from({ length: HOUR_END - HOUR_START }, (_, i) => (
                <div
                  key={i}
                  style={{ height: HOUR_PX }}
                  className="pr-2 text-right text-2xs text-ink-3"
                >
                  <span className="relative -top-2">
                    {new Date(2000, 0, 1, HOUR_START + i).toLocaleTimeString(undefined, {
                      hour: 'numeric',
                    })}
                  </span>
                </div>
              ))}
            </div>
            {days.map((day) => {
              const dayStart = new Date(day).setHours(HOUR_START, 0, 0, 0)
              const dayEnd = new Date(day).setHours(HOUR_END, 0, 0, 0)
              return (
                <div
                  key={day.getTime()}
                  className={cn(
                    'relative border-l border-line',
                    day.toDateString() === today.toDateString() && 'bg-accent/[0.035]',
                  )}
                  style={{
                    height: (HOUR_END - HOUR_START) * HOUR_PX,
                    backgroundImage:
                      'linear-gradient(to bottom, var(--atlas-line) 1px, transparent 1px)',
                    backgroundSize: `100% ${HOUR_PX}px`,
                  }}
                  onDoubleClick={(e) =>
                    openNew(slotTime(day, e.clientY, e.currentTarget.getBoundingClientRect().top))
                  }
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    const data = e.dataTransfer.getData('text/atlas-todo')
                    if (!data) return
                    const todo = JSON.parse(data) as { title: string }
                    openNew(
                      slotTime(day, e.clientY, e.currentTarget.getBoundingClientRect().top),
                      45,
                      todo.title,
                      'study_block',
                    )
                  }}
                >
                  {day.toDateString() === today.toDateString() &&
                  today.getTime() > dayStart &&
                  today.getTime() < dayEnd ? (
                    // The current time, as a red line across today (Notion Calendar style).
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 z-[5] h-0.5 bg-[#f2443a]"
                      style={{ top: ((today.getTime() - dayStart) / 3_600_000) * HOUR_PX }}
                    >
                      <span className="absolute -top-1 -left-1.5 size-2.5 rounded-full bg-[#f2443a]" />
                    </div>
                  ) : null}
                  {weekEvents
                    .filter((e) => !e.allDay && e.startsAt < dayEnd && e.endsAt > dayStart)
                    .map((event) => {
                      const top =
                        ((Math.max(event.startsAt, dayStart) - dayStart) / 3_600_000) * HOUR_PX
                      const height = Math.max(
                        22,
                        ((Math.min(event.endsAt, dayEnd) - Math.max(event.startsAt, dayStart)) /
                          3_600_000) *
                          HOUR_PX -
                          2,
                      )
                      const colour = colourOf(event)
                      return (
                        <button
                          key={event.key}
                          type="button"
                          onClick={() => setSelectedKey(event.key)}
                          onDoubleClick={(e) => e.stopPropagation()}
                          style={{
                            top,
                            height,
                            background: `color-mix(in srgb, ${colour} 22%, var(--atlas-surface))`,
                            borderLeftColor: colour,
                          }}
                          className={cn(
                            'absolute right-1 left-1 overflow-hidden rounded-md border-l-[3px] px-2 py-1 text-left transition-[filter] hover:brightness-[0.97]',
                            event.done && 'opacity-55',
                          )}
                        >
                          <span
                            className="flex items-center gap-1 truncate text-2xs font-semibold"
                            style={{ color: `color-mix(in srgb, ${colour} 70%, var(--atlas-ink))` }}
                          >
                            {event.series ? (
                              <Repeat className="size-2.5 shrink-0 opacity-70" aria-hidden />
                            ) : null}
                            <span className="truncate">{event.title}</span>
                          </span>
                          {height > 34 ? (
                            <span className="flex items-center gap-1 truncate text-2xs text-ink-2">
                              {timeLabel(event.startsAt)} to {timeLabel(event.endsAt)}
                              {event.url ? (
                                <Video className="size-3 shrink-0" aria-label="Online" />
                              ) : null}
                              {event.location ? (
                                <MapPin className="size-3 shrink-0" aria-label="In person" />
                              ) : null}
                            </span>
                          ) : null}
                        </button>
                      )
                    })}
                </div>
              )
            })}
          </div>
          <p className="px-4 py-3 text-2xs text-ink-3">
            Double-click an empty slot to add something.
          </p>
        </div>
      </div>

      <EventDetails
        event={selected}
        colour={selected ? colourOf(selected) : 'var(--atlas-accent)'}
        subjectName={subjects.find((s) => s.id === selected?.subjectId)?.name ?? null}
        onClose={closeDetails}
        onEdit={(event) => {
          closeDetails()
          setEditor({ mode: 'edit', event })
        }}
      />
      <EventEditor target={editor} onClose={() => setEditor(null)} />
    </div>
  )
}
