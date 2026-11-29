import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  MessageSquareQuote,
  Paperclip,
  RefreshCw,
  Search,
  Upload,
  X,
} from 'lucide-react'
import { localDay } from '@shared/compass-lessons'
import { shortSubject, summariseBySubject, type CompassTask } from '@shared/compass-tasks'
import { Button } from '@/design/Button'
import { Badge, Input, Select } from '@/design/Form'
import { Card, Page, PageHeader } from '@/design/Page'
import { EmptyState, ErrorState, SkeletonList } from '@/design/States'
import { useToast } from '@/design/Toast'
import { changed, useAction, useLive } from '@/lib/api'
import { cn } from '@/lib/cn'
import { call } from '@/lib/ipc'
import { useSetting } from '@/lib/settings'
import type { IpcResponse } from '@shared/ipc'

const dateFmt = new Intl.DateTimeFormat('en-AU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
const fmtDate = (iso: string | null): string =>
  iso ? dateFmt.format(new Date(iso)) : 'No due date'
const pct = (n: number | null): string => (n === null ? '–' : `${Math.round(n)}%`)

const STATUS: Record<
  CompassTask['status'],
  { label: string; tone: 'neutral' | 'success' | 'warn' | 'danger' }
> = {
  pending: { label: 'Pending', tone: 'neutral' },
  overdue: { label: 'Overdue', tone: 'danger' },
  'on-time': { label: 'On time', tone: 'success' },
  late: { label: 'Late', tone: 'warn' },
  unknown: { label: '–', tone: 'neutral' },
}

/** Word grades Compass uses, ranked so they can be coloured like a mark. */
function wordTone(value: string): 'success' | 'blue' | 'warn' | 'danger' | 'neutral' {
  const v = value.toLowerCase()
  if (/outstanding|excellent|very high|^a\+?$/.test(v)) return 'success'
  if (/good|high|competent|^s$|satisf/.test(v)) return 'blue'
  if (/below|low|partial|^b|^c/.test(v)) return 'warn'
  if (/not demonstrated|not yet|^n$|^ns$|^un/.test(v)) return 'danger'
  return 'neutral'
}

function percentTone(p: number): string {
  if (p >= 80) return 'bg-success'
  if (p >= 65) return 'bg-blue'
  if (p >= 50) return 'bg-warn'
  return 'bg-danger'
}

function Bar({ value }: { value: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-active" aria-hidden>
      <div
        className={cn('h-full rounded-full', percentTone(value))}
        style={{ width: `${Math.min(100, value)}%` }}
      />
    </div>
  )
}

/** Year 11 classes on Compass: "Accounting 1&2", "Units 1 and 2", "Unit 1/2". */
const UNITS_1_2 = /\b1\s*(&|and|\/|-)\s*2\b/i

function SubjectCards({ tasks }: { tasks: CompassTask[] }) {
  const summary = summariseBySubject(tasks)
  const [hidden, setHidden] = useSetting<string[]>('compass.hiddenSubjects', [])
  const [confirm, setConfirm] = useState<string | null>(null)
  const update = (next: string[]): void => {
    setHidden(next)
    // The main process filters on its next read; tell the page to read again.
    setTimeout(() => changed('compass'), 50)
  }
  const year11 = summary.filter((s) => UNITS_1_2.test(s.subject)).map((s) => s.subject)
  return (
    <>
      {year11.length || hidden.length ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-2xs text-ink-3">
          {year11.length ? (
            <Button size="sm" variant="ghost" onClick={() => update([...hidden, ...year11])}>
              Remove Year 11 (Units 1&2)
            </Button>
          ) : null}
          {hidden.length ? (
            <>
              <span>Removed: {hidden.map(shortSubject).join(', ')}</span>
              <button
                type="button"
                className="font-medium text-ink-2 hover:text-ink"
                onClick={() => update([])}
              >
                Bring back
              </button>
            </>
          ) : null}
        </div>
      ) : null}
      <div className="mb-6 grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
        {summary.map((s) => {
          const headline = s.assessmentAverage ?? s.average
          return (
            <Card key={s.subject} className="group relative px-4 py-3">
              {confirm === s.subject ? (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-[inherit] bg-surface/95 p-3 text-center">
                  <span className="text-2xs text-ink-2">
                    Remove {shortSubject(s.subject)} and its results?
                  </span>
                  <span className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setConfirm(null)}>
                      Keep
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        setConfirm(null)
                        update([...hidden, s.subject])
                      }}
                    >
                      Remove
                    </Button>
                  </span>
                </div>
              ) : null}
              <button
                type="button"
                aria-label={`Remove ${shortSubject(s.subject)}`}
                onClick={() => setConfirm(s.subject)}
                className="absolute top-2 right-2 grid size-6 place-items-center rounded-md text-ink-3 opacity-0 group-hover:opacity-100 hover:bg-hover hover:text-ink focus-visible:opacity-100"
              >
                <X className="size-3.5" />
              </button>
              <div className="truncate pr-5 font-medium text-ink" title={s.subject}>
                {shortSubject(s.subject)}
              </div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="text-[1.375rem] font-semibold tabular-nums text-ink">
                  {pct(headline)}
                </span>
                <span className="text-2xs text-ink-3">
                  {s.assessmentAverage !== null
                    ? 'assessment avg'
                    : s.average !== null
                      ? 'task avg'
                      : 'no marks yet'}
                </span>
              </div>
              {headline !== null ? (
                <div className="mt-2">
                  <Bar value={headline} />
                </div>
              ) : null}
              <div className="mt-2 flex gap-3 text-2xs text-ink-2">
                <span>
                  {s.graded}/{s.tasks} with feedback
                </span>
                {s.outstanding ? (
                  <span className="text-danger">{s.outstanding} to submit</span>
                ) : null}
              </div>
            </Card>
          )
        })}
      </div>
    </>
  )
}

function TaskRow({
  task,
  active,
  onSelect,
}: {
  task: CompassTask
  active: boolean
  onSelect: () => void
}) {
  const status = STATUS[task.status]
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active || undefined}
      className={cn(
        'flex w-full items-center gap-3 border-b border-line px-3 py-2.5 text-left last:border-b-0 hover:bg-hover',
        active && 'bg-active hover:bg-active',
      )}
    >
      <span
        aria-hidden
        className="h-8 w-1 shrink-0 rounded-full"
        style={{ background: task.categoryColour ?? 'var(--atlas-ink-3)' }}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-ink">{task.name}</span>
        <span className="block truncate text-2xs text-ink-2">
          {shortSubject(task.subject)} · {task.category} · {fmtDate(task.due)}
        </span>
      </span>
      {task.percent !== null ? (
        <Badge
          tone={wordTone(
            task.percent >= 80
              ? 'outstanding'
              : task.percent >= 65
                ? 'good'
                : task.percent >= 50
                  ? 'below'
                  : 'not demonstrated',
          )}
        >
          {pct(task.percent)}
        </Badge>
      ) : task.headline ? (
        <Badge tone={wordTone(task.headline)} className="max-w-[90px] truncate">
          {task.headline}
        </Badge>
      ) : null}
      {task.status === 'overdue' || task.status === 'late' || task.status === 'pending' ? (
        <Badge tone={status.tone}>{status.label}</Badge>
      ) : null}
    </button>
  )
}

function FileList({
  icon: Icon,
  title,
  files,
}: {
  icon: typeof FileText
  title: string
  files: { name: string; at: string | null }[]
}) {
  if (!files.length) return null
  return (
    <div className="mt-5">
      <h3 className="mb-2 text-2xs font-medium tracking-wide text-ink-3 uppercase">{title}</h3>
      <ul className="flex flex-col gap-1.5">
        {files.map((f) => (
          <li key={f.name + (f.at ?? '')} className="flex items-center gap-2 text-ink">
            <Icon className="size-4 shrink-0 text-ink-3" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{f.name}</span>
            {f.at ? <span className="text-2xs text-ink-3">{fmtDate(f.at)}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The Feedback tab: every grading item with its result, then the teacher's words and files. */
function Feedback({ task, onOpenCompass }: { task: CompassTask; onOpenCompass: () => void }) {
  const status = STATUS[task.status]
  return (
    <Card className="px-5 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[1.0625rem] leading-6 font-semibold text-ink">{task.name}</h2>
          <p className="mt-0.5 text-ink-2">
            {shortSubject(task.subject)} · {task.className} · Due {fmtDate(task.due)}
          </p>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <Badge>{task.category}</Badge>
          {task.status !== 'unknown' ? <Badge tone={status.tone}>{status.label}</Badge> : null}
        </div>
      </div>

      {task.grades.length ? (
        <table className="mt-4 w-full border-collapse">
          <tbody>
            {task.grades.map((g) => (
              <tr key={g.label} className="border-b border-line last:border-b-0">
                <th scope="row" className="w-1/2 py-2.5 pr-4 text-left font-normal text-ink-2">
                  {g.label}
                </th>
                <td className="py-2.5">
                  <div className="flex items-center gap-3">
                    {g.percent !== null ? (
                      <>
                        <span className="font-semibold tabular-nums text-ink">
                          {g.value}
                          {g.outOf !== null && !g.value.includes('/') ? (
                            <span className="font-normal text-ink-3"> / {g.outOf}</span>
                          ) : null}
                        </span>
                        <div className="max-w-[140px] flex-1">
                          <Bar value={g.percent} />
                        </div>
                        <span className="text-2xs text-ink-3 tabular-nums">{pct(g.percent)}</span>
                      </>
                    ) : g.value.length > 24 ? (
                      <span className="text-ink">{g.value}</span>
                    ) : (
                      <Badge tone={wordTone(g.value)} className="text-xs">
                        {g.value}
                      </Badge>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="mt-4 text-ink-2">
          {task.status === 'pending' || task.status === 'overdue'
            ? 'Not submitted yet, so there are no results.'
            : 'No results released yet.'}
        </p>
      )}

      {task.comments.map((c, i) => (
        <blockquote key={i} className="mt-4 rounded-md bg-active px-4 py-3 text-ink">
          <div className="mb-1.5 flex items-center gap-1.5 text-2xs font-medium text-ink-3">
            <MessageSquareQuote className="size-3.5" aria-hidden /> Teacher comment
          </div>
          <p className="whitespace-pre-wrap">{c}</p>
        </blockquote>
      ))}

      <FileList icon={FileText} title="Teacher responses" files={task.teacherFiles} />
      <FileList icon={Upload} title="Your submissions" files={task.submissions} />
      <FileList
        icon={Paperclip}
        title="Task files"
        files={task.attachments.map((name) => ({ name, at: null }))}
      />

      {task.description ? (
        <details className="mt-5">
          <summary className="cursor-pointer text-ink-2 select-none">Task description</summary>
          <p className="mt-2 whitespace-pre-wrap text-ink-2">{task.description}</p>
        </details>
      ) : null}

      {task.teacherFiles.length || task.submissions.length || task.attachments.length ? (
        <div className="mt-5">
          <Button variant="secondary" size="sm" onClick={onOpenCompass}>
            Open Compass for the files
          </Button>
        </div>
      ) : null}
    </Card>
  )
}

type LessonsData = IpcResponse<'compass:lessons'>
type Lesson = LessonsData['lessons'][number]

const nowMs = (): number => Date.now()
const clock = (iso: string): string =>
  new Date(iso).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
const dayLabel = (day: string): string => {
  const today = localDay(nowMs())
  const tomorrow = localDay(nowMs() + 86_400_000)
  const named = new Date(`${day}T12:00:00`).toLocaleDateString('en-AU', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  })
  return day === today ? `Today · ${named}` : day === tomorrow ? `Tomorrow · ${named}` : named
}

function LessonCard({ lesson }: { lesson: Lesson }) {
  const [open, setOpen] = useState(false)
  const text = lesson.planText?.trim() ?? ''
  const long = text.length > 420
  return (
    <div className="border-b border-line px-4 py-3 last:border-b-0">
      <div className="flex items-baseline gap-3">
        <span className="w-[70px] shrink-0 text-ink-2 tabular-nums">{clock(lesson.start)}</span>
        <div className="min-w-0 flex-1">
          <div className="font-medium text-ink">
            {shortSubject(lesson.subject) || lesson.className}
          </div>
          <div className="text-2xs text-ink-2">
            {[lesson.className, lesson.room, lesson.teacher].filter(Boolean).join(' · ')}
          </div>
          {text ? (
            <div className="mt-2 rounded-md bg-active px-3 py-2 text-ink">
              <div className="mb-1 text-2xs font-medium text-ink-3">Lesson plan</div>
              <p className="whitespace-pre-wrap">
                {open || !long ? text : `${text.slice(0, 420)}…`}
              </p>
              {long ? (
                <button
                  type="button"
                  className="mt-1 text-2xs text-blue hover:underline"
                  onClick={() => setOpen((v) => !v)}
                >
                  {open ? 'Show less' : 'Show the whole plan'}
                </button>
              ) : null}
            </div>
          ) : lesson.plan ? (
            <div className="mt-1.5 text-2xs text-ink-3">Lesson plan posted: {lesson.plan.name}</div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/** A day of classes from Compass, with the teacher's lesson plan under each. */
function LessonsDay({ data, onOpenCompass }: { data: LessonsData; onOpenCompass: () => void }) {
  const days = useMemo(
    () => [...new Set(data.lessons.map((l) => localDay(Date.parse(l.start))))].sort(),
    [data.lessons],
  )
  const today = localDay(nowMs())
  const firstAhead = days.find((d) => d >= today) ?? days[days.length - 1] ?? today
  const [picked, setPicked] = useState<string | null>(null)
  const day = picked && days.includes(picked) ? picked : firstAhead
  const index = days.indexOf(day)
  const list = data.lessons.filter((l) => localDay(Date.parse(l.start)) === day)
  if (!days.length) return null
  return (
    <section className="mb-6">
      <div className="mb-2 flex items-center gap-2">
        <h2 className="text-[0.9375rem] font-semibold text-ink">{dayLabel(day)}</h2>
        <div className="ml-auto flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            aria-label="Previous school day"
            disabled={index <= 0}
            onClick={() => setPicked(days[index - 1] ?? day)}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPicked(firstAhead)}>
            Today
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Next school day"
            disabled={index >= days.length - 1}
            onClick={() => setPicked(days[index + 1] ?? day)}
          >
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
      </div>
      {data.planStatus === 'needs-sample' ? (
        <div className="mb-2 flex flex-wrap items-center gap-3 rounded-md border border-line bg-surface px-4 py-2.5 text-ink-2">
          <span className="min-w-0 flex-1">
            Teachers have posted lesson plans, but Atlas hasn&apos;t learned how Compass opens them
            yet. Open Compass, click any lesson, open its lesson plan once, then close the window.
          </span>
          <Button size="sm" variant="secondary" onClick={onOpenCompass}>
            Open Compass
          </Button>
        </div>
      ) : null}
      <Card className="overflow-hidden">
        {list.length ? (
          list.map((l) => <LessonCard key={l.id} lesson={l} />)
        ) : (
          <p className="px-4 py-4 text-ink-2">No classes this day.</p>
        )}
      </Card>
    </section>
  )
}

const CATEGORIES = ['All', 'Assessment', 'Practice Task', 'Homework', 'General']

export function School() {
  const toast = useToast()
  const status = useLive(['compass'], () => call('compass:status'))
  const data = useLive(['compass'], () => call('compass:tasks'))
  const lessons = useLive(['compass'], () => call('compass:lessons'))
  const [subject, setSubject] = useState('all')
  const [category, setCategory] = useState('All')
  const [query, setQuery] = useState('')
  const [onlyFeedback, setOnlyFeedback] = useState(false)
  const [selected, setSelected] = useState<number | null>(null)

  const sync = useAction(async () => {
    const result = await call('compass:sync')
    status.reload()
    data.reload()
    lessons.reload()
    if (result.error) toast({ title: result.error })
    else toast({ title: 'Compass synced', tone: 'success' })
  })
  const openCompass = useAction(async () => {
    if (status.data?.baseUrl) await call('compass:connect', { baseUrl: status.data.baseUrl })
  })

  const tasks = useMemo(() => data.data?.tasks ?? [], [data.data])
  const subjects = useMemo(() => [...new Set(tasks.map((t) => t.subject))].sort(), [tasks])
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return tasks.filter(
      (t) =>
        (subject === 'all' || t.subject === subject) &&
        (category === 'All' || t.category === category) &&
        (!onlyFeedback || t.hasResults) &&
        (!q || `${t.name} ${t.subject} ${t.comments.join(' ')}`.toLowerCase().includes(q)),
    )
  }, [tasks, subject, category, onlyFeedback, query])
  const current =
    shown.find((t) => t.id === selected) ?? shown.find((t) => t.hasResults) ?? shown[0] ?? null

  const header = (
    <PageHeader
      title="School"
      description={
        data.data?.at
          ? `Learning tasks, grades and feedback from Compass. Synced ${new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium', timeStyle: 'short' }).format(data.data.at)}.`
          : 'Learning tasks, grades and feedback from Compass.'
      }
      actions={
        status.data?.connected ? (
          <Button variant="secondary" onClick={() => void sync.run()} disabled={sync.pending}>
            <RefreshCw className={cn('size-4', sync.pending && 'animate-spin')} aria-hidden />
            {sync.pending ? 'Syncing…' : 'Sync now'}
          </Button>
        ) : null
      }
    />
  )

  if (data.loading || status.loading)
    return (
      <Page width="full" className="max-w-[1280px]">
        {header}
        <SkeletonList rows={6} />
      </Page>
    )
  if (data.error)
    return (
      <Page width="full" className="max-w-[1280px]">
        {header}
        <ErrorState onRetry={data.reload}>{data.error}</ErrorState>
      </Page>
    )
  if (!tasks.length)
    return (
      <Page width="full" className="max-w-[1280px]">
        {header}
        <EmptyState
          eyebrow="Compass"
          title={
            status.data?.connected
              ? 'No learning tasks synced yet'
              : 'Connect Compass to see your tasks'
          }
          action={
            status.data?.connected ? (
              <Button onClick={() => void sync.run()} disabled={sync.pending}>
                Sync now
              </Button>
            ) : (
              <Link to="/settings?tab=calendar">
                <Button>Connect Compass</Button>
              </Link>
            )
          }
        >
          {status.data?.connected
            ? 'Open Compass from Settings, visit Learning Tasks once, then sync.'
            : 'You sign in yourself in an Atlas window. Atlas only reads, and everything stays on this computer.'}
        </EmptyState>
      </Page>
    )

  return (
    <Page width="full" className="max-w-[1280px]">
      {header}
      {lessons.data?.lessons.length ? (
        <LessonsDay data={lessons.data} onOpenCompass={() => void openCompass.run()} />
      ) : null}
      <SubjectCards tasks={tasks} />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative w-[240px]">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-3"
            aria-hidden
          />
          <Input
            aria-label="Search tasks"
            placeholder="Search tasks and comments"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-8"
          />
        </div>
        <Select
          aria-label="Subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className="w-[220px]"
        >
          <option value="all">All subjects</option>
          {subjects.map((s) => (
            <option key={s} value={s}>
              {shortSubject(s)}
            </option>
          ))}
        </Select>
        <div
          className="flex rounded-md border border-line bg-surface p-0.5"
          role="group"
          aria-label="Category"
        >
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={cn(
                'h-7 rounded px-2.5 text-ink-2 hover:text-ink',
                category === c && 'bg-active font-medium text-ink',
              )}
            >
              {c}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-ink-2 select-none">
          <input
            type="checkbox"
            checked={onlyFeedback}
            onChange={(e) => setOnlyFeedback(e.target.checked)}
          />
          With feedback only
        </label>
        <span className="ml-auto text-2xs text-ink-3">
          {shown.length} of {tasks.length} tasks
        </span>
      </div>

      <div className="grid min-h-0 grid-cols-[minmax(320px,1fr)_minmax(380px,1.15fr)] items-start gap-4">
        <Card className="overflow-hidden">
          {shown.length ? (
            shown.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                active={current?.id === t.id}
                onSelect={() => setSelected(t.id)}
              />
            ))
          ) : (
            <p className="px-4 py-6 text-ink-2">No tasks match.</p>
          )}
        </Card>
        <div className="sticky top-0">
          {current ? (
            <Feedback task={current} onOpenCompass={() => void openCompass.run()} />
          ) : null}
        </div>
      </div>
    </Page>
  )
}
