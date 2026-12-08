import { useEffect, useRef, useState } from 'react'
import { Check, Pause, Play, Plus, Square, X } from 'lucide-react'
import { formatClock, formatDuration, useTimer } from '@/features/timer/TimerProvider'
import { useSubjects } from '@/lib/app-state'
import { call } from '@/lib/ipc'
import { cn } from '@/lib/cn'

const WARM = '#f08a00'

/** The progress ring: how far through a focus session, or a turn an hour for the stopwatch. */
function Ring({
  progress,
  active,
  onClick,
  label,
}: {
  progress: number
  active: boolean
  onClick?: () => void
  label: string
}) {
  const body = (
    <svg viewBox="0 0 44 44" className="size-full -rotate-90" aria-hidden>
      <circle
        cx="22"
        cy="22"
        r="14"
        fill="none"
        stroke={`color-mix(in srgb, ${WARM} 22%, transparent)`}
        strokeWidth="3"
      />
      <circle
        cx="22"
        cy="22"
        r="14"
        fill="none"
        stroke={WARM}
        strokeWidth="3"
        strokeLinecap="round"
        pathLength={1}
        strokeDasharray={`${Math.max(0.012, progress)} 1`}
        className="transition-[stroke-dasharray] duration-700"
      />
    </svg>
  )
  const classes = cn(
    'no-drag flex size-11 shrink-0 items-center justify-center rounded-full p-2',
    active ? 'opacity-100' : 'opacity-70',
  )
  const style = {
    background: `color-mix(in srgb, ${WARM} 14%, var(--atlas-surface))`,
    boxShadow: 'var(--atlas-shadow-pill)',
  }
  return onClick ? (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={classes}
      style={style}
    >
      {body}
    </button>
  ) : (
    <span role="img" aria-label={label} className={classes} style={style}>
      {body}
    </span>
  )
}

const pill = 'flex h-11 items-center rounded-full bg-surface shadow-pill'

/**
 * The study timer as a small pill that floats over your other apps (a ring, the time, pause or
 * resume, stop), so you can time a session without Atlas open. It shares its state with the
 * Timer page and the menu bar.
 */
export function PillApp() {
  const timer = useTimer()
  const subjects = useSubjects()
  const root = useRef<HTMLDivElement>(null)
  const [flash, setFlash] = useState<string | null>(null)

  // The window is exactly as big as the pill.
  useEffect(() => {
    const el = root.current
    if (!el) return
    const observer = new ResizeObserver(() => {
      const box = el.getBoundingClientRect()
      void call('float:resize', {
        kind: 'pill',
        width: Math.ceil(box.width),
        height: Math.ceil(box.height),
      }).catch(() => undefined)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const stopAndShow = async (): Promise<void> => {
    const seconds = timer.elapsed
    await timer.stop()
    if (seconds >= 60) {
      setFlash(`Studied ${formatDuration(seconds)}`)
      setTimeout(() => setFlash(null), 3500)
    }
  }

  const progress =
    timer.mode === 'focus'
      ? Math.min(1, timer.elapsed / timer.target)
      : (timer.elapsed % 3600) / 3600
  const remaining =
    timer.mode === 'focus' ? Math.max(0, timer.target - timer.elapsed) : timer.elapsed
  const subject = subjects.find((s) => s.id === timer.subjectId)

  return (
    <div ref={root} className="drag inline-flex p-3">
      {flash ? (
        <div className={cn(pill, 'gap-2 px-4 text-ui font-medium text-ink')}>
          <Check className="size-4 text-success" strokeWidth={3} aria-hidden />
          {flash}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <Ring
            progress={timer.active ? progress : 0}
            active={timer.running}
            label={
              timer.mode === 'focus'
                ? 'Focus timer. Click to switch to a stopwatch'
                : 'Stopwatch. Click to switch to a focus timer'
            }
            onClick={
              timer.active
                ? undefined
                : () => timer.setMode(timer.mode === 'focus' ? 'stopwatch' : 'focus')
            }
          />
          {timer.active ? (
            <span
              role="timer"
              aria-live="off"
              className={cn(
                pill,
                'px-4 font-mono text-[15px] font-semibold tabular-nums',
                !timer.running && 'text-ink-3',
              )}
            >
              {formatClock(remaining)}
            </span>
          ) : (
            <label
              className={cn(pill, 'relative gap-1.5 pr-3 pl-3.5 text-ui font-medium text-ink')}
            >
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{
                  background: subject
                    ? `var(--atlas-subject-${subject.colour})`
                    : 'var(--atlas-ink-3)',
                }}
              />
              <select
                aria-label="Subject"
                value={timer.subjectId ?? ''}
                onChange={(e) => timer.setSubject(e.target.value || null)}
                className="no-drag max-w-[130px] cursor-pointer appearance-none truncate bg-transparent pr-1 outline-none"
              >
                <option value="">Study</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {timer.running ? (
            <button
              type="button"
              aria-label="Pause"
              onClick={timer.pause}
              className={cn(pill, 'no-drag size-11 justify-center text-ink hover:bg-sunken')}
            >
              <Pause className="size-4" fill="currentColor" aria-hidden />
            </button>
          ) : (
            <button
              type="button"
              onClick={timer.start}
              className={cn(
                pill,
                'no-drag gap-1.5 px-4 text-ui font-medium text-ink hover:bg-sunken',
              )}
            >
              <Play className="size-3.5" aria-hidden />
              {timer.active ? 'Resume' : 'Start'}
            </button>
          )}
          {timer.active ? (
            <button
              type="button"
              aria-label="Stop and log this session"
              onClick={() => void stopAndShow()}
              className={cn(pill, 'no-drag size-11 justify-center hover:bg-sunken')}
            >
              <Square className="size-3.5 text-[#f2443a]" fill="#f2443a" aria-hidden />
            </button>
          ) : (
            <>
              <button
                type="button"
                aria-label="Quick note"
                title="Quick note"
                onClick={() => void call('capture:show')}
                className={cn(
                  pill,
                  'no-drag size-11 justify-center text-ink-2 hover:bg-sunken hover:text-ink',
                )}
              >
                <Plus className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                aria-label="Hide the timer"
                title="Hide (it comes back from the menu bar)"
                onClick={() => void call('pill:set', { open: false })}
                className={cn(
                  pill,
                  'no-drag size-11 justify-center text-ink-3 hover:bg-sunken hover:text-ink',
                )}
              >
                <X className="size-4" aria-hidden />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
