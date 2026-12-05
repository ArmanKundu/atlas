import { useState } from 'react'
import { CalendarClock, MapPin, Pencil, Repeat, Trash2, Video } from 'lucide-react'
import { describeRecurrence } from '@shared/recurrence'
import { Button } from '@/design/Button'
import { Dialog } from '@/design/Dialog'
import { useAction, useLive } from '@/lib/api'
import { call } from '@/lib/ipc'
import { deleteEvent, KIND_LABELS, type EventOccurrence, type Scope } from './series'

const time = (t: number): string =>
  new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

/** The Compass lesson at the same time as a class, with its plan, if Compass is connected. */
function useLessonPlan(event: EventOccurrence | null) {
  const lessons = useLive(['compass'], () =>
    call('compass:lessons').catch(() => ({ lessons: [] as never[] })),
  )
  if (!event || event.kind !== 'lesson') return null
  return (
    lessons.data?.lessons.find(
      (l) => Math.abs(Date.parse(l.start) - event.startsAt) < 10 * 60_000,
    ) ?? null
  )
}

/**
 * What a planner event is, at a glance: when, where (Join for an online class, Maps for an
 * address), how it repeats, the teacher's lesson plan for a school class, and its notes.
 */
export function EventDetails({
  event,
  colour,
  subjectName,
  onClose,
  onEdit,
}: {
  event: EventOccurrence | null
  colour: string
  subjectName: string | null
  onClose: () => void
  onEdit: (event: EventOccurrence) => void
}) {
  const lesson = useLessonPlan(event)
  const [asking, setAsking] = useState(false)
  const [fullPlan, setFullPlan] = useState(false)
  const remove = useAction(async (scope: Scope) => {
    if (!event) return
    await deleteEvent(event, scope)
    setAsking(false)
    onClose()
  })
  if (!event) return null
  const fromSchool = event.source === 'compass_ical' || event.source === 'compass_adapter'
  const plan = lesson?.planText?.trim() ?? ''
  const open = (url: string): void => void call('shell:openExternal', { url })

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) {
          setAsking(false)
          onClose()
        }
      }}
      title={event.title}
      width={520}
      footer={
        asking ? (
          <>
            <span className="mr-auto text-ink-2">Delete which?</span>
            <Button variant="ghost" onClick={() => void remove.run('one')}>
              This one
            </Button>
            <Button variant="ghost" onClick={() => void remove.run('following')}>
              This and later
            </Button>
            <Button variant="danger" onClick={() => void remove.run('all')}>
              All of them
            </Button>
          </>
        ) : (
          <>
            {fromSchool ? (
              <span className="mr-auto text-2xs text-ink-3">From your school calendar</span>
            ) : (
              <Button
                variant="ghost"
                className="mr-auto"
                icon={<Trash2 className="size-3.5" aria-hidden />}
                onClick={() => (event.series ? setAsking(true) : void remove.run('all'))}
              >
                Delete
              </Button>
            )}
            <Button
              icon={<Pencil className="size-3.5" aria-hidden />}
              onClick={() => onEdit(event)}
            >
              Edit
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="rounded-full px-2.5 py-0.5 text-2xs font-semibold"
            style={{
              background: `color-mix(in srgb, ${colour} 16%, transparent)`,
              color: colour,
            }}
          >
            {subjectName ?? KIND_LABELS[event.kind]}
          </span>
          {subjectName ? (
            <span className="text-2xs text-ink-3">{KIND_LABELS[event.kind]}</span>
          ) : null}
        </div>

        <p className="flex items-center gap-2 text-ink">
          <CalendarClock className="size-4 shrink-0 text-ink-3" aria-hidden />
          {new Date(event.startsAt).toLocaleDateString(undefined, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
          {event.allDay ? '' : `, ${time(event.startsAt)} to ${time(event.endsAt)}`}
        </p>
        {event.series && event.recurrence ? (
          <p className="flex items-center gap-2 text-ink-2">
            <Repeat className="size-4 shrink-0 text-ink-3" aria-hidden />
            {describeRecurrence(event.recurrence, event.startsAt)}
          </p>
        ) : null}

        {event.url || event.location ? (
          <div className="flex flex-wrap gap-2 pt-1">
            {event.url ? (
              <Button
                variant="primary"
                icon={<Video className="size-3.5" aria-hidden />}
                onClick={() => open(event.url as string)}
              >
                Join online
              </Button>
            ) : null}
            {event.location ? (
              <Button
                icon={<MapPin className="size-3.5" aria-hidden />}
                onClick={() =>
                  open(`https://maps.apple.com/?q=${encodeURIComponent(event.location as string)}`)
                }
              >
                {event.location}
              </Button>
            ) : null}
          </div>
        ) : null}

        {lesson ? (
          <div className="rounded-lg bg-sunken p-3">
            <p className="text-2xs font-semibold text-ink-2">
              Lesson plan{lesson.teacher ? ` · ${lesson.teacher}` : ''}
              {lesson.room ? ` · ${lesson.room}` : ''}
            </p>
            {plan ? (
              <>
                <p className="mt-1.5 text-[0.875rem] leading-6 whitespace-pre-wrap text-ink">
                  {fullPlan || plan.length <= 900 ? plan : `${plan.slice(0, 900)}…`}
                </p>
                {plan.length > 900 ? (
                  <button
                    type="button"
                    onClick={() => setFullPlan((f) => !f)}
                    className="mt-1 text-2xs font-medium text-accent hover:underline"
                  >
                    {fullPlan ? 'Show less' : 'Show the whole plan'}
                  </button>
                ) : null}
              </>
            ) : (
              <p className="mt-1 text-2xs text-ink-3">
                {lesson.plan
                  ? `${lesson.plan.name} is posted. Open School to read it.`
                  : 'No lesson plan posted for this class yet.'}
              </p>
            )}
          </div>
        ) : null}

        {event.notes ? (
          <p className="text-[0.875rem] leading-6 whitespace-pre-wrap text-ink-2">{event.notes}</p>
        ) : null}
        {remove.error ? <p className="text-danger">{remove.error}</p> : null}
      </div>
    </Dialog>
  )
}
