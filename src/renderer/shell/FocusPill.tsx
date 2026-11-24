import { useState } from 'react'
import { Minimize2 } from 'lucide-react'
import { useNow } from '@/lib/now'

/** Shown in focus mode instead of the sidebar and top bar: how long you have focused, and a way out. */
export function FocusPill({ onExit }: { onExit: () => void }) {
  const [start] = useState(() => Date.now())
  const now = useNow(1000)
  const minutes = Math.floor((now - start) / 60_000)
  const seconds = Math.floor(((now - start) % 60_000) / 1000)
  return (
    <div className="pointer-events-none fixed top-3 right-4 z-30 flex justify-end">
      <div className="pointer-events-auto flex h-9 items-center gap-2 rounded-full bg-surface px-1.5 pl-3.5 text-2xs text-ink-2 shadow-pill ring-1 ring-line">
        <span className="size-1.5 rounded-full bg-success" aria-hidden />
        <span>Focus</span>
        <span className="font-medium text-ink tabular-nums">
          {minutes}:{String(seconds).padStart(2, '0')}
        </span>
        <button
          type="button"
          onClick={onExit}
          className="flex h-6 items-center gap-1 rounded-full px-2 text-ink-2 hover:bg-hover hover:text-ink"
        >
          <Minimize2 className="size-3" aria-hidden />
          Exit <kbd className="text-ink-3">Esc</kbd>
        </button>
      </div>
    </div>
  )
}
