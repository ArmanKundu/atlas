import { useMemo, useState } from 'react'
import { ChevronDown, Plus, X } from 'lucide-react'
import { tagById } from '@shared/captures'
import { useSubjects } from '@/lib/app-state'
import { call } from '@/lib/ipc'
import { useNow } from '@/lib/now'
import { cn } from '@/lib/cn'
import {
  addNote,
  lookStyle,
  useAutoPlanner,
  useCards,
  useLook,
  useSortContext,
} from './capture-api'
import { CardRow } from './ui'

/**
 * A sticky: a small frosted window kept above your other windows (or not, in Settings) that
 * shows one tag's open cards, such as Homework. Tick, rename, add and put on the planner
 * right there. It stays after Atlas's main window is closed.
 */
export function StickyApp({ tag: tagId }: { tag: string }) {
  const ctx = useSortContext()
  const subjects = useSubjects()
  const [autoPlanner] = useAutoPlanner()
  const [look] = useLook()
  const cards = useCards()
  const now = useNow(30_000)
  const [draft, setDraft] = useState('')
  const [showDone, setShowDone] = useState(false)
  const tag = tagById(ctx.tags, tagId)

  const { open, done } = useMemo(() => {
    const mine = (cards.data ?? []).filter((c) => c.tag === tagId && !c.archived && c.pinned)
    const byDue = (a: { dueAt: number | null }, b: { dueAt: number | null }): number =>
      (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity)
    return {
      open: mine.filter((c) => !c.done).sort(byDue),
      done: mine.filter((c) => c.done),
    }
  }, [cards.data, tagId])

  const add = (): void => {
    const note = draft.trim()
    if (!note) return
    setDraft('')
    void addNote(note, ctx, { source: 'sticky', forceTag: tagId, autoPlanner })
  }

  return (
    <div
      className="float-glass flex h-screen flex-col"
      style={lookStyle(look, tag.colour)}
      aria-label={`${tag.label} sticky`}
    >
      <header className="drag flex items-center gap-2 px-3.5 pt-3 pb-1.5">
        <span
          aria-hidden
          className="size-2.5 rounded-full"
          style={{
            background: tag.colour,
            boxShadow: `0 0 0 3px color-mix(in srgb, ${tag.colour} 22%, transparent)`,
          }}
        />
        <h1 className="text-[1.05em] font-semibold tracking-[-0.01em]">{tag.label}</h1>
        <span className="font-mono text-[0.78em] text-ink-3 tabular-nums">{open.length}</span>
        <button
          type="button"
          aria-label={`Close the ${tag.label} sticky`}
          title="Close sticky (it comes back from the menu bar)"
          onClick={() => void call('capture:sticky', { tag: tagId, open: false })}
          className="no-drag ml-auto flex size-6 items-center justify-center rounded-md text-ink-3 hover:bg-black/5 hover:text-ink dark:hover:bg-white/10"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1">
        {open.length === 0 && done.length === 0 ? (
          <p className="px-3 py-6 text-center text-[0.86em] text-ink-3">
            Nothing here yet. Add a note below, or press the capture key from anywhere.
          </p>
        ) : null}
        {open.length === 0 && done.length > 0 ? (
          <p className="px-3 py-4 text-center text-[0.86em] text-ink-3">All done here.</p>
        ) : null}
        {open.map((card) => (
          <CardRow
            key={card.id}
            card={card}
            tags={ctx.tags}
            subjects={subjects}
            now={now}
            compact
          />
        ))}
        {done.length > 0 ? (
          <>
            <button
              type="button"
              aria-expanded={showDone}
              onClick={() => setShowDone((v) => !v)}
              className="no-drag mt-1 flex items-center gap-1 px-2 py-1 font-mono text-[10.5px] text-ink-3 hover:text-ink-2"
            >
              <ChevronDown
                className={cn('size-3 transition-transform', !showDone && '-rotate-90')}
                aria-hidden
              />
              {done.length} done
            </button>
            {showDone
              ? done.map((card) => (
                  <CardRow
                    key={card.id}
                    card={card}
                    tags={ctx.tags}
                    subjects={subjects}
                    now={now}
                    compact
                  />
                ))
              : null}
          </>
        ) : null}
      </div>

      <form
        className="no-drag flex items-center gap-2 border-t border-black/5 px-3 py-2 dark:border-white/10"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <Plus className="size-3.5 shrink-0 text-ink-3" aria-hidden />
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label={`Add to ${tag.label}`}
          placeholder={`Add to ${tag.label}…`}
          className="min-w-0 flex-1 bg-transparent outline-none"
        />
      </form>
    </div>
  )
}
