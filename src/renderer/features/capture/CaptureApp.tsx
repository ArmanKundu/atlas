import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Undo2, Wand2 } from 'lucide-react'
import type { Capture } from '@shared/models'
import { Kbd } from '@/design/Kbd'
import { useSubjects } from '@/lib/app-state'
import { call, errorMessage, subscribe } from '@/lib/ipc'
import { useNow } from '@/lib/now'
import { Buddy } from '@/mascot/Buddy'
import { cn } from '@/lib/cn'
import {
  addNote,
  cleanUp,
  lookStyle,
  useAutoPlanner,
  useCards,
  useLook,
  useSortContext,
} from './capture-api'
import { CardRow, TagChip } from './ui'

const WIDTH = 560
const HIDE_AFTER_MS = 5200

/**
 * The quick-capture card: a global shortcut opens it over any app, you type a rough note and
 * press Return. The note is saved at once, sorted into cards (homework, tuition, exam, other)
 * and put on the planner when it has a date. Then the card tucks itself away.
 */
export function CaptureApp() {
  const ctx = useSortContext()
  const subjects = useSubjects()
  const [autoPlanner] = useAutoPlanner()
  const [look] = useLook()
  const cards = useCards()
  const now = useNow(30_000)
  const [text, setText] = useState('')
  const [beforeClean, setBeforeClean] = useState<string | null>(null)
  const [cleaning, setCleaning] = useState(false)
  const [forceTag, setForceTag] = useState<string | null>(null)
  const [sent, setSent] = useState<{ ids: string[]; sorting: boolean } | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const open = useRef(false)

  const cancelHide = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current)
    hideTimer.current = null
  }, [])
  const hide = useCallback(() => {
    cancelHide()
    void call('capture:hide').catch(() => undefined)
  }, [cancelHide])

  // Opened by the shortcut: ready to type. Cards from the last note are cleared; a half-typed
  // note is kept, so a stray click away does not lose it.
  useEffect(() => {
    const focus = (): void => box.current?.focus()
    focus()
    return subscribe('capture:shown', () => {
      cancelHide()
      open.current = true
      setSent(null)
      setProblem(null)
      focus()
    })
  }, [cancelHide])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') hide()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hide])

  // The window is exactly as tall as the card.
  useEffect(() => {
    const el = root.current
    if (!el) return
    const observer = new ResizeObserver(() => {
      void call('float:resize', {
        kind: 'card',
        width: WIDTH,
        height: Math.ceil(el.getBoundingClientRect().height),
      }).catch(() => undefined)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Grow the box with what is typed.
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }, [text])

  const send = useCallback(
    async (openAtlas: boolean) => {
      const note = text.trim()
      if (!note) return
      setProblem(null)
      setText('')
      setBeforeClean(null)
      cancelHide()
      try {
        const { rows, refined } = await addNote(note, ctx, {
          source: 'hotkey',
          forceTag,
          autoPlanner,
        })
        setSent({ ids: rows.map((r) => r.id), sorting: true })
        if (openAtlas) {
          hide()
          void call('buddy:openMain', { hash: '/capture' })
        }
        const final = await refined
        setSent({ ids: final.map((r) => r.id), sorting: false })
        if (!openAtlas) hideTimer.current = setTimeout(hide, HIDE_AFTER_MS)
      } catch (error) {
        setText(note)
        setSent(null)
        setProblem(errorMessage(error))
      }
    },
    [text, ctx, forceTag, autoPlanner, hide, cancelHide],
  )

  const tidy = useCallback(async () => {
    const note = text.trim()
    if (!note || cleaning) return
    setCleaning(true)
    setProblem(null)
    try {
      const next = await cleanUp(note)
      if (next) {
        setBeforeClean(text)
        setText(next)
      }
    } catch {
      setProblem('Clean up needs your AI to be signed in. Your note is unchanged.')
    } finally {
      setCleaning(false)
      box.current?.focus()
    }
  }, [text, cleaning])

  const shown: Capture[] = useMemo(() => {
    if (!sent) return []
    const all = cards.data ?? []
    return sent.ids.flatMap((id) => all.find((c) => c.id === id && !c.archived) ?? [])
  }, [sent, cards.data])

  return (
    <div
      ref={root}
      onPointerDown={cancelHide}
      onKeyDown={cancelHide}
      className="float-glass float-rise drag flex flex-col gap-2.5 p-3.5"
      style={lookStyle(look)}
    >
      <div className="flex items-start gap-3">
        <div className="mt-1 shrink-0">
          <Buddy
            size={30}
            mood={cleaning || sent?.sorting ? 'thinking' : text ? 'happy' : 'idle'}
          />
        </div>
        <textarea
          ref={box}
          rows={1}
          value={text}
          aria-label="Quick note"
          placeholder="What do you need to remember?"
          autoFocus
          onChange={(e) => {
            setText(e.target.value)
            setBeforeClean(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void send(e.metaKey || e.ctrlKey)
            }
          }}
          className="no-drag max-h-[180px] min-h-[28px] flex-1 resize-none bg-transparent text-[17px] leading-[1.4] outline-none"
        />
      </div>

      {problem ? <p className="px-1 text-2xs text-danger">{problem}</p> : null}

      {shown.length > 0 ? (
        <div className="no-drag relative flex flex-col rounded-xl bg-white/35 p-1 dark:bg-white/[0.05]">
          {shown.map((card) => (
            <CardRow
              key={card.id}
              card={card}
              tags={ctx.tags}
              subjects={subjects}
              now={now}
              compact
              showTag
            />
          ))}
          <p
            className={cn(
              'flex items-center gap-1.5 px-2 pt-0.5 pb-1 font-mono text-[10.5px] text-ink-3',
              sent?.sorting && 'sort-shimmer rounded-md',
            )}
          >
            {sent?.sorting ? (
              <>
                <Loader2 className="size-3 animate-spin" aria-hidden />
                Sorting…
              </>
            ) : (
              'Saved. Hover a card to put it on the planner.'
            )}
          </p>
        </div>
      ) : null}

      <div className="no-drag flex items-center gap-1.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
          <button
            type="button"
            aria-pressed={forceTag === null}
            onClick={() => setForceTag(null)}
            className={cn(
              'h-6 rounded-full px-2.5 font-mono text-[11px] font-medium transition-colors',
              forceTag === null
                ? 'bg-ink/85 text-surface'
                : 'text-ink-3 hover:bg-black/5 dark:hover:bg-white/10',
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
        </div>
        {beforeClean !== null ? (
          <button
            type="button"
            onClick={() => {
              setText(beforeClean)
              setBeforeClean(null)
            }}
            className="flex h-7 items-center gap-1 rounded-md px-2 text-2xs text-ink-2 hover:bg-black/5 dark:hover:bg-white/10"
          >
            <Undo2 className="size-3.5" aria-hidden />
            Undo clean up
          </button>
        ) : (
          <button
            type="button"
            disabled={!text.trim() || cleaning}
            onClick={() => void tidy()}
            title="Fix spelling and lay the note out neatly"
            className="flex h-7 items-center gap-1 rounded-md px-2 text-2xs text-ink-2 hover:bg-black/5 disabled:opacity-40 dark:hover:bg-white/10"
          >
            {cleaning ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Wand2 className="size-3.5" aria-hidden />
            )}
            Clean up
          </button>
        )}
      </div>

      <div className="no-drag flex items-center gap-3 border-t border-black/5 px-0.5 pt-2 text-2xs text-ink-3 dark:border-white/10">
        <span className="flex items-center gap-1.5">
          <Kbd>↩</Kbd>
          Add
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>⌘</Kbd>
          <Kbd>↩</Kbd>
          Add and open Atlas
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>⇧</Kbd>
          <Kbd>↩</Kbd>
          New line
        </span>
        <span className="ml-auto flex items-center gap-1.5">
          <Kbd>esc</Kbd>
          Close
        </span>
      </div>
    </div>
  )
}
