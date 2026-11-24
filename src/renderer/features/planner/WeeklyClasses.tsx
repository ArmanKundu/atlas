import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import {
  describeWeekly,
  occurrences,
  WEEKDAYS,
  weeklyPrefix,
  type WeeklyClass,
} from '@shared/weekly'
import { Button, IconButton } from '@/design/Button'
import { Dialog } from '@/design/Dialog'
import { Field, Input, Select } from '@/design/Form'
import { ErrorState } from '@/design/States'
import { db, useAction } from '@/lib/api'
import { useSubjects } from '@/lib/app-state'
import { useSetting } from '@/lib/settings'

const nowMs = (): number => Date.now()
const newId = (): string => Math.random().toString(36).slice(2, 10)

function blank(): WeeklyClass {
  const today = new Date()
  const ymd = (d: Date): string =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const end = new Date(today)
  end.setMonth(end.getMonth() + 3)
  return {
    id: newId(),
    title: '',
    subjectId: null,
    weekday: 6,
    start: '16:00',
    end: '18:00',
    from: ymd(today),
    until: ymd(end),
    location: null,
  }
}

/** Removes the class's events still to come; past ones stay as a record of what happened. */
async function clearFuture(id: string): Promise<void> {
  const now = nowMs()
  const events = await db.list('calendarEvents')
  for (const e of events)
    if (e.externalId?.startsWith(weeklyPrefix(id)) && e.startsAt > now)
      await db.remove('calendarEvents', e.id)
}

async function writeFuture(c: WeeklyClass): Promise<number> {
  const now = nowMs()
  const events = await db.list('calendarEvents')
  const existing = new Set(events.map((e) => e.externalId))
  let made = 0
  for (const o of occurrences(c)) {
    if (o.startsAt <= now || existing.has(o.externalId)) continue
    await db.create('calendarEvents', {
      title: c.title,
      kind: 'lesson',
      subjectId: c.subjectId,
      startsAt: o.startsAt,
      endsAt: o.endsAt,
      location: c.location,
      externalId: o.externalId,
      source: 'manual',
    })
    made++
  }
  return made
}

/**
 * Weekly classes such as tutoring: same day and time each week between two dates. Use a second
 * row when the time changes next term. Saving puts each week's class into the Planner.
 */
export function WeeklyClasses({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const subjects = useSubjects()
  const [list, setList] = useSetting<WeeklyClass[]>('planner.weekly', [])
  const [draft, setDraft] = useState<WeeklyClass | null>(null)

  const save = useAction(async () => {
    if (!draft) return
    await clearFuture(draft.id)
    await writeFuture(draft)
    const next = list.some((c) => c.id === draft.id)
      ? list.map((c) => (c.id === draft.id ? draft : c))
      : [...list, draft]
    setList(next)
    setDraft(null)
  })
  const remove = useAction(async (c: WeeklyClass) => {
    if (!window.confirm(`Remove “${c.title}” and its classes still to come?`)) return
    await clearFuture(c.id)
    setList(list.filter((x) => x.id !== c.id))
  })
  const set = (patch: Partial<WeeklyClass>): void => setDraft((d) => (d ? { ...d, ...patch } : d))

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setDraft(null)
        onOpenChange(next)
      }}
      title={
        draft
          ? list.some((c) => c.id === draft.id)
            ? 'Edit weekly class'
            : 'Add a weekly class'
          : 'Weekly classes'
      }
      description={
        draft
          ? 'If the time changes next term, add it again as a separate class with its own dates.'
          : 'Tutoring and other classes on the same day and time each week. They show in your Planner, get reminders, and Plan my week works around them.'
      }
      width={560}
      footer={
        draft ? (
          <>
            <Button variant="ghost" onClick={() => setDraft(null)}>
              Back
            </Button>
            <Button
              variant="primary"
              disabled={!draft.title.trim() || draft.end <= draft.start || save.pending}
              onClick={() => void save.run()}
            >
              {save.pending ? 'Saving…' : 'Save'}
            </Button>
          </>
        ) : (
          <Button
            variant="primary"
            icon={<Plus className="size-3.5" aria-hidden />}
            onClick={() => setDraft(blank())}
          >
            Add a weekly class
          </Button>
        )
      }
    >
      {draft ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name" className="col-span-2">
            <Input
              autoFocus
              value={draft.title}
              onChange={(e) => set({ title: e.target.value })}
              placeholder="e.g. Specialist tutoring"
            />
          </Field>
          <Field label="Subject">
            <Select
              value={draft.subjectId ?? ''}
              onChange={(e) => set({ subjectId: e.target.value || null })}
            >
              <option value="">None</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Day">
            <Select
              value={draft.weekday}
              onChange={(e) => set({ weekday: Number(e.target.value) })}
            >
              {WEEKDAYS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Starts">
            <Input
              type="time"
              value={draft.start}
              onChange={(e) => set({ start: e.target.value })}
            />
          </Field>
          <Field label="Ends">
            <Input type="time" value={draft.end} onChange={(e) => set({ end: e.target.value })} />
          </Field>
          <Field label="First week">
            <Input type="date" value={draft.from} onChange={(e) => set({ from: e.target.value })} />
          </Field>
          <Field label="Last week">
            <Input
              type="date"
              value={draft.until}
              onChange={(e) => set({ until: e.target.value })}
            />
          </Field>
          <Field label="Where" className="col-span-2">
            <Input
              value={draft.location ?? ''}
              onChange={(e) => set({ location: e.target.value || null })}
              placeholder="e.g. Online, or the centre’s address"
            />
          </Field>
          {save.error ? (
            <ErrorState title="Not saved" className="col-span-2">
              {save.error}
            </ErrorState>
          ) : null}
        </div>
      ) : list.length === 0 ? (
        <p className="py-4 text-ink-3">No weekly classes yet.</p>
      ) : (
        <ul className="flex flex-col">
          {[...list]
            .sort((a, b) => a.from.localeCompare(b.from) || a.weekday - b.weekday)
            .map((c) => (
              <li
                key={c.id}
                className="flex items-center gap-2 border-b border-line py-2.5 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{c.title}</p>
                  <p className="text-2xs text-ink-3">{describeWeekly(c)}</p>
                </div>
                <IconButton label={`Edit ${c.title}`} onClick={() => setDraft(c)}>
                  <Pencil className="size-3.5" aria-hidden />
                </IconButton>
                <IconButton label={`Remove ${c.title}`} onClick={() => void remove.run(c)}>
                  <Trash2 className="size-3.5" aria-hidden />
                </IconButton>
              </li>
            ))}
        </ul>
      )}
    </Dialog>
  )
}
