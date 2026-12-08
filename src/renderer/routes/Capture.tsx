import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Archive, Loader2, Search, Settings2, StickyNote, Undo2, Wand2 } from 'lucide-react'
import { daysUntil, tagById } from '@shared/captures'
import { shortcutLabel } from '@shared/buddy'
import type { Capture } from '@shared/models'
import { Button, IconButton } from '@/design/Button'
import { Input, Textarea } from '@/design/Form'
import { Card, Page, PageHeader } from '@/design/Page'
import { Segmented } from '@/design/Segmented'
import { EmptyState } from '@/design/States'
import {
  addNote,
  cleanUp,
  unarchive,
  useAutoPlanner,
  useCards,
  useSortContext,
} from '@/features/capture/capture-api'
import { CardRow, TagChip } from '@/features/capture/ui'
import { useSubjects } from '@/lib/app-state'
import { call } from '@/lib/ipc'
import { useNow } from '@/lib/now'
import { cn } from '@/lib/cn'
import { Buddy } from '@/mascot/Buddy'

type View = 'open' | 'done' | 'archived'

const GROUPS = ['Overdue', 'Today', 'Tomorrow', 'This week', 'Later', 'No date'] as const

function groupOf(card: Capture, now: number): (typeof GROUPS)[number] {
  if (card.dueAt === null) return 'No date'
  const days = daysUntil(card.dueAt, now)
  if (days < 0) return 'Overdue'
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  return days <= 7 ? 'This week' : 'Later'
}

/**
 * Capture: everything you have jotted down, sorted and dated. Add notes here, tick them off, put
 * them on the planner, or keep them on a sticky. The capture key does the same from any app.
 */
export function CaptureRoute() {
  const ctx = useSortContext()
  const subjects = useSubjects()
  const [autoPlanner] = useAutoPlanner()
  const cards = useCards()
  const now = useNow(30_000)
  const [params] = useSearchParams()
  const highlight = params.get('card')
  const [text, setText] = useState('')
  const [beforeClean, setBeforeClean] = useState<string | null>(null)
  const [cleaning, setCleaning] = useState(false)
  const [sorting, setSorting] = useState(false)
  const [forceTag, setForceTag] = useState<string | null>(null)
  const [view, setView] = useState<View>('open')
  const [filter, setFilter] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [shortcut, setShortcut] = useState<string | null>(null)
  const highlighted = useRef<HTMLDivElement>(null)
  const mac = window.atlas?.platform === 'darwin'

  useEffect(() => {
    void call('capture:status')
      .then((s) => setShortcut(s.shortcut))
      .catch(() => undefined)
  }, [])

  const q = query.trim().toLowerCase()
  const inView = useMemo(
    () =>
      (cards.data ?? []).filter((c) =>
        view === 'archived' ? c.archived : !c.archived && (view === 'done' ? c.done : !c.done),
      ),
    [cards.data, view],
  )
  const visible = useMemo(
    () =>
      inView
        .filter((c) => !filter || c.tag === filter)
        .filter(
          (c) =>
            !q ||
            c.title.toLowerCase().includes(q) ||
            c.subtasks.some((s) => s.text.toLowerCase().includes(q)),
        )
        .sort(
          (a, b) =>
            (a.dueAt ?? Number.MAX_SAFE_INTEGER) - (b.dueAt ?? Number.MAX_SAFE_INTEGER) ||
            b.createdAt - a.createdAt,
        ),
    [inView, filter, q],
  )
  const counts = useMemo(() => {
    const out: Record<string, number> = {}
    for (const c of inView) out[c.tag] = (out[c.tag] ?? 0) + 1
    return out
  }, [inView])

  useEffect(() => {
    if (highlight && visible.some((c) => c.id === highlight))
      highlighted.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [highlight, visible])

  const add = async (): Promise<void> => {
    const note = text.trim()
    if (!note || sorting) return
    setProblem(null)
    setSorting(true)
    setText('')
    setBeforeClean(null)
    try {
      const { refined } = await addNote(note, ctx, { source: 'app', forceTag, autoPlanner })
      setView('open')
      await refined
    } catch {
      setText(note)
      setProblem('That was not saved. Try again.')
    } finally {
      setSorting(false)
    }
  }

  const tidy = async (): Promise<void> => {
    if (!text.trim() || cleaning) return
    setCleaning(true)
    setProblem(null)
    try {
      const next = await cleanUp(text)
      if (next) {
        setBeforeClean(text)
        setText(next)
      }
    } catch {
      setProblem('Clean up needs your AI to be signed in. Your note is unchanged.')
    } finally {
      setCleaning(false)
    }
  }

  const grouped = useMemo(() => {
    if (view !== 'open') return [{ name: null as string | null, items: visible }]
    return GROUPS.map((name) => ({
      name: name as string | null,
      items: visible.filter((c) => groupOf(c, now) === name),
    })).filter((g) => g.items.length > 0)
  }, [visible, view, now])

  return (
    <Page>
      <PageHeader
        title="Capture"
        description="Jot anything down. Atlas sorts it, reads the date, and can put it on your planner. Nothing is scheduled for you: you choose when to do it."
        actions={
          <>
            {shortcut ? (
              <span className="flex items-center gap-1.5 text-ink-3">
                From any app
                <kbd className="rounded-md bg-sunken px-2 py-1 font-mono text-2xs text-ink-2">
                  {shortcutLabel(shortcut, mac)}
                </kbd>
              </span>
            ) : null}
            <Link
              to="/settings?tab=capture"
              className="flex h-8 items-center gap-1.5 rounded-md px-2.5 text-ink-2 hover:bg-hover hover:text-ink"
            >
              <Settings2 className="size-4" aria-hidden />
              Customise
            </Link>
          </>
        }
      />

      <Card className="mb-6 p-4">
        <div className="flex items-start gap-3">
          <Buddy size={34} mood={sorting || cleaning ? 'thinking' : 'idle'} />
          <Textarea
            value={text}
            aria-label="New note"
            rows={2}
            placeholder="Chapters 4, 5 and 6 of Specialist and the review, due Thursday"
            onChange={(e) => {
              setText(e.target.value)
              setBeforeClean(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void add()
              }
            }}
            className="min-h-[52px] flex-1 resize-none border-0 bg-transparent px-0 text-[1rem] shadow-none ring-0 focus:ring-0"
          />
        </div>
        {problem ? <p className="mt-2 text-2xs text-danger">{problem}</p> : null}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={forceTag === null}
            onClick={() => setForceTag(null)}
            className={cn(
              'h-6 rounded-full px-2.5 font-mono text-[11px] font-medium',
              forceTag === null ? 'bg-ink text-surface' : 'text-ink-3 hover:bg-hover',
            )}
          >
            Auto
          </button>
          {ctx.tags.map((tag) => (
            <TagChip
              key={tag.id}
              tag={tag}
              active={forceTag === tag.id}
              onClick={() => setForceTag(forceTag === tag.id ? null : tag.id)}
            />
          ))}
          <span className="flex-1" />
          {beforeClean !== null ? (
            <Button
              variant="ghost"
              icon={<Undo2 className="size-3.5" aria-hidden />}
              onClick={() => {
                setText(beforeClean)
                setBeforeClean(null)
              }}
            >
              Undo clean up
            </Button>
          ) : (
            <Button
              variant="ghost"
              disabled={!text.trim() || cleaning}
              icon={
                cleaning ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <Wand2 className="size-3.5" aria-hidden />
                )
              }
              onClick={() => void tidy()}
            >
              Clean up
            </Button>
          )}
          <Button variant="primary" disabled={!text.trim() || sorting} onClick={() => void add()}>
            {sorting ? 'Sorting…' : 'Add'}
          </Button>
        </div>
      </Card>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented
          label="Show"
          value={view}
          onChange={setView}
          options={[
            { value: 'open', label: 'To do' },
            { value: 'done', label: 'Done' },
            { value: 'archived', label: 'Removed' },
          ]}
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={filter === null}
            onClick={() => setFilter(null)}
            className={cn(
              'h-6 rounded-full px-2.5 font-mono text-[11px] font-medium',
              filter === null ? 'bg-ink text-surface' : 'text-ink-3 hover:bg-hover',
            )}
          >
            All {inView.length}
          </button>
          {ctx.tags.map((tag) => (
            <TagChip
              key={tag.id}
              tag={{ ...tag, label: `${tag.label} ${counts[tag.id] ?? 0}` }}
              active={filter === tag.id}
              onClick={() => setFilter(filter === tag.id ? null : tag.id)}
            />
          ))}
        </div>
        <div className="relative ml-auto">
          <Search
            className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-ink-3"
            aria-hidden
          />
          <Input
            aria-label="Search notes"
            placeholder="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-52 pl-8"
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          art={<Buddy size={72} mood="sleepy" />}
          title={
            view === 'open'
              ? 'Nothing to do. Nice.'
              : view === 'done'
                ? 'Nothing ticked off yet'
                : 'Nothing removed'
          }
        >
          {view === 'open'
            ? 'Type a note above, or press the capture key from any app. Homework due dates will show up here.'
            : 'Cards you tick off or remove are kept here.'}
        </EmptyState>
      ) : (
        grouped.map((group) => (
          <section key={group.name ?? 'all'} className="mb-5">
            {group.name ? (
              <h2
                className={cn(
                  'mb-1 px-2 font-mono text-[11px] font-medium tracking-wide uppercase',
                  group.name === 'Overdue' ? 'text-danger' : 'text-ink-3',
                )}
              >
                {group.name} · {group.items.length}
              </h2>
            ) : null}
            <Card className="p-1">
              {group.items.map((card) => (
                <div key={card.id} ref={card.id === highlight ? highlighted : undefined}>
                  <CardRow
                    card={card}
                    tags={ctx.tags}
                    subjects={subjects}
                    now={now}
                    showTag
                    highlight={card.id === highlight}
                    trailing={
                      card.archived ? (
                        <IconButton
                          label="Bring back"
                          size="sm"
                          onClick={() => void unarchive(card)}
                        >
                          <Archive className="size-3.5" aria-hidden />
                        </IconButton>
                      ) : null
                    }
                  />
                </div>
              ))}
            </Card>
          </section>
        ))
      )}

      <p className="mt-2 flex items-center gap-1.5 text-2xs text-ink-3">
        <StickyNote className="size-3.5" aria-hidden />
        Keep a tag on your screen as a sticky from the menu bar icon, or in{' '}
        <Link to="/settings?tab=capture" className="underline underline-offset-2">
          Customise
        </Link>
        .
      </p>
      {tagById(ctx.tags, 'other') ? null : null}
    </Page>
  )
}
