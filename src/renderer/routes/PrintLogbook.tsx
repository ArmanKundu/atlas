import { useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { logbookSubject, planBook } from '@shared/logbook'
import { artNames, renderPages } from '@/features/logbook/book'
import { BookView } from '@/features/logbook/BookView'
import { loadImages, useEntries } from '@/features/logbook/store'
import { call } from '@/lib/ipc'

/**
 * Print layout for error logbook pages (D-086), opened in a hidden window by the main process
 * and saved as a PDF. `?pages=1,2,5` picks footer page numbers, `cover=1` adds the cover. Sets
 * the title to `atlas-print-ready` once every page is laid out and fitted.
 */
export function PrintLogbook() {
  const { subject: key = '' } = useParams()
  const [params] = useSearchParams()
  const subject = logbookSubject(key)
  const { entries, loading } = useEntries(subject ? key : null)
  const [html, setHtml] = useState<string | null>(null)

  useEffect(() => {
    document.documentElement.dataset.theme = 'light'
    document.body.style.overflow = 'visible'
    document.body.style.background = '#fff'
  }, [])

  useEffect(() => {
    if (!subject || loading) return
    let live = true
    const wanted = new Set(
      (params.get('pages') ?? '')
        .split(',')
        .map(Number)
        .filter((n) => n > 0),
    )
    const all = planBook(subject, entries)
    const chosen = all.filter((p) =>
      p.kind === 'cover' ? params.get('cover') === '1' : p.pg !== null && wanted.has(p.pg),
    )
    void (async () => {
      const [art, images] = await Promise.all([
        call('logbook:art', { names: artNames(subject) }),
        loadImages(chosen.map((p) => (p.kind === 'front' ? (p.entry?.stemImg ?? null) : null))),
      ])
      if (live) setHtml(renderPages(subject, entries, all, chosen, { art, images }))
    })()
    return () => {
      live = false
    }
  }, [subject, entries, loading, params])

  if (!html) return null
  return (
    <>
      <style>{'@page { size: A4; margin: 0; } html, body { margin: 0; }'}</style>
      <BookView
        html={html}
        onReady={() =>
          window.setTimeout(
            () => requestAnimationFrame(() => (document.title = 'atlas-print-ready')),
            300,
          )
        }
      />
    </>
  )
}
