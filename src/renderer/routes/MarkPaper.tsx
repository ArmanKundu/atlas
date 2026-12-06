import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { ArrowLeft, Download, FileUp, Sparkles, X } from 'lucide-react'
import type { Answer, Paper, Question, Subject } from '@shared/models'
import { subjectKeyFor } from '@shared/papers'
import {
  batchItems,
  feedbackMarkdown,
  isBlank,
  markMultipleChoice,
  markPrompt,
  readMarks,
  readTranscription,
  summaryPrompt,
  totalScore,
  transcribePrompt,
  type FeedbackSheet,
  type MarkItem,
  type MarkResult,
} from '@shared/paper-feedback'
import { Button } from '@/design/Button'
import { Textarea } from '@/design/Form'
import { Markdown } from '@/design/Markdown'
import { ErrorState, Skeleton } from '@/design/States'
import { useToast } from '@/design/Toast'
import { findBankQuestion, useBank } from '@/features/exam/bank'
import { useAnnotations } from '@/features/paper/annotations'
import { autoMarkPaper } from '@/features/paper/autoMark'
import { isMultipleChoice } from '@/features/paper/data'
import { PdfPane, type PdfPaneHandle } from '@/features/paper/PdfPane'
import { questionTitle } from '@/features/questions/data'
import { changed, db, useLive } from '@/lib/api'
import { cn } from '@/lib/cn'
import { call } from '@/lib/ipc'

/** What the student has typed (or read from a scan) so far, kept while they work. */
interface Draft {
  answers: Record<string, string>
  scans: { path: string; name: string }[]
}

export interface FeedbackEntry {
  id: string
  paperId: string
  title: string
  at: number
  score: number
  max: number
}

const ANSWER_ORDER = ['official_solution', 'examiner_report', 'sample', 'ai']

async function pool<T>(jobs: (() => Promise<T>)[], size: number): Promise<T[]> {
  const out: T[] = []
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(size, jobs.length) }, async () => {
      while (next < jobs.length) {
        const at = next++
        const job = jobs[at]
        if (job) out[at] = await job()
      }
    }),
  )
  return out
}

/**
 * Mark a whole paper: the student types in the answers they wrote by hand (or has a scan read for
 * them), Atlas marks multiple choice itself and has the AI mark the rest against the marking guide
 * or examiner report, saves every score and answer, and writes a feedback sheet with what lost
 * marks, improved responses and a memorise sheet, which saves as a PDF. Works for every subject.
 */
export function MarkPaper() {
  const { paperId = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const pane = useRef<PdfPaneHandle>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const data = useLive(
    ['papers', 'questions', 'answers'],
    async () => {
      const paper = (await db.get('papers', paperId)) as Paper | null
      if (!paper) return null
      const [questions, subject] = await Promise.all([
        db.list('questions', {
          where: { sourceId: paper.paperSourceId },
          orderBy: 'createdAt',
        }) as Promise<Question[]>,
        paper.subjectId
          ? (db.get('subjects', paper.subjectId) as Promise<Subject | null>)
          : Promise.resolve(null),
      ])
      const ids = new Set(questions.map((q) => q.id))
      const answers = ((await db.list('answers')) as Answer[]).filter((a) => ids.has(a.questionId))
      return { paper, questions, subject, answers }
    },
    [paperId],
  )
  const bank = useBank(data.data?.subject ? subjectKeyFor(data.data.subject.name) : null)
  const annotations = useAnnotations(data.data?.paper.paperSourceId ?? null)
  const draftKey = `mark.${paperId}`
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sheet, setSheet] = useState<{ id: string; markdown: string; data: FeedbackSheet } | null>(
    null,
  )
  const [history, setHistory] = useState<FeedbackEntry[]>([])

  useEffect(() => {
    void call('settings:get', { key: draftKey }).then((saved) => {
      const value = saved as Draft | null
      setDraft({ answers: value?.answers ?? {}, scans: value?.scans ?? [] })
    })
    void call('settings:get', { key: 'feedback.list' }).then((saved) =>
      setHistory(((saved as FeedbackEntry[] | null) ?? []).filter((f) => f.paperId === paperId)),
    )
  }, [draftKey, paperId])

  // A paper never opened has no questions yet: find them now, once.
  const [finding, setFinding] = useState(false)
  const tried = useRef(false)
  useEffect(() => {
    const loaded = data.data
    if (!loaded || loaded.questions.length || tried.current) return
    tried.current = true
    setFinding(true)
    void autoMarkPaper(loaded.paper, [])
      .catch(() => undefined)
      .finally(() => setFinding(false))
  }, [data.data])

  const save = (next: Draft): void => {
    setDraft(next)
    void call('settings:set', { key: draftKey, value: next })
  }

  /** One marking item per question, with the best question text and marking guide on hand. */
  const items = useMemo((): MarkItem[] => {
    if (!data.data || !draft) return []
    const { paper, questions, answers } = data.data
    const seen = new Set<string>()
    return questions.map((q, i) => {
      const shared = findBankQuestion(bank.data?.questions, paper, q)
      let key = `${(q.section ?? '').toUpperCase()}${q.number ?? i + 1}`.replace(/\s+/g, '')
      if (seen.has(key)) key = `${key}-${i + 1}`
      seen.add(key)
      const own = answers
        .filter((a) => a.questionId === q.id)
        .sort((a, b) => ANSWER_ORDER.indexOf(a.kind) - ANSWER_ORDER.indexOf(b.kind))
      const parts = q.parts
        .filter((p) => p.text)
        .map((p) => `${p.part}. ${p.text} (${p.marks ?? '?'} marks)`)
      const questionMd =
        shared?.transcribed && shared.stem ? shared.stem : [q.stemMd, ...parts].join('\n')
      const guide = [
        own[0]?.contentMd ?? '',
        shared?.reportMd ?? '',
        q.reportMistakes.length ? `Common mistakes: ${q.reportMistakes.join(' ')}` : '',
        q.mc.comment ?? '',
        !own[0] && !shared?.reportMd
          ? (shared?.modelMd ?? shared?.sampleMd ?? q.sampleMd ?? '')
          : '',
      ]
        .filter((s) => s.trim())
        .join('\n\n')
      const mc = isMultipleChoice(q)
      return {
        key,
        questionId: q.id,
        title: `${q.section ? `Section ${q.section} ` : ''}${questionTitle(q)}`,
        marks: q.marks ?? (mc ? 1 : Math.max(1, shared?.marks ?? 1)),
        questionMd,
        guideMd: guide,
        mcAnswer: mc ? (q.mc.answer ?? shared?.answer ?? null) : null,
        given: draft.answers[q.id] ?? '',
      }
    })
  }, [data.data, draft, bank.data])

  const addScans = async (files: FileList | null): Promise<void> => {
    if (!files?.length || !draft) return
    const added: Draft['scans'] = []
    for (const file of [...files].slice(0, 12)) {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const path = await call('files:stashBytes', { bytes, name: file.name.slice(0, 100) })
      added.push({ path, name: file.name })
    }
    const next = { ...draft, scans: [...draft.scans, ...added].slice(0, 12) }
    save(next)
    await readScan(next)
  }

  const readScan = async (current: Draft): Promise<void> => {
    if (!current.scans.length || !data.data) return
    setBusy('Reading your handwriting…')
    setError(null)
    try {
      const res = await call('ai:complete', {
        task: 'transcribe_answers',
        prompt: transcribePrompt(data.data.paper.title, items),
        subjectId: data.data.paper.subjectId,
        files: current.scans.map((s) => s.path),
      })
      const found = readTranscription(res.text, items)
      const answers = { ...current.answers }
      let filled = 0
      for (const item of items) {
        const text = found[item.key.toUpperCase()]
        if (text && !answers[item.questionId]?.trim()) {
          answers[item.questionId] = text
          filled++
        }
      }
      save({ ...current, answers })
      toast({
        title: filled ? `Read ${filled} answers from your scan` : 'No answers could be read',
        description: filled
          ? 'Check them against your paper and fix anything misread, then mark it.'
          : 'Try a clearer scan, or type the answers in.',
        tone: filled ? 'info' : undefined,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const mark = async (): Promise<void> => {
    if (!data.data || !draft) return
    const { paper, subject } = data.data
    const subjectName = subject?.name ?? 'VCE'
    setError(null)
    const results: MarkResult[] = []
    const forAi: MarkItem[] = []
    for (const item of items) {
      const auto = markMultipleChoice(item)
      if (auto) results.push(auto)
      else forAi.push(item)
    }
    const batches = batchItems(forAi)
    let done = 0
    setBusy(batches.length ? `Marking… 0 of ${batches.length} groups` : 'Marking…')
    const failed: string[] = []
    await pool(
      batches.map((batch) => async () => {
        try {
          const res = await call('ai:complete', {
            task: 'mark_paper',
            prompt: markPrompt(subjectName, paper.title, batch),
            subjectId: paper.subjectId,
          })
          const marked = readMarks(res.text, batch)
          results.push(...marked)
          const got = new Set(marked.map((m) => m.key))
          failed.push(...batch.filter((b) => !got.has(b.key)).map((b) => b.title))
        } catch {
          failed.push(...batch.map((b) => b.title))
        }
        done++
        setBusy(`Marking… ${done} of ${batches.length} groups`)
      }),
      3,
    )
    if (!results.length) {
      setBusy(null)
      setError('The marking did not come back. Check your AI is signed in, then try again.')
      return
    }
    // Every marked question is logged with the answer, word for word.
    const byKey = new Map(results.map((r) => [r.key, r]))
    for (const item of items) {
      const r = byKey.get(item.key)
      if (!r || isBlank(item)) continue
      await db.create('attempts', {
        questionId: item.questionId,
        givenAnswerMd: item.given.trim().slice(0, 20_000),
        score: r.score,
        max: r.max,
        selfMarked: false,
        aiMarked: true,
      })
    }
    changed('stats', 'attempts')

    const ordered = items.filter((i) => byKey.has(i.key))
    const base = {
      title: paper.title,
      subject: subjectName,
      at: Date.now(),
      score: totalScore(results),
      max: ordered.reduce((n, i) => n + i.marks, 0),
      items: ordered,
      results,
    }
    setBusy('Writing your feedback sheet…')
    const summaryMd = await call('ai:complete', {
      task: 'feedback_summary',
      prompt: summaryPrompt(base),
      subjectId: paper.subjectId,
    })
      .then((res) => res.text.trim())
      .catch(() => '')
    const full: FeedbackSheet = { ...base, summaryMd }
    const markdown = feedbackMarkdown(full)
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    await call('settings:set', { key: `feedback.sheet.${id}`, value: { markdown, sheet: full } })
    const entry: FeedbackEntry = {
      id,
      paperId,
      title: paper.title,
      at: full.at,
      score: full.score,
      max: full.max,
    }
    const list =
      ((await call('settings:get', { key: 'feedback.list' })) as FeedbackEntry[] | null) ?? []
    await call('settings:set', { key: 'feedback.list', value: [entry, ...list].slice(0, 200) })
    setHistory((h) => [entry, ...h])
    setSheet({ id, markdown, data: full })
    setBusy(null)
    if (failed.length)
      toast({
        title: `${failed.length} question${failed.length === 1 ? '' : 's'} not marked`,
        description: `${failed.slice(0, 4).join(', ')}${failed.length > 4 ? '…' : ''}. Mark again to retry them.`,
      })
  }

  const openSheet = async (entry: FeedbackEntry): Promise<void> => {
    const saved = (await call('settings:get', { key: `feedback.sheet.${entry.id}` })) as {
      markdown: string
      sheet: FeedbackSheet
    } | null
    if (saved) setSheet({ id: entry.id, markdown: saved.markdown, data: saved.sheet })
  }

  const savePdf = async (): Promise<void> => {
    if (!sheet) return
    setBusy('Saving the PDF…')
    try {
      const path = await call('feedback:pdf', {
        id: sheet.id,
        name: `${sheet.data.title} - feedback`,
      })
      if (path) toast({ title: 'Feedback sheet saved', description: path, tone: 'info' })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  if (data.loading || !draft)
    return (
      <div className="p-8">
        <Skeleton className="h-96" />
      </div>
    )
  if (!data.data)
    return (
      <div className="p-8">
        <ErrorState title="That paper is not in your library any more" />
      </div>
    )
  const { paper } = data.data
  const answered = items.filter((i) => !isBlank(i)).length

  return (
    <div data-workspace className="flex h-full flex-col bg-surface">
      <header className="app-drag flex h-12 shrink-0 items-center gap-3 border-b border-line px-4 pl-20">
        <p className="min-w-0 flex-1 truncate font-semibold text-ink">
          {sheet ? 'Feedback · ' : 'Mark my paper · '}
          {paper.title}
        </p>
        {busy ? (
          <p className="atlas-shimmer text-sm text-ink-2" role="status">
            {busy}
          </p>
        ) : null}
        {sheet ? (
          <>
            <Button
              variant="ghost"
              className="app-no-drag"
              icon={<ArrowLeft className="size-4" />}
              onClick={() => setSheet(null)}
            >
              Answers
            </Button>
            <Button
              variant="primary"
              className="app-no-drag"
              disabled={Boolean(busy)}
              icon={<Download className="size-4" />}
              onClick={() => void savePdf()}
            >
              Save as PDF
            </Button>
          </>
        ) : (
          <>
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf,image/*"
              multiple
              hidden
              onChange={(e) => {
                void addScans(e.target.files)
                e.target.value = ''
              }}
            />
            <Button
              variant="secondary"
              className="app-no-drag"
              disabled={Boolean(busy)}
              icon={<FileUp className="size-4" />}
              onClick={() => fileInput.current?.click()}
            >
              Upload a scan
            </Button>
            <Button
              variant="primary"
              className="app-no-drag"
              disabled={Boolean(busy) || !items.length}
              icon={<Sparkles className="size-4" />}
              onClick={() => void mark()}
            >
              Mark my paper
            </Button>
          </>
        )}
        <Button
          variant="ghost"
          className="app-no-drag"
          icon={<X className="size-4" />}
          onClick={() => void navigate(-1)}
        >
          Close
        </Button>
      </header>
      {error ? (
        <ErrorState title="That did not work" className="m-4">
          {error}
        </ErrorState>
      ) : null}
      {sheet ? (
        <div className="min-h-0 flex-1 overflow-y-auto bg-sunken">
          <article className="mx-auto my-6 max-w-3xl rounded-md bg-surface p-10 shadow-pop">
            <Markdown className="feedback-sheet">{sheet.markdown}</Markdown>
          </article>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <PdfPane
            ref={pane}
            sourceId={paper.paperSourceId}
            annotations={annotations}
            tool="select"
            onTool={() => undefined}
            color="#facc15"
            onColor={() => undefined}
            locked
            onLocked={() => undefined}
            onArea={() => undefined}
            onQuestionBox={() => undefined}
            onTextAction={() => undefined}
            compact
            keyboard
          />
          <aside className="flex w-[420px] shrink-0 flex-col border-l border-line">
            <div className="space-y-2 border-b border-line px-4 py-3">
              <p className="font-semibold text-ink">Your answers</p>
              <p className="text-2xs text-ink-3">
                Type what you wrote on paper, word for word, or upload a scan or photos and Atlas
                reads them in for you to check. Then mark it for a feedback sheet. {answered} of{' '}
                {items.length} answered.
              </p>
              {draft.scans.length ? (
                <div className="flex flex-wrap items-center gap-2 text-2xs text-ink-2">
                  <span>Scans: {draft.scans.map((s) => s.name).join(', ')}</span>
                  <button
                    type="button"
                    className="text-blue hover:underline"
                    disabled={Boolean(busy)}
                    onClick={() => void readScan(draft)}
                  >
                    Read again
                  </button>
                  <button
                    type="button"
                    className="text-ink-3 hover:underline"
                    onClick={() => save({ ...draft, scans: [] })}
                  >
                    Remove
                  </button>
                </div>
              ) : null}
              {history.length ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {history.slice(0, 4).map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => void openSheet(h)}
                      className="rounded-md bg-sunken px-2 py-1 text-2xs text-ink-2 hover:bg-hover"
                    >
                      Feedback {new Date(h.at).toLocaleDateString('en-AU')} · {h.score}/{h.max}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            {items.length ? (
              <ol className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
                {data.data.questions.map((q, i) => {
                  const item = items[i]
                  if (!item) return null
                  const value = draft.answers[q.id] ?? ''
                  const setAnswer = (v: string): void =>
                    save({ ...draft, answers: { ...draft.answers, [q.id]: v } })
                  return (
                    <li key={q.id}>
                      <button
                        type="button"
                        className="mb-1.5 flex w-full items-baseline justify-between text-left"
                        onClick={() =>
                          q.regions[0] && pane.current?.goTo(q.regions[0].page, q.regions[0].y)
                        }
                      >
                        <span className="font-medium text-ink">{item.title}</span>
                        <span className="text-2xs text-ink-3">
                          {item.marks} mark{item.marks === 1 ? '' : 's'}
                        </span>
                      </button>
                      {item.mcAnswer !== null || isMultipleChoice(q) ? (
                        <div className="flex gap-1.5" role="radiogroup" aria-label={item.title}>
                          {(q.mc.options?.length ? q.mc.options : ['A', 'B', 'C', 'D']).map((o) => (
                            <button
                              key={o}
                              type="button"
                              role="radio"
                              aria-checked={value === o}
                              onClick={() => setAnswer(value === o ? '' : o)}
                              className={cn(
                                'h-9 flex-1 rounded-md font-semibold ring-1 ring-line-strong ring-inset',
                                value === o
                                  ? 'bg-blue text-white ring-blue'
                                  : 'text-ink hover:bg-hover',
                              )}
                            >
                              {o}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <Textarea
                          value={value}
                          onChange={(e) => setAnswer(e.target.value)}
                          aria-label={`Answer to ${item.title}`}
                          placeholder="Your answer, as you wrote it. Use a., b., c. for parts."
                          className="min-h-24"
                        />
                      )}
                    </li>
                  )
                })}
              </ol>
            ) : (
              <p className="p-4 text-sm text-ink-2" role="status">
                {finding
                  ? 'Finding the questions on this paper…'
                  : 'Atlas could not find this paper’s questions (it may be a scan). Open the paper and box them, then come back.'}
              </p>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}
