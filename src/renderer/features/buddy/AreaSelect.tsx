import { useState } from 'react'
import { dragRect, type Rect } from '@shared/buddy'

/**
 * Drag out part of the screen to ask about, like Google Lens: the rest dims, the chosen part
 * stays bright. Esc (handled by the helper) or a click without dragging cancels.
 */
export function AreaSelect({
  size,
  onPick,
  onCancel,
}: {
  size: { width: number; height: number }
  onPick: (area: Rect) => void
  onCancel: () => void
}) {
  const [from, setFrom] = useState<{ x: number; y: number } | null>(null)
  const [to, setTo] = useState<{ x: number; y: number } | null>(null)
  const rect = from && to ? dragRect(from, to, size) : null

  return (
    <div
      data-buddy-hit
      className="fixed inset-0 z-40 cursor-crosshair select-none"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        setFrom({ x: e.clientX, y: e.clientY })
        setTo({ x: e.clientX, y: e.clientY })
      }}
      onPointerMove={(e) => {
        if (from) setTo({ x: e.clientX, y: e.clientY })
      }}
      onPointerUp={() => {
        const picked = rect
        setFrom(null)
        setTo(null)
        if (picked) onPick(picked)
        else onCancel()
      }}
    >
      <svg className="absolute inset-0" width={size.width} height={size.height} aria-hidden>
        <defs>
          <mask id="atlas-lens-hole">
            <rect width="100%" height="100%" fill="white" />
            {rect ? (
              <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} rx={10} fill="black" />
            ) : null}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(10,12,20,0.38)" mask="url(#atlas-lens-hole)" />
        {rect ? (
          <rect
            x={rect.x}
            y={rect.y}
            width={rect.w}
            height={rect.h}
            rx={10}
            fill="none"
            stroke="white"
            strokeWidth={2.5}
            strokeDasharray="8 6"
          />
        ) : null}
      </svg>
      {!rect ? (
        <div className="absolute top-8 left-1/2 -translate-x-1/2 rounded-full bg-black/75 px-4 py-2 text-[14px] font-medium text-white shadow-xl">
          Drag round the part you want to ask about · Esc to cancel
        </div>
      ) : null}
    </div>
  )
}
