import { useMemo, useState, type KeyboardEvent } from 'react'
import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import type { EntityRow, Subject } from '@shared/models'
import { needsTime, percentOf, summarise, timeVsResults } from '@shared/results'
import { Button, IconButton } from '@/design/Button'
import { Input, Select, SubjectDot } from '@/design/Form'
import { Card } from '@/design/Page'
import { EmptyState, ErrorState, SkeletonList } from '@/design/States'
import { db, useLive } from '@/lib/api'
import { useSubjects } from '@/lib/app-state'
import { cn } from '@/lib/cn'
import { useSetting } from '@/lib/settings'
import { Mascot } from '@/mascot/Mascot'

type Assessment = EntityRow<'assessments'>
type Kind = Assessment['kind']

const KINDS: { value: Kind; label: string }[] = [
  { value: 'sac', label: 'SAC' },
  { value: 'test', label: 'Test' },
  { value: 'trial', label: 'Trial exam' },
  { value: 'exam', label: 'Exam' },
]

const fmt = (n: number | null): string => (n === null ? '–' : `${n.toFixed(n % 1 ? 1 : 0)}%`)

/** A number field that saves when you leave it or press Enter, not on every keystroke. */
function NumberCell({
  value,
  onSave,
  label,
  placeholder,
  className,
}: {
  value: number | null
  onSave: (next: number | null) => void
  label: string
  placeholder?: string
  className?: string
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? (value === null ? '' : String(value))
  const commit = (): void => {
    if (draft === null) return
    const trimmed = draft.trim()
    const next = trimmed === '' ? null : Number(trimmed)
    setDraft(null)
    if (next !== null && !Number.isFinite(next)) return
    if (next !== value) onSave(next)
  }
  return (
    <Input
      aria-label={label}
      inputMode="decimal"
      value={shown}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') setDraft(null)
      }}
      className={cn('h-8 w-16 px-2 text-right tabular-nums', className)}
    />
  )
}

function Bar({
  marked,
  projected,
  goal,
}: {
  marked: number
  projected: number | null
  goal: number | null
}) {
  return (
    <div className="relative h-2 overflow-hidden rounded-full bg-sunken" aria-hidden>
      {projected !== null ? (
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-ink/15"
          style={{ width: `${projected}%` }}
        />
      ) : null}
      <div
        className="absolute inset-y-0 left-0 rounded-full bg-ink"
        style={{ width: `${Math.min(marked, projected ?? marked)}%` }}
      />
      {goal !== null ? (
        <div className="absolute inset-y-[-2px] w-0.5 bg-accent" style={{ left: `${goal}%` }} />
      ) : null}
    </div>
  )
}

function SubjectResults({
  subject,
  rows,
  goal,
  setGoal,
  whatIf,
  setWhatIf,
}: {
  subject: Subject
  rows: Assessment[]
  goal: number | null
  setGoal: (goal: number | null) => void
  whatIf: Record<string, number>
  setWhatIf: (next: Record<string, number>) => void
}) {
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<Kind>('sac')
  const items = rows.map((r) => ({ id: r.id, score: r.score, max: r.max, weight: r.weight }))
  const summary = summarise(items, whatIf, goal)
  const anyWhatIf = rows.some((r) => percentOf(r) === null && whatIf[r.id] !== undefined)

  const add = async (): Promise<void> => {
    const name = title.trim()
    if (!name) return
    setTitle('')
    await db.create('assessments', { subjectId: subject.id, title: name, kind, max: 100 })
  }

  let verdict: string | null = null
  if (goal !== null) {
    if (summary.secured) verdict = `${fmt(goal)} is locked in, whatever happens next.`
    else if (summary.outOfReach)
      verdict =
        summary.needed === null
          ? `Everything is marked: you finished below ${fmt(goal)}.`
          : `${fmt(goal)} is out of reach now, even with full marks. Try a lower goal.`
    else if (summary.needed !== null)
      verdict = `To finish on ${fmt(goal)} you need an average of ${fmt(summary.needed)} on what is left.`
  }

  return (
    <Card className="mb-5 overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-line px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <SubjectDot colour={subject.colour} className="size-2.5" />
          <h2 className="truncate font-semibold text-ink">{subject.name}</h2>
        </div>
        <dl className="flex items-center gap-5 text-ink-2">
          <div className="text-right">
            <dt className="text-2xs text-ink-3">So far</dt>
            <dd className="text-[1.125rem] leading-6 font-semibold text-ink tabular-nums">
              {fmt(summary.current)}
            </dd>
          </div>
          <div className="text-right">
            <dt className="text-2xs text-ink-3">{anyWhatIf ? 'With what-ifs' : 'On track for'}</dt>
            <dd className="text-[1.125rem] leading-6 font-semibold text-ink tabular-nums">
              {fmt(summary.projected)}
            </dd>
          </div>
          <label className="flex flex-col items-end">
            <span className="text-2xs text-ink-3">Goal</span>
            <NumberCell
              label={`Goal for ${subject.name}, percent`}
              value={goal}
              placeholder="–"
              onSave={(next) => setGoal(next === null ? null : Math.max(0, Math.min(100, next)))}
              className="h-7 w-14"
            />
          </label>
        </dl>
      </div>

      {rows.length ? (
        <div className="px-4 pt-3">
          <Bar
            marked={summary.current === null ? 0 : summary.current * summary.done}
            projected={summary.projected}
            goal={goal}
          />
          <p className="mt-2 text-2xs text-ink-3">
            {Math.round(summary.done * 100)}% of the weight marked
            {verdict ? <span className="text-ink-2"> · {verdict}</span> : null}
          </p>
        </div>
      ) : null}

      <ul className="mt-2">
        {rows.map((row) => {
          const pct = percentOf(row)
          const guess = whatIf[row.id]
          return (
            <li
              key={row.id}
              className="group flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line px-4 py-2.5"
            >
              <div className="min-w-0 flex-1 basis-[180px]">
                <p className="truncate font-medium text-ink">{row.title}</p>
                <p className="text-2xs text-ink-3">
                  {KINDS.find((k) => k.value === row.kind)?.label ?? row.kind}
                </p>
              </div>
              <div className="flex items-center gap-1.5 text-ink-3">
                <NumberCell
                  label={`Score for ${row.title}`}
                  value={row.score}
                  placeholder="score"
                  onSave={(score) => void db.update('assessments', row.id, { score })}
                />
                <span>/</span>
                <NumberCell
                  label={`Out of, for ${row.title}`}
                  value={row.max}
                  placeholder="max"
                  onSave={(max) => void db.update('assessments', row.id, { max })}
                />
              </div>
              <label className="flex items-center gap-1.5 text-2xs text-ink-3">
                Weight
                <NumberCell
                  label={`Weight of ${row.title}`}
                  value={row.weight}
                  placeholder="1"
                  onSave={(weight) => void db.update('assessments', row.id, { weight })}
                  className="w-14"
                />
              </label>
              <div className="flex w-[220px] items-center justify-end gap-2">
                {pct !== null ? (
                  <span className="font-semibold text-ink tabular-nums">
                    {fmt(Math.round(pct * 10) / 10)}
                  </span>
                ) : (
                  <>
                    <span className="text-2xs whitespace-nowrap text-ink-3">What if</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      aria-label={`What-if score for ${row.title}`}
                      value={guess ?? Math.round(summary.current ?? 50)}
                      onChange={(e) => setWhatIf({ ...whatIf, [row.id]: Number(e.target.value) })}
                      className={cn('w-24 accent-ink', guess === undefined && 'opacity-50')}
                    />
                    <span className="w-10 text-right text-ink-2 tabular-nums">
                      {guess === undefined ? '–' : `${guess}%`}
                    </span>
                  </>
                )}
                <IconButton
                  label={`Delete ${row.title}`}
                  size="sm"
                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  onClick={() => void db.remove('assessments', row.id)}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </IconButton>
              </div>
            </li>
          )
        })}
      </ul>

      <form
        className="flex flex-wrap items-center gap-2 border-t border-line bg-sunken/40 px-4 py-2.5"
        onSubmit={(e) => {
          e.preventDefault()
          void add()
        }}
      >
        <Input
          aria-label={`New assessment for ${subject.name}`}
          placeholder="Add a SAC, test or exam…"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="h-8 min-w-[200px] flex-1"
        />
        <Select
          aria-label="Kind"
          value={kind}
          onChange={(e) => setKind(e.target.value as Kind)}
          className="h-8 w-32"
        >
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </Select>
        <Button
          type="submit"
          size="sm"
          icon={<Plus className="size-3.5" aria-hidden />}
          disabled={!title.trim()}
        >
          Add
        </Button>
        {anyWhatIf ? (
          <Button
            size="sm"
            variant="ghost"
            icon={<RotateCcw className="size-3.5" aria-hidden />}
            onClick={() => {
              const mine = new Set(rows.map((r) => r.id))
              setWhatIf(Object.fromEntries(Object.entries(whatIf).filter(([id]) => !mine.has(id))))
            }}
          >
            Clear what-ifs
          </Button>
        ) : null}
      </form>
    </Card>
  )
}

/**
 * Results: every assessment per subject, a weighted mark so far, and "what if" sliders on the
 * ones still to come, with the average needed to reach a goal.
 */
/** Hours studied beside each subject's result, so time can go where it pays off. */
function TimeAndResults({
  subjects,
  bySubject,
}: {
  subjects: Subject[]
  bySubject: Map<string, Assessment[]>
}) {
  const sessions = useLive(['studySessions'], () => db.list('studySessions'))
  const results = Object.fromEntries(
    subjects.map((s) => [
      s.id,
      summarise(
        (bySubject.get(s.id) ?? []).map((r) => ({
          id: r.id,
          score: r.score,
          max: r.max,
          weight: r.weight,
        })),
        {},
        null,
      ).current,
    ]),
  )
  const rows = timeVsResults(
    subjects.map((s) => s.id),
    sessions.data ?? [],
    results,
  )
  if (!rows.some((r) => r.result !== null) || !rows.some((r) => r.hours > 0)) return null
  const maxHours = Math.max(1, ...rows.map((r) => r.hours))
  const focus = needsTime(rows)
  const focusName = subjects.find((s) => s.id === focus)?.name
  return (
    <Card className="mb-6 p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold text-ink">Time and results</h2>
        <span className="flex items-center gap-4 text-2xs text-ink-3">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-4 rounded-sm bg-ink-3/50" aria-hidden /> Hours studied
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-4 rounded-sm bg-ink" aria-hidden /> Result so far
          </span>
        </span>
      </div>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => {
          const subject = subjects.find((s) => s.id === r.subjectId)
          return (
            <li key={r.subjectId} className="grid grid-cols-[10rem_1fr_3.5rem] items-center gap-3">
              <span className="flex min-w-0 items-center gap-2 text-ink">
                <SubjectDot colour={subject?.colour ?? ''} />
                <span className="truncate">{subject?.name}</span>
              </span>
              <span className="grid grid-cols-[1fr_2.5rem] items-center gap-x-2 gap-y-1">
                <span
                  className="h-2 rounded-sm bg-ink-3/50"
                  style={{ width: `${(r.hours / maxHours) * 100}%`, minWidth: r.hours ? 2 : 0 }}
                />
                <span className="text-2xs whitespace-nowrap text-ink-3 tabular-nums">
                  {r.hours} h
                </span>
                <span
                  className="h-2 rounded-sm bg-ink"
                  style={{ width: `${r.result ?? 0}%`, minWidth: r.result ? 2 : 0 }}
                />
              </span>
              <span className="text-right text-ink tabular-nums">{fmt(r.result)}</span>
            </li>
          )
        })}
      </ul>
      {focusName ? (
        <p className="mt-4 text-ink-2">
          {focusName} has a lower result than your other subjects and less study time. It is the
          likeliest place for extra hours to pay off.
        </p>
      ) : null}
    </Card>
  )
}

export function ResultsView() {
  const subjects = useSubjects()
  const list = useLive(['assessments'], () => db.list('assessments', { orderBy: 'createdAt' }))
  const [goals, setGoals] = useSetting<Record<string, number>>('results.goals', {})
  const [whatIf, setWhatIf] = useSetting<Record<string, number>>('results.whatIf', {})
  const bySubject = useMemo(() => {
    const map = new Map<string, Assessment[]>()
    for (const row of list.data ?? []) {
      const key = row.subjectId ?? ''
      map.set(key, [...(map.get(key) ?? []), row])
    }
    return map
  }, [list.data])

  if (list.error) return <ErrorState onRetry={list.reload}>{list.error}</ErrorState>
  if (list.loading && !list.data) return <SkeletonList rows={3} />
  if (!subjects.length)
    return (
      <EmptyState
        eyebrow="Results"
        title="Add a subject first"
        art={<Mascot size={72} mood="idle" />}
      >
        Your marks are tracked per subject. Add your subjects in Settings, then come back here.
      </EmptyState>
    )

  return (
    <div>
      <TimeAndResults subjects={subjects} bySubject={bySubject} />
      {subjects.map((subject) => (
        <SubjectResults
          key={subject.id}
          subject={subject}
          rows={bySubject.get(subject.id) ?? []}
          goal={goals[subject.id] ?? null}
          setGoal={(goal) => {
            const rest = Object.fromEntries(
              Object.entries(goals).filter(([id]) => id !== subject.id),
            )
            setGoals(goal === null ? rest : { ...rest, [subject.id]: goal })
          }}
          whatIf={whatIf}
          setWhatIf={setWhatIf}
        />
      ))}
    </div>
  )
}
