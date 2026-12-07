import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Eraser, PenLine, RotateCcw, Trash2 } from 'lucide-react'
import { cn } from '@/lib/cn'

type Stroke = { colour: string; width: number; erase: boolean; points: [number, number][] }

export interface DrawPadHandle {
  /** The drawing as a JPEG data URL on white, or null when nothing has been drawn. */
  snapshot: () => string | null
  clear: () => void
}

const INKS = ['#1d1d1f', '#1d4fa3', '#e0201b', '#0f8a4a'] as const

/**
 * A page to write working on with a mouse, trackpad, pen tablet or an iPad through Sidecar.
 * Lined like an exam answer space. `onPause` fires a moment after the pen lifts, which is when
 * live marking takes a look.
 */
export const DrawPad = forwardRef<
  DrawPadHandle,
  { height?: number; onPause?: () => void; onChange?: (empty: boolean) => void }
>(function DrawPad({ height = 420, onPause, onChange }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const strokes = useRef<Stroke[]>([])
  const current = useRef<Stroke | null>(null)
  const pause = useRef<number | null>(null)
  const [ink, setInk] = useState<string>(INKS[0])
  const [erase, setErase] = useState(false)
  const [, setCount] = useState(0)

  const redraw = useCallback(() => {
    const c = canvas.current
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    const ratio = c.width / c.clientWidth
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.strokeStyle = '#d7dde5'
    ctx.lineWidth = 1
    for (let y = 40 * ratio; y < c.height; y += 34 * ratio) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(c.width, y)
      ctx.stroke()
    }
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const s of [...strokes.current, ...(current.current ? [current.current] : [])]) {
      ctx.strokeStyle = s.erase ? '#fff' : s.colour
      ctx.lineWidth = s.width * ratio
      ctx.beginPath()
      s.points.forEach(([x, y], i) =>
        i ? ctx.lineTo(x * ratio, y * ratio) : ctx.moveTo(x * ratio, y * ratio),
      )
      const [first] = s.points
      if (s.points.length === 1 && first) ctx.lineTo(first[0] * ratio + 0.1, first[1] * ratio)
      ctx.stroke()
    }
  }, [])

  useEffect(() => {
    const c = canvas.current
    if (!c) return
    const size = (): void => {
      const ratio = window.devicePixelRatio || 1
      c.width = Math.round(c.clientWidth * ratio)
      c.height = Math.round(c.clientHeight * ratio)
      redraw()
    }
    size()
    const ro = new ResizeObserver(size)
    ro.observe(c)
    return () => ro.disconnect()
  }, [redraw])

  useImperativeHandle(
    ref,
    () => ({
      snapshot: () => {
        if (!strokes.current.some((s) => !s.erase)) return null
        return canvas.current?.toDataURL('image/jpeg', 0.85) ?? null
      },
      clear: () => {
        strokes.current = []
        redraw()
        setCount(0)
        onChange?.(true)
      },
    }),
    [redraw, onChange],
  )

  const point = (e: React.PointerEvent): [number, number] => {
    const r = canvas.current?.getBoundingClientRect()
    if (!r) return [0, 0]
    return [e.clientX - r.left, e.clientY - r.top]
  }

  const changed = (): void => {
    setCount(strokes.current.length)
    onChange?.(!strokes.current.some((s) => !s.erase))
    if (pause.current) window.clearTimeout(pause.current)
    if (onPause) pause.current = window.setTimeout(onPause, 2500)
  }

  return (
    <div className="overflow-hidden rounded-xl ring-1 ring-line">
      <div className="flex items-center gap-1.5 border-b border-line bg-sunken px-2 py-1.5">
        {INKS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label="Pen colour"
            onClick={() => {
              setInk(c)
              setErase(false)
            }}
            className={cn(
              'size-7 rounded-full ring-2 ring-offset-2 ring-offset-sunken transition-transform active:scale-90',
              !erase && ink === c ? 'ring-ink' : 'ring-transparent',
            )}
            style={{ background: c }}
          />
        ))}
        <span className="mx-1 h-5 w-px bg-line" />
        <PadButton active={!erase} onClick={() => setErase(false)} label="Pen">
          <PenLine className="size-4" />
        </PadButton>
        <PadButton active={erase} onClick={() => setErase(true)} label="Eraser">
          <Eraser className="size-4" />
        </PadButton>
        <span className="flex-1" />
        <PadButton
          label="Undo"
          onClick={() => {
            strokes.current.pop()
            redraw()
            changed()
          }}
        >
          <RotateCcw className="size-4" />
        </PadButton>
        <PadButton
          label="Clear"
          onClick={() => {
            strokes.current = []
            redraw()
            changed()
          }}
        >
          <Trash2 className="size-4" />
        </PadButton>
      </div>
      <canvas
        ref={canvas}
        style={{ height, touchAction: 'none' }}
        className={cn('block w-full', erase ? 'cursor-cell' : 'cursor-crosshair')}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          if (pause.current) window.clearTimeout(pause.current)
          current.current = {
            colour: ink,
            width: erase
              ? 22
              : 2.2 + (e.pressure && e.pointerType === 'pen' ? e.pressure * 1.6 : 0),
            erase,
            points: [point(e)],
          }
          redraw()
        }}
        onPointerMove={(e) => {
          if (!current.current) return
          current.current.points.push(point(e))
          redraw()
        }}
        onPointerUp={() => {
          if (!current.current) return
          strokes.current.push(current.current)
          current.current = null
          redraw()
          changed()
        }}
      />
    </div>
  )
})

function PadButton({
  children,
  label,
  active,
  onClick,
}: {
  children: React.ReactNode
  label: string
  active?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        'flex size-8 items-center justify-center rounded-lg text-ink-2 transition active:scale-90',
        active ? 'bg-surface text-ink shadow-sm ring-1 ring-line' : 'hover:bg-hover',
      )}
    >
      {children}
    </button>
  )
}
