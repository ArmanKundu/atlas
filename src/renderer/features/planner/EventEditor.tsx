import { useState } from 'react'
import { Link2, MapPin, Repeat } from 'lucide-react'
import { describeRecurrence, type Recurrence } from '@shared/recurrence'
import { EVENT_KINDS } from '@shared/models'
import { Button } from '@/design/Button'
import { Dialog } from '@/design/Dialog'
import { Field, Input, Select, Textarea } from '@/design/Form'
import { useAction } from '@/lib/api'
import { useSubjects } from '@/lib/app-state'
import { cn } from '@/lib/cn'
import {
  KIND_LABELS,
  saveEvent,
  type EventOccurrence,
  type EventValues,
  type Scope,
} from './series'

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
/** Monday-first order to JavaScript weekday numbers. */
const WEEKDAY_NUMBERS = [1, 2, 3, 4, 5, 6, 0]

const toLocalInput = (time: number): string => {
  const d = new Date(time)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

interface Draft {
  title: string
  kind: EventValues['kind']
  subjectId: string
  start: string
  end: string
  notes: string
  location: string
  url: string
  freq: 'none' | Recurrence['freq']
  interval: number
  byWeekday: number[]
  until: string
}

/** What the editor opens with: a new event's start, or an occurrence to edit. */
export type EditorTarget =
  | { mode: 'new'; start: number; minutes?: number; title?: string; kind?: EventValues['kind'] }
  | { mode: 'edit'; event: EventOccurrence }

function draftFor(target: EditorTarget): Draft {
  if (target.mode === 'new') {
    return {
      title: target.title ?? '',
      kind: target.kind ?? 'event',
      subjectId: '',
      start: toLocalInput(target.start),
      end: toLocalInput(target.start + (target.minutes ?? 60) * 60_000),
      notes: '',
      location: '',
      url: '',
      freq: 'none',
      interval: 1,
      byWeekday: [],
      until: '',
    }
  }
  const e = target.event
  const rule = e.recurrence
  return {
    title: e.title,
    kind: e.kind,
    subjectId: e.subjectId ?? '',
    start: toLocalInput(e.startsAt),
    end: toLocalInput(e.endsAt),
    notes: e.notes ?? '',
    location: e.location ?? '',
    url: e.url ?? '',
    freq: rule?.freq ?? 'none',
    interval: rule?.interval ?? 1,
    byWeekday: rule?.byWeekday ?? [],
    until: rule?.until ?? '',
  }
}

function recurrenceOf(d: Draft): Recurrence | null {
  if (d.freq === 'none') return null
  return {
    freq: d.freq,
    interval: Math.max(1, Math.min(52, Math.round(d.interval) || 1)),
    byWeekday: d.freq === 'weekly' ? d.byWeekday : [],
    until: d.until || null,
    count: null,
  }
}

/** Add or edit an event: when, what, repeats, and where (an address and an online link). */
export function EventEditor({
  target,
  onClose,
}: {
  target: EditorTarget | null
  onClose: () => void
}) {
  return target ? (
    <EditorDialog key={JSON.stringify(target)} target={target} onClose={onClose} />
  ) : null
}

function EditorDialog({ target, onClose }: { target: EditorTarget; onClose: () => void }) {
  const subjects = useSubjects()
  const [draft, setDraft] = useState<Draft>(() => draftFor(target))
  const [asking, setAsking] = useState(false)
  const editing = target.mode === 'edit' ? target.event : null
  const repeating = Boolean(editing?.series)

  const values = (): EventValues => ({
    title: draft.title.trim(),
    kind: draft.kind,
    subjectId: draft.subjectId || null,
    startsAt: new Date(draft.start).getTime(),
    endsAt: new Date(draft.end).getTime(),
    notes: draft.notes.trim() || null,
    location: draft.location.trim() || null,
    url: draft.url.trim() ? normaliseUrl(draft.url.trim()) : null,
    recurrence: recurrenceOf(draft),
  })

  const save = useAction(async (scope: Scope = 'all') => {
    await saveEvent(values(), editing, scope)
    onClose()
  })
  const set = (patch: Partial<Draft>): void => setDraft((d) => ({ ...d, ...patch }))
  const startsAt = new Date(draft.start).getTime()

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={editing ? 'Edit' : 'Add to your week'}
      width={540}
      footer={
        asking ? (
          <>
            <span className="mr-auto text-ink-2">This is a repeating event.</span>
            <Button variant="ghost" onClick={() => void save.run('one')}>
              This one
            </Button>
            <Button variant="ghost" onClick={() => void save.run('following')}>
              This and later
            </Button>
            <Button variant="primary" onClick={() => void save.run('all')}>
              All of them
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!draft.title.trim() || save.pending}
              onClick={() => (repeating ? setAsking(true) : void save.run())}
            >
              Save
            </Button>
          </>
        )
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="Title" className="col-span-2">
          <Input
            autoFocus
            value={draft.title}
            placeholder="Maths tuition"
            onChange={(e) => set({ title: e.target.value })}
          />
        </Field>
        <Field label="Type">
          <Select
            value={draft.kind}
            onChange={(e) => set({ kind: e.target.value as Draft['kind'] })}
          >
            {EVENT_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {KIND_LABELS[kind]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Subject">
          <Select value={draft.subjectId} onChange={(e) => set({ subjectId: e.target.value })}>
            <option value="">None</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Starts">
          <Input
            type="datetime-local"
            value={draft.start}
            onChange={(e) => set({ start: e.target.value })}
          />
        </Field>
        <Field
          label="Ends"
          error={
            new Date(draft.end).getTime() <= startsAt ? 'The end must be after the start.' : null
          }
        >
          <Input
            type="datetime-local"
            value={draft.end}
            onChange={(e) => set({ end: e.target.value })}
          />
        </Field>

        <div className="col-span-2 rounded-lg p-3 ring-1 ring-line ring-inset">
          <div className="flex flex-wrap items-center gap-2">
            <Repeat className="size-4 text-ink-3" aria-hidden />
            <Select
              aria-label="Repeat"
              value={draft.freq}
              onChange={(e) => set({ freq: e.target.value as Draft['freq'] })}
              className="h-8 w-auto"
            >
              <option value="none">Does not repeat</option>
              <option value="daily">Repeats daily</option>
              <option value="weekly">Repeats weekly</option>
              <option value="monthly">Repeats monthly</option>
            </Select>
            {draft.freq !== 'none' ? (
              <>
                <span className="text-ink-2">every</span>
                <Input
                  type="number"
                  min={1}
                  max={52}
                  aria-label="Repeat interval"
                  value={draft.interval}
                  onChange={(e) => set({ interval: Number(e.target.value) })}
                  className="h-8 w-16"
                />
                <span className="text-ink-2">
                  {draft.freq === 'daily' ? 'day' : draft.freq === 'weekly' ? 'week' : 'month'}
                  {draft.interval > 1 ? 's' : ''}
                </span>
              </>
            ) : null}
          </div>
          {draft.freq === 'weekly' ? (
            <div className="mt-3 flex gap-1.5" role="group" aria-label="Repeat on">
              {WEEKDAYS.map((label, i) => {
                const day = WEEKDAY_NUMBERS[i] ?? 0
                const on = draft.byWeekday.length
                  ? draft.byWeekday.includes(day)
                  : new Date(startsAt).getDay() === day
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={on}
                    aria-label={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]}
                    onClick={() => {
                      const current = draft.byWeekday.length
                        ? draft.byWeekday
                        : [new Date(startsAt).getDay()]
                      const next = on ? current.filter((d) => d !== day) : [...current, day]
                      set({ byWeekday: next.length ? next : current })
                    }}
                    className={cn(
                      'flex size-8 items-center justify-center rounded-full text-2xs font-semibold transition-colors',
                      on ? 'bg-accent text-accent-fg' : 'bg-sunken text-ink-2 hover:bg-hover',
                    )}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          ) : null}
          {draft.freq !== 'none' ? (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-ink-2">
              <span>Ends</span>
              <Select
                aria-label="Ends"
                value={draft.until ? 'on' : 'never'}
                onChange={(e) =>
                  set({
                    until:
                      e.target.value === 'on'
                        ? new Date(startsAt + 90 * 86_400_000).toISOString().slice(0, 10)
                        : '',
                  })
                }
                className="h-8 w-auto"
              >
                <option value="never">Never</option>
                <option value="on">On a date</option>
              </Select>
              {draft.until ? (
                <Input
                  type="date"
                  aria-label="Last date"
                  value={draft.until}
                  onChange={(e) => set({ until: e.target.value })}
                  className="h-8 w-auto"
                />
              ) : null}
              <span className="ml-auto text-2xs text-ink-3">
                {describeRecurrence(recurrenceOf(draft), startsAt)}
              </span>
            </div>
          ) : null}
        </div>

        <Field label="Online link" className="col-span-2">
          <div className="relative">
            <Link2 className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-3" />
            <Input
              value={draft.url}
              placeholder="https://zoom.us/j/…"
              onChange={(e) => set({ url: e.target.value })}
              className="pl-8"
            />
          </div>
        </Field>
        <Field label="Address (in person)" className="col-span-2">
          <div className="relative">
            <MapPin className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-3" />
            <Input
              value={draft.location}
              placeholder="12 Example St, Melbourne"
              onChange={(e) => set({ location: e.target.value })}
              className="pl-8"
            />
          </div>
        </Field>
        <Field label="Notes" className="col-span-2">
          <Textarea
            value={draft.notes}
            onChange={(e) => set({ notes: e.target.value })}
            className="min-h-16"
          />
        </Field>
        {save.error ? <p className="col-span-2 text-danger">{save.error}</p> : null}
      </div>
    </Dialog>
  )
}

/** "zoom.us/j/123" becomes "https://zoom.us/j/123". */
function normaliseUrl(value: string): string {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`
}
