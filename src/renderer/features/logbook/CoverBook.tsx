import { useEffect, useState } from 'react'
import { planBook, type LogbookSubject } from '@shared/logbook'
import { call } from '@/lib/ipc'
import { artNames, renderPages } from './book'
import { BookView } from './BookView'

/** Width of an A4 page in CSS pixels (210 mm at 96 dpi). */
const A4_WIDTH = 794

const covers = new Map<string, Promise<string>>()

function coverHtml(subject: LogbookSubject): Promise<string> {
  let hit = covers.get(subject.key)
  if (!hit) {
    hit = (async () => {
      const art = await call('logbook:art', { names: artNames(subject) }).catch(() => ({}))
      const all = planBook(subject, [])
      return renderPages(subject, [], all, all.slice(0, 1), { art, images: {} })
    })()
    covers.set(subject.key, hit)
  }
  return hit
}

/**
 * The subject's printed cover, shrunk onto a little book: a spine shadow on the left and page
 * edges on the right, so the hub reads as a shelf of the actual binders (D-087).
 */
export function CoverBook({ subject, width = 220 }: { subject: LogbookSubject; width?: number }) {
  const [html, setHtml] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void coverHtml(subject).then((h) => live && setHtml(h))
    return () => {
      live = false
    }
  }, [subject])
  const zoom = width / A4_WIDTH
  return (
    <div
      className="relative transition duration-300 group-hover:-translate-y-1 group-hover:-rotate-1"
      style={{ width, height: width * (297 / 210) }}
    >
      {/* Page edges peeking out on the right. */}
      <span className="absolute top-1.5 -right-1.5 bottom-1.5 w-2 rounded-r-sm bg-[repeating-linear-gradient(90deg,#f4efe6_0_1px,#d9d2c4_1px_2px)] shadow-sm" />
      <div className="relative size-full overflow-hidden rounded-r-md rounded-l-sm bg-[#0c3166] shadow-[0_10px_24px_-8px_rgba(12,49,102,0.55)] group-hover:shadow-[0_18px_36px_-10px_rgba(12,49,102,0.6)]">
        {html ? <BookView html={html} zoom={zoom} /> : null}
        {/* Spine crease and a soft sheen across the cover. */}
        <span className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/35 to-transparent" />
        <span className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/15 via-transparent to-black/10" />
      </div>
    </div>
  )
}
