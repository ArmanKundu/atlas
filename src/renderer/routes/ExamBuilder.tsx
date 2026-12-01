import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { BookOpen, Download, FilePlus2, Share2, Trash2, Users } from 'lucide-react'
import type { Answer, Attempt, Exam, Question, Topic } from '@shared/models'
import type { SharedCard } from '@shared/community'
import {
  composeExam,
  examTitle,
  needsAi,
  pairSolutions,
  pickFromBank,
  remainingSpec,
  splitExam,
  topicScores,
  type BankPick,
} from '@shared/exam-compose'
import {
  defaultSpec,
  formatMarks,
  formatForSpec,
  formatTitle,
  formatsForSubject,
  scaleSections,
  scaledMinutes,
  sectionLabel,
  specFingerprint,
  specPrompt,
  type Difficulty,
  type ExamFormat,
  type ExamSpec,
  type SourceMix,
} from '@shared/vcaa-format'
import { Button, IconButton } from '@/design/Button'
import { Badge, Field, Input, Select, Textarea } from '@/design/Form'
import { Card, Page, PageHeader } from '@/design/Page'
import { Segmented } from '@/design/Segmented'
import { UNIT_FOCI, readUnits, type UnitFocus } from '@shared/units'
import { EmptyState, ErrorState } from '@/design/States'
import { useToast } from '@/design/Toast'
import { ExamPaper } from '@/features/exam/ExamPaper'
import { useSharedStatus } from '@/features/shared/useSharedStatus'
import { db, useAction, useLive } from '@/lib/api'
import { useSubjects } from '@/lib/app-state'
import { cn } from '@/lib/cn'
import { call } from '@/lib/ipc'
import { useSetting } from '@/lib/settings'

const SEPARATOR = '===SOLUTIONS==='

type Length = 'full' | 'half' | 'custom'

interface ExamConfig {
  spec?: ExamSpec
  fingerprint?: string
  sharedId?: string
  paperId?: string
  minutes?: number
  from?: string
}

const configOf = (exam: Exam): ExamConfig => exam.config as ExamConfig

/** The question bank, topics and results for one subject, for picking past questions. */
function useBank(subjectId: string) {
  return useLive(
    ['questions', 'answers', 'attempts', 'topics'],
    async () => {
      if (!subjectId) return null
      const [questions, topics, attempts] = await Promise.all([
        db.list('questions', { where: { subjectId } }) as Promise<Question[]>,
        db.list('topics', { where: { subjectId } }) as Promise<Topic[]>,
        db.list('attempts') as Promise<Attempt[]>,
      ])
      const ids = new Set(questions.map((q) => q.id))
      const answers = ((await db.list('answers')) as Answer[]).filter((a) => ids.has(a.questionId))
      return { questions, topics, attempts: attempts.filter((a) => ids.has(a.questionId)), answers }
    },
    [subjectId],
  )
}

/**
 * Exam builder: choose a VCAA paper (Chemistry, Methods Exam 1, …), the topics, concepts, length,
 * difficulty and where the questions come from. Atlas takes past questions from the question bank
 * and has the AI write the rest in the same format, lays the paper out like the official one, and
 * shares it to the Shared library so nobody has to make the same exam twice.
 */
export function ExamBuilder() {
  const subjects = useSubjects()
  const toast = useToast()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const status = useSharedStatus()
  const signedIn = Boolean(status.data?.signedIn && status.data.access === 'approved')
  const [rememberedSubject, setRememberedSubject] = useSetting<string>('examBuilder.subject', '')
  const [autoShare, setAutoShare] = useSetting<boolean>('examBuilder.share', true)
  const [weakFirst, setWeakFirst] = useSetting<boolean>('examBuilder.weakFirst', true)
  const subjectId = params.get('subject') ?? (rememberedSubject || subjects[0]?.id || '')
  const subject = subjects.find((s) => s.id === subjectId) ?? null
  const formats = useMemo(() => (subject ? formatsForSubject(subject.name) : []), [subject])
  const [formatId, setFormatId] = useState<string>('')
  const format: ExamFormat | null = formats.find((f) => f.id === formatId) ?? formats[0] ?? null
  const [length, setLength] = useState<Length>('full')
  const [custom, setCustom] = useState<{ mc: number; marks: number; minutes: number }>({
    mc: 10,
    marks: 30,
    minutes: 60,
  })
  const [topics, setTopics] = useState<string[]>([])
  const [concepts, setConcepts] = useState('')
  const [difficulty, setDifficulty] = useState<Difficulty>('exam')
  const [sources, setSources] = useState<SourceMix>('mix')
  /** Chosen units; null follows the subject's own setting. */
  const [unitChoice, setUnitChoice] = useState<UnitFocus | null>(null)
  const [activeId, setActiveId] = useState<string | null>(params.get('exam'))
  const [tab, setTab] = useState<'paper' | 'solutions'>('paper')
  const [found, setFound] = useState<{ card: SharedCard; spec: ExamSpec } | null>(null)
  const exams = useLive(['exams'], () => db.list('exams'))
  const bank = useBank(subject?.id ?? '')
  const active = exams.data?.find((e) => e.id === activeId) ?? null

  const chooseSubject = (id: string): void => {
    // A new subject starts from its first paper and no topics.
    setFormatId('')
    setTopics([])
    setUnitChoice(null)
    setRememberedSubject(id)
    setParams({ subject: id }, { replace: true })
  }

  const units: UnitFocus = unitChoice ?? readUnits(subject?.unitRange) ?? '34'
  // Past papers in the bank are Units 3 and 4 exams, so a Units 1 and 2 paper is all new.
  const effectiveSources: SourceMix = units === '12' ? 'new' : sources

  const topicOptions = useMemo(() => {
    const all = (bank.data?.topics ?? []).filter((t) => !t.notRequired)
    const roots = all.filter((t) => !t.parentId)
    const childrenOf = (id: string) => all.filter((t) => t.parentId === id)
    // Areas of study and their first level, which is how the study design is organised.
    const list: { topic: Topic; depth: number }[] = []
    for (const root of roots) {
      list.push({ topic: root, depth: 0 })
      for (const child of childrenOf(root.id)) list.push({ topic: child, depth: 1 })
    }
    return list.length ? list : all.map((topic) => ({ topic, depth: 0 }))
  }, [bank.data])

  const weakTopics = useMemo(() => {
    if (!bank.data) return new Set<string>()
    const scores = topicScores(bank.data.questions, bank.data.attempts)
    return new Set([...scores].filter(([, s]) => s < 0.6).map(([id]) => id))
  }, [bank.data])

  /** The spec as chosen now; also decides the shared library fingerprint. */
  const spec: ExamSpec | null = useMemo(() => {
    if (!format) return null
    const base = defaultSpec(format)
    const total = formatMarks(format)
    const sections =
      length === 'full'
        ? base.sections
        : length === 'half'
          ? scaleSections(format, Math.round(total / 2))
          : format.sections.map((s, i) => {
              if (s.kind === 'mc')
                return { letter: s.letter, questions: custom.mc, marks: custom.mc }
              const scaled = scaleSections(format, Math.max(1, custom.marks))[i]
              return {
                letter: s.letter,
                questions: Math.max(1, scaled?.questions ?? 1),
                marks: Math.max(0, custom.marks),
              }
            })
    const marks = sections.reduce((n, s) => n + s.marks, 0)
    return {
      ...base,
      topics: topicOptions.filter((o) => topics.includes(o.topic.id)).map((o) => o.topic.title),
      concepts,
      difficulty,
      sources: effectiveSources,
      sections,
      units,
      writingMinutes:
        length === 'full'
          ? format.writingMinutes
          : length === 'custom'
            ? custom.minutes
            : scaledMinutes(format, marks),
    }
  }, [format, length, custom, topics, topicOptions, concepts, difficulty, effectiveSources, units])

  const fingerprint = spec ? specFingerprint(spec) : null
  const totalMarks = spec?.sections.reduce((n, s) => n + s.marks, 0) ?? 0
  const bankCount = useMemo(() => {
    const wanted = new Set(topics)
    return (bank.data?.questions ?? []).filter(
      (q) => !wanted.size || q.topicIds.some((t) => wanted.has(t)),
    ).length
  }, [bank.data, topics])

  const openExam = (id: string): void => {
    setActiveId(id)
    setTab('paper')
    setFound(null)
  }

  const share = useAction(async (examId: string) => {
    await call('exam:share', { examId, spaceId: null })
    toast({ title: 'Shared to the Shared library', description: 'Friends can open it now.' })
  })

  const useShared = useAction(async () => {
    if (!found) return
    const { examId } = await call('exam:importShared', {
      sharedId: found.card.id,
      subjectId: subject?.id ?? null,
    })
    openExam(examId)
  })

  /** Subjects with no modelled VCAA paper: the old free-form practice paper. */
  const buildFreeform = async (): Promise<void> => {
    if (!subject) return
    const prompt = [
      `Subject: ${subject.name}`,
      `Topics: ${
        topicOptions
          .filter((o) => topics.includes(o.topic.id))
          .map((o) => o.topic.title)
          .join(', ') || 'the whole course'
      }`,
      concepts ? `Stress: ${concepts}` : '',
      `Multiple-choice questions: ${custom.mc} (1 mark each)`,
      `Extended-response marks: ${custom.marks}`,
      `Writing time: ${custom.minutes} minutes`,
      `Difficulty: ${difficulty}`,
    ]
      .filter(Boolean)
      .join('\n')
    const result = await call('ai:complete', { task: 'exam', prompt, subjectId: subject.id })
    const [paper = '', solutions = ''] = result.text.split(SEPARATOR)
    const title = /^#\s+(.+)$/m.exec(paper)?.[1]?.trim() ?? `${subject.name} practice exam`
    const exam: Exam = await db.create('exams', {
      subjectId: subject.id,
      title: title.slice(0, 200),
      config: { minutes: custom.minutes },
      bodyMd: paper.trim(),
      solutionsMd: solutions.trim(),
      provider: result.provider,
    })
    openExam(exam.id)
  }

  const build = useAction(async (force: boolean) => {
    if (!subject) return
    // A matching exam may already be here or in the Shared library.
    if (spec && fingerprint && !force) {
      const local = exams.data?.find((e) => configOf(e).fingerprint === fingerprint)
      if (local) {
        openExam(local.id)
        toast({ title: 'You already made this exam', description: 'It is open on the right.' })
        return
      }
      if (signedIn) {
        const card = await call('exam:findShared', { fingerprint }).catch(() => null)
        if (card) {
          setFound({ card, spec })
          return
        }
      }
    }
    setFound(null)

    if (!format || !spec) {
      await buildFreeform()
      return
    }
    const data = bank.data
    const share = spec.sources === 'past' ? 1 : spec.sources === 'mix' ? 0.5 : 0
    let pick: BankPick = { sections: format.sections.map(() => []), questionIds: [] }
    if (data && share > 0) {
      pick = pickFromBank({
        format,
        spec,
        questions: data.questions.map((q) => ({
          id: q.id,
          year: q.year,
          paper: q.paper,
          number: q.number,
          marks: q.marks,
          stemMd: q.stemMd,
          parts: q.parts,
          topicIds: q.topicIds,
          qtype: q.qtype,
          mc: q.mc,
          sampleMd: q.sampleMd,
          difficulty: q.difficulty,
          sourceId: q.sourceId,
          regions: q.regions,
          stateAverage: q.stateAverage,
        })),
        answers: data.answers,
        attempts: data.attempts,
        topicIds: topics,
        share,
        weakFirst,
      })
    }
    const rest = remainingSpec(format, spec, pick)
    let ai: ReturnType<typeof splitExam> = []
    let provider: string | null = null
    if (spec.sources !== 'past' && needsAi(rest)) {
      const weak = weakFirst
        ? topicOptions.filter((o) => weakTopics.has(o.topic.id)).map((o) => o.topic.title)
        : []
      const prompt = [
        specPrompt(format, rest, pick.questionIds.length),
        weak.length ? `The student is weakest on: ${weak.join('; ')}. Give these more weight.` : '',
      ]
        .filter(Boolean)
        .join('\n')
      const result = await call('ai:complete', { task: 'exam', prompt, subjectId: subject.id })
      const [paper = '', solutions = ''] = result.text.split(SEPARATOR)
      ai = pairSolutions(splitExam(paper), splitExam(solutions))
      provider = result.provider
    }
    const placed = pick.questionIds.length + ai.reduce((n, s) => n + s.questions.length, 0)
    if (placed === 0) {
      throw new Error(
        spec.sources === 'past'
          ? 'No past questions match yet. Open past papers so Atlas finds their questions, or include new AI questions.'
          : 'The AI did not write any questions. Try again.',
      )
    }
    const title = examTitle(format, spec)
    const composed = composeExam(format, title, pick, ai)
    const exam: Exam = await db.create('exams', {
      subjectId: subject.id,
      title: title.slice(0, 200),
      config: { spec, fingerprint, minutes: spec.writingMinutes },
      bodyMd: composed.bodyMd,
      solutionsMd: composed.solutionsMd,
      questionIds: pick.questionIds,
      provider: provider ?? (pick.questionIds.length ? 'bank' : null),
    })
    openExam(exam.id)
    if (
      spec.sources === 'past' &&
      pick.questionIds.length < spec.sections.reduce((n, s) => n + s.questions, 0)
    )
      toast({
        title: 'Shorter than asked',
        description: `Only ${pick.questionIds.length} past questions match. Add new AI questions to fill the paper.`,
      })
    if (autoShare && signedIn)
      void call('exam:share', { examId: exam.id, spaceId: null })
        .then(() => toast({ title: 'Added to the Shared library' }))
        .catch(() => toast({ title: 'Not shared', description: 'Share it from the paper later.' }))
  })

  const exportPdf = useAction(async (variant: 'paper' | 'solutions') => {
    if (!active) return
    const saved = await call('exam:exportPdf', { examId: active.id, variant })
    if (!saved) return
    toast({
      title: 'PDF saved',
      description: saved.online
        ? 'Scan the QR code on the cover for the solutions on your phone.'
        : variant === 'paper' && !signedIn
          ? `${saved.path}. Sign in to the Shared library to get a QR code to the solutions.`
          : saved.path,
    })
  })

  const toPaper = useAction(async () => {
    if (!active) return
    const { paperId } = await call('exam:toPaper', { examId: active.id })
    void navigate(`/paper/${paperId}`)
  })

  const activeSubject = subjects.find((s) => s.id === active?.subjectId)
  const activeSpec = active ? configOf(active).spec : undefined
  const activeFormat = formatForSpec(activeSpec)

  return (
    <Page>
      <PageHeader
        title="Exam builder"
        description="Practice papers laid out like the real VCAA exam, from past and trial papers in your library and new AI questions, with a marking guide."
      />
      <div className="grid grid-cols-[340px_minmax(0,1fr)] gap-6">
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-4 p-4">
            <Field label="Subject">
              <Select value={subject?.id ?? ''} onChange={(e) => chooseSubject(e.target.value)}>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Units">
              <Segmented
                label="Units"
                value={units}
                onChange={setUnitChoice}
                options={UNIT_FOCI.map((u) => ({ value: u.value, label: u.label }))}
              />
            </Field>
            {formats.length > 1 ? (
              <Field label="Paper">
                <Segmented
                  label="Paper"
                  value={format?.id ?? ''}
                  onChange={setFormatId}
                  options={formats.map((f) => ({ value: f.id, label: f.examLabel || f.subject }))}
                />
              </Field>
            ) : null}
            {format ? (
              <p className="-mt-2 text-2xs leading-4 text-ink-3">
                {format.sections
                  .map((s) => {
                    const what = `${s.questions} ${s.kind === 'mc' ? 'multiple choice' : s.questions === 1 ? 'task' : 'questions'}, ${s.marks} marks`
                    return sectionLabel(s) ? `${sectionLabel(s)}: ${what}` : what
                  })
                  .join(' · ')}{' '}
                · {format.writingMinutes} min
                {format.reference ? ` · ${format.reference}` : ''}
              </p>
            ) : subject ? (
              <p className="-mt-2 text-2xs leading-4 text-ink-3">
                Atlas has no official layout for {subject.name} yet, so this makes a general
                practice paper.
              </p>
            ) : null}

            <Field label="Length">
              <Segmented
                label="Length"
                value={format ? length : 'custom'}
                onChange={setLength}
                options={[
                  { value: 'full', label: 'Full paper' },
                  { value: 'half', label: 'Half' },
                  { value: 'custom', label: 'Custom' },
                ]}
              />
            </Field>
            {length === 'custom' || !format ? (
              <div className="grid grid-cols-3 gap-3">
                <Field label="Multiple choice">
                  <Input
                    type="number"
                    min={0}
                    max={60}
                    disabled={Boolean(format && !format.sections.some((s) => s.kind === 'mc'))}
                    value={custom.mc}
                    onChange={(e) => setCustom({ ...custom, mc: Number(e.target.value) })}
                  />
                </Field>
                <Field label="Written marks">
                  <Input
                    type="number"
                    min={0}
                    max={200}
                    disabled={Boolean(format && format.sections.every((s) => s.kind === 'mc'))}
                    value={custom.marks}
                    onChange={(e) => setCustom({ ...custom, marks: Number(e.target.value) })}
                  />
                </Field>
                <Field label="Minutes">
                  <Input
                    type="number"
                    min={5}
                    max={300}
                    value={custom.minutes}
                    onChange={(e) => setCustom({ ...custom, minutes: Number(e.target.value) })}
                  />
                </Field>
              </div>
            ) : spec ? (
              <p className="-mt-2 text-2xs text-ink-3 tabular-nums">
                {totalMarks} marks · {spec.writingMinutes} minutes writing time
              </p>
            ) : null}

            <Field
              label="Topics"
              hint={topicOptions.length ? 'None chosen means the whole course.' : undefined}
            >
              {topicOptions.length ? (
                <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
                  {topicOptions.map(({ topic, depth }) => {
                    const on = topics.includes(topic.id)
                    return (
                      <button
                        key={topic.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          setTopics(
                            on ? topics.filter((t) => t !== topic.id) : [...topics, topic.id],
                          )
                        }
                        title={weakTopics.has(topic.id) ? 'One of your weaker topics' : undefined}
                        className={cn(
                          'inline-flex h-7 max-w-full items-center gap-1 truncate rounded-md px-2 text-2xs transition-colors',
                          depth === 0 ? 'font-medium' : '',
                          on
                            ? 'bg-blue-soft text-blue ring-1 ring-blue ring-inset'
                            : 'text-ink-2 ring-1 ring-line ring-inset hover:bg-hover',
                        )}
                      >
                        {weakTopics.has(topic.id) ? (
                          <span className="size-1.5 shrink-0 rounded-full bg-warn" aria-hidden />
                        ) : null}
                        <span className="truncate">{topic.title}</span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <p className="text-2xs text-ink-3">
                  Import the study design in the Library to pick topics. For now, name them below.
                </p>
              )}
            </Field>
            <Field
              label="Concepts and skills"
              hint="Optional: dot points, skills or question types."
            >
              <Textarea
                className="min-h-14"
                value={concepts}
                onChange={(e) => setConcepts(e.target.value)}
                placeholder="e.g. galvanic cells, calculating Ecell, writing half-equations"
              />
            </Field>
            <Field label="Difficulty">
              <Segmented
                label="Difficulty"
                value={difficulty}
                onChange={setDifficulty}
                options={[
                  { value: 'easier', label: 'Easier' },
                  { value: 'exam', label: 'Exam level' },
                  { value: 'harder', label: 'Harder' },
                ]}
              />
            </Field>
            {format ? (
              <Field
                label="Questions from"
                hint={
                  units === '12'
                    ? 'Past VCAA papers are Units 3 and 4 exams, so a Units 1 and 2 paper is all new questions.'
                    : `${bankCount} past question${bankCount === 1 ? '' : 's'} in your bank${topics.length ? ' for these topics' : ''}.`
                }
              >
                <Segmented
                  label="Questions from"
                  value={effectiveSources}
                  onChange={setSources}
                  options={[
                    { value: 'mix', label: 'Both' },
                    { value: 'past', label: 'Past papers' },
                    { value: 'new', label: 'New (AI)' },
                  ]}
                />
              </Field>
            ) : null}
            <div className="flex flex-col gap-1.5">
              <label className="flex cursor-pointer items-center gap-2 text-ink-2 select-none">
                <input
                  type="checkbox"
                  checked={weakFirst}
                  onChange={(e) => setWeakFirst(e.target.checked)}
                  className="accent-[var(--atlas-blue,#2563eb)]"
                />
                Weight to my weak topics
              </label>
              <label
                className={cn(
                  'flex items-center gap-2 text-ink-2 select-none',
                  signedIn ? 'cursor-pointer' : 'opacity-60',
                )}
                title={signedIn ? undefined : 'Sign in to the Shared library to share exams'}
              >
                <input
                  type="checkbox"
                  disabled={!signedIn}
                  checked={autoShare && signedIn}
                  onChange={(e) => setAutoShare(e.target.checked)}
                  className="accent-[var(--atlas-blue,#2563eb)]"
                />
                Add it to the Shared library
              </label>
            </div>
            <Button
              variant="primary"
              disabled={build.pending || !subject}
              onClick={() => void build.run(false)}
              icon={<FilePlus2 className="size-3.5" aria-hidden />}
            >
              {build.pending ? 'Making the paper…' : 'Build exam'}
            </Button>
            {build.pending ? (
              <p className="text-ink-3">
                {effectiveSources === 'past'
                  ? 'Picking past questions…'
                  : 'Writing new questions can take a minute or two.'}
              </p>
            ) : null}
            {found ? (
              <div className="rounded-lg bg-blue-soft p-3 ring-1 ring-blue/30 ring-inset">
                <p className="flex items-center gap-1.5 font-medium text-ink">
                  <Users className="size-3.5 text-blue" aria-hidden />
                  This exam is already in the Shared library
                </p>
                <p className="mt-1 text-2xs text-ink-2">
                  {found.card.author} made the same paper on{' '}
                  {new Date(found.card.createdAt).toLocaleDateString(undefined, {
                    day: 'numeric',
                    month: 'short',
                  })}
                  . Open it instead of making it again?
                </p>
                <div className="mt-2.5 flex gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={useShared.pending}
                    onClick={() => void useShared.run()}
                  >
                    {useShared.pending ? 'Opening…' : 'Open it'}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void build.run(true)}>
                    Make a new one
                  </Button>
                </div>
              </div>
            ) : null}
            {build.error ? (
              <ErrorState title="The exam was not built">{build.error}</ErrorState>
            ) : null}
            {useShared.error ? (
              <ErrorState title="Could not open it">{useShared.error}</ErrorState>
            ) : null}
          </Card>
          <Card>
            <p className="border-b border-line px-4 py-2.5 font-semibold">Your exams</p>
            {(exams.data ?? []).length === 0 ? (
              <p className="px-4 py-4 text-ink-3">Papers you build are kept here.</p>
            ) : null}
            {exams.data?.map((exam) => (
              <div
                key={exam.id}
                className="flex items-center gap-2 border-b border-line px-2 py-1 last:border-b-0"
              >
                <button
                  type="button"
                  onClick={() => openExam(exam.id)}
                  aria-current={exam.id === activeId}
                  className="min-w-0 flex-1 rounded-md px-2 py-1.5 text-left hover:bg-hover aria-[current=true]:bg-hover"
                >
                  <span className="block truncate font-medium">{exam.title}</span>
                  <span className="text-2xs text-ink-3">
                    {new Date(exam.createdAt).toLocaleDateString(undefined, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                    {configOf(exam).sharedId ? ' · shared' : ''}
                  </span>
                </button>
                <IconButton
                  label="Delete exam"
                  size="sm"
                  onClick={() => {
                    void db.remove('exams', exam.id)
                    if (exam.id === activeId) setActiveId(null)
                  }}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </IconButton>
              </div>
            ))}
          </Card>
        </div>

        {active ? (
          <Card className="min-w-0 p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <Segmented
                label="Booklet"
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'paper', label: 'Question paper' },
                  { value: 'solutions', label: 'Marking guide' },
                ]}
              />
              <div className="flex flex-wrap items-center gap-2">
                {active.questionIds.length ? (
                  <Badge tone="blue">{active.questionIds.length} from past papers</Badge>
                ) : null}
                {active.provider && active.provider !== 'bank' && active.provider !== 'shared' ? (
                  <Badge>New questions by AI</Badge>
                ) : null}
                {configOf(active).from ? <Badge>From {configOf(active).from}</Badge> : null}
                {activeSpec && !configOf(active).sharedId && signedIn ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={share.pending}
                    icon={<Share2 className="size-3.5" aria-hidden />}
                    onClick={() => void share.run(active.id)}
                  >
                    {share.pending ? 'Sharing…' : 'Share'}
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  disabled={exportPdf.pending}
                  icon={<Download className="size-3.5" aria-hidden />}
                  onClick={() => void exportPdf.run(tab)}
                >
                  {exportPdf.pending ? 'Saving…' : 'Save as PDF'}
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={toPaper.pending}
                  icon={<BookOpen className="size-3.5" aria-hidden />}
                  onClick={() => void toPaper.run()}
                >
                  {toPaper.pending ? 'Preparing…' : 'Sit or mark it'}
                </Button>
              </div>
            </div>
            {[exportPdf.error, toPaper.error, share.error].filter(Boolean).map((error) => (
              <ErrorState key={error} title="That did not work" className="mb-4">
                {error}
              </ErrorState>
            ))}
            <div className="exam-sheet overflow-hidden rounded-sm">
              <ExamPaper
                title={active.title}
                bodyMd={(tab === 'paper' ? active.bodyMd : active.solutionsMd) ?? ''}
                subjectName={activeSubject?.name ?? ''}
                kind={activeSubject?.kind ?? 'other'}
                colour={activeSubject?.colour}
                minutes={Number(configOf(active).minutes ?? 60)}
                solutions={tab === 'solutions'}
                format={activeFormat}
              />
            </div>
            <p className="mt-6 border-t border-line pt-3 text-2xs text-ink-3">
              {activeFormat ? `Laid out like the ${formatTitle(activeFormat)} paper. ` : ''}
              Past questions keep their source in the marking guide. New questions are written by
              AI: check them against your course before relying on them. &ldquo;Sit or mark
              it&rdquo; opens the paper with exam conditions, marking and question help.
            </p>
          </Card>
        ) : (
          <EmptyState eyebrow="Exam builder" title="Describe the paper you want">
            Pick a subject and paper, then topics, length and difficulty. Atlas takes past VCAA
            questions from your question bank and writes new ones in the same style, laid out like
            the real exam with a marking guide. Exams friends already made open straight from the
            Shared library.
          </EmptyState>
        )}
      </div>
    </Page>
  )
}
