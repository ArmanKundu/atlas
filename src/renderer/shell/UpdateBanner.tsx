import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import type { UpdateStatus } from '@shared/update'
import { changed } from '@/lib/api'
import { cn } from '@/lib/cn'
import { useSetting } from '@/lib/settings'
import { call, subscribe } from '@/lib/ipc'

/**
 * A floating capsule that drops in from the top when a newer Atlas is published on GitHub.
 * "Update" copies everyone's data to Documents/Atlas Backups, downloads the version for this Mac,
 * checks it, swaps it in and reopens. The version being replaced is kept, so nothing is lost.
 * "Later" hides it until the next version.
 *
 * Motion (apple-design): the capsule materialises (blur + scale + slide) on the way in and leaves
 * along the same path on the way out; it never takes layout space from the page under it.
 */
export function UpdateBanner() {
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  const [dismissed, setDismissed] = useSetting<string | null>('update.dismissed', null)

  useEffect(() => {
    void call('update:status')
      .then(setStatus)
      .catch(() => undefined)
    return subscribe('update:changed', (next) => {
      setStatus(next)
      changed('update')
    })
  }, [])

  const version = status && 'version' in status ? status.version : null
  const visible = Boolean(
    status &&
    version &&
    status.state !== 'idle' &&
    status.state !== 'checking' &&
    !((status.state === 'available' || status.state === 'error') && dismissed === version),
  )

  // When "Later" is pressed the status stays the same, so the capsule can animate out with it.
  const s = status
  const [entered, setEntered] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setEntered(visible))
    return () => cancelAnimationFrame(id)
  }, [visible])
  if (!s || !('version' in s)) return null
  const v = s.version

  let title: string
  let detail: React.ReactNode
  let actions: React.ReactNode = null
  if (s.state === 'available' && s.blocker === 'move') {
    // Opened from the disk image or Downloads: it can't replace itself there.
    title = `Atlas ${v} is here`
    detail = <span className="text-ink-3">Move Atlas to Applications to update</span>
    actions = (
      <>
        <Capsule tone="quiet" onClick={() => setDismissed(v)}>
          Later
        </Capsule>
        <Capsule
          tone="primary"
          onClick={() => void call('update:moveToApplications').catch(() => undefined)}
        >
          Move
        </Capsule>
      </>
    )
  } else if (s.state === 'available' && s.blocker === 'uploading') {
    title = `Atlas ${v} is on its way`
    detail = <span className="text-ink-3">Still uploading; Atlas checks again by itself</span>
    actions = (
      <>
        <Capsule tone="quiet" onClick={() => setDismissed(v)}>
          Later
        </Capsule>
        <Capsule tone="primary" onClick={() => void call('update:check').catch(() => undefined)}>
          Check now
        </Capsule>
      </>
    )
  } else if (s.state === 'available') {
    title = `Atlas ${v} is here`
    detail = (
      <button
        type="button"
        onClick={() => void call('shell:openExternal', { url: s.url })}
        className="text-ink-3 hover:text-ink"
      >
        See what’s new
      </button>
    )
    actions = (
      <>
        <Capsule tone="quiet" onClick={() => setDismissed(v)}>
          Later
        </Capsule>
        <Capsule
          tone="primary"
          onClick={() =>
            // Only a computer Atlas can't update itself on (not a Mac or Windows) opens GitHub.
            s.canInstall
              ? void call('update:install').catch(() => undefined)
              : void call('shell:openExternal', { url: s.url })
          }
        >
          {s.canInstall ? 'Update' : 'Download'}
        </Capsule>
      </>
    )
  } else if (s.state === 'backingUp') {
    title = 'Saving a copy of your data'
    detail = <span className="text-ink-3">Before anything changes</span>
  } else if (s.state === 'downloading') {
    title = `Downloading Atlas ${v}`
    detail = (
      <span className="flex items-center gap-2">
        <span
          role="progressbar"
          aria-valuenow={s.percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Download progress"
          className="h-1 w-28 overflow-hidden rounded-full bg-ink/10"
        >
          <span
            className="block h-full rounded-full bg-ink transition-[width] duration-150 ease-out"
            style={{ width: `${s.percent}%` }}
          />
        </span>
        <span className="text-ink-3 tabular-nums">{s.percent}%</span>
      </span>
    )
  } else if (s.state === 'installing') {
    title = 'Installing'
    detail = <span className="text-ink-3">Atlas reopens in a moment</span>
  } else {
    title = 'The update didn’t finish'
    detail = <span className="text-ink-3">Your data is untouched.</span>
    actions = (
      <>
        <Capsule tone="quiet" onClick={() => void call('update:check').catch(() => undefined)}>
          Try again
        </Capsule>
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => setDismissed(v)}
          className="flex size-7 items-center justify-center rounded-full text-ink-3 hover:bg-ink/5 hover:text-ink"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </>
    )
  }
  const busy = s.state === 'backingUp' || s.state === 'downloading' || s.state === 'installing'

  return (
    <div className="pointer-events-none absolute inset-x-0 top-3 z-40 flex justify-center px-4">
      <div
        role="status"
        aria-live="polite"
        aria-hidden={!entered}
        className={cn(
          'flex max-w-full items-center gap-3 rounded-full py-1.5 pr-1.5 pl-2 text-ui',
          'bg-surface/75 shadow-[0_12px_40px_-12px_rgba(0,0,0,0.28),0_0_0_0.5px_rgba(0,0,0,0.08)] backdrop-blur-xl backdrop-saturate-150',
          'origin-top transition-[transform,opacity,filter] duration-[420ms] ease-[cubic-bezier(0.2,0.9,0.25,1)] motion-reduce:transition-opacity motion-reduce:duration-200',
          entered
            ? 'pointer-events-auto translate-y-0 scale-100 opacity-100 blur-0'
            : '-translate-y-[140%] scale-95 opacity-0 blur-sm motion-reduce:translate-y-0 motion-reduce:scale-100 motion-reduce:blur-0',
        )}
      >
        <AppMark busy={busy} />
        <span className="flex min-w-0 flex-col leading-tight sm:flex-row sm:items-center sm:gap-2.5">
          <span className="truncate font-semibold tracking-[-0.01em] text-ink">{title}</span>
          {detail ? <span className="text-2xs">{detail}</span> : null}
        </span>
        {actions ? (
          <span className="ml-1 flex shrink-0 items-center gap-1">{actions}</span>
        ) : (
          <span className="w-2" />
        )}
      </div>
    </div>
  )
}

function Capsule({
  tone,
  onClick,
  children,
}: {
  tone: 'primary' | 'quiet'
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'h-7 rounded-full px-3.5 text-2xs font-semibold transition-transform duration-100 ease-out active:scale-[0.96]',
        tone === 'primary'
          ? 'bg-ink text-surface hover:opacity-90'
          : 'text-ink-2 hover:bg-ink/5 hover:text-ink',
      )}
    >
      {children}
    </button>
  )
}

/** The Atlas mark; it gently breathes while an update is working. */
function AppMark({ busy }: { busy: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-7 shrink-0 items-center justify-center rounded-full bg-ink text-surface',
        busy && 'animate-pulse motion-reduce:animate-none',
      )}
    >
      <svg
        viewBox="0 0 24 24"
        className="size-3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 19V5M5 12l7-7 7 7" />
      </svg>
    </span>
  )
}
