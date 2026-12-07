import { useRef, useState, type PointerEvent } from 'react'
import { Flag, MessageSquare } from 'lucide-react'
import type { Annotation, EntityInput, Region } from '@shared/models'
import { cn } from '@/lib/cn'
import { normaliseRegion } from '@/features/questions/regions'
import type { Tool } from './annotations'
import { arrowHead, hits, lengthCm, renderInk, snapAngle, widthFor, type Size } from './ink'

type Point = { x: number; y: number }

/**
 * One page's drawing surface. Shows saved annotations and turns pointer input into new ones,
 * depending on the tool. In select mode it lets clicks and text selection through.
 */
export function AnnotationLayer({
  page,
  sourceId,
  annotations,
  tool,
  color,
  size,
  locked,
  ratio,
  onAdd,
  onRemove,
  onArea,
  onQuestionBox,
}: {
  page: number
  sourceId: string
  annotations: Annotation[]
  tool: Tool
  color: string
  size: Size
  locked: boolean
  /** Page height / width, so strokes keep their shape. */
  ratio: number
  onAdd: (values: EntityInput<'annotations'>) => void
  onRemove: (annotation: Annotation) => void
  onArea: (region: Region) => void
  onQuestionBox: (region: Region) => void
}) {
  const layer = useRef<HTMLDivElement>(null)
  const [start, setStart] = useState<Point | null>(null)
  const [current, setCurrent] = useState<Point | null>(null)
  const [stroke, setStroke] = useState<number[][]>([])
  const [comment, setComment] = useState<{ x: number; y: number; text: string } | null>(null)
  const [label, setLabel] = useState<{ x: number; y: number; text: string; px: number } | null>(
    null,
  )
  const [shift, setShift] = useState(false)
  const erased = useRef(new Set<string>())
  const drawing = !locked && tool !== 'select'
  const mine = annotations.filter((a) => a.page === page && a.kind !== 'bookmark')

  const point = (event: PointerEvent): Point => {
    const rect = layer.current?.getBoundingClientRect()
    if (!rect) return { x: 0, y: 0 }
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    }
  }
  const base = { targetType: 'source' as const, targetId: sourceId, page, color }
  const freehand = tool === 'pen' || tool === 'marker'
  const straight = tool === 'line' || tool === 'arrow'
  const H = 1000 * ratio
  /** The end of a straight line, snapped to 15° while Shift is held. */
  const endOf = (s: Point, e: Point): Point => {
    if (!shift) return e
    const [x, y] = snapAngle(s.x * 1000, s.y * H, e.x * 1000, e.y * H)
    return { x: Math.min(1, Math.max(0, x / 1000)), y: Math.min(1, Math.max(0, y / H)) }
  }
  const erase = (p: Point): void => {
    for (const a of mine) {
      if (a.author !== 'me' || erased.current.has(a.id)) continue
      if (hits(a, p.x * 1000, p.y * H, ratio)) {
        erased.current.add(a.id)
        onRemove(a)
      }
    }
  }

  const finish = (end: Point): void => {
    if (!start) return
    const region = normaliseRegion(page, start.x, start.y, end.x, end.y)
    if (tool === 'eraser') {
      erased.current.clear()
    } else if (freehand) {
      if (stroke.length > 1)
        onAdd({
          ...base,
          kind: tool,
          width: widthFor(tool, size),
          path: stroke.map(([x, y]) => [round(x ?? 0), round(y ?? 0)]),
        })
    } else if (straight) {
      const e = endOf(start, end)
      if (Math.hypot(e.x - start.x, e.y - start.y) > 0.005)
        onAdd({
          ...base,
          kind: tool,
          width: widthFor(tool, size),
          path: [
            [round(start.x), round(start.y)],
            [round(e.x), round(e.y)],
          ],
        })
    } else if (tool === 'text' && !region) {
      setLabel({
        x: end.x,
        y: end.y,
        text: '',
        px: (widthFor('text', size) / 1000) * (layer.current?.clientWidth ?? 600),
      })
    } else if (tool === 'comment' && !region) {
      setComment({ x: end.x, y: end.y, text: '' })
    } else if (tool === 'flag' && !region) {
      onAdd({ ...base, kind: 'flag', rect: { x: end.x, y: end.y } })
    } else if (region) {
      if (tool === 'rect' || tool === 'ellipse')
        onAdd({ ...base, kind: tool, width: widthFor(tool, size), rect: region })
      else if (tool === 'highlight' || tool === 'underline' || tool === 'strike')
        onAdd({
          ...base,
          kind: tool,
          rect: region,
          path: [[region.x, region.y, region.w, region.h]],
        })
      else if (tool === 'area' || tool === 'logbook') onArea(region)
      else if (tool === 'question') onQuestionBox(region)
    }
    setStart(null)
    setCurrent(null)
    setStroke([])
  }

  const draft =
    start && current ? normaliseRegion(page, start.x, start.y, current.x, current.y) : null

  return (
    <div
      ref={layer}
      data-annotation-layer
      className={cn(
        'absolute inset-0 z-[2] touch-none',
        drawing ? (tool === 'text' ? 'cursor-text' : 'cursor-crosshair') : 'pointer-events-none',
      )}
      onPointerDown={(e) => {
        if (!drawing || e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        const p = point(e)
        setStart(p)
        setCurrent(p)
        setShift(e.shiftKey)
        if (freehand) setStroke([[p.x, p.y]])
        if (tool === 'eraser') erase(p)
      }}
      onPointerMove={(e) => {
        if (!start) return
        const p = point(e)
        setCurrent(p)
        setShift(e.shiftKey)
        if (freehand) setStroke((s) => [...s, [p.x, p.y]])
        if (tool === 'eraser') erase(p)
      }}
      onPointerUp={(e) => finish(point(e))}
      onPointerCancel={() => {
        setStart(null)
        setStroke([])
      }}
    >
      <svg
        viewBox={`0 0 1000 ${1000 * ratio}`}
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 size-full"
      >
        {mine.map((a) => renderInk(a, ratio))}
        {stroke.length > 1 ? (
          <polyline
            points={stroke
              .map(([x, y]) => `${(x ?? 0) * 1000},${(y ?? 0) * 1000 * ratio}`)
              .join(' ')}
            fill="none"
            stroke={color}
            strokeWidth={widthFor(tool === 'marker' ? 'marker' : 'pen', size)}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={tool === 'marker' ? 0.35 : 1}
          />
        ) : null}
        {straight && start && current ? (
          <StraightDraft
            x1={start.x * 1000}
            y1={start.y * H}
            end={endOf(start, current)}
            H={H}
            arrow={tool === 'arrow'}
            color={color}
            width={widthFor(tool, size)}
          />
        ) : null}
        {(tool === 'rect' || tool === 'ellipse') && draft ? (
          tool === 'rect' ? (
            <rect
              x={draft.x * 1000}
              y={draft.y * H}
              width={draft.w * 1000}
              height={draft.h * H}
              fill="none"
              stroke={color}
              strokeWidth={widthFor(tool, size)}
            />
          ) : (
            <ellipse
              cx={(draft.x + draft.w / 2) * 1000}
              cy={(draft.y + draft.h / 2) * H}
              rx={(draft.w / 2) * 1000}
              ry={(draft.h / 2) * H}
              fill="none"
              stroke={color}
              strokeWidth={widthFor(tool, size)}
            />
          )
        ) : null}
      </svg>
      {label ? (
        <textarea
          autoFocus
          aria-label="Text"
          value={label.text}
          rows={Math.max(1, label.text.split('\n').length)}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onChange={(e) => setLabel({ ...label, text: e.target.value })}
          onBlur={() => {
            if (label.text.trim())
              onAdd({
                ...base,
                kind: 'text',
                width: widthFor('text', size),
                rect: { x: round(label.x), y: round(label.y) },
                bodyMd: label.text.replace(/\s+$/, ''),
              })
            setLabel(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setLabel(null)
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) e.currentTarget.blur()
          }}
          placeholder="Type, then click away"
          className="pointer-events-auto absolute z-10 min-w-40 resize-none border border-dashed border-blue bg-transparent p-0 leading-[1.25] outline-none"
          style={{
            left: `${label.x * 100}%`,
            top: `${label.y * 100}%`,
            color,
            fontSize: `${label.px}px`,
            fontFamily: 'Helvetica, Arial, sans-serif',
          }}
        />
      ) : null}
      {mine
        .filter((a) => a.kind === 'comment' || a.kind === 'flag')
        .map((a) => (
          <button
            key={a.id}
            type="button"
            title={a.kind === 'comment' ? (a.bodyMd ?? 'Comment') : 'Flagged. Click to remove.'}
            aria-label={a.kind === 'comment' ? `Comment: ${a.bodyMd ?? ''}` : 'Flag'}
            onClick={() =>
              a.kind === 'flag' || window.confirm('Remove this comment?') ? onRemove(a) : undefined
            }
            className="pointer-events-auto absolute -translate-x-1/2 -translate-y-full rounded-md bg-surface p-1 text-ink shadow-pop"
            style={{
              left: `${(a.rect.x ?? 0) * 100}%`,
              top: `${(a.rect.y ?? 0) * 100}%`,
              color: a.color ?? undefined,
            }}
          >
            {a.kind === 'comment' ? (
              <MessageSquare className="size-3.5" aria-hidden />
            ) : (
              <Flag className="size-3.5" aria-hidden />
            )}
          </button>
        ))}
      {comment ? (
        <form
          className="pointer-events-auto absolute z-10 flex w-56 flex-col gap-1.5 rounded-lg bg-surface p-2 shadow-pop"
          style={{
            left: `min(${comment.x * 100}%, calc(100% - 15rem))`,
            top: `${comment.y * 100}%`,
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault()
            if (comment.text.trim())
              onAdd({
                ...base,
                kind: 'comment',
                rect: { x: comment.x, y: comment.y },
                bodyMd: comment.text.trim(),
              })
            setComment(null)
          }}
        >
          <textarea
            autoFocus
            aria-label="Comment"
            value={comment.text}
            onChange={(e) => setComment({ ...comment, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setComment(null)
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }
            }}
            placeholder="Add a comment"
            className="min-h-14 resize-none rounded-md bg-sunken px-2 py-1.5 text-ui text-ink outline-none"
          />
          <div className="flex justify-end gap-1">
            <button
              type="button"
              onClick={() => setComment(null)}
              className="h-7 rounded-md px-2 text-2xs text-ink-2 hover:bg-hover"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-7 rounded-md bg-accent px-2.5 text-2xs font-medium text-accent-fg"
            >
              Add
            </button>
          </div>
        </form>
      ) : null}
      {draft &&
      ['highlight', 'underline', 'strike', 'area', 'logbook', 'question'].includes(tool) ? (
        <div
          aria-hidden
          className={cn(
            'absolute rounded-[2px]',
            tool === 'question' || tool === 'area' || tool === 'logbook'
              ? 'border-2 border-dashed border-blue bg-blue/10'
              : '',
            tool === 'underline' ? 'border-b-2' : '',
            tool === 'strike'
              ? 'bg-[linear-gradient(transparent_45%,currentColor_45%,currentColor_55%,transparent_55%)]'
              : '',
          )}
          style={{
            left: `${draft.x * 100}%`,
            top: `${draft.y * 100}%`,
            width: `${draft.w * 100}%`,
            height: `${draft.h * 100}%`,
            background: tool === 'highlight' ? `${color}59` : undefined,
            borderColor: tool === 'underline' ? color : undefined,
            color: tool === 'strike' ? color : undefined,
          }}
        />
      ) : null}
    </div>
  )
}

const round = (v: number): number => Math.round(v * 10_000) / 10_000

/** A line being drawn, with its length like a ruler. */
function StraightDraft({
  x1,
  y1,
  end,
  H,
  arrow,
  color,
  width,
}: {
  x1: number
  y1: number
  end: Point
  H: number
  arrow: boolean
  color: string
  width: number
}) {
  const x2 = end.x * 1000
  const y2 = end.y * H
  const head = arrowHead(x1, y1, x2, y2, width)
  return (
    <g>
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
      />
      {arrow ? (
        <polyline
          points={`${head[0]?.[0]},${head[0]?.[1]} ${x2},${y2} ${head[1]?.[0]},${head[1]?.[1]}`}
          fill="none"
          stroke={color}
          strokeWidth={width}
          strokeLinecap="round"
        />
      ) : null}
      <text
        x={(x1 + x2) / 2}
        y={(y1 + y2) / 2 - 10}
        textAnchor="middle"
        fontSize={13}
        fill="#2563eb"
        stroke="white"
        strokeWidth={3}
        paintOrder="stroke"
      >
        {lengthCm(x1, y1, x2, y2)}
      </text>
    </g>
  )
}
