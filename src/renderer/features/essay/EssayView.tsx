import { useEffect, useRef, useState } from 'react'
import { Check, Circle, Plus, Sparkles, Timer, Trash2, X } from 'lucide-react'
import {
  checkDraft,
  ESSAY_KIND_HINTS,
  ESSAY_KIND_LABELS,
  ESSAY_KINDS,
  feedbackPrompt,
  newEssay,
  wordCount,
  type Essay,
  type EssayKind,
} from '@shared/essay'
import { Button, IconButton } from '@/design/Button'
import { Field, Input, Select, Textarea } from '@/design/Form'
import { Markdown } from '@/design/Markdown'
import { Segmented } from '@/design/Segmented'
import { EmptyState, ErrorState } from '@/design/States'
import { useSubjects } from '@/lib/app-state'
import { cn } from '@/lib/cn'
import { call, errorMessage } from '@/lib/ipc'
import { useNow } from '@/lib/now'
import { useSetting } from '@/lib/settings'

type Tab = 'plan' | 'write' | 'feedback'

/** A writing clock: an English exam gives about 60 minutes a piece. */
function WritingClock() {
  const [start, setStart] = useState<number | null>(null)
  const [minutes, setMinutes] = useState(60)
  const now = useNow(1000)
  if (start === null)
    return (
      <div className="flex items-center gap-1.5">
        <Select
          aria-label="Writing time"
          value={minutes}
          onChange={(e) => setMinutes(Number(e.target.value))}
          className="w-24"
        >
          {[20, 40, 60, 90].map((m) => (
            <option key={m} value={m}>
              {m} min
            </option>
          ))}
        </Select>
        <Button
          variant="ghost"
          icon={<Timer className="size-3.5" aria-hidden />}
          onClick={() => setStart(Date.now())}
        >
          Start timed write
        </Button>
      </div>
    )
  const left = Math.max(0, start + minutes * 60_000 - now)
  const m = Math.floor(left / 60_000)
  const s = Math.floor((left % 60_000) / 1000)
  return (
    <div className="flex items-center gap-2">
      <span
        className={cn(
          'font-medium tabular-nums',
          left === 0 ? 'text-danger' : left < 5 * 60_000 ? 'text-warning' : 'text-ink',
        )}
      >
        {left === 0 ? 'Time’s up' : `${m}:${String(s).padStart(2, '0')} left`}
      </span>
      <IconButton label="Stop the clock" size="sm" onClick={() => setStart(null)}>
        <X className="size-3.5" aria-hidden />
      </IconButton>
    </div>
  )
}

function Plan({ essay, onChange }: { essay: Essay; onChange: (next: Partial<Essay>) => void }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
        <Field label="Title">
          <Input
            value={essay.title}
            placeholder="e.g. The Crucible: fear and power"
            onChange={(e) => onChange({ title: e.target.value })}
          />
        </Field>
        <Field label="Kind of piece">
          <Select
            value={essay.kind}
            onChange={(e) => onChange({ kind: e.target.value as EssayKind })}
          >
            {ESSAY_KINDS.map((k) => (
              <option key={k} value={k}>
                {ESSAY_KIND_LABELS[k]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Prompt" hint={ESSAY_KIND_HINTS[essay.kind]}>
        <Textarea
          aria-label="Prompt"
          value={essay.prompt}
          placeholder="Paste or type the essay prompt."
          onChange={(e) => onChange({ prompt: e.target.value })}
          className="min-h-20"
        />
      </Field>
      <Field
        label={essay.kind === 'argument-analysis' ? 'The writer’s contention' : 'Your contention'}
        hint="One sentence that answers the whole prompt. Every paragraph should argue for it."
      >
        <Textarea
          aria-label="Contention"
          value={essay.contention}
          onChange={(e) => onChange({ contention: e.target.value })}
          className="min-h-16"
        />
      </Field>
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="font-medium text-ink">Body paragraphs</h3>
          <Button
            variant="ghost"
            size="sm"
            icon={<Plus className="size-3.5" aria-hidden />}
            disabled={essay.paragraphs.length >= 5}
            onClick={() =>
              onChange({
                paragraphs: [
                  ...essay.paragraphs,
                  { id: `${essay.id}-${Date.now()}`, point: '', evidence: '' },
                ],
              })
            }
          >
            Add paragraph
          </Button>
        </div>
        <ol className="flex flex-col gap-3">
          {essay.paragraphs.map((p, i) => (
            <li
              key={p.id}
              className="grid gap-2 rounded-lg border border-line bg-surface p-3 sm:grid-cols-[1.5rem_1fr_1fr_auto]"
            >
              <span className="pt-2 text-center font-medium text-ink-3 tabular-nums">{i + 1}</span>
              <Textarea
                aria-label={`Paragraph ${i + 1} point`}
                placeholder="The point this paragraph argues"
                value={p.point}
                onChange={(e) =>
                  onChange({
                    paragraphs: essay.paragraphs.map((x) =>
                      x.id === p.id ? { ...x, point: e.target.value } : x,
                    ),
                  })
                }
                className="min-h-16"
              />
              <Textarea
                aria-label={`Paragraph ${i + 1} evidence`}
                placeholder="Quotes and examples"
                value={p.evidence}
                onChange={(e) =>
                  onChange({
                    paragraphs: essay.paragraphs.map((x) =>
                      x.id === p.id ? { ...x, evidence: e.target.value } : x,
                    ),
                  })
                }
                className="min-h-16"
              />
              <IconButton
                label={`Remove paragraph ${i + 1}`}
                size="sm"
                onClick={() =>
                  onChange({ paragraphs: essay.paragraphs.filter((x) => x.id !== p.id) })
                }
              >
                <Trash2 className="size-3.5" aria-hidden />
              </IconButton>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}

function Write({ essay, onChange }: { essay: Essay; onChange: (next: Partial<Essay>) => void }) {
  const words = wordCount(essay.draft)
  const points = essay.paragraphs.filter((p) => p.point.trim())
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_16rem]">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-2xs text-ink-3 tabular-nums">
            {words} word{words === 1 ? '' : 's'}
          </span>
          <WritingClock />
        </div>
        <Textarea
          aria-label="Draft"
          value={essay.draft}
          placeholder="Write your piece here. Leave a blank line between paragraphs."
          onChange={(e) => onChange({ draft: e.target.value })}
          spellCheck
          className="min-h-[60vh] font-[var(--font-reading,inherit)] text-[0.9375rem] leading-7"
        />
      </div>
      <aside className="flex flex-col gap-4 text-ink-2 lg:sticky lg:top-4 lg:self-start">
        <div>
          <p className="eyebrow mb-1 text-ink-3">Prompt</p>
          <p className="text-pretty">{essay.prompt.trim() || 'No prompt yet. Add one in Plan.'}</p>
        </div>
        {essay.contention.trim() ? (
          <div>
            <p className="eyebrow mb-1 text-ink-3">Contention</p>
            <p className="text-pretty text-ink">{essay.contention}</p>
          </div>
        ) : null}
        {points.length ? (
          <div>
            <p className="eyebrow mb-1 text-ink-3">Paragraphs</p>
            <ol className="flex list-decimal flex-col gap-1 pl-4">
              {points.map((p) => (
                <li key={p.id}>{p.point}</li>
              ))}
            </ol>
          </div>
        ) : null}
      </aside>
    </div>
  )
}

function Feedback({ essay, onChange }: { essay: Essay; onChange: (next: Partial<Essay>) => void }) {
  const subjects = useSubjects()
  const english = subjects.find((s) => /english|literature/i.test(s.name))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const checks = checkDraft(essay)
  const words = wordCount(essay.draft)

  const ask = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const res = await call('ai:complete', {
        task: 'essay',
        prompt: feedbackPrompt(essay),
        subjectId: english?.id ?? null,
      })
      onChange({ feedback: res.text })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
      <section>
        <h3 className="mb-2 font-medium text-ink">Quick checks</h3>
        <ul className="flex flex-col gap-3">
          {checks.map((c) => (
            <li key={c.id} className="flex gap-2.5">
              {c.ok ? (
                <Check className="mt-0.5 size-4 shrink-0 text-success" aria-label="Looks good" />
              ) : (
                <Circle className="mt-0.5 size-4 shrink-0 text-warning" aria-label="To look at" />
              )}
              <div>
                <p className="font-medium text-ink">{c.label}</p>
                <p className="text-ink-2">{c.detail}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-2xs text-ink-3">
          These are signals, not marks. Read your piece aloud too.
        </p>
      </section>
      <section className="self-start rounded-lg border border-line bg-surface p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium text-ink">Tutor feedback</h3>
          <Button
            variant={essay.feedback ? 'ghost' : 'primary'}
            disabled={busy || words < 150}
            onClick={() => void ask()}
            icon={<Sparkles className="size-3.5" aria-hidden />}
          >
            {busy ? 'Reading your piece…' : essay.feedback ? 'Ask again' : 'Get feedback'}
          </Button>
        </div>
        {error ? <ErrorState title="The tutor couldn't read it">{error}</ErrorState> : null}
        {essay.feedback ? (
          <Markdown>{essay.feedback}</Markdown>
        ) : !error ? (
          <p className="text-ink-3">
            {words < 150
              ? 'Write at least 150 words, then the tutor marks it against the VCE criteria for this kind of piece.'
              : 'Strengths, what to improve with quotes from your piece, one paragraph lifted, and a score out of 10.'}
          </p>
        ) : null}
      </section>
    </div>
  )
}

/** One essay open for editing. Keeps its own copy and saves it shortly after each change. */
function Editor({ initial, onSave }: { initial: Essay; onSave: (essay: Essay) => void }) {
  const [essay, setEssay] = useState(initial)
  const [tab, setTab] = useSetting<Tab>('essay.tab', 'plan')
  const saveRef = useRef(onSave)
  useEffect(() => {
    saveRef.current = onSave
  })
  const dirty = essay !== initial

  useEffect(() => {
    if (!dirty) return
    const timer = setTimeout(() => saveRef.current(essay), 600)
    return () => clearTimeout(timer)
  }, [essay, dirty])

  const change = (next: Partial<Essay>): void =>
    setEssay((prev) => ({ ...prev, ...next, updatedAt: Date.now() }))

  return (
    <div className="min-w-0 flex-1">
      <Segmented
        label="Step"
        value={tab}
        onChange={setTab}
        className="mb-5"
        options={[
          { value: 'plan', label: 'Plan' },
          { value: 'write', label: 'Write' },
          { value: 'feedback', label: 'Feedback' },
        ]}
      />
      {tab === 'plan' ? <Plan essay={essay} onChange={change} /> : null}
      {tab === 'write' ? <Write essay={essay} onChange={change} /> : null}
      {tab === 'feedback' ? <Feedback essay={essay} onChange={change} /> : null}
    </div>
  )
}

/** The English essay workspace: plan, write against the clock, then check and get feedback. */
export function EssayView() {
  const [essays, setEssays, loaded] = useSetting<Essay[]>('essay.list', [])
  const [openId, setOpenId] = useState<string | null>(null)
  const sorted = [...essays].sort((a, b) => b.updatedAt - a.updatedAt)
  const open = essays.find((e) => e.id === openId) ?? sorted[0] ?? null
  const latest = useRef(essays)
  useEffect(() => {
    latest.current = essays
  })

  const create = (): void => {
    const essay = newEssay(`essay-${Date.now()}`, Date.now())
    setEssays([essay, ...essays])
    setOpenId(essay.id)
  }
  const save = (essay: Essay): void =>
    setEssays(latest.current.map((e) => (e.id === essay.id ? essay : e)))
  const remove = (id: string): void => {
    const essay = essays.find((e) => e.id === id)
    if (
      !window.confirm(`Delete “${essay?.title.trim() || 'Untitled essay'}”? This can’t be undone.`)
    )
      return
    setEssays(essays.filter((e) => e.id !== id))
    if (openId === id) setOpenId(null)
  }

  if (!loaded) return null
  if (!open)
    return (
      <EmptyState
        eyebrow="English"
        title="Plan, write and check an essay"
        action={
          <Button
            variant="primary"
            icon={<Plus className="size-3.5" aria-hidden />}
            onClick={create}
          >
            Start an essay
          </Button>
        }
      >
        Set out your contention and paragraphs, write against the clock, run quick checks, then ask
        the tutor for feedback against the VCE criteria.
      </EmptyState>
    )

  return (
    <div className="flex gap-8">
      <nav aria-label="Essays" className="hidden w-52 shrink-0 flex-col gap-1 md:flex">
        <Button
          variant="ghost"
          icon={<Plus className="size-3.5" aria-hidden />}
          onClick={create}
          className="mb-2 justify-start"
        >
          New essay
        </Button>
        {sorted.map((e) => (
          <div
            key={e.id}
            className={cn(
              'group flex items-center rounded-md',
              e.id === open.id ? 'bg-sunken' : 'hover:bg-hover',
            )}
          >
            <button
              type="button"
              onClick={() => setOpenId(e.id)}
              aria-current={e.id === open.id ? 'true' : undefined}
              className="min-w-0 flex-1 px-2.5 py-1.5 text-left"
            >
              <span className="block truncate text-ink">{e.title.trim() || 'Untitled essay'}</span>
              <span className="block text-2xs text-ink-3">
                {ESSAY_KIND_LABELS[e.kind]} · {wordCount(e.draft)} words
              </span>
            </button>
            <IconButton
              label="Delete essay"
              size="sm"
              className="mr-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
              onClick={() => remove(e.id)}
            >
              <Trash2 className="size-3.5" aria-hidden />
            </IconButton>
          </div>
        ))}
      </nav>
      <Editor key={open.id} initial={open} onSave={save} />
    </div>
  )
}
