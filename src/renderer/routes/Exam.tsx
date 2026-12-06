import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import {
  ChevronDown,
  ChevronRight,
  FilePlus2,
  FolderSearch,
  Layers,
  Search,
  Shuffle,
  Upload,
  X,
} from 'lucide-react'
import type { Attempt, Paper, Question, Region, Source } from '@shared/models'
import { PAPER_GROUPS } from '@shared/models'
import { Button } from '@/design/Button'
import { Dialog } from '@/design/Dialog'
import { Field, Select, SubjectDot } from '@/design/Form'
import { Segmented } from '@/design/Segmented'
import { EmptyState, SkeletonList } from '@/design/States'
import { useToast } from '@/design/Toast'
import { GROUP_LABEL, paperScore, structureLine, syncPapers } from '@/features/paper/data'
import { SitSetup } from '@/features/paper/SitSetup'
import { QuestionBank } from '@/features/exam/QuestionBank'
import { RegionImage } from '@/features/questions/RegionImage'
import { VcaaLibrary } from '@/features/exam/VcaaLibrary'
import { db, useLive } from '@/lib/api'
import { useSubjects } from '@/lib/app-state'
import { cn } from '@/lib/cn'
import { call } from '@/lib/ipc'
import { useSetting } from '@/lib/settings'

function useExamData(subjectId: string | null) {
  return useLive(
    ['papers', 'sources', 'questions', 'attempts'],
    async () => {
      if (!subjectId) return null
      const [papers, sources, questions, attempts] = await Promise.all([
        db.list('papers', { where: { subjectId }, orderBy: 'year', desc: true }) as Promise<
          Paper[]
        >,
        db.list('sources') as Promise<Source[]>,
        db.list('questions', { where: { subjectId }, orderBy: 'createdAt' }) as Promise<Question[]>,
        db.list('attempts') as Promise<Attempt[]>,
      ])
      return { papers, sources, questions, attempts }
    },
    [subjectId],
  )
}

/** Exam home: find any question, more ways to practise, and the paper library. */
export function Exam() {
  const subjects = useSubjects()
  const navigate = useNavigate()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [remembered, setRemembered] = useSetting<string | null>('exam.subject', null)
  const subjectId = params.get('subject') ?? remembered ?? subjects[0]?.id ?? null
  const subject = subjects.find((s) => s.id === subjectId) ?? subjects[0]
  const data = useExamData(subject?.id ?? null)
  const [collapsed, setCollapsed] = useSetting<string[]>('exam.collapsed', ['earlier'])
  const [sitPaper, setSitPaper] = useState<Paper | null>(null)
  const [adding, setAdding] = useState(false)
  const [layout, setLayout] = useSetting<'gallery' | 'list'>('exam.layout', 'gallery')
  const [search, setSearch] = useState('')
  const synced = useRef<string | null>(null)

  // Turn exam files in the library into papers, paired with their reports.
  useEffect(() => {
    if (!subject || !data.data || synced.current === subject.id) return
    synced.current = subject.id
    void syncPapers(subject, data.data.sources).then((made) => {
      if (made > 0)
        toast({ title: `Found ${made} past ${made === 1 ? 'paper' : 'papers'} in your library` })
    })
  }, [subject, data.data, toast])

  const papers = useMemo(() => data.data?.papers ?? [], [data.data])
  const questions = useMemo(() => data.data?.questions ?? [], [data.data])
  const sourceById = useMemo(
    () => new Map((data.data?.sources ?? []).map((s) => [s.id, s])),
    [data.data],
  )
  const questionsOf = (paper: Paper): Question[] =>
    questions.filter((q) => q.sourceId === paper.paperSourceId)

  if (!subject) {
    return (
      <div className="p-8">
        <EmptyState eyebrow="Exam" title="Add a subject first">
          Papers and questions belong to a subject.{' '}
          <Link to="/settings?tab=subjects" className="text-blue hover:underline">
            Add one in Settings
          </Link>
          .
        </EmptyState>
      </div>
    )
  }

  const paperFilter = paperQuery(search)
  const groups = PAPER_GROUPS.map((group) => ({
    group,
    items: papers.filter((p) => p.grp === group && (!paperFilter || paperFilter(p))),
  })).filter((g) => g.items.length)
  const cards = [
    {
      title: 'Quick test',
      body: 'Real past multiple choice, weighted to weak topics',
      icon: Shuffle,
      to: `/questions?tab=practice`,
    },
    {
      title: 'Build a practice exam',
      body: 'The real VCAA layout, from past and new questions',
      icon: FilePlus2,
      to: '/exam-builder',
    },
    {
      title: 'Practice sets',
      body: `${questions.length ? 'Weakest first, from your marked questions' : 'Mark questions to make sets'}`,
      icon: Layers,
      to: '/questions?tab=practice',
    },
    {
      title: 'Search questions',
      body: 'Every question, answer and examiner report',
      icon: FolderSearch,
      to: '/questions',
    },
  ]

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[760px] px-6 pt-10 pb-16">
        <header className="mb-9 flex items-end justify-between gap-6">
          <div className="min-w-0">
            <h1 className="text-[2rem] leading-10 font-semibold tracking-[-0.025em] text-ink">
              Exam
            </h1>
            <p className="mt-1.5 max-w-[52ch] text-ink-2">
              Practise under exam conditions, then see exactly where the marks went, on your own
              answers.
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button
              variant="secondary"
              icon={<Upload className="size-4" />}
              onClick={() => setAdding(true)}
            >
              Submit written work
            </Button>
            <Button
              variant="secondary"
              disabled={!papers.length}
              onClick={() => setSitPaper(papers[0] ?? null)}
            >
              Sit the latest paper
            </Button>
            <Button
              variant="primary"
              icon={<FilePlus2 className="size-4" />}
              onClick={() =>
                void navigate(`/exam-builder${subject ? `?subject=${subject.id}` : ''}`)
              }
            >
              Build a practice exam
            </Button>
          </div>
        </header>

        <nav
          aria-label="Subject"
          className="sticky top-0 z-10 -mx-6 mb-8 flex gap-1.5 overflow-x-auto border-b border-line bg-surface/95 px-6 py-2.5 backdrop-blur"
        >
          {subjects.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={s.id === subject.id}
              onClick={() => {
                setRemembered(s.id)
                setParams({ subject: s.id }, { replace: true })
                synced.current = null
              }}
              className={cn(
                'inline-flex h-8 shrink-0 items-center gap-2 rounded-full px-3 text-[0.8125rem] font-medium transition-colors',
                s.id === subject.id
                  ? 'bg-ink text-surface'
                  : 'text-ink-2 ring-1 ring-line ring-inset hover:bg-hover hover:text-ink',
              )}
            >
              <SubjectDot colour={s.colour} className="size-2" />
              {s.name}
            </button>
          ))}
        </nav>

        <section className="mb-10">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-[1.0625rem] font-semibold text-ink">{subject.name} papers</h2>
            <Segmented
              label="Show papers as"
              value={layout}
              onChange={setLayout}
              options={[
                {
                  value: 'gallery',
                  label: 'Gallery',
                },
                { value: 'list', label: 'List' },
              ]}
              className="h-7"
            />
          </div>
          <div className="relative mb-4">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3"
              aria-hidden
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search exams and questions"
              placeholder={'Search exams and questions: "2023", "NHT", "titration", "2019 B4"…'}
              className="h-10 w-full rounded-lg bg-surface pr-9 pl-9 text-[0.9375rem] text-ink ring-1 ring-line outline-none ring-inset placeholder:text-ink-3 focus:ring-2 focus:ring-blue"
            />
            {search ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch('')}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-ink-3 hover:bg-hover"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </div>
          {data.loading && !data.data ? <SkeletonList rows={4} /> : null}
          {data.data && groups.length === 0 ? (
            // Nothing added yet: the official papers are the way in, so they come first.
            <div className="flex flex-col gap-3">
              <VcaaLibrary subject={subject} title={null} />
              <p className="text-2xs text-ink-3">
                Have your own papers? Import them in the{' '}
                <Link to="/library" className="text-blue hover:underline">
                  Library
                </Link>{' '}
                or{' '}
                <button
                  type="button"
                  onClick={() => setAdding(true)}
                  className="text-blue hover:underline"
                >
                  add one by hand
                </button>
                .
              </p>
            </div>
          ) : null}
          <div className="flex flex-col gap-2">
            {groups.map(({ group, items }) => {
              const closed = collapsed.includes(group)
              return (
                <div key={group}>
                  <button
                    type="button"
                    aria-expanded={!closed}
                    onClick={() =>
                      setCollapsed(
                        closed ? collapsed.filter((g) => g !== group) : [...collapsed, group],
                      )
                    }
                    className="flex w-full items-center gap-1.5 rounded-md px-1 py-1.5 text-left hover:bg-hover"
                  >
                    {closed ? (
                      <ChevronRight className="size-4 text-ink-3" aria-hidden />
                    ) : (
                      <ChevronDown className="size-4 text-ink-3" aria-hidden />
                    )}
                    <span className="font-medium text-ink">{GROUP_LABEL[group]}</span>
                    <span className="text-ink-3 tabular-nums">{items.length}</span>
                  </button>
                  {closed ? null : layout === 'gallery' ? (
                    <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {items.map((paper) => {
                        const qs = questionsOf(paper)
                        const best = paperScore(qs, data.data?.attempts ?? [])
                        const source = sourceById.get(paper.paperSourceId)
                        return (
                          <li
                            key={paper.id}
                            className="flex flex-col overflow-hidden rounded-xl ring-1 ring-line ring-inset"
                          >
                            <button
                              type="button"
                              onClick={() => void navigate(`/paper/${paper.id}`)}
                              aria-label={`Open ${paper.title}`}
                              className="block border-b border-line bg-sunken p-3 hover:bg-hover"
                            >
                              <Cover sourceId={paper.paperSourceId} />
                            </button>
                            <div className="flex flex-1 flex-col gap-0.5 px-3 pt-2.5">
                              <span className="font-medium text-ink">{paper.title}</span>
                              <span className="text-2xs text-ink-3">
                                {structureLine(paper, qs, source?.pageCount ?? null)}
                              </span>
                              {best ? (
                                <span className="text-2xs text-ink-3 tabular-nums">
                                  best {best.score}/{best.max}
                                </span>
                              ) : null}
                            </div>
                            <div className="flex items-center gap-1 px-2 pt-1.5 pb-2.5">
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={!paper.reportSourceId}
                                onClick={() =>
                                  void navigate(`/paper/${paper.id}?view=report&nav=1`)
                                }
                              >
                                Report
                              </Button>
                              <Button variant="ghost" size="sm" onClick={() => setSitPaper(paper)}>
                                Sit it
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Type in or scan the answers you wrote, then get them marked with a feedback sheet"
                                onClick={() => void navigate(`/mark/${paper.id}`)}
                              >
                                Mark
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                className="ml-auto"
                                onClick={() => void navigate(`/paper/${paper.id}`)}
                              >
                                Open
                              </Button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  ) : (
                    <ul className="mt-1 divide-y divide-line rounded-xl ring-1 ring-line ring-inset">
                      {items.map((paper) => {
                        const qs = questionsOf(paper)
                        const best = paperScore(qs, data.data?.attempts ?? [])
                        const source = sourceById.get(paper.paperSourceId)
                        return (
                          <li key={paper.id} className="flex items-center gap-3 px-4 py-3">
                            <div className="min-w-0 flex-1">
                              <p className="flex items-center gap-2">
                                <span className="font-medium text-ink">{paper.title}</span>
                                {best ? (
                                  <span className="text-2xs text-ink-3 tabular-nums">
                                    best {best.score}/{best.max} ·{' '}
                                    {new Date(best.at).toLocaleDateString(undefined, {
                                      day: 'numeric',
                                      month: 'short',
                                    })}
                                  </span>
                                ) : null}
                              </p>
                              <p className="text-2xs text-ink-3">
                                {structureLine(paper, qs, source?.pageCount ?? null)}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={!paper.reportSourceId}
                                onClick={() =>
                                  void navigate(`/paper/${paper.id}?view=report&nav=1`)
                                }
                              >
                                Report
                              </Button>
                              <Button variant="ghost" size="sm" onClick={() => setSitPaper(paper)}>
                                Sit it
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Type in or scan the answers you wrote, then get them marked with a feedback sheet"
                                onClick={() => void navigate(`/mark/${paper.id}`)}
                              >
                                Mark
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => void navigate(`/paper/${paper.id}`)}
                              >
                                Open
                              </Button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        <QuestionBank subject={subject} papers={papers} query={search} onQuery={setSearch} />

        <section className="mb-10">
          <h2 className="mb-3 text-[1.0625rem] font-semibold text-ink">More practice</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {cards.map((card) => (
              <Link
                key={card.title}
                to={card.to}
                className="flex flex-col gap-2 rounded-xl p-3.5 ring-1 ring-line ring-inset transition-colors hover:bg-hover"
              >
                <card.icon className="size-4 text-ink-2" aria-hidden />
                <span className="font-medium text-ink">{card.title}</span>
                <span className="text-2xs leading-4 text-ink-3">{card.body}</span>
              </Link>
            ))}
          </div>
        </section>

        {groups.length ? <VcaaLibrary subject={subject} /> : null}
      </div>
      {sitPaper ? (
        <SitSetup
          paper={sitPaper}
          questions={questionsOf(sitPaper)}
          onClose={() => setSitPaper(null)}
        />
      ) : null}
      <AddPaperDialog
        open={adding}
        onOpenChange={setAdding}
        subjectId={subject.id}
        sources={(data.data?.sources ?? []).filter((s) => s.mime === 'application/pdf')}
        papers={papers}
      />
    </div>
  )
}

/** Add a paper by hand: choose its PDF and, optionally, its report; or attach marked work. */
function AddPaperDialog({
  open,
  onOpenChange,
  subjectId,
  sources,
  papers,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  subjectId: string
  sources: Source[]
  papers: Paper[]
}) {
  const toast = useToast()
  const [mode, setMode] = useState<'paper' | 'work'>('work')
  const [paperSource, setPaperSource] = useState('')
  const [reportSource, setReportSource] = useState('')
  const [title, setTitle] = useState('')
  const [forPaper, setForPaper] = useState('')
  const [myPapers, setMyPapers] = useSetting<Record<string, string>>('paper.mine', {})

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={mode === 'work' ? 'Submit written work' : 'Add a paper'}
      description={
        mode === 'work'
          ? 'Attach a scan or PDF of a paper you wrote. It opens as “My paper” next to the original.'
          : 'Choose an exam PDF already in your library, and its report if you have it.'
      }
      footer={
        <div className="flex w-full items-center justify-between">
          <button
            type="button"
            className="text-2xs text-blue hover:underline"
            onClick={() => setMode(mode === 'work' ? 'paper' : 'work')}
          >
            {mode === 'work' ? 'Add a paper instead' : 'Submit written work instead'}
          </button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            {mode === 'work' ? (
              <Button
                variant="primary"
                disabled={!forPaper}
                onClick={() =>
                  void call('library:pickAndImport', { subjectId, kind: 'other' }).then((rows) => {
                    const row = rows[0] as { id?: string } | undefined
                    if (!row?.id) return
                    setMyPapers({ ...myPapers, [forPaper]: row.id })
                    toast({
                      title: 'Your paper is attached',
                      description: 'Open the paper and choose My paper.',
                    })
                    onOpenChange(false)
                  })
                }
              >
                Choose file…
              </Button>
            ) : (
              <Button
                variant="primary"
                disabled={!paperSource}
                onClick={() =>
                  void db
                    .create('papers', {
                      subjectId,
                      title:
                        title.trim() || sources.find((s) => s.id === paperSource)?.title || 'Paper',
                      grp: 'mine',
                      paperSourceId: paperSource,
                      reportSourceId: reportSource || null,
                    })
                    .then(() => {
                      toast({ title: 'Paper added' })
                      onOpenChange(false)
                    })
                }
              >
                Add paper
              </Button>
            )}
          </div>
        </div>
      }
    >
      {mode === 'work' ? (
        <Field label="Which paper is it for?">
          <Select value={forPaper} onChange={(e) => setForPaper(e.target.value)}>
            <option value="">Choose a paper</option>
            {papers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </Select>
        </Field>
      ) : (
        <div className="flex flex-col gap-3">
          <Field label="Paper">
            <Select value={paperSource} onChange={(e) => setPaperSource(e.target.value)}>
              <option value="">Choose a PDF</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Examiner report (optional)">
            <Select value={reportSource} onChange={(e) => setReportSource(e.target.value)}>
              <option value="">None</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Title" hint="For example “2024 Trial Exam 2”.">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={cn(
                'h-9 w-full rounded-md px-3 ring-1 ring-line-strong ring-inset outline-none focus:ring-2 focus:ring-focus',
              )}
            />
          </Field>
        </div>
      )}
    </Dialog>
  )
}

const COVER: Region[] = [{ page: 1, x: 0, y: 0, w: 1, h: 1 }]

/** A paper's front page, drawn only once it scrolls into view. */
function Cover({ sourceId }: { sourceId: string | null }) {
  const ref = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setSeen(true)
      },
      { rootMargin: '300px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [seen])
  return (
    <div
      ref={ref}
      className="aspect-[1/1.414] w-full overflow-hidden rounded-sm bg-white shadow-sm"
    >
      {seen && sourceId ? <RegionImage sourceId={sourceId} regions={COVER} width={220} /> : null}
    </div>
  )
}

/**
 * Narrows the papers when the search is about papers ("2023", "NHT", "exam 1"); null when it
 * is about question content, which only Find a question answers.
 */
function paperQuery(text: string): ((p: Paper) => boolean) | null {
  const t = text.trim().toLowerCase()
  if (!t) return null
  const words = t.split(/\s+/)
  const paperish = words.every((w) =>
    /^(20\d\d|19\d\d|nht|exam|e?[12]|vcaa|november|main)$/.test(w),
  )
  if (!paperish) return null
  const year = /\b((?:19|20)\d\d)\b/.exec(t)?.[1]
  const nht = words.includes('nht')
  const main = words.includes('november') || words.includes('main')
  const exam = /\b(?:exam\s*|e)([12])\b/.exec(t)?.[1]
  return (p) =>
    (!year || p.year === Number(year)) &&
    (!nht || p.sitting === 'nht') &&
    (!main || p.sitting !== 'nht') &&
    (!exam || p.exam === exam)
}
