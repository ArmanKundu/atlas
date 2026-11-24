import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { ArrowRight, Check, Sparkles, X } from 'lucide-react'
import { Button } from '@/design/Button'
import { Input, Select, Textarea } from '@/design/Form'
import { Markdown } from '@/design/Markdown'
import { Segmented } from '@/design/Segmented'
import { ErrorState } from '@/design/States'
import { useSubjects } from '@/lib/app-state'
import { cn } from '@/lib/cn'
import { call, errorMessage } from '@/lib/ipc'
import { useSetting } from '@/lib/settings'
import { mastered, nextQuestion, record, TERMS, type Boxes, type DrillQuestion } from './drill'

function TermDrill() {
  const [boxes, setBoxes, loaded] = useSetting<Boxes>('drills.terms', {})
  return loaded ? <TermDrillReady boxes={boxes} setBoxes={setBoxes} /> : null
}

function TermDrillReady({ boxes, setBoxes }: { boxes: Boxes; setBoxes: (b: Boxes) => void }) {
  const [question, setQuestion] = useState<DrillQuestion>(() => nextQuestion(boxes))
  const [picked, setPicked] = useState<number | null>(null)
  const [streak, setStreak] = useState(0)
  const [session, setSession] = useState({ right: 0, asked: 0 })

  const choose = (i: number): void => {
    if (picked !== null) return
    setPicked(i)
    const correct = i === question.answer
    setBoxes(record(boxes, question.term, correct))
    setStreak(correct ? streak + 1 : 0)
    setSession({ right: session.right + (correct ? 1 : 0), asked: session.asked + 1 })
  }
  const next = (): void => {
    setQuestion(nextQuestion(boxes, Math.random, question.term))
    setPicked(null)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      const n = Number(e.key)
      if (n >= 1 && n <= 4) choose(n - 1)
      if ((e.key === 'Enter' || e.key === ' ') && picked !== null) {
        e.preventDefault()
        next()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const known = mastered(boxes)
  const correct = picked === question.answer

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
      <section className="rounded-lg border border-line bg-surface p-6">
        <p className="text-2xs text-ink-3">
          {question.kind === 'pick-term'
            ? 'Which command term asks you to…'
            : 'What does this command term ask you to do?'}
        </p>
        <h2
          className={cn(
            'mt-2 text-balance text-ink',
            question.kind === 'pick-term'
              ? 'text-[1.25rem] leading-7 font-medium'
              : 'text-[2rem] leading-10 font-semibold capitalize',
          )}
        >
          {question.prompt}
        </h2>
        <ol className="mt-6 grid gap-2">
          {question.options.map((option, i) => {
            const state =
              picked === null
                ? 'idle'
                : i === question.answer
                  ? 'right'
                  : i === picked
                    ? 'wrong'
                    : 'faded'
            return (
              <li key={option}>
                <button
                  type="button"
                  disabled={picked !== null}
                  onClick={() => choose(i)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left ring-1 ring-line-strong ring-inset transition-colors',
                    state === 'idle' && 'hover:bg-hover',
                    state === 'right' && 'bg-success-soft ring-success',
                    state === 'wrong' && 'bg-danger-soft ring-danger',
                    state === 'faded' && 'opacity-50',
                  )}
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded bg-sunken text-2xs text-ink-2">
                    {state === 'right' ? (
                      <Check className="size-3.5 text-success" aria-hidden />
                    ) : state === 'wrong' ? (
                      <X className="size-3.5 text-danger" aria-hidden />
                    ) : (
                      i + 1
                    )}
                  </span>
                  <span className={cn('text-ink', question.kind === 'pick-term' && 'capitalize')}>
                    {option}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
        <div className="mt-5 flex min-h-8 items-center justify-between gap-4">
          <p className="text-ink-2" aria-live="polite">
            {picked === null
              ? 'Press 1–4 to answer.'
              : correct
                ? streak > 2
                  ? `Right — ${streak} in a row.`
                  : 'Right.'
                : `Not quite: that was “${question.term}”. It will come back soon.`}
          </p>
          {picked !== null ? (
            <Button
              variant="primary"
              onClick={next}
              trailingIcon={<ArrowRight className="size-3.5" aria-hidden />}
            >
              Next
            </Button>
          ) : null}
        </div>
      </section>
      <aside className="flex flex-col gap-3">
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-2xs text-ink-3">Known for sure</p>
          <p className="text-[1.5rem] leading-8 font-semibold text-ink tabular-nums">
            {known}
            <span className="text-ink-3"> / {TERMS.length}</span>
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sunken">
            <div
              className="h-full rounded-full bg-ink"
              style={{ width: `${(known / TERMS.length) * 100}%` }}
            />
          </div>
          <p className="mt-2 text-2xs text-ink-3">
            A term counts once you get it right four times running.
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-2xs text-ink-3">This session</p>
          <p className="font-semibold text-ink tabular-nums">
            {session.right} / {session.asked} right
          </p>
        </div>
        <p className="text-2xs text-ink-3">
          Exam marks follow the command term: “describe” wants features, “explain” wants the reason
          why, “evaluate” wants a judgement.
        </p>
      </aside>
    </div>
  )
}

function Feynman() {
  const subjects = useSubjects()
  const [subjectId, setSubjectId] = useState<string>('')
  const [topic, setTopic] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const subject = subjects.find((s) => s.id === subjectId)
  const words = text.trim() ? text.trim().split(/\s+/).length : 0

  const check = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const res = await call('ai:complete', {
        task: 'feynman',
        prompt: `Subject: ${subject?.name ?? 'not given'}\nTopic: ${topic.trim()}\n\nMy explanation:\n${text.trim()}`,
        subjectId: subject?.id ?? null,
      })
      setFeedback(res.text)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="flex flex-col gap-3">
        <p className="text-ink-2">
          Pick a topic and explain it in plain words, as if to a Year 7 student. If you can’t say it
          simply, that’s the part to study. The tutor then points out what is missing.
        </p>
        <div className="flex gap-2">
          <Select
            aria-label="Subject"
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className="w-48"
          >
            <option value="">Any subject</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Input
            aria-label="Topic"
            placeholder="Topic, e.g. Galvanic cells"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />
        </div>
        <Textarea
          aria-label="Your explanation"
          placeholder="Explain it in your own words…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="min-h-64 text-[0.9375rem] leading-6"
        />
        <div className="flex items-center justify-between">
          <span className="text-2xs text-ink-3">{words} words</span>
          <Button
            variant="primary"
            disabled={busy || !topic.trim() || words < 15}
            onClick={() => void check()}
            icon={<Sparkles className="size-3.5" aria-hidden />}
          >
            {busy ? 'Checking…' : 'Check my explanation'}
          </Button>
        </div>
      </section>
      <section className="rounded-lg border border-line bg-surface p-5">
        {error ? <ErrorState title="The tutor couldn't check it">{error}</ErrorState> : null}
        {feedback ? (
          <Markdown>{feedback}</Markdown>
        ) : !error ? (
          <div className="flex h-full min-h-48 flex-col items-center justify-center text-center text-ink-3">
            <p className="font-medium text-ink-2">Feedback appears here</p>
            <p className="mt-1 max-w-[36ch]">
              What you got right, the gaps, any jargon you didn’t unpack, and one question to push
              further.
            </p>
          </div>
        ) : null}
      </section>
    </div>
  )
}

/** Learning-science drills: command terms (spaced, until known) and the Feynman technique. */
export function DrillsView() {
  const navigate = useNavigate()
  const [tab, setTab] = useSetting<'terms' | 'feynman'>('drills.tab', 'terms')
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Drill"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'terms', label: 'Command terms' },
            { value: 'feynman', label: 'Explain it simply' },
          ]}
        />
        <Button variant="ghost" onClick={() => void navigate('/questions?tab=mistakes')}>
          Replay my mistakes
        </Button>
      </div>
      {tab === 'terms' ? <TermDrill /> : <Feynman />}
    </div>
  )
}
