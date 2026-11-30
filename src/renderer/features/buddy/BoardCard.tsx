import { motion, useDragControls } from 'framer-motion'
import { GripHorizontal, X } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * The floating card that shows the tutor's board (working, a diagram, a live 3D model) next to
 * whatever the student is looking at. It can be dragged anywhere by its top bar. When `shown` is
 * false it stays mounted but out of sight, because the player inside also drives the voice.
 */
export function BoardCard({
  at,
  size,
  shown,
  title,
  onClose,
  children,
}: {
  at: { x: number; y: number }
  size: { w: number; h: number }
  shown: boolean
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const drag = useDragControls()
  return (
    <motion.div
      data-buddy-hit={shown ? '' : undefined}
      drag
      dragControls={drag}
      dragListener={false}
      dragMomentum={false}
      className="fixed z-20 flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_24px_60px_-12px_rgba(0,0,0,0.45)]"
      style={{
        left: at.x,
        top: at.y,
        width: size.w,
        height: size.h,
        pointerEvents: shown ? 'auto' : 'none',
      }}
      initial={false}
      animate={
        shown
          ? { opacity: 1, scale: 1, filter: 'blur(0px)' }
          : { opacity: 0, scale: 0.96, filter: 'blur(6px)' }
      }
      transition={{ type: 'spring', bounce: 0, duration: 0.35 }}
      aria-hidden={!shown}
    >
      <div
        className="flex h-8 shrink-0 cursor-grab items-center gap-2 border-b border-line px-2 text-2xs text-ink-2 active:cursor-grabbing"
        onPointerDown={(e) => drag.start(e)}
      >
        <GripHorizontal className="size-4" aria-hidden />
        <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
        <button
          type="button"
          aria-label="Hide the board"
          className="rounded p-1 hover:bg-hover hover:text-ink"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onClose}
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
    </motion.div>
  )
}
