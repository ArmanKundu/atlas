import { AnimatePresence, motion, useDragControls, type MotionValue } from 'framer-motion'
import {
  ArrowUp,
  BookmarkPlus,
  Camera,
  Check,
  Copy,
  Crop,
  ExternalLink,
  Loader2,
  Maximize2,
  MousePointerClick,
  SkipForward,
  Mic,
  Play,
  Share2,
  ShieldAlert,
  Square,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { QUICK_ACTIONS, type BuddyAction } from '@shared/buddy'
import { Markdown } from '@/design/Markdown'
import { cn } from '@/lib/cn'
import { Buddy } from '@/mascot/Buddy'
import type { MascotMood } from '@/mascot/options'

export interface Turn {
  id: string
  question: string
  status: 'thinking' | 'playing' | 'done' | 'error'
  /** The written answer, what was said, and what to ask next. */
  answer: string
  spoken: string[]
  followUps: string[]
  error: string | null
  savedId: string | null
  sharedId: string | null
  /** A step of "show me where to click", asked by Atlas itself after the student clicked. */
  guide?: boolean
}

export type Listen =
  { state: 'idle' } | { state: 'listening'; level: number } | { state: 'hearing' }

const PANEL_WIDTH = 384
/** How a guided next step starts, so the conversation shows it as "Next step". */
export const GUIDE_PREFIX = 'Keep guiding me.'
export { PANEL_WIDTH }

/**
 * The helper's side panel: what it can see, a box to ask (typed or spoken), quick actions, and
 * the conversation, with each answer ready to copy, save to Atlas or share.
 */
export function Panel({
  signedIn,
  shotUrl,
  area,
  needsPermission,
  turns,
  active,
  listen,
  mood,
  status,
  draftFocus,
  onAsk,
  onListen,
  onStopListening,
  onRetake,
  onSelect,
  onWholeScreen,
  onPermission,
  onReplay,
  onStop,
  onCopy,
  onSave,
  onShare,
  onOpenAtlas,
  onClose,
  collapsed,
  caption,
  watching,
  onExpand,
  onNext,
  depth,
  onDepth,
  dragX,
  dragY,
}: {
  signedIn: boolean
  shotUrl: string | null
  area: 'screen' | 'area'
  needsPermission: boolean
  turns: Turn[]
  active: string | null
  listen: Listen
  mood: MascotMood
  status: string
  draftFocus: number
  onAsk: (text: string, action?: BuddyAction) => void
  onListen: () => void
  onStopListening: () => void
  onRetake: () => void
  onSelect: () => void
  onWholeScreen: () => void
  onPermission: () => void
  onReplay: (id: string) => void
  onStop: () => void
  onCopy: (text: string) => void
  onSave: (id: string) => void
  onShare: (id: string) => void
  onOpenAtlas: (hash?: string) => void
  onClose: () => void
  /** While Atlas is explaining, the panel shrinks to a caption so the screen stays clear. */
  collapsed: boolean
  caption: string
  /** Waiting for the student to do the step Atlas showed. */
  watching: boolean
  onExpand: () => void
  onNext: () => void
  /** Quick (fast, short) or in-depth answers. */
  depth: 'quick' | 'deep'
  onDepth: (depth: 'quick' | 'deep') => void
  /** Where the student dragged the panel to, shared with the caption pill. */
  dragX: MotionValue<number>
  dragY: MotionValue<number>
}) {
  const drag = useDragControls()
  const dragProps = {
    drag: true,
    dragControls: drag,
    dragListener: false,
    dragMomentum: false,
    dragElastic: 0,
    dragConstraints: {
      left: -(window.innerWidth - PANEL_WIDTH - 24),
      right: 0,
      top: 0,
      bottom: window.innerHeight - 120,
    },
    // Clicks keep reaching the panel while the pointer outruns it.
    onDragStart: () => (document.body.dataset.dragging = '1'),
    onDragEnd: () => delete document.body.dataset.dragging,
    style: { x: dragX, y: dragY },
  } as const
  const grab = (e: React.PointerEvent): void => {
    if ((e.target as HTMLElement).closest('button')) return
    drag.start(e)
  }
  const [draft, setDraft] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const busy = turns.some((t) => t.status === 'thinking')

  useEffect(() => {
    if (draftFocus) box.current?.focus()
  }, [draftFocus])
  // Keep the newest answer in view as it arrives.
  const last = turns[turns.length - 1]
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })
  }, [turns.length, last?.answer, last?.status])

  const send = (text = draft): void => {
    if (!text.trim() || busy) return
    onAsk(text.trim())
    setDraft('')
  }

  if (collapsed)
    return (
      <CaptionPill
        dragProps={dragProps}
        onGrab={grab}
        mood={mood}
        caption={watching ? 'Go ahead and click it. I will show you the next step.' : caption}
        watching={watching}
        onStop={onStop}
        onExpand={onExpand}
        onNext={onNext}
      />
    )

  return (
    <motion.aside
      key="panel"
      data-buddy-hit
      aria-label="Atlas screen helper"
      className="fixed top-3 right-3 z-30 flex max-h-[calc(100vh-24px)] flex-col overflow-hidden rounded-[22px] border border-line bg-surface/[0.97] text-ink shadow-[0_28px_70px_-16px_rgba(0,0,0,0.5)]"
      {...dragProps}
      style={{ ...dragProps.style, width: PANEL_WIDTH }}
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ type: 'spring', bounce: 0, duration: 0.32 }}
    >
      <header
        className="flex cursor-grab items-center gap-2.5 border-b border-line px-3.5 py-2.5 active:cursor-grabbing"
        onPointerDown={grab}
        title="Drag to move"
      >
        <Buddy size={30} mood={mood} />
        <div className="min-w-0 flex-1">
          <p className="text-ui font-semibold">Atlas</p>
          <p className="truncate text-2xs text-ink-2" aria-live="polite">
            {status}
          </p>
        </div>
        <HeaderButton label="Open Atlas" onClick={() => onOpenAtlas()}>
          <ExternalLink className="size-4" aria-hidden />
        </HeaderButton>
        <HeaderButton label="Close (Esc)" onClick={onClose}>
          <X className="size-4" aria-hidden />
        </HeaderButton>
      </header>

      {!signedIn ? (
        <div className="space-y-3 p-4 text-ui">
          <p>Open Atlas and pick your profile first, then I can help with your screen.</p>
          <button
            type="button"
            className="rounded-full bg-ink px-3.5 py-1.5 text-2xs font-semibold text-canvas"
            onClick={() => onOpenAtlas()}
          >
            Open Atlas
          </button>
        </div>
      ) : (
        <>
          <div ref={scroller} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3.5 py-3">
            {needsPermission ? (
              <PermissionCard onOpen={onPermission} onRetry={onRetake} />
            ) : (
              <ShotStrip
                url={shotUrl}
                area={area}
                onRetake={onRetake}
                onSelect={onSelect}
                onWholeScreen={onWholeScreen}
              />
            )}

            {turns.length === 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {QUICK_ACTIONS.map((a) => (
                  <Chip
                    key={a.id}
                    disabled={busy || needsPermission}
                    onClick={() => onAsk(a.prompt, a.id)}
                  >
                    {a.label}
                  </Chip>
                ))}
              </div>
            ) : null}

            {turns.map((turn) => (
              <TurnView
                key={turn.id}
                turn={turn}
                active={turn.id === active}
                onReplay={() => onReplay(turn.id)}
                onStop={onStop}
                onCopy={onCopy}
                onSave={() => onSave(turn.id)}
                onShare={() => onShare(turn.id)}
                onOpen={() => turn.savedId && onOpenAtlas(`/explain?lesson=${turn.savedId}`)}
                onFollowUp={(q) => onAsk(q)}
                busy={busy}
              />
            ))}
          </div>

          <div className="border-t border-line p-2.5">
            {turns.length > 0 ? (
              <div className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5">
                {QUICK_ACTIONS.slice(0, 5).map((a) => (
                  <Chip
                    key={a.id}
                    small
                    disabled={busy || needsPermission}
                    onClick={() => onAsk(a.prompt, a.id)}
                  >
                    {a.label}
                  </Chip>
                ))}
              </div>
            ) : null}
            <DepthSwitch value={depth} onChange={onDepth} />
            <div className="flex items-end gap-1.5 rounded-2xl border border-line bg-sunken px-2 py-1.5 focus-within:border-line-strong">
              <textarea
                ref={box}
                value={draft}
                rows={1}
                placeholder={
                  listen.state === 'listening'
                    ? 'Listening… pause when you are done'
                    : listen.state === 'hearing'
                      ? 'Working out what you said…'
                      : 'Ask about your screen'
                }
                className="max-h-32 min-h-8 flex-1 resize-none bg-transparent px-1.5 py-1.5 text-ui outline-none placeholder:text-ink-3"
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    send()
                  }
                }}
                disabled={needsPermission}
                aria-label="Ask about your screen"
              />
              <MicButton
                listen={listen}
                onStart={onListen}
                onStop={onStopListening}
                disabled={busy || needsPermission}
              />
              <button
                type="button"
                aria-label="Ask"
                disabled={!draft.trim() || busy}
                className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-canvas transition-opacity disabled:opacity-30"
                onClick={() => send()}
              >
                {busy ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <ArrowUp className="size-4" aria-hidden />
                )}
              </button>
            </div>
          </div>
        </>
      )}
    </motion.aside>
  )
}

/** The panel folded down while Atlas talks: the mascot, what it is saying, and stop or open. */
function CaptionPill({
  dragProps,
  onGrab,
  mood,
  caption,
  watching,
  onStop,
  onExpand,
  onNext,
}: {
  dragProps: Record<string, unknown>
  onGrab: (e: React.PointerEvent) => void
  mood: MascotMood
  caption: string
  watching: boolean
  onStop: () => void
  onExpand: () => void
  onNext: () => void
}) {
  return (
    <motion.div
      key="pill"
      {...dragProps}
      onPointerDown={onGrab}
      data-buddy-hit
      role="status"
      aria-live="polite"
      className="fixed top-3 right-3 z-30 flex w-[420px] max-w-[calc(100vw-24px)] cursor-grab items-center gap-2.5 rounded-[20px] active:cursor-grabbing border border-white/10 bg-[#16181d]/[0.92] py-2 pr-2 pl-2.5 text-white shadow-[0_18px_50px_-14px_rgba(0,0,0,0.55)] backdrop-blur-xl"
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
    >
      <div className="relative shrink-0">
        <Buddy size={30} mood={mood} />
        {watching ? (
          <span className="absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full bg-[#2563eb] ring-2 ring-[#16181d]">
            <MousePointerClick className="size-2.5" aria-hidden />
          </span>
        ) : null}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={caption}
          className="line-clamp-3 min-w-0 flex-1 text-[13px] leading-snug text-white/90"
          initial={{ opacity: 0, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -3 }}
          transition={{ duration: 0.16 }}
        >
          {caption || 'Explaining…'}
        </motion.p>
      </AnimatePresence>
      <div className="flex shrink-0 items-center">
        {watching ? (
          <PillButton label="I did it, next step" onClick={onNext}>
            <SkipForward className="size-4" aria-hidden />
          </PillButton>
        ) : null}
        <PillButton label="Stop" onClick={onStop}>
          <Square className="size-3.5" aria-hidden />
        </PillButton>
        <PillButton label="Open the panel" onClick={onExpand}>
          <Maximize2 className="size-3.5" aria-hidden />
        </PillButton>
      </div>
    </motion.div>
  )
}

function PillButton({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="grid size-8 place-items-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white active:bg-white/15"
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/** Quick answers come back in seconds; in depth takes longer and teaches it properly. */
function DepthSwitch({
  value,
  onChange,
}: {
  value: 'quick' | 'deep'
  onChange: (v: 'quick' | 'deep') => void
}) {
  const options = [
    { id: 'quick', label: 'Quick', hint: 'A fast, short answer' },
    { id: 'deep', label: 'In depth', hint: 'Step by step, with diagrams and 3D' },
  ] as const
  return (
    <div
      role="radiogroup"
      aria-label="Answer style"
      className="mb-2 inline-flex rounded-full border border-line bg-sunken p-0.5"
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          title={o.hint}
          className={cn(
            'relative rounded-full px-3 py-1 text-2xs font-medium transition-colors',
            value === o.id ? 'text-ink' : 'text-ink-3 hover:text-ink-2',
          )}
          onClick={() => onChange(o.id)}
        >
          {value === o.id ? (
            <motion.span
              layoutId="depth-pill"
              className="absolute inset-0 rounded-full bg-surface shadow-sm"
              transition={{ type: 'spring', bounce: 0, duration: 0.25 }}
            />
          ) : null}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  )
}

function HeaderButton({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="grid size-8 place-items-center rounded-full text-ink-2 hover:bg-hover hover:text-ink"
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function Chip({
  children,
  onClick,
  disabled,
  small,
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
  small?: boolean
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      className={cn(
        'shrink-0 rounded-full border border-line bg-surface font-medium whitespace-nowrap text-ink-2 transition-colors hover:border-line-strong hover:text-ink active:bg-active disabled:opacity-40',
        small ? 'px-2.5 py-1 text-2xs' : 'px-3 py-1.5 text-2xs',
      )}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function MicButton({
  listen,
  onStart,
  onStop,
  disabled,
}: {
  listen: Listen
  onStart: () => void
  onStop: () => void
  disabled?: boolean
}) {
  const on = listen.state !== 'idle'
  const level = listen.state === 'listening' ? listen.level : 0
  return (
    <button
      type="button"
      aria-label={on ? 'Stop listening' : 'Ask out loud'}
      aria-pressed={on}
      disabled={disabled && !on}
      className={cn(
        'relative grid size-8 shrink-0 place-items-center rounded-full transition-colors disabled:opacity-30',
        on ? 'bg-[#2563eb] text-white' : 'text-ink-2 hover:bg-hover hover:text-ink',
      )}
      onClick={on ? onStop : onStart}
    >
      {on ? (
        <span
          className="absolute inset-0 rounded-full bg-[#2563eb]/40"
          style={{ transform: `scale(${1 + level * 0.6})`, transition: 'transform 80ms linear' }}
          aria-hidden
        />
      ) : null}
      {listen.state === 'hearing' ? (
        <Loader2 className="relative size-4 animate-spin" aria-hidden />
      ) : (
        <Mic className="relative size-4" aria-hidden />
      )}
    </button>
  )
}

function ShotStrip({
  url,
  area,
  onRetake,
  onSelect,
  onWholeScreen,
}: {
  url: string | null
  area: 'screen' | 'area'
  onRetake: () => void
  onSelect: () => void
  onWholeScreen: () => void
}) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-14 w-24 shrink-0 overflow-hidden rounded-lg border border-line bg-sunken">
        {url ? <img src={url} alt="What Atlas can see" className="size-full object-cover" /> : null}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-2xs font-medium">
          {area === 'area' ? 'Looking at the part you picked' : 'Looking at your screen'}
        </p>
        <div className="mt-1 flex flex-wrap gap-1">
          <MiniButton onClick={onRetake} icon={<Camera className="size-3.5" aria-hidden />}>
            Retake
          </MiniButton>
          {area === 'area' ? (
            <MiniButton onClick={onWholeScreen}>Whole screen</MiniButton>
          ) : (
            <MiniButton onClick={onSelect} icon={<Crop className="size-3.5" aria-hidden />}>
              Pick an area
            </MiniButton>
          )}
        </div>
      </div>
    </div>
  )
}

function MiniButton({
  onClick,
  icon,
  children,
  disabled,
}: {
  onClick: () => void
  icon?: ReactNode
  children: ReactNode
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-2xs text-ink-2 hover:bg-hover hover:text-ink disabled:opacity-40"
      onClick={onClick}
    >
      {icon}
      {children}
    </button>
  )
}

function PermissionCard({ onOpen, onRetry }: { onOpen: () => void; onRetry: () => void }) {
  return (
    <div className="rounded-2xl border border-line bg-sunken p-3.5 text-ui">
      <p className="flex items-center gap-2 font-semibold">
        <ShieldAlert className="size-4 text-warn" aria-hidden /> Let Atlas see your screen
      </p>
      <p className="mt-1.5 text-2xs text-ink-2">
        To look at what you're working on, macOS needs you to turn on Atlas under System Settings →
        Privacy &amp; Security → Screen &amp; System Audio Recording. Atlas only looks when you
        press the shortcut or the menu bar icon, and the picture stays on this computer apart from
        going to your own AI.
      </p>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <button
          type="button"
          className="rounded-full bg-ink px-3 py-1.5 text-2xs font-semibold text-canvas"
          onClick={onOpen}
        >
          Open System Settings
        </button>
        <button
          type="button"
          className="rounded-full border border-line px-3 py-1.5 text-2xs font-medium"
          onClick={onRetry}
        >
          Try again
        </button>
      </div>
      <p className="mt-2 text-2xs text-ink-3">
        After turning it on, macOS may ask you to quit and reopen Atlas.
      </p>
    </div>
  )
}

function TurnView({
  turn,
  active,
  busy,
  onReplay,
  onStop,
  onCopy,
  onSave,
  onShare,
  onOpen,
  onFollowUp,
}: {
  turn: Turn
  active: boolean
  busy: boolean
  onReplay: () => void
  onStop: () => void
  onCopy: (text: string) => void
  onSave: () => void
  onShare: () => void
  onOpen: () => void
  onFollowUp: (q: string) => void
}) {
  const [copied, setCopied] = useState(false)
  const [confirmShare, setConfirmShare] = useState(false)
  const [showSaid, setShowSaid] = useState(false)
  const copyText = turn.answer.trim() || turn.spoken.join('\n\n')
  const playing = active && turn.status === 'playing'
  return (
    <section className="space-y-2">
      <p className="ml-8 rounded-2xl rounded-br-md bg-sunken px-3 py-2 text-ui">
        {shortQuestion(turn.question)}
      </p>
      {turn.status === 'thinking' && !turn.spoken.length ? (
        <p className="flex items-center gap-2 text-2xs text-ink-2">
          <Loader2 className="size-3.5 animate-spin" aria-hidden /> Looking at your screen…
        </p>
      ) : null}
      {turn.error ? (
        <p role="alert" className="text-ui text-danger">
          {turn.error}
        </p>
      ) : null}
      {turn.answer ? (
        <div className="atlas-prose text-ui">
          <Markdown>{turn.answer}</Markdown>
        </div>
      ) : turn.spoken.length ? (
        <p className="text-ui text-ink-2">{turn.spoken[turn.spoken.length - 1]}</p>
      ) : null}
      {turn.spoken.length ? (
        <div>
          <button
            type="button"
            className="text-2xs text-ink-3 underline-offset-2 hover:text-ink-2 hover:underline"
            onClick={() => setShowSaid((s) => !s)}
            aria-expanded={showSaid}
          >
            {showSaid ? 'Hide what I said' : 'What I said'}
          </button>
          <AnimatePresence initial={false}>
            {showSaid ? (
              <motion.div
                className="overflow-hidden"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
              >
                <div className="mt-1.5 space-y-1.5 border-l-2 border-line pl-2.5 text-2xs text-ink-2">
                  {turn.spoken.map((s, i) => (
                    <p key={i}>{s}</p>
                  ))}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      ) : null}
      {turn.status !== 'thinking' && !turn.error ? (
        <div className="flex flex-wrap items-center gap-0.5">
          <MiniButton
            onClick={playing ? onStop : onReplay}
            icon={
              playing ? (
                <Square className="size-3.5" aria-hidden />
              ) : (
                <Play className="size-3.5" aria-hidden />
              )
            }
          >
            {playing ? 'Stop' : 'Replay'}
          </MiniButton>
          {copyText ? (
            <MiniButton
              onClick={() => {
                onCopy(copyText)
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1400)
              }}
              icon={
                copied ? (
                  <Check className="size-3.5" aria-hidden />
                ) : (
                  <Copy className="size-3.5" aria-hidden />
                )
              }
            >
              {copied ? 'Copied' : 'Copy'}
            </MiniButton>
          ) : null}
          {turn.savedId ? (
            <MiniButton onClick={onOpen} icon={<ExternalLink className="size-3.5" aria-hidden />}>
              Open in Atlas
            </MiniButton>
          ) : (
            <MiniButton onClick={onSave} icon={<BookmarkPlus className="size-3.5" aria-hidden />}>
              Save
            </MiniButton>
          )}
          {turn.sharedId ? (
            <span className="px-1.5 text-2xs text-ink-3">Shared</span>
          ) : (
            <MiniButton
              onClick={() => setConfirmShare(true)}
              icon={<Share2 className="size-3.5" aria-hidden />}
            >
              Share…
            </MiniButton>
          )}
        </div>
      ) : null}
      {confirmShare && !turn.sharedId ? (
        <div className="rounded-xl border border-line bg-sunken p-2.5 text-2xs">
          <p>
            Share this explanation with your study group in the Shared library? Your screenshot is
            not included, only what Atlas said and drew on the board.
          </p>
          <div className="mt-2 flex gap-1.5">
            <button
              type="button"
              className="rounded-full bg-ink px-3 py-1 font-semibold text-canvas"
              onClick={() => {
                setConfirmShare(false)
                onShare()
              }}
            >
              Share
            </button>
            <button
              type="button"
              className="rounded-full border border-line px-3 py-1"
              onClick={() => setConfirmShare(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {turn.status === 'done' && turn.followUps.length ? (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {turn.followUps.map((q) => (
            <Chip key={q} small disabled={busy} onClick={() => onFollowUp(q)}>
              {q}
            </Chip>
          ))}
        </div>
      ) : null}
    </section>
  )
}

/** A quick action's long prompt reads as its short label in the conversation. */
function shortQuestion(question: string): string {
  if (question.startsWith(GUIDE_PREFIX)) return 'Next step'
  return QUICK_ACTIONS.find((a) => a.prompt === question)?.label ?? question
}
