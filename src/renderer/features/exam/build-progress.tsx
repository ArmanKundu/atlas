import { useEffect, useState } from 'react'
import { AlertTriangle, Check } from 'lucide-react'
import { Mascot } from '@/mascot/Mascot'
import { cn } from '@/lib/cn'
import type { Progress } from './write-pieces'

const TIPS = [
  'Every question gets its own topic, so none of them repeat.',
  'The pieces are written at the same time, then put together in order.',
  'Each question comes with worked solutions and a marking table.',
  'You can keep changing settings here; this paper keeps going.',
]

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active])
  return now
}

/** The right-hand panel while an exam is being made: the mascot at work and each piece's state. */
export function BuildProgress({ progress }: { progress: Progress }) {
  const now = useNow(true)
  const seconds = Math.max(0, Math.round((now - progress.startedAt) / 1000))
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  const total = progress.pieces.length
  const finished = progress.pieces.filter((p) => p.state === 'done').length
  const tip = TIPS[Math.floor(seconds / 6) % TIPS.length]
  const title =
    progress.stage === 'outline'
      ? 'Planning the questions'
      : progress.stage === 'save'
        ? 'Laying out the paper'
        : total > 1
          ? `Writing the paper in ${total} pieces`
          : 'Writing the paper'
  return (
    <div
      className="flex min-h-[32rem] flex-col items-center justify-center px-8 py-12 text-center"
      role="status"
      aria-live="polite"
    >
      <div className="exam-build-stage">
        <span className="exam-build-sheet exam-build-sheet-1" aria-hidden />
        <span className="exam-build-sheet exam-build-sheet-2" aria-hidden />
        <span className="exam-build-sheet exam-build-sheet-3" aria-hidden />
        <Mascot size={92} mood="thinking" accessory="glasses" colour="blue" interactive={false} />
      </div>
      <p className="atlas-shimmer mt-6 text-lg font-semibold tracking-tight">{title}</p>
      <p className="mt-1 text-ink-3 tabular-nums">
        {clock}
        {progress.stage === 'write' && total > 1 ? ` · ${finished} of ${total} done` : ''}
      </p>

      <div className="mt-6 flex w-full max-w-md gap-1.5" aria-hidden>
        {progress.pieces.map((piece, i) => (
          <span
            key={i}
            className={cn(
              'exam-build-seg h-1.5 flex-1 rounded-full',
              piece.state === 'done' && 'is-done',
              piece.state === 'writing' && 'is-writing',
              piece.state === 'failed' && 'is-failed',
            )}
          />
        ))}
      </div>

      <ul className="mt-6 w-full max-w-md space-y-1.5 text-left">
        {progress.pieces.map((piece, i) => (
          <li
            key={i}
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-3 py-2 transition-colors',
              piece.state === 'writing' ? 'bg-hover' : '',
            )}
          >
            <span className="flex size-4 shrink-0 items-center justify-center">
              {piece.state === 'done' ? (
                <Check className="size-4 text-success" aria-hidden />
              ) : piece.state === 'failed' ? (
                <AlertTriangle className="size-4 text-danger" aria-hidden />
              ) : piece.state === 'writing' ? (
                <span className="exam-build-spin" aria-hidden />
              ) : (
                <span className="size-1.5 rounded-full bg-line-strong" aria-hidden />
              )}
            </span>
            <span
              className={cn(
                'min-w-0 flex-1 truncate',
                piece.state === 'waiting' ? 'text-ink-3' : 'text-ink',
              )}
            >
              {piece.label}
            </span>
            <span className="text-2xs text-ink-3">
              {piece.state === 'done'
                ? 'Written'
                : piece.state === 'writing'
                  ? 'Writing…'
                  : piece.state === 'failed'
                    ? 'Skipped'
                    : progress.stage === 'outline'
                      ? 'Planned next'
                      : 'Queued'}
            </span>
          </li>
        ))}
      </ul>
      <p key={tip} className="exam-build-tip mt-6 max-w-sm text-2xs text-ink-3">
        {tip}
      </p>
    </div>
  )
}
