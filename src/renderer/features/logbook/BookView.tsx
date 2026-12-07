import { useEffect, useRef } from 'react'
import katexCss from 'katex/dist/katex.min.css?raw'
import 'katex/dist/katex.min.css'
import '@fontsource/kalam/400.css'
import '@fontsource/kalam/700.css'
import logbookCss from './logbook.css?raw'
import { fitPages } from './book'

/** KaTeX's rules without its @font-face blocks (those are registered on the page already). */
const KATEX_RULES = katexCss.replace(/@font-face\{[^}]*\}/g, '')

/**
 * Logbook pages drawn inside a shadow root, so the print template's CSS (A4 pages, Contour
 * spacing) and the app's CSS never touch each other. `onReady` runs once fonts are in and every
 * page has been shrunk to fit.
 */
export function BookView({
  html,
  preview = false,
  zoom = 1,
  onReady,
}: {
  html: string
  preview?: boolean
  zoom?: number
  onReady?: () => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const ready = useRef(onReady)
  useEffect(() => {
    ready.current = onReady
  })

  useEffect(() => {
    const el = host.current
    if (!el) return
    const root = el.shadowRoot ?? el.attachShadow({ mode: 'open' })
    root.innerHTML = `<style>${KATEX_RULES}\n${logbookCss}</style><div class="lbdoc${preview ? ' preview' : ''}">${html}</div>`
    let live = true
    void document.fonts.ready.then(() =>
      requestAnimationFrame(() => {
        if (!live) return
        fitPages(root)
        ready.current?.()
      }),
    )
    return () => {
      live = false
    }
  }, [html, preview])

  return <div ref={host} style={zoom === 1 ? undefined : { zoom }} />
}
