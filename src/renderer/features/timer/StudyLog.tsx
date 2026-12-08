import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import {
  bySubject,
  changePercent,
  dDayLabel,
  dailyTotals,
  rangeBounds,
  timelineBlocks,
  totalIn,
  upcomingDDays,
  type LogRange,
  type LogSession,
} from '@shared/study-log'
import type { Subject } from '@shared/models'
import { Button, IconButton } from '@/design/Button'
import { Input, Select, SubjectDot } from '@/design/Form'
import { Card, Section } from '@/design/Page'
import { Segmented } from '@/design/Segmented'
import { db } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatDuration } from './TimerProvider'

const colourOf = (subjects: readonly Subject[], id: string | null): string => {
  const s = subjects.find((x) => x.id === id)
  return s ? `var(--atlas-subject-${s.colour})` : 'var(--atlas-ink-3)'
}
const nameOf = (subjects: readonly Subject[], id: string | null): string =>
  subjects.find((x) => x.id === id)?.name ?? 'No subject'

/** Today's total against the daily goal, per-subject time, and the day as a 24 hour strip. */
export function TodayPanel({
  sessions,
  subjects,
  liveSeconds,
  liveSubject,
  goalMinutes,
  now,
}: {
  sessions: readonly LogSession[]
  subjects: readonly Subject[]
  /** Seconds in the session that is running right now (not logged yet). */
  liveSeconds: number
  liveSubject: string | null
  goalMinutes: number
  now: number
}) {
  const day = rangeBounds('day', now)
  const total = totalIn(sessions, day.from, day.to) + liveSeconds
  const goal = goalMinutes * 60
  const parts = bySubject(sessions, day.from, day.to)
  if (liveSeconds > 0) {
    const mine = parts.find((p) => p.subjectId === liveSubject)
    if (mine) mine.seconds += liveSeconds
    else parts.push({ subjectId: liveSubject, seconds: liveSeconds })
    parts.sort((a, b) => b.seconds - a.seconds)
  }
  const blocks = timelineBlocks(sessions, day.from)
  const progress = goal > 0 ? Math.min(1, total / goal) : 0
  return (
    <Card className="mb-8 p-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-2xs text-ink-3">Today</p>
          <p className="text-[2rem] leading-tight font-semibold tracking-[-0.02em] tabular-nums">
            {formatDuration(total)}
          </p>
        </div>
        {goal > 0 ? (
          <p className="text-ink-3 tabular-nums">
            {total >= goal ? 'Goal reached' : `${formatDuration(goal - total)} to your goal`}
            <span className="ml-2 text-ink-2">of {formatDuration(goal)}</span>
          </p>
        ) : null}
      </div>
      {goal > 0 ? (
        <div
          role="progressbar"
          aria-label="Daily goal"
          aria-valuenow={Math.round(progress * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-3 h-2 overflow-hidden rounded-full bg-hover"
        >
          <span
            className="block h-full rounded-full bg-accent transition-[width] duration-500"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      ) : null}

      <div
        className="relative mt-5 h-7 rounded-md bg-hover"
        role="img"
        aria-label="Today's study sessions along the day"
      >
        {blocks.map((b) => (
          <span
            key={b.id}
            title={`${nameOf(subjects, b.subjectId)}: ${formatDuration(b.seconds)}`}
            className="absolute top-1 bottom-1 rounded-[4px]"
            style={{
              left: `${b.left * 100}%`,
              width: `${b.width * 100}%`,
              background: colourOf(subjects, b.subjectId),
            }}
          />
        ))}
        {[0, 6, 12, 18].map((h) => (
          <span
            key={h}
            aria-hidden
            className="absolute -bottom-4 font-mono text-[10px] text-ink-3"
            style={{ left: `${(h / 24) * 100}%` }}
          >
            {h === 0 ? '12a' : h === 12 ? '12p' : h < 12 ? `${h}a` : `${h - 12}p`}
          </span>
        ))}
      </div>

      {parts.length > 0 ? (
        <ul className="mt-8 flex flex-wrap gap-2">
          {parts.map((p) => (
            <li
              key={p.subjectId ?? 'none'}
              className="flex items-center gap-2 rounded-full bg-hover px-3 py-1 text-ink-2"
            >
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ background: colourOf(subjects, p.subjectId) }}
              />
              {nameOf(subjects, p.subjectId)}
              <span className="font-medium text-ink tabular-nums">{formatDuration(p.seconds)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-8 text-ink-3">Nothing logged today yet.</p>
      )}
    </Card>
  )
}

/** Day, week or month: totals, the change on the period before, and a bar for each day. */
export function RangeStats({
  sessions,
  subjects,
  now,
}: {
  sessions: readonly LogSession[]
  subjects: readonly Subject[]
  now: number
}) {
  const [range, setRange] = useState<LogRange>('week')
  const r = rangeBounds(range, now)
  const total = totalIn(sessions, r.from, r.to)
  const prev = totalIn(sessions, r.prevFrom, r.prevTo)
  const change = changePercent(total, prev)
  const days = dailyTotals(sessions, r.from, r.to)
  const parts = bySubject(sessions, r.from, r.to)
  const max = Math.max(1, ...days.map((d) => d.seconds))
  const label = { day: 'yesterday', week: 'last week', month: 'last month' }[range]
  const average = days.filter((d) => d.start <= now).length || 1
  return (
    <Section title="Stats">
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label="Period"
            value={range}
            onChange={setRange}
            options={[
              { value: 'day', label: 'Day' },
              { value: 'week', label: 'Week' },
              { value: 'month', label: 'Month' },
            ]}
          />
          <p className="tabular-nums">
            <span className="text-[1.4rem] font-semibold">{formatDuration(total)}</span>
            <span className="ml-2 text-ink-3">
              {change === null
                ? `nothing ${label}`
                : `${change >= 0 ? '+' : ''}${change}% on ${label}`}
            </span>
          </p>
        </div>
        {range !== 'day' ? (
          <>
            <div
              className="mt-5 flex h-28 items-end gap-[3px]"
              role="img"
              aria-label="Study time for each day"
            >
              {days.map((d) => (
                <span
                  key={d.start}
                  title={`${new Date(d.start).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}: ${d.seconds ? formatDuration(d.seconds) : 'none'}`}
                  className={cn(
                    'flex-1 rounded-t-[4px]',
                    d.seconds ? 'bg-accent' : 'bg-hover',
                    d.start > now && 'opacity-40',
                  )}
                  style={{ height: `${Math.max(4, (d.seconds / max) * 100)}%` }}
                />
              ))}
            </div>
            <p className="mt-2 text-2xs text-ink-3">
              Average {formatDuration(total / average)} a day so far.
            </p>
          </>
        ) : null}
        <ul className="mt-4 flex flex-col gap-2">
          {parts.map((p) => (
            <li key={p.subjectId ?? 'none'} className="flex items-center gap-3">
              <span className="flex w-44 shrink-0 items-center gap-2 truncate">
                <SubjectDot colour={subjects.find((s) => s.id === p.subjectId)?.colour ?? ''} />
                {nameOf(subjects, p.subjectId)}
              </span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-hover">
                <span
                  className="block h-full rounded-full"
                  style={{
                    width: `${(p.seconds / (parts[0]?.seconds || 1)) * 100}%`,
                    background: colourOf(subjects, p.subjectId),
                  }}
                />
              </span>
              <span className="w-20 shrink-0 text-right text-ink-2 tabular-nums">
                {formatDuration(p.seconds)}
              </span>
            </li>
          ))}
          {parts.length === 0 ? <li className="text-ink-3">Nothing in this period yet.</li> : null}
        </ul>
      </Card>
    </Section>
  )
}

/** D-day countdowns to the next dated exams and SACs. */
export function DDays({
  items,
  now,
}: {
  items: readonly { label: string; date: number }[]
  now: number
}) {
  const list = upcomingDDays(items, now, 4)
  if (list.length === 0) return null
  return (
    <ul className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Countdowns">
      {list.map((d) => (
        <li key={`${d.label}${d.date}`} className="rounded-xl bg-surface p-4 shadow-card">
          <p className="text-[1.5rem] leading-none font-semibold tracking-[-0.02em] tabular-nums">
            {dDayLabel(d.days)}
          </p>
          <p className="mt-1.5 truncate text-ink-2">{d.label}</p>
          <p className="text-2xs text-ink-3">
            {new Date(d.date).toLocaleDateString(undefined, {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
            })}
          </p>
        </li>
      ))}
    </ul>
  )
}

/** Log time you studied without the timer (a class, a session you forgot to start). */
export function AddTime({
  subjects,
  subjectId,
}: {
  subjects: readonly Subject[]
  subjectId: string | null
}) {
  const [open, setOpen] = useState(false)
  const [subject, setSubject] = useState<string>(subjectId ?? '')
  const [minutes, setMinutes] = useState('30')
  const [note, setNote] = useState('')
  const mins = Math.round(Number(minutes))
  const valid = Number.isFinite(mins) && mins >= 1 && mins <= 960
  const save = async (): Promise<void> => {
    if (!valid) return
    const endedAt = Date.now()
    await db.create('studySessions', {
      subjectId: subject || null,
      startedAt: endedAt - mins * 60_000,
      endedAt,
      seconds: mins * 60,
      mode: 'stopwatch',
      source: 'manual',
      summary: note.trim() || null,
    })
    setOpen(false)
    setNote('')
  }
  if (!open)
    return (
      <Button
        variant="ghost"
        icon={<Plus className="size-3.5" aria-hidden />}
        onClick={() => setOpen(true)}
      >
        Add time
      </Button>
    )
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        aria-label="Subject"
        className="w-40"
        value={subject}
        onChange={(e) => setSubject(e.target.value)}
      >
        <option value="">No subject</option>
        {subjects.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
      <Input
        aria-label="Minutes studied"
        type="number"
        min={1}
        max={960}
        value={minutes}
        onChange={(e) => setMinutes(e.target.value)}
        className="w-20"
      />
      <span className="text-ink-3">min, ending now</span>
      <Input
        aria-label="What you studied"
        placeholder="What (optional)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className="w-48"
      />
      <Button variant="primary" disabled={!valid} onClick={() => void save()}>
        Add
      </Button>
      <Button variant="ghost" onClick={() => setOpen(false)}>
        Cancel
      </Button>
    </div>
  )
}

/** One logged session: what, when, how long. Removable. */
export function SessionRow({
  session,
  subjects,
  summary,
}: {
  session: LogSession
  subjects: readonly Subject[]
  summary: string | null
}) {
  const subject = subjects.find((s) => s.id === session.subjectId)
  return (
    <div className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
      <SubjectDot colour={subject?.colour ?? ''} />
      <span className="min-w-0 flex-1 truncate">
        {subject?.name ?? 'No subject'}
        {summary ? <span className="ml-2 text-ink-3">{summary}</span> : null}
      </span>
      <span className="text-ink-3">
        {new Date(session.startedAt).toLocaleString(undefined, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: 'numeric',
          minute: '2-digit',
        })}
      </span>
      <span className="w-20 text-right font-medium tabular-nums">
        {formatDuration(session.seconds)}
      </span>
      <IconButton
        label="Delete session"
        size="sm"
        onClick={() => void db.remove('studySessions', session.id)}
      >
        <Trash2 className="size-3.5" aria-hidden />
      </IconButton>
    </div>
  )
}
