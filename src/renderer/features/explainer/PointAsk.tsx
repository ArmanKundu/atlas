import { useRef, useState, type RefObject } from 'react'
import { ArrowUp, X } from 'lucide-react'
import { MicButton } from '@/features/voice/MicButton'

interface Pt {
  x: number
  y: number
}

/** Where on the board a region sits, in words the AI can use ("top left", "centre"). */
function whereOnBoard(cx: number, cy: number): string {
  const v = cy < 0.34 ? 'top' : cy > 0.66 ? 'bottom' : 'middle'
  const h = cx < 0.34 ? 'left' : cx > 0.66 ? 'right' : 'centre'
  if (v === 'middle' && h === 'centre') return 'centre'
  return v === 'middle' ? `middle ${h}` : `${v} ${h === 'centre' ? 'middle' : h}`
}

/** The words drawn on the board inside the circled region (labels, working, captions excluded). */
function wordsInside(board: HTMLElement, box: DOMRect): string[] {
  const found: string[] = []
  const walker = document.createTreeWalker(board, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim()
    const el = node.parentElement
    if (!text || !el || el.closest('[data-interactive],[data-caption]')) continue
    const r = el.getBoundingClientRect()
    const overlaps =
      r.right > box.left && r.left < box.right && r.bottom > box.top && r.top < box.bottom
    if (overlaps && !found.includes(text)) found.push(text.slice(0, 60))
    if (found.length >= 8) break
  }
  return found
}

/** Puts the question card beside the circle (right, left, below, then above), never on it. */
function placeCard(
  r: { left: number; top: number; right: number; bottom: number },
  width: number,
  height: number,
): { left: number; top: number } {
  const W = 328
  const H = 176
  const top = Math.min(Math.max(8, r.top), Math.max(8, height - H - 8))
  if (r.right + 8 + W < width) return { left: r.right + 8, top }
  if (r.left - 8 - W > 0) return { left: r.left - 8 - W, top }
  const left = Math.min(Math.max(8, r.left), Math.max(8, width - W - 8))
  if (r.bottom + 8 + H < height) return { left, top: r.bottom + 8 }
  return { left, top: Math.max(8, r.top - H - 8) }
}

/**
 * Point and ask: circle or box any part of the lesson with a laser pen, then ask about it. The
 * question goes to the tutor with where you pointed and the words written there.
 */
export function PointAsk({
  board,
  onAsk,
  onClose,
}: {
  board: RefObject<HTMLDivElement | null>
  onAsk: (question: string) => void
  onClose: () => void
}) {
  const [stroke, setStroke] = useState<Pt[]>([])
  const [drawing, setDrawing] = useState(false)
  const [region, setRegion] = useState<{
    words: string[]
    where: string
    /** The card's place inside the layer, worked out when the circle is finished. */
    card: { left: number; top: number }
  } | null>(null)
  const [question, setQuestion] = useState('')
  const layer = useRef<HTMLDivElement>(null)

  const point = (e: React.PointerEvent): Pt => {
    const r = layer.current?.getBoundingClientRect()
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) }
  }

  const finish = (): void => {
    setDrawing(false)
    const area = layer.current?.getBoundingClientRect()
    if (!area || stroke.length < 3 || !board.current) {
      setStroke([])
      return
    }
    const xs = stroke.map((p) => p.x)
    const ys = stroke.map((p) => p.y)
    const left = Math.min(...xs)
    const top = Math.min(...ys)
    const right = Math.max(...xs)
    const bottom = Math.max(...ys)
    if (right - left < 12 && bottom - top < 12) {
      setStroke([])
      return
    }
    const box = new DOMRect(area.left + left, area.top + top, right - left, bottom - top)
    setRegion({
      words: wordsInside(board.current, box),
      where: whereOnBoard((left + right) / 2 / area.width, (top + bottom) / 2 / area.height),
      card: placeCard({ left, top, right, bottom }, area.width, area.height),
    })
  }

  const send = (text: string): void => {
    const q = text.trim()
    if (!q || !region) return
    const said = region.words.length
      ? `, where the board shows: "${region.words.join('", "')}"`
      : ''
    onAsk(`${q} (I'm pointing at the ${region.where} of the board${said}.)`)
    onClose()
  }

  return (
    <div
      ref={layer}
      data-interactive
      className="absolute inset-0 z-10 cursor-crosshair touch-none"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('[data-card]')) return
        e.currentTarget.setPointerCapture(e.pointerId)
        setRegion(null)
        setDrawing(true)
        setStroke([point(e)])
      }}
      onPointerMove={(e) => drawing && setStroke((s) => [...s, point(e)])}
      onPointerUp={() => drawing && finish()}
    >
      <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1.5 text-2xs text-white">
        Circle the part you want to ask about, then type or talk
      </div>
      <svg className="pointer-events-none absolute inset-0 h-full w-full">
        <defs>
          <filter id="laser-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {stroke.length > 1 ? (
          <polyline
            points={stroke.map((p) => `${p.x},${p.y}`).join(' ')}
            fill={region ? 'rgba(255,59,48,0.08)' : 'none'}
            stroke="#ff3b30"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#laser-glow)"
          />
        ) : null}
      </svg>
      <button
        type="button"
        aria-label="Stop pointing"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onClose}
        className="absolute top-3 right-3 grid size-8 place-items-center rounded-full bg-black/70 text-white hover:bg-black/85"
      >
        <X className="size-4" aria-hidden />
      </button>
      {region ? (
        <form
          data-card
          onPointerDown={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault()
            send(question)
          }}
          style={region.card}
          className="absolute w-[320px] cursor-auto rounded-xl bg-surface p-2.5 shadow-pop ring-1 ring-line"
        >
          <p className="px-1 pb-2 text-2xs font-medium text-ink-3">Ask about this</p>
          <div className="flex flex-wrap gap-1.5 pb-2">
            {['Explain this part', 'Why is this true?', 'Show me another way'].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => send(s)}
                className="h-7 rounded-full px-2.5 text-2xs text-ink-2 ring-1 ring-line hover:bg-hover hover:text-ink"
              >
                {s}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 rounded-lg bg-sunken p-1 pl-2.5">
            <input
              autoFocus
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Type or tap the mic and ask"
              aria-label="Question about the circled part"
              className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-3"
            />
            <MicButton onText={(text) => send(text)} className="size-7" />
            <button
              type="submit"
              aria-label="Ask"
              disabled={!question.trim()}
              className="grid size-7 place-items-center rounded-full bg-accent text-accent-fg disabled:opacity-40"
            >
              <ArrowUp className="size-3.5" aria-hidden />
            </button>
          </div>
        </form>
      ) : null}
    </div>
  )
}
