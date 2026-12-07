import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ListTree,
  Loader2,
  PanelRight,
  Sparkles,
  Trash2,
} from 'lucide-react'
import type { Answer, Attempt, Paper, Question, Region, Source, Topic } from '@shared/models'
import { Button, IconButton } from '@/design/Button'
import { Dialog } from '@/design/Dialog'
import { Segmented } from '@/design/Segmented'
import { EmptyState, Skeleton } from '@/design/States'
import { useToast } from '@/design/Toast'
import { Tooltip } from '@/design/Tooltip'
import { MoreTab } from '@/features/paper/MoreTab'
import { AskDrawer } from '@/features/paper/AskDrawer'
import { autoMarkPaper } from '@/features/paper/autoMark'
import { useAnnotations, SWATCHES, type Tool } from '@/features/paper/annotations'
import { InspectorHeader } from '@/features/paper/InspectorHeader'
import { Navigator } from '@/features/paper/Navigator'
import { OverviewTab } from '@/features/paper/OverviewTab'
import { PdfPane, type PdfPaneHandle, type TextAction } from '@/features/paper/PdfPane'
import { PracticeTab } from '@/features/paper/PracticeTab'
import { questionContext, questionRef, structureLine } from '@/features/paper/data'
import { useSharedPdf } from '@/features/questions/pdf-cache'
import { QuestionDetails } from '@/features/questions/QuestionDetails'
import { useQuestionDetail } from '@/features/questions/data'
import {
  guessMarks,
  guessNumber,
  questionText,
  regionImage,
  regionText,
} from '@/features/questions/regions'
import { AddEntry, type EntrySeed } from '@/features/logbook/AddEntry'
import { logbookSubject } from '@shared/logbook'
import { subjectKeyFor } from '@shared/papers'
import { Buddy } from '@/mascot/Buddy'
import { changed, db, useLive } from '@/lib/api'
import { useSubjects } from '@/lib/app-state'
import { cn } from '@/lib/cn'
import { platform } from '@/lib/ipc'
import { isMac } from '@/lib/keys'
import { useNarrow } from '@/lib/narrow'
import { useSetting } from '@/lib/settings'

type View = 'paper' | 'report' | 'solutions' | 'tutor' | 'mine'
type Tab = 'overview' | 'practice' | 'more'
const VIEWS: View[] = ['paper', 'report', 'solutions', 'mine']
const VIEW_LABEL: Record<View, string> = {
  paper: 'Paper',
  report: 'Examiner report',
  solutions: 'Solutions',
  tutor: 'Tutor',
  mine: 'My paper',
}
/** A Contour booklet's copies as tabs (D-090): no report; workshops have no homework. */
const BOOKLET_LABEL: Record<View, string> = {
  paper: 'Blank',
  report: 'Examiner report',
  solutions: 'Homework solutions',
  tutor: 'Tutor',
  mine: 'Mine',
}
const viewsOf = (paper: Paper | null): View[] =>
  paper?.grp !== 'booklet'
    ? VIEWS
    : /·\s*workshop$/i.test(paper.title)
      ? ['paper', 'tutor', 'mine']
      : ['paper', 'solutions', 'tutor', 'mine']
const labelOf = (paper: Paper | null, v: View): string =>
  (paper?.grp === 'booklet' ? BOOKLET_LABEL : VIEW_LABEL)[v]

const TEXT_PROMPT: Record<TextAction, (t: string) => string> = {
  ask: (t) => `About this part of the paper: “${t}”`,
  explain: (t) => `Explain this simply, as if I am seeing it for the first time: “${t}”`,
  define: (t) => `Define, in VCE terms: “${t}”`,
  examiner: (t) => `What does the examiner want to see in an answer here? “${t}”`,
}

function useWorkspaceData(paperId: string | undefined) {
  return useLive(
    ['papers', 'sources', 'questions', 'attempts', 'topics'],
    async () => {
      if (!paperId) return null
      const paper = (await db.get('papers', paperId)) as Paper | undefined
      if (!paper) return { paper: null }
      const [papers, sources, questions, attempts, topics] = await Promise.all([
        db.list('papers', {
          where: { subjectId: paper.subjectId },
          orderBy: 'year',
          desc: true,
        }) as Promise<Paper[]>,
        db.list('sources') as Promise<Source[]>,
        db.list('questions', {
          where: { subjectId: paper.subjectId },
          orderBy: 'createdAt',
        }) as Promise<Question[]>,
        db.list('attempts') as Promise<Attempt[]>,
        db.list('topics', { where: { subjectId: paper.subjectId } }) as Promise<Topic[]>,
      ])
      return { paper, papers, sources, questions, attempts, topics }
    },
    [paperId],
  )
}

/** Sorts questions the way they appear: by first page, then down the page. */
function byPosition(a: Question, b: Question): number {
  const ra = a.regions[0]
  const rb = b.regions[0]
  if (!ra || !rb) return (ra ? -1 : 0) - (rb ? -1 : 0) || a.createdAt - b.createdAt
  return ra.page - rb.page || ra.y - rb.y
}

function hit(regions: Region[], page: number, x: number, y: number): boolean {
  return regions.some(
    (r) => r.page === page && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h,
  )
}

/**
 * The paper workspace: the question navigator on the left, the paper (or its report, solutions,
 * or your own marked paper) in the middle, and the question inspector on the right.
 */
export function PaperWorkspace() {
  const { paperId } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const subjects = useSubjects()
  const [params, setParams] = useSearchParams()
  const data = useWorkspaceData(paperId)
  const paper = data.data?.paper ?? null
  const subject = subjects.find((s) => s.id === paper?.subjectId)

  const [mine, setMine] = useSetting<Record<string, string>>('paper.mine', {})
  const narrow = useNarrow()
  const [navSetting, setNavSetting] = useSetting<boolean>(
    `paper.nav.${paper?.subjectId ?? 'none'}`,
    true,
  )
  const [inspectorSetting, setInspectorOpen] = useSetting<boolean>('paper.inspector', true)
  // On a phone the panels slide over the paper instead of sitting beside it, and start closed.
  const [phoneNav, setPhoneNav] = useState(false)
  const navOpen = narrow ? phoneNav : navSetting
  const setNavOpen = narrow ? setPhoneNav : setNavSetting
  const [revealed, setRevealed] = useSetting<string[]>('paper.revealed', [])
  const [color, setColor] = useSetting<string>('paper.colour', SWATCHES[0])
  const [tool, setTool] = useState<Tool>('select')
  const [locked, setLocked] = useState(false)
  const [split, setSplit] = useState(false)
  const [hover, setHover] = useState<{ id: string; page: number } | null>(null)
  const [ask, setAsk] = useState<{ prompt: string | null; extra: string } | null>(null)
  const [editing, setEditing] = useState(false)
  const pane = useRef<PdfPaneHandle>(null)
  const [seed, setSeed] = useState<{ key: string; seed: EntrySeed } | null>(null)
  const logbook = subject ? logbookSubject(subjectKeyFor(subject.name)) : null

  const views = viewsOf(paper)
  const asked = (views.includes(params.get('view') as View) ? params.get('view') : 'paper') as View
  const tab = (
    ['overview', 'practice', 'more'].includes(params.get('tab') ?? '')
      ? params.get('tab')
      : 'overview'
  ) as Tab
  const selectedId = params.get('q')
  const setParam = useCallback(
    (next: Record<string, string | null>) =>
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev)
          for (const [k, v] of Object.entries(next)) {
            if (v === null) p.delete(k)
            else p.set(k, v)
          }
          return p
        },
        { replace: true },
      ),
    [setParams],
  )

  // A deep link can open the navigator (…?nav=1).
  useEffect(() => {
    if (params.get('nav') === '1') {
      setNavOpen(true)
      setParam({ nav: null })
    }
  }, [params, setNavOpen, setParam])

  const sources = data.data?.sources ?? []
  const sourceFor = (v: View): string | null => {
    if (!paper) return null
    if (v === 'paper') {
      // A booklet with no blank copy keeps another copy as its paper; its Blank tab is empty.
      const id = paper.paperSourceId
      if (
        paper.grp === 'booklet' &&
        [paper.solutionsSourceId, paper.aidSourceId, mine[paper.id]].includes(id)
      )
        return null
      return id
    }
    if (v === 'report') return paper.reportSourceId
    if (v === 'solutions') return paper.solutionsSourceId
    if (v === 'tutor') return paper.aidSourceId
    return mine[paper.id] ?? null
  }
  // A booklet opens on its first copy there is when the asked-for one is missing.
  const view: View =
    paper?.grp === 'booklet' && !sourceFor(asked)
      ? (views.find((v) => sourceFor(v)) ?? asked)
      : asked
  const sourceId = sourceFor(view)
  const source = sources.find((s) => s.id === sourceId)
  const annotations = useAnnotations(sourceId)
  const pdf = useSharedPdf(sourceId)
  // A search hit can open the paper on its page (…?page=14).
  const wantPage = Number(params.get('page') ?? 0)
  useEffect(() => {
    if (!wantPage || pdf.status !== 'ready') return
    const t = setTimeout(() => {
      pane.current?.goTo(wantPage)
      setParam({ page: null })
    }, 300)
    return () => clearTimeout(t)
  }, [wantPage, pdf.status, setParam])

  const paperQuestions = useMemo(
    () =>
      (data.data?.questions ?? [])
        .filter((q) => paper && q.sourceId === paper.paperSourceId)
        .sort(byPosition),
    [data.data?.questions, paper],
  )
  const index = paperQuestions.findIndex((q) => q.id === selectedId)
  const selected = index >= 0 ? paperQuestions[index] : undefined
  const detail = useQuestionDetail(selected?.id ?? null)
  const answers: Answer[] = detail.data?.answers ?? []
  const attempts = (data.data?.attempts ?? []).filter((a) => a.questionId === selected?.id)
  const isRevealed = selected ? revealed.includes(selected.id) : false
  // On a phone the inspector covers the paper while a question is picked.
  const inspectorOpen = narrow ? Boolean(selected) || Boolean(ask) : inspectorSetting
  const sectionNames = [
    ...new Set(paperQuestions.map((q) => q.section).filter((s): s is string => Boolean(s))),
  ]

  /** Which boxes to draw in this view: question boxes on the paper, report boxes in the report. */
  const boxesOf = (q: Question): Region[] =>
    view === 'report' ? q.reportRegions : view === 'paper' ? q.regions : []

  const select = useCallback(
    (q: Question | undefined, scroll = true) => {
      if (!q) return
      setParam({ q: q.id })
      const target =
        view === 'report' ? q.reportRegions[0] : view === 'paper' ? q.regions[0] : undefined
      if (scroll && target) pane.current?.goTo(target.page, target.y)
    },
    [setParam, view],
  )
  const step = (delta: number): void =>
    select(
      paperQuestions[
        Math.max(0, Math.min(paperQuestions.length - 1, (index < 0 ? -1 : index) + delta))
      ],
    )
  const reveal = (): void => {
    if (selected && !isRevealed) setRevealed([...revealed, selected.id])
  }
  const hide = (): void => {
    if (selected) setRevealed(revealed.filter((id) => id !== selected.id))
  }
  const setView = (v: View): void => {
    if (!sourceFor(v)) {
      toast({
        title: `No ${labelOf(paper, v).toLowerCase()} ${paper?.grp === 'booklet' ? 'copy' : 'for this paper'}`,
        description:
          paper?.grp === 'booklet'
            ? 'Add it with its row on the booklet’s card in the subject’s Contour library.'
            : v === 'mine'
              ? 'Add your written work from the Exam page.'
              : 'Import it in the Library and it pairs automatically.',
      })
      return
    }
    setParam({ view: v })
  }

  // Keyboard: 1–4 views, [ and ] questions, R reveal, A answer, Esc closes things.
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined)
  const onKey = (e: KeyboardEvent): void => {
    const t = e.target as HTMLElement | null
    if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const v = views[Number(e.key) - 1]
    if (v) setView(v)
    else if (e.key === '[' || (e.key === 'ArrowUp' && e.shiftKey)) step(-1)
    else if (e.key === ']' || (e.key === 'ArrowDown' && e.shiftKey)) step(1)
    else if (e.key.toLowerCase() === 'r' && selected) {
      if (isRevealed) hide()
      else reveal()
    } else if (e.key.toLowerCase() === 'a' && selected) setParam({ tab: 'practice' })
    else if (e.key === 'Escape') {
      if (ask) setAsk(null)
      else if (tool !== 'select') setTool('select')
      else if (selected) setParam({ q: null })
      else return
    } else return
    e.preventDefault()
  }
  useEffect(() => {
    keys.current = onKey
  })
  useEffect(() => {
    const on = (e: KeyboardEvent): void => keys.current(e)
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  // Opening a deep link scrolls to its question once the pages exist.
  const scrolled = useRef<string | null>(null)
  useEffect(() => {
    if (!selected || !pdf.doc || scrolled.current === `${view}:${selected.id}`) return
    scrolled.current = `${view}:${selected.id}`
    const target =
      view === 'report'
        ? selected.reportRegions[0]
        : view === 'paper'
          ? selected.regions[0]
          : undefined
    if (target) setTimeout(() => pane.current?.goTo(target.page, target.y), 60)
  }, [selected, pdf.doc, view])

  // Finds every question on the paper and links the examiner report, once per paper and report.
  const [autoDone, setAutoDone, autoLoaded] = useSetting<string[]>('paper.autoMarked', [])
  const [finding, setFinding] = useState(false)
  const [scanned, setScanned] = useState(false)
  const autoKey = paper ? `${paper.id}:${paper.reportSourceId ?? ''}` : null
  const findQuestions = useCallback(
    async (manual: boolean): Promise<void> => {
      if (!paper || !autoKey) return
      setFinding(true)
      try {
        const r = await autoMarkPaper(paper, paperQuestions)
        setScanned(r.scanned)
        if (!r.scanned) setAutoDone([...autoDone.filter((k) => k !== autoKey), autoKey])
        if (r.created)
          toast({
            title: `Found ${r.created} question${r.created === 1 ? '' : 's'}`,
            description: r.linked
              ? `${r.linked} linked to the examiner report.`
              : paper.reportSourceId
                ? 'The report did not match; you can box its parts by hand.'
                : 'Add the examiner report to link answers and marks.',
            tone: 'success',
          })
        else if (r.linked)
          toast({ title: `Linked ${r.linked} questions to the examiner report`, tone: 'success' })
        else if (manual)
          toast({
            title: r.scanned ? 'This paper is a scan' : 'No questions found',
            description: r.scanned
              ? 'Atlas cannot read its text. Use “Mark a question” to box each one.'
              : 'Use “Mark a question” to box each one by hand.',
          })
      } catch (e) {
        if (manual) toast({ title: e instanceof Error ? e.message : 'Could not read the paper' })
      } finally {
        setFinding(false)
      }
    },
    [paper, autoKey, paperQuestions, autoDone, setAutoDone, toast],
  )
  const loadedQuestions = Boolean(data.data?.questions)
  useEffect(() => {
    if (!autoLoaded || !autoKey || !loadedQuestions || finding || autoDone.includes(autoKey)) return
    const needs =
      paperQuestions.length === 0 ||
      Boolean(paper?.reportSourceId && paperQuestions.some((q) => !q.reportRegions.length))
    if (!needs) return
    const t = setTimeout(() => void findQuestions(false), 0)
    return () => clearTimeout(t)
    // Only when the paper, its report or the loaded state changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLoaded, autoKey, loadedQuestions])

  if (data.loading && !data.data) return <Skeleton className="m-6 h-[70vh]" />
  if (!paper)
    return (
      <EmptyState
        title="Paper not found"
        action={<Button onClick={() => void navigate('/exam')}>Back to Exam</Button>}
      >
        It may have been removed. Go back to the Exam page to pick another.
      </EmptyState>
    )

  const onBox = async (region: Region): Promise<void> => {
    setTool('select')
    if (view === 'report') {
      if (!selected) {
        toast({
          title: 'Pick a question first',
          description: 'Then draw the box around where the report discusses it.',
        })
        return
      }
      await db.update('questions', selected.id, {
        reportRegions: [...selected.reportRegions, region],
      })
      changed('questions')
      toast({ title: `Report box added to ${questionRef(paper, selected)}` })
      return
    }
    if (view !== 'paper' || !paper.subjectId) return
    const text = pdf.doc ? await questionText(pdf.doc, [region]) : ''
    const created = await db.create('questions', {
      subjectId: paper.subjectId,
      sourceId: paper.paperSourceId,
      year: paper.year,
      paper: paper.exam,
      number: guessNumber(text) ?? String(paperQuestions.length + 1),
      marks: guessMarks(text),
      stemMd: text || `Question on page ${region.page}`,
      pageRefs: [region.page],
      regions: [region],
    })
    changed('questions')
    setParam({ q: created.id })
  }

  const onArea = async (region: Region): Promise<void> => {
    const forLogbook = tool === 'logbook'
    setTool('select')
    if (forLogbook) {
      if (!pdf.doc) return
      if (!logbook) {
        toast({ title: 'No error logbook for this subject yet', tone: 'info' })
        return
      }
      const [img, text] = await Promise.all([
        regionImage(pdf.doc, region),
        regionText(pdf.doc, region),
      ])
      if (!img) return
      setSeed({
        key: crypto.randomUUID(),
        seed: {
          img,
          text,
          source: `${paper.grp === 'booklet' ? 'Contour ' : ''}${paper.title}${view === 'solutions' ? ' (solutions)' : ''} · p. ${region.page}`,
        },
      })
      return
    }
    const text = pdf.doc ? await regionText(pdf.doc, region) : ''
    setAsk({
      prompt: 'Explain what is in this part of the page.',
      extra: `The student selected this part of page ${region.page}:\n${text || '(no text could be read from it)'}`,
    })
  }

  const context =
    (selected
      ? questionContext(selected, paper, answers)
      : `${paper.title}. ${structureLine(paper, paperQuestions, source?.pageCount ?? null)}`) +
    (ask?.extra ? `\n\n${ask.extra}` : '')

  const overlay = (page: number) => (
    <div className="pointer-events-none absolute inset-0">
      {paperQuestions.flatMap((q) =>
        boxesOf(q)
          .map((r, i) => ({ r, i }))
          .filter(({ r }) => r.page === page)
          .map(({ r, i }) => {
            const on = q.id === selected?.id
            const over = hover?.id === q.id && !on
            const label = `Q${q.number ?? '?'}`
            return (
              <div
                key={`${q.id}-${i}`}
                data-question-box={q.id}
                className={cn(
                  'absolute rounded-[3px] transition-[box-shadow,background-color] duration-100',
                  on
                    ? 'bg-blue/[0.04] ring-2 ring-blue'
                    : over
                      ? 'bg-blue/[0.03] ring-1 ring-blue/50'
                      : '',
                )}
                style={{
                  left: `${r.x * 100}%`,
                  top: `${r.y * 100}%`,
                  width: `${r.w * 100}%`,
                  height: `${r.h * 100}%`,
                }}
              >
                {on && i === 0 ? (
                  <span className="absolute -top-[1px] left-0 -translate-y-full rounded-t-[4px] bg-blue px-1.5 py-px text-2xs font-semibold text-white">
                    {label}
                  </span>
                ) : null}
                {over && i === 0 ? (
                  <span className="absolute top-0 left-full ml-2 rounded-md bg-ink px-2 py-1 text-2xs font-medium whitespace-nowrap text-surface shadow-sm">
                    {label}
                    {q.marks !== null ? ` · ${q.marks} mark${q.marks === 1 ? '' : 's'}` : ''}
                    {q.stateAverage !== null ? ` · avg ${Math.round(q.stateAverage)}%` : ''}
                  </span>
                ) : null}
              </div>
            )
          }),
      )}
    </div>
  )

  const onPagePointer = (
    kind: 'move' | 'click' | 'leave',
    page: number,
    x: number,
    y: number,
  ): void => {
    if (kind === 'leave') {
      setHover(null)
      return
    }
    const found = paperQuestions.find((q) => hit(boxesOf(q), page, x, y))
    if (kind === 'move') setHover(found ? { id: found.id, page } : null)
    else if (found) select(found, false)
  }

  /** Detaches the written work from this paper and moves its PDF to the bin. */
  const removeMine = async (): Promise<void> => {
    const id = mine[paper.id]
    if (!id) return
    const name = sources.find((s) => s.id === id)?.title ?? 'this file'
    if (!window.confirm(`Remove “${name}” from this paper? The original paper is not touched.`))
      return
    const rest = Object.fromEntries(Object.entries(mine).filter(([k]) => k !== paper.id))
    setMine(rest)
    if (!Object.values(rest).includes(id)) await db.remove('sources', id)
    setParam({ view: null })
    toast({ title: 'Removed your paper', tone: 'success' })
  }

  const viewOptions = views.map((v, i) => ({ value: v, label: `${labelOf(paper, v)} ${i + 1}` }))
  const splitSource =
    paper.reportSourceId && view !== 'report' ? paper.reportSourceId : paper.paperSourceId

  return (
    <div data-workspace className="flex h-full min-h-0 flex-col bg-canvas">
      <header
        className={cn(
          'app-drag flex h-12 shrink-0 items-center gap-2 border-b border-line bg-surface px-3',
          isMac() && 'pl-20',
          platform() === 'win32' && 'pr-[148px]',
        )}
      >
        <Tooltip label="Back to Exam">
          <IconButton
            label="Back to Exam"
            onClick={() => void navigate(`/exam?subject=${paper.subjectId}`)}
          >
            <ArrowLeft className="size-4" />
          </IconButton>
        </Tooltip>
        <Tooltip label={navOpen ? 'Hide questions' : 'Show questions'}>
          <IconButton
            label="Questions"
            aria-pressed={navOpen}
            onClick={() => setNavOpen(!navOpen)}
            className={cn(navOpen && 'bg-active')}
          >
            <ListTree className="size-4" />
          </IconButton>
        </Tooltip>
        <div className={cn('mr-2 min-w-0', narrow && 'hidden')}>
          <h1 className="truncate text-[0.875rem] leading-5 font-semibold text-ink">
            {paper.title}
          </h1>
          <p className="truncate text-2xs leading-4 text-ink-3">
            {subject?.name ? `${subject.name} · ` : ''}
            {structureLine(paper, paperQuestions, source?.pageCount ?? null)}
          </p>
        </div>
        <div className={cn('mx-auto', narrow && 'min-w-0 overflow-x-auto')}>
          <Segmented label="Document" value={view} onChange={setView} options={viewOptions} />
        </div>
        {view === 'mine' && mine[paper.id] && paper.grp !== 'booklet' ? (
          <Tooltip label="Remove my paper">
            <IconButton label="Remove my paper" onClick={() => void removeMine()}>
              <Trash2 className="size-4" />
            </IconButton>
          </Tooltip>
        ) : null}
        <Tooltip label="Previous question" shortcut="[">
          <IconButton label="Previous question" disabled={index <= 0} onClick={() => step(-1)}>
            <ChevronLeft className="size-4" />
          </IconButton>
        </Tooltip>
        <Tooltip label="Next question" shortcut="]">
          <IconButton
            label="Next question"
            disabled={index >= paperQuestions.length - 1}
            onClick={() => step(1)}
          >
            <ChevronRight className="size-4" />
          </IconButton>
        </Tooltip>
        {paper.paperSourceId && !narrow ? (
          <Tooltip label="A lesson that goes through every question, marking up the paper">
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                void navigate(
                  `/explain?paper=${paper.paperSourceId}&title=${encodeURIComponent(paper.title)}`,
                )
              }
            >
              Walk me through the paper
            </Button>
          </Tooltip>
        ) : null}
        <Button
          variant="secondary"
          size="sm"
          icon={<Buddy size={18} />}
          onClick={() => setAsk({ prompt: null, extra: '' })}
        >
          {narrow ? null : 'Ask Atlas'}
        </Button>
        <Tooltip label={inspectorOpen ? 'Hide inspector' : 'Show inspector'}>
          <IconButton
            label="Inspector"
            aria-pressed={inspectorOpen}
            onClick={() => {
              if (!narrow) setInspectorOpen(!inspectorOpen)
              else if (inspectorOpen) {
                setAsk(null)
                setParam({ q: null })
              } else select(paperQuestions[Math.max(0, index)])
            }}
            className={cn(inspectorOpen && 'bg-active')}
          >
            <PanelRight className="size-4" />
          </IconButton>
        </Tooltip>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {navOpen ? (
          <aside
            className={cn(
              'w-[300px] shrink-0 border-r border-line bg-surface',
              narrow && 'absolute inset-y-0 left-0 z-30 w-[86vw] max-w-[320px] shadow-xl',
            )}
            aria-label="Questions"
          >
            <Navigator
              papers={data.data?.papers ?? []}
              paper={paper}
              questions={paperQuestions}
              attempts={data.data?.attempts ?? []}
              topics={data.data?.topics ?? []}
              selectedId={selected?.id ?? null}
              revisit={paperQuestions.filter((q) => q.bookmarked).map((q) => q.id)}
              sectionNames={sectionNames}
              onPaper={(id) => void navigate(`/paper/${id}`)}
              onSelect={(q) => {
                select(q)
                if (narrow) setPhoneNav(false)
              }}
              onClose={() => setNavOpen(false)}
            />
          </aside>
        ) : null}

        <main className="flex min-w-0 flex-1">
          {sourceId ? (
            <div className="min-w-0 flex-1">
              <PdfPane
                ref={pane}
                key={sourceId}
                sourceId={sourceId}
                title={`${paper.title}${view === 'report' ? ' report' : ''}`}
                overlay={view === 'paper' || view === 'report' ? overlay : undefined}
                annotations={annotations}
                tool={tool}
                onTool={setTool}
                color={color}
                onColor={setColor}
                locked={locked}
                onLocked={setLocked}
                canMarkQuestions={view === 'paper' || view === 'report'}
                onArea={(r) => void onArea(r)}
                onQuestionBox={(r) => void onBox(r)}
                onTextAction={(action, text) =>
                  setAsk({ prompt: TEXT_PROMPT[action](text.slice(0, 600)), extra: '' })
                }
                onPagePointer={onPagePointer}
                splitActive={split}
                onSplit={() => setSplit(!split)}
                keyboard
              />
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center">
              <EmptyState title={`No ${labelOf(paper, view).toLowerCase()} yet`}>
                {paper.grp === 'booklet'
                  ? 'Add it from the booklet’s card in the subject’s Contour library, or drop it on that row.'
                  : 'Import it in the Library and Atlas pairs it with this paper by its file name.'}
              </EmptyState>
            </div>
          )}
          {split && splitSource ? (
            <div className="min-w-0 flex-1 border-l border-line">
              <SplitPane sourceId={splitSource} />
            </div>
          ) : null}
        </main>

        {inspectorOpen ? (
          <aside
            className={cn(
              'relative flex w-[430px] shrink-0 flex-col border-l border-line bg-surface',
              narrow && 'absolute inset-0 z-20 w-full border-l-0',
            )}
            aria-label="Question inspector"
          >
            {selected ? (
              <>
                <div className="shrink-0 px-5 pt-4">
                  <InspectorHeader
                    paper={paper}
                    question={selected}
                    topics={data.data?.topics ?? []}
                    attempts={attempts}
                    onPrev={index > 0 ? () => step(-1) : undefined}
                    onNext={index < paperQuestions.length - 1 ? () => step(1) : undefined}
                    onEdit={() => setEditing(true)}
                  />
                  <div className="mt-3 border-b border-line">
                    <div role="tablist" aria-label="Inspector" className="-mb-px flex gap-4">
                      {(['overview', 'practice', 'more'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          role="tab"
                          aria-selected={tab === t}
                          onClick={() => setParam({ tab: t })}
                          className={cn(
                            'h-9 border-b-2 text-[0.8125rem] font-medium capitalize',
                            tab === t
                              ? 'border-ink text-ink'
                              : 'border-transparent text-ink-3 hover:text-ink',
                          )}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4" role="tabpanel">
                  {tab === 'overview' ? (
                    <OverviewTab
                      paper={paper}
                      question={selected}
                      answers={answers}
                      revealed={isRevealed}
                      onReveal={reveal}
                      onHide={hide}
                      onAnswer={() => setParam({ tab: 'practice' })}
                      onAsk={() => setAsk({ prompt: null, extra: '' })}
                      onOpenReport={paper.reportSourceId ? () => setView('report') : undefined}
                    />
                  ) : tab === 'practice' ? (
                    <PracticeTab
                      key={selected.id}
                      paper={paper}
                      question={selected}
                      answers={answers}
                      attempts={attempts}
                      kind={subject?.kind ?? 'other'}
                    />
                  ) : (
                    <MoreTab
                      key={selected.id}
                      question={selected}
                      paper={paper}
                      papers={data.data?.papers ?? []}
                      all={data.data?.questions ?? []}
                      onOpen={(q) => {
                        const other = (data.data?.papers ?? []).find(
                          (p) => p.paperSourceId === q.sourceId,
                        )
                        if (other && other.id !== paper.id)
                          void navigate(`/paper/${other.id}?q=${q.id}`)
                        else select(q)
                      }}
                    />
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center p-6">
                <EmptyState
                  title={
                    paperQuestions.length
                      ? 'Pick a question'
                      : finding
                        ? 'Finding the questions…'
                        : scanned
                          ? 'This paper is a scan'
                          : 'No questions found yet'
                  }
                  action={
                    !paperQuestions.length && !finding ? (
                      <Button
                        variant="secondary"
                        icon={<Sparkles className="size-3.5" />}
                        onClick={() => void findQuestions(true)}
                      >
                        Find questions automatically
                      </Button>
                    ) : finding ? (
                      <Loader2 className="size-4 animate-spin text-ink-3" aria-hidden />
                    ) : undefined
                  }
                >
                  {paperQuestions.length
                    ? 'Click a question on the paper, or choose one from the list. [ and ] move between them.'
                    : finding
                      ? 'Atlas is reading the paper and its examiner report: every question, its marks, the answer and how students went.'
                      : scanned
                        ? 'Atlas cannot read the text on this paper. Use “Mark a question” in the toolbar to box each question.'
                        : 'Atlas boxes every question and links the examiner report. You can also draw a box with “Mark a question”.'}
                </EmptyState>
              </div>
            )}
            {ask ? (
              <AskDrawer
                title={selected ? questionRef(paper, selected) : paper.title}
                subjectId={paper.subjectId}
                context={context}
                initialPrompt={ask.prompt}
                onClose={() => setAsk(null)}
              />
            ) : null}
          </aside>
        ) : null}
      </div>

      {seed && logbook ? (
        <AddEntry
          key={seed.key}
          subject={logbook}
          seed={seed.seed}
          open
          onOpenChange={(o) => !o && setSeed(null)}
        />
      ) : null}

      {selected && detail.data ? (
        <Dialog
          open={editing}
          onOpenChange={setEditing}
          title={`Edit ${questionRef(paper, selected)}`}
          width={640}
        >
          <QuestionDetails
            question={detail.data.question as Question}
            answers={answers}
            onDeleted={() => {
              setEditing(false)
              setParam({ q: null })
            }}
          />
        </Dialog>
      ) : null}
    </div>
  )
}

/** The second pane in split view: its own tools, no keyboard, no question boxes. */
function SplitPane({ sourceId }: { sourceId: string }) {
  const annotations = useAnnotations(sourceId)
  const [tool, setTool] = useState<Tool>('select')
  const [color, setColor] = useState<string>(SWATCHES[0])
  const [locked, setLocked] = useState(false)
  return (
    <PdfPane
      sourceId={sourceId}
      annotations={annotations}
      tool={tool}
      onTool={setTool}
      color={color}
      onColor={setColor}
      locked={locked}
      onLocked={setLocked}
      onArea={() => undefined}
      onQuestionBox={() => undefined}
      onTextAction={() => undefined}
      compact
    />
  )
}
