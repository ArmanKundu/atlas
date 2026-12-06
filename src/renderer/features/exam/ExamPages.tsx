import { useEffect, useRef, useState, type ReactNode } from 'react'
import { call } from '@/lib/ipc'
import { closePdf, openPdf, type PDFDocumentProxy } from '@/lib/pdf'

/** Laid-out PDFs by exam, booklet and version, so switching tabs back is instant. */
const cache = new Map<string, Promise<Uint8Array>>()

function layout(examId: string, variant: 'paper' | 'solutions', version: number) {
  const key = `${examId}:${variant}:${version}`
  let pdf = cache.get(key)
  if (!pdf) {
    pdf = call('exam:previewPdf', { examId, variant })
    pdf.catch(() => cache.delete(key))
    cache.set(key, pdf)
    while (cache.size > 6) cache.delete(cache.keys().next().value as string)
  }
  return pdf
}

/** One A4 page drawn to a canvas at the width it is shown. */
function PageCanvas({
  doc,
  number,
  width,
}: {
  doc: PDFDocumentProxy
  number: number
  width: number
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas || width <= 0) return
    let task: { cancel: () => void; promise: Promise<void> } | null = null
    let live = true
    void doc.getPage(number).then((page) => {
      if (!live) return
      const base = page.getViewport({ scale: 1 })
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      const viewport = page.getViewport({ scale: (width / base.width) * ratio })
      canvas.width = Math.floor(viewport.width)
      canvas.height = Math.floor(viewport.height)
      task = page.render({ canvas, viewport })
      task.promise.catch(() => undefined)
    })
    return () => {
      live = false
      task?.cancel()
    }
  }, [doc, number, width])
  return <canvas ref={ref} className="block h-auto w-full" aria-hidden />
}

/**
 * The exam as the pages it prints on: each A4 page on its own sheet with a gap and its number
 * under it, exactly as the PDF lays it out (page breaks, running headers, answer lines). While
 * the pages are laid out, and if that fails, `fallback` (the paper as one long sheet) shows.
 */
export function ExamPages({
  examId,
  variant,
  version,
  fallback,
  zoom = 1,
}: {
  examId: string
  variant: 'paper' | 'solutions'
  version: number
  fallback: ReactNode
  /** 1 fits the pages to the panel; above 1 enlarges them (the panel then scrolls sideways). */
  zoom?: number
}) {
  const [state, setState] = useState<{
    key: string
    doc: PDFDocumentProxy | null
    failed: boolean
  } | null>(null)
  const key = `${examId}:${variant}:${version}`
  const box = useRef<HTMLDivElement>(null)
  const [boxWidth, setBoxWidth] = useState(0)
  const width = Math.round(Math.min(820, boxWidth) * zoom)

  useEffect(() => {
    let live = true
    let opened: PDFDocumentProxy | null = null
    layout(examId, variant, version)
      .then((bytes) => openPdf(bytes))
      .then((doc) => {
        opened = doc
        if (live) setState({ key, doc, failed: false })
        else void closePdf(doc)
      })
      .catch(() => live && setState({ key, doc: null, failed: true }))
    return () => {
      live = false
      if (opened) void closePdf(opened)
    }
  }, [examId, variant, version, key])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setBoxWidth(Math.round(entry.contentRect.width))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const mine = state?.key === key ? state : null
  const doc = mine?.doc ?? null
  return (
    <div ref={box} className="w-full">
      {doc ? (
        <ol
          className="exam-pages"
          aria-label={`${doc.numPages} pages`}
          style={zoom > 1 ? { alignItems: 'flex-start', minWidth: 'fit-content' } : undefined}
        >
          {Array.from({ length: doc.numPages }, (_, i) => (
            <li
              key={i}
              className="exam-page"
              style={{
                maxWidth: width || undefined,
                width: zoom > 1 && width ? width : undefined,
                marginInline: zoom > 1 ? 24 : undefined,
              }}
            >
              <div className="exam-page-sheet" style={{ aspectRatio: '210 / 297' }}>
                <PageCanvas doc={doc} number={i + 1} width={width} />
              </div>
              <p className="exam-page-number">
                Page {i + 1} of {doc.numPages}
              </p>
            </li>
          ))}
        </ol>
      ) : mine?.failed ? (
        fallback
      ) : (
        <div className="relative">
          <p className="atlas-shimmer mb-3 text-center text-sm text-ink-3" role="status">
            Laying out the pages…
          </p>
          <div className="pointer-events-none opacity-40">{fallback}</div>
        </div>
      )}
    </div>
  )
}
