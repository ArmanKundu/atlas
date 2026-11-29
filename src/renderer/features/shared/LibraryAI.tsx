import { useEffect, useState } from 'react'
import { Loader2, RotateCcw, Sparkles, X } from 'lucide-react'
import type { SharedCard } from '@shared/community'
import { Button, IconButton } from '@/design/Button'
import { Markdown } from '@/design/Markdown'
import { useAction } from '@/lib/api'
import { call } from '@/lib/ipc'
import { KindIcon } from './KindIcon'
import { numbered, rankFor } from './library-rank'

/**
 * The library's AI helpers. Each one only reads what is already in the shared list, sends a short
 * numbered digest of it to the student's own AI, and shows the answer with its sources. Nothing
 * here is needed to use the library: search, filters and tabs do the same job by hand.
 */

function Sources({ items, onOpen }: { items: SharedCard[]; onOpen: (id: string) => void }) {
  if (items.length === 0) return null
  return (
    <ol className="mt-3 flex flex-wrap gap-1.5">
      {items.map((item, i) => (
        <li key={item.id}>
          <button
            type="button"
            onClick={() => onOpen(item.id)}
            className="flex max-w-[16rem] items-center gap-1.5 rounded-md bg-surface py-1 pr-2 pl-1 text-2xs text-ink-2 ring-1 ring-line ring-inset hover:bg-hover hover:text-ink"
          >
            <span className="w-4 text-center font-semibold text-ink-3 tabular-nums">{i + 1}</span>
            <KindIcon kind={item.kind} className="size-5" />
            <span className="truncate">{item.title}</span>
          </button>
        </li>
      ))}
    </ol>
  )
}

/** The answer card under the ask bar. Give it `key={question}` so a new question starts fresh. */
export function AskAnswer({
  question,
  items,
  onOpen,
  onClose,
}: {
  question: string
  items: SharedCard[]
  onOpen: (id: string) => void
  onClose: () => void
}) {
  const [result, setResult] = useState<{ text: string; sources: SharedCard[] } | null>(null)
  const ask = useAction(async () => {
    const sources = rankFor(question, items)
    const res = await call('ai:complete', {
      task: 'library_answer',
      prompt: `Question: ${question}\n\nShared library items:\n\n${sources.length ? numbered(sources) : '(none match)'}`,
    })
    setResult({ text: res.text.trim(), sources })
  })
  // Asks once when the card opens; the page gives each question its own card (key).
  const { run } = ask
  useEffect(() => {
    void run()
  }, [run])

  return (
    <section className="rounded-xl bg-sunken px-4 py-3.5" aria-live="polite">
      <div className="flex items-start gap-2">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-ink-2" aria-hidden />
        <p className="min-w-0 flex-1 font-medium text-ink">{question}</p>
        <IconButton label="Close answer" onClick={onClose}>
          <X className="size-4" aria-hidden />
        </IconButton>
      </div>
      {ask.pending ? (
        <p className="mt-2 flex items-center gap-2 text-2xs text-ink-3">
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
          Reading the library…
        </p>
      ) : ask.error ? (
        <div className="mt-2 text-2xs text-ink-2">
          <p>Your AI could not answer: {ask.error}</p>
          <p className="mt-1 text-ink-3">The search results below still match your words.</p>
          <Button
            size="sm"
            className="mt-2"
            icon={<RotateCcw className="size-3.5" aria-hidden />}
            onClick={() => void ask.run()}
          >
            Try again
          </Button>
        </div>
      ) : result ? (
        <>
          <div className="prose-atlas mt-2 text-ink">
            <Markdown>{result.text}</Markdown>
          </div>
          <Sources items={result.sources} onOpen={onOpen} />
        </>
      ) : null}
    </section>
  )
}

/** "Catch me up": a few bullets on what friends shared lately. The newest list sits below it. */
export function Digest({
  items,
  label = 'Catch me up',
  onOpen,
}: {
  items: SharedCard[]
  label?: string
  onOpen: (id: string) => void
}) {
  const [result, setResult] = useState<{ text: string; sources: SharedCard[] } | null>(null)
  const run = useAction(async () => {
    const sources = items.slice(0, 15)
    const res = await call('ai:complete', { task: 'digest', prompt: numbered(sources) })
    setResult({ text: res.text.trim(), sources })
  })
  if (items.length === 0) return null
  return (
    <section className="rounded-xl bg-sunken px-4 py-3.5">
      <div className="flex items-center gap-3">
        <Sparkles className="size-4 shrink-0 text-ink-2" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-ink">What&rsquo;s new</p>
          {!result && !run.pending ? (
            <p className="text-2xs text-ink-3">
              A quick summary of what friends shared lately, written by your AI.
            </p>
          ) : null}
        </div>
        <Button
          size="sm"
          disabled={run.pending}
          icon={
            run.pending ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : result ? (
              <RotateCcw className="size-3.5" aria-hidden />
            ) : undefined
          }
          onClick={() => void run.run()}
        >
          {run.pending ? 'Reading…' : result ? 'Refresh' : label}
        </Button>
      </div>
      {run.error ? (
        <p className="mt-2 text-2xs text-ink-2">
          Your AI could not do this: {run.error} Everything new is listed below.
        </p>
      ) : null}
      {result ? (
        <>
          <div className="prose-atlas mt-2 text-ink">
            <Markdown>{result.text}</Markdown>
          </div>
          <Sources items={result.sources} onOpen={onOpen} />
        </>
      ) : null}
    </section>
  )
}
