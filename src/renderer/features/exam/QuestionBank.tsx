import { useDeferredValue, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Flame, Search, X } from 'lucide-react'
import { fuzzyScore, indexWords, type WordIndex } from '@shared/fuzzy'
import type { Paper, Question, Subject } from '@shared/models'
import { parseReference, subjectKeyFor } from '@shared/papers'
import type { BankQuestion } from '@shared/vcaa'
import { Button } from '@/design/Button'
import { Dialog } from '@/design/Dialog'
import { Markdown } from '@/design/Markdown'
import { Segmented } from '@/design/Segmented'
import { SkeletonList } from '@/design/States'
import { PracticeTab } from '@/features/paper/PracticeTab'
import { RegionImage } from '@/features/questions/RegionImage'
import { useQuestionDetail } from '@/features/questions/data'
import { db, useLive } from '@/lib/api'
import { cn } from '@/lib/cn'
import { call } from '@/lib/ipc'
import { useSetting } from '@/lib/settings'

type Difficulty = 'easy' | 'medium' | 'hard'

const HEAT: Record<Difficulty, { count: number; colour: string; label: string; hint: string }> = {
  easy: { count: 1, colour: '#419b6d', label: 'Easy', hint: 'Must be able to do' },
  medium: { count: 2, colour: '#f08300', label: 'Medium', hint: 'Most likely to expect' },
  hard: { count: 3, colour: '#b93d3f', label: 'Hard', hint: 'Genuinely hard' },
}

function Flames({ difficulty, size = 'size-3.5' }: { difficulty: Difficulty; size?: string }) {
  const { count, colour, label } = HEAT[difficulty]
  return (
    <span className="inline-flex shrink-0 items-center" title={label}>
      {Array.from({ length: count }, (_, i) => (
        <Flame key={i} className={size} style={{ color: colour, fill: colour }} aria-hidden />
      ))}
      <span className="sr-only">{label}</span>
    </span>
  )
}

/** Choices for how many students got full marks (for multiple choice, chose the right answer). */
const FULL_BANDS: { label: string; range: [number, number] }[] = [
  { label: 'Any %', range: [0, 100] },
  { label: 'Under 20%', range: [0, 19] },
  { label: '20–50%', range: [20, 50] },
  { label: '50–80%', range: [51, 80] },
  { label: 'Over 80%', range: [81, 100] },
]

/** "2023 NHT Exam 2 · B4" */
function bankRef(q: BankQuestion): string {
  const paper = [q.year ?? '', q.sitting === 'nht' ? 'NHT' : '', q.examNo ? `Exam ${q.examNo}` : '']
    .filter(Boolean)
    .join(' ')
  return `${paper} · ${q.section}${q.number}`
}

/** Plain text of a question for a one-line preview. */
function snippet(stem: string): string {
  return stem
    .replace(/\$\$?[^$]*\$\$?/g, '[maths]')
    .replace(/\[Diagram:[^\]]*\]/g, '')
    .replace(/[*_#|`>]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^Question \d+\s*(\(\d+ marks?\))?\s*/i, '')
    .trim()
}

/** % of students on full marks (for multiple choice, % who chose the right answer). */
function fullMarks(q: BankQuestion): number | null {
  if (q.qtype === 'mc') return q.answer && q.mcPct ? (q.mcPct[q.answer] ?? null) : null
  return q.fullPct
}

interface Indexed {
  q: BankQuestion
  index: WordIndex
}

/**
 * Find a question across every past VCAA paper of the subject, from the shared question bank:
 * forgiving search, topic and difficulty chips, and a slider for how many students got full
 * marks. Difficulty comes from the examiner report's statistics (see scripts/vcaa/difficulty.mjs).
 */
export function QuestionBank({
  subject,
  papers,
  query: outerQuery,
  onQuery,
}: {
  subject: Subject
  papers: Paper[]
  /** When the page has one search box for papers and questions, it owns the text. */
  query?: string
  onQuery?: (text: string) => void
}) {
  const navigate = useNavigate()
  const key = subjectKeyFor(subject.name)
  const bank = useLive(
    ['vcaa-questions'],
    async () => (key ? call('vcaa:questions', { subjectKey: key }) : null),
    [key],
  )
  const [ownQuery, setOwnQuery] = useState('')
  const query = outerQuery ?? ownQuery
  const setQuery = onQuery ?? setOwnQuery
  const deferred = useDeferredValue(query)
  const [topics, setTopics] = useState<string[]>([])
  const [levels, setLevels] = useState<Difficulty[]>([])
  const [kind, setKind] = useState<'all' | 'mc' | 'written'>('all')
  const [sitting, setSitting] = useState<'all' | 'main' | 'nht'>('all')
  const [range, setRange] = useState<[number, number]>([0, 100])
  const [exam, setExam] = useState<'all' | '1' | '2'>('all')
  const [years, setYears] = useState<[number, number] | null>(null)
  const [sort, setSort] = useState<'match' | 'newest' | 'hardest' | 'easiest'>('match')
  const [shown, setShown] = useState(30)
  const [open, setOpen] = useState<BankQuestion | null>(null)

  const indexed = useMemo<Indexed[]>(
    () =>
      (bank.data?.questions ?? []).map((q) => ({
        q,
        index: indexWords(`${q.stem} ${q.topics.join(' ')} ${q.keywords.join(' ')}`),
      })),
    [bank.data],
  )
  const topicCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const { q } of indexed) for (const t of q.topics) counts.set(t, (counts.get(t) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1])
  }, [indexed])

  const yearSpan = useMemo<[number, number] | null>(() => {
    const ys = indexed.map(({ q }) => q.year).filter((y): y is number => typeof y === 'number')
    return ys.length ? [Math.min(...ys), Math.max(...ys)] : null
  }, [indexed])

  const results = useMemo(() => {
    const text = deferred.trim()
    const ref = text ? parseReference(text) : null
    const narrowed = range[0] > 0 || range[1] < 100
    const out: { q: BankQuestion; score: number }[] = []
    for (const { q, index } of indexed) {
      if (kind === 'mc' && q.qtype !== 'mc') continue
      if (kind === 'written' && q.qtype === 'mc') continue
      if (sitting !== 'all' && q.sitting !== sitting) continue
      if (exam !== 'all' && String(q.examNo ?? '') !== exam) continue
      if (years && (q.year === null || q.year < years[0] || q.year > years[1])) continue
      if (levels.length && (!q.difficulty || !levels.includes(q.difficulty))) continue
      if (topics.length && !topics.some((t) => q.topics.includes(t))) continue
      if (narrowed) {
        const full = fullMarks(q)
        if (full === null || full < range[0] || full > range[1]) continue
      }
      let score = 50
      if (ref?.number) {
        if (ref.year && q.year !== ref.year) continue
        if (ref.sitting && q.sitting !== ref.sitting) continue
        if (ref.exam && String(q.examNo ?? '') !== ref.exam) continue
        if (ref.section && q.section.toUpperCase() !== ref.section) continue
        if (q.number.toLowerCase() !== ref.number.toLowerCase()) continue
        score = 100
      } else if (text) {
        score = fuzzyScore(text, index)
        if (score < 50) continue
      }
      out.push({ q, score })
    }
    const newest = (a: BankQuestion, b: BankQuestion) =>
      (b.year ?? 0) - (a.year ?? 0) ||
      a.sitting.localeCompare(b.sitting) ||
      (a.examNo ?? 0) - (b.examNo ?? 0) ||
      a.section.localeCompare(b.section) ||
      Number.parseInt(a.number) - Number.parseInt(b.number)
    // Lower score = fewer students got it = harder; unrated questions go last.
    const hardness = (q: BankQuestion) => q.score ?? Number.POSITIVE_INFINITY
    return out.sort((a, b) =>
      sort === 'newest'
        ? newest(a.q, b.q)
        : sort === 'hardest'
          ? hardness(a.q) - hardness(b.q) || newest(a.q, b.q)
          : sort === 'easiest'
            ? (b.q.score ?? -1) - (a.q.score ?? -1) || newest(a.q, b.q)
            : b.score - a.score || newest(a.q, b.q),
    )
  }, [indexed, deferred, kind, sitting, exam, years, sort, levels, topics, range])

  if (!key) return null
  const state = bank.data?.state
  const total = bank.data?.questions.length ?? 0
  const filtering =
    deferred.trim() ||
    topics.length ||
    levels.length ||
    kind !== 'all' ||
    sitting !== 'all' ||
    exam !== 'all' ||
    years !== null ||
    range[0] > 0 ||
    range[1] < 100

  const openInPaper = (q: BankQuestion): Paper | undefined =>
    papers.find(
      (p) =>
        p.year === q.year &&
        (p.sitting ?? 'main') === q.sitting &&
        ((q.examNo ?? null) === null || (p.exam ?? null) === null || p.exam === String(q.examNo)),
    )

  return (
    <section className="mb-10">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-[1.0625rem] font-semibold text-ink">Find a question</h2>
        <span className="text-2xs text-ink-3 tabular-nums">
          {state === 'ready'
            ? `${total.toLocaleString()} questions from past VCAA papers`
            : state === 'signedOut'
              ? 'Sign in to the shared library to search every past paper'
              : state === 'noAccess'
                ? 'Waiting for library access'
                : ''}
        </span>
      </div>
      {outerQuery === undefined ? (
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3"
            aria-hidden
          />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setShown(30)
            }}
            aria-label="Find a question"
            placeholder={'Any words, even misspelt: "integration area", "titration", "2019 B4"…'}
            className="h-10 w-full rounded-lg bg-surface pr-9 pl-9 text-[0.9375rem] text-ink ring-1 ring-line outline-none ring-inset placeholder:text-ink-3 focus:ring-2 focus:ring-blue"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery('')}
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-ink-3 hover:bg-hover"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {(Object.keys(HEAT) as Difficulty[]).map((d) => {
          const on = levels.includes(d)
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              title={HEAT[d].hint}
              onClick={() => setLevels(on ? levels.filter((x) => x !== d) : [...levels, d])}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-2xs transition-colors',
                on
                  ? 'bg-blue-soft text-blue ring-1 ring-blue ring-inset'
                  : 'text-ink-2 ring-1 ring-line ring-inset hover:bg-hover',
              )}
            >
              <Flames difficulty={d} size="size-3" />
              {HEAT[d].label}
            </button>
          )
        })}
        <Segmented
          label="Question type"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'all', label: 'All' },
            { value: 'mc', label: 'Multiple choice' },
            { value: 'written', label: 'Written' },
          ]}
          className="h-7"
        />
        <Segmented
          label="Sitting"
          value={sitting}
          onChange={setSitting}
          options={[
            { value: 'all', label: 'All sittings' },
            { value: 'main', label: 'November' },
            { value: 'nht', label: 'NHT' },
          ]}
          className="h-7"
        />
        {subjectHasTwoExams(indexed) ? (
          <Segmented
            label="Exam"
            value={exam}
            onChange={setExam}
            options={[
              { value: 'all', label: 'Both exams' },
              { value: '1', label: 'Exam 1' },
              { value: '2', label: 'Exam 2' },
            ]}
            className="h-7"
          />
        ) : null}
        {yearSpan ? (
          <span className="inline-flex items-center gap-1.5 text-2xs text-ink-2">
            <YearSelect
              label="From year"
              value={years?.[0] ?? yearSpan[0]}
              span={yearSpan}
              onChange={(y) => setYears([y, Math.max(y, years?.[1] ?? yearSpan[1])])}
            />
            to
            <YearSelect
              label="To year"
              value={years?.[1] ?? yearSpan[1]}
              span={yearSpan}
              onChange={(y) => setYears([Math.min(y, years?.[0] ?? yearSpan[0]), y])}
            />
          </span>
        ) : null}
      </div>

      {topicCounts.length ? (
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Topics">
          {topicCounts.map(([t, n]) => {
            const on = topics.includes(t)
            return (
              <button
                key={t}
                type="button"
                aria-pressed={on}
                onClick={() => setTopics(on ? topics.filter((x) => x !== t) : [...topics, t])}
                className={cn(
                  'inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-2xs transition-colors',
                  on
                    ? 'bg-blue-soft text-blue ring-1 ring-blue ring-inset'
                    : 'text-ink-2 ring-1 ring-line ring-inset hover:bg-hover',
                )}
              >
                {t}
                <span className="text-ink-3 tabular-nums">{n}</span>
              </button>
            )
          })}
        </div>
      ) : null}

      <div className="mt-3 flex items-center gap-3 text-2xs text-ink-2">
        <Segmented
          label="Students on full marks"
          value={`${range[0]}-${range[1]}`}
          onChange={(v) => {
            const [lo, hi] = v.split('-').map(Number)
            setRange([lo ?? 0, hi ?? 100])
          }}
          options={FULL_BANDS.map((b) => ({
            value: `${b.range[0]}-${b.range[1]}`,
            label: b.label,
          }))}
          className="h-7"
        />
        <span className="text-ink-3">of students on full marks</span>
        {filtering ? (
          <button
            type="button"
            onClick={() => {
              setQuery('')
              setTopics([])
              setLevels([])
              setKind('all')
              setSitting('all')
              setRange([0, 100])
              setExam('all')
              setYears(null)
            }}
            className="ml-auto text-blue hover:underline"
          >
            Clear filters
          </button>
        ) : null}
      </div>

      {bank.loading && !bank.data ? (
        <div className="mt-3">
          <SkeletonList rows={3} />
        </div>
      ) : null}
      {state === 'ready' ? (
        <>
          <div className="mt-3 mb-1.5 flex items-center justify-between gap-3">
            <p className="text-2xs text-ink-3 tabular-nums">
              {filtering
                ? `${results.length.toLocaleString()} ${results.length === 1 ? 'question' : 'questions'}`
                : 'Every question, newest first'}
            </p>
            <Segmented
              label="Sort"
              value={sort}
              onChange={setSort}
              options={[
                { value: 'match', label: 'Best match' },
                { value: 'newest', label: 'Newest' },
                { value: 'hardest', label: 'Hardest' },
                { value: 'easiest', label: 'Easiest' },
              ]}
              className="h-7"
            />
          </div>
          <ul className="divide-y divide-line rounded-lg ring-1 ring-line ring-inset">
            {results.length ? (
              results.slice(0, shown).map(({ q }) => {
                const full = fullMarks(q)
                return (
                  <li key={q.id}>
                    <button
                      type="button"
                      onClick={() => setOpen(q)}
                      className="flex w-full items-start gap-3 px-3 py-2.5 text-left hover:bg-hover"
                    >
                      <span className="w-36 shrink-0">
                        <span className="block font-medium text-ink">{bankRef(q)}</span>
                        <span className="text-2xs text-ink-3">
                          {q.qtype === 'mc' ? 'Multiple choice' : `${q.marks ?? '?'} marks`}
                        </span>
                      </span>
                      <span className="line-clamp-2 min-w-0 flex-1 text-ink-2">
                        {snippet(q.stem) || 'Being transcribed…'}
                      </span>
                      <span className="flex w-20 shrink-0 flex-col items-end gap-0.5">
                        {q.difficulty ? <Flames difficulty={q.difficulty} /> : null}
                        {full !== null ? (
                          <span className="text-2xs text-ink-3 tabular-nums">
                            {Math.round(full)}% full
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                )
              })
            ) : (
              <li className="px-3 py-4 text-ink-3">No question matches that.</li>
            )}
          </ul>
          {results.length > shown ? (
            <div className="mt-2 flex justify-center">
              <Button variant="ghost" size="sm" onClick={() => setShown(shown + 30)}>
                Show more
              </Button>
            </div>
          ) : null}
        </>
      ) : null}

      {open ? (
        <BankQuestionDialog
          q={open}
          subject={subject}
          onClose={() => setOpen(null)}
          paper={openInPaper(open)}
          onOpenPaper={(p) => void navigate(`/paper/${p.id}`)}
        />
      ) : null}
    </section>
  )
}

function subjectHasTwoExams(indexed: Indexed[]): boolean {
  return indexed.some(({ q }) => q.examNo === 2)
}

function YearSelect({
  label,
  value,
  span,
  onChange,
}: {
  label: string
  value: number
  span: [number, number]
  onChange: (year: number) => void
}) {
  const options: number[] = []
  for (let y = span[1]; y >= span[0]; y--) options.push(y)
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="h-7 rounded-md bg-surface px-1.5 text-2xs text-ink ring-1 ring-line outline-none ring-inset focus:ring-2 focus:ring-blue"
    >
      {options.map((y) => (
        <option key={y} value={y}>
          {y}
        </option>
      ))}
    </select>
  )
}

/**
 * The student's own copy of a bank question, so answers and scores save like any other question:
 * reuses the one already marked on that paper, or makes it from the bank (with the report and the
 * sample response as answers for self-marking).
 */
async function localQuestionFor(
  q: BankQuestion,
  paper: Paper,
  subjectId: string,
): Promise<Question> {
  const existing = (await db.list('questions', {
    where: { sourceId: paper.paperSourceId },
  })) as Question[]
  const hit = existing.find(
    (x) => (x.section ?? '').toUpperCase() === q.section.toUpperCase() && x.number === q.number,
  )
  if (hit) return hit
  const created = (await db.create('questions', {
    subjectId,
    sourceId: paper.paperSourceId,
    year: q.year,
    section: q.section || null,
    number: q.number,
    marks: q.marks,
    stemMd: q.stem.trim() || `Question ${q.number}`,
    parts: q.parts.map((p) => ({ part: p.part, marks: p.marks })),
    regions: q.regions,
    qtype: q.qtype === 'mc' ? 'mc' : 'written',
    mc:
      q.qtype === 'mc'
        ? {
            ...(q.answer ? { answer: q.answer } : {}),
            options: q.options.length ? q.options : ['A', 'B', 'C', 'D'],
            ...(q.mcPct ? { pct: q.mcPct } : {}),
          }
        : {},
    sampleMd: q.sampleMd,
  })) as Question
  if (q.reportMd)
    await db.create('answers', {
      questionId: created.id,
      kind: 'examiner_report',
      contentMd: q.reportMd,
      sourceId: paper.reportSourceId,
    })
  if (q.sampleMd)
    await db.create('answers', { questionId: created.id, kind: 'sample', contentMd: q.sampleMd })
  return created
}

function BankQuestionDialog({
  q,
  subject,
  onClose,
  paper,
  onOpenPaper,
}: {
  q: BankQuestion
  subject: Subject
  onClose: () => void
  paper: Paper | undefined
  onOpenPaper: (paper: Paper) => void
}) {
  const [reveal, setReveal] = useState(false)
  const canCrop = Boolean(paper?.paperSourceId && q.regions.length)
  const [view, setView] = useState<'paper' | 'typed'>(canCrop ? 'paper' : 'typed')
  const [local, setLocal] = useState<Question | null>(null)
  const [starting, setStarting] = useState(false)
  const [save, setSave] = useSetting<boolean>('bank.saveScores', true)
  const detail = useQuestionDetail(local?.id ?? null)
  const full = fullMarks(q)

  const answer = async (): Promise<void> => {
    if (!paper) return
    setStarting(true)
    try {
      setLocal(await localQuestionFor(q, paper, subject.id))
    } finally {
      setStarting(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => (o ? null : onClose())}
      title={`${bankRef(q)}${q.marks ? ` (${q.marks} ${q.marks === 1 ? 'mark' : 'marks'})` : ''}`}
      width={760}
      footer={
        <>
          {paper ? (
            <Button variant="secondary" onClick={() => onOpenPaper(paper)}>
              Open the paper
            </Button>
          ) : null}
          <Button variant="secondary" onClick={() => setReveal(!reveal)}>
            {reveal ? 'Hide answer' : 'Show answer'}
          </Button>
          {paper && !local ? (
            <Button variant="primary" disabled={starting} onClick={() => void answer()}>
              {starting ? 'Getting it ready…' : 'Answer it'}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2 text-2xs text-ink-3">
          {q.difficulty ? (
            <span className="inline-flex items-center gap-1.5">
              <Flames difficulty={q.difficulty} />
              {HEAT[q.difficulty].hint}
              {q.difficultySource === 'ai' ? ' (estimated; no report statistics)' : ''}
            </span>
          ) : null}
          {full !== null ? <span>· {Math.round(full)}% of students on full marks</span> : null}
          {q.qtype !== 'mc' && q.average !== null && q.marks ? (
            <span>
              · average {q.average} of {q.marks}
            </span>
          ) : null}
          {q.topics.map((t) => (
            <span key={t} className="rounded-full px-2 py-0.5 ring-1 ring-line ring-inset">
              {t}
            </span>
          ))}
        </div>

        {canCrop ? (
          <Segmented
            label="Show the question as"
            value={view}
            onChange={setView}
            options={[
              { value: 'paper', label: 'From the paper' },
              { value: 'typed', label: 'Typed out' },
            ]}
            className="h-7 self-start"
          />
        ) : null}
        {view === 'paper' && canCrop && paper?.paperSourceId ? (
          <div className="rounded-lg bg-white p-2 ring-1 ring-line ring-inset">
            <RegionImage sourceId={paper.paperSourceId} regions={q.regions} width={700} />
          </div>
        ) : q.transcribed ? (
          <Markdown className="prose-sm">{q.stem}</Markdown>
        ) : (
          <p className="whitespace-pre-wrap text-ink-2">{q.stem}</p>
        )}

        {local && paper ? (
          <div className="flex flex-col gap-3 rounded-lg p-4 ring-1 ring-line ring-inset">
            <label className="flex items-center gap-2 self-end text-2xs text-ink-2">
              <input
                type="checkbox"
                checked={save}
                onChange={(e) => setSave(e.target.checked)}
                className="size-4 accent-[var(--atlas-blue)]"
              />
              Save my score
            </label>
            <PracticeTab
              key={local.id}
              paper={paper}
              question={detail.data?.question ?? local}
              answers={detail.data?.answers ?? []}
              attempts={detail.data?.attempts ?? []}
              kind={subject.kind ?? 'other'}
              save={save}
            />
          </div>
        ) : null}

        {reveal ? (
          <div className="flex flex-col gap-3 rounded-lg bg-active p-4">
            {q.answer ? <p className="font-medium text-ink">Answer: {q.answer}</p> : null}
            {q.mcPct ? (
              <p className="text-2xs text-ink-3 tabular-nums">
                {Object.entries(q.mcPct)
                  .map(([k, v]) => `${k} ${v}%`)
                  .join(' · ')}
              </p>
            ) : null}
            {q.sampleMd ? (
              <div>
                <p className="mb-1 text-2xs font-medium text-ink-3">Sample response</p>
                <Markdown className="prose-sm">{q.sampleMd}</Markdown>
              </div>
            ) : null}
            {q.reportMd ? (
              <div>
                <p className="mb-1 text-2xs font-medium text-ink-3">Examiner report</p>
                <Markdown className="prose-sm">{q.reportMd}</Markdown>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Dialog>
  )
}
