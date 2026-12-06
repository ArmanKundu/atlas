import { useEffect } from 'react'
import { useParams } from 'react-router'
import { Markdown } from '@/design/Markdown'
import { useLive } from '@/lib/api'
import { call } from '@/lib/ipc'

/**
 * Print layout for a marked paper's feedback sheet, opened in a hidden window by the main process
 * and saved as a PDF. Sets the title to `atlas-print-ready` once fonts and maths are laid out.
 */
export function PrintFeedback() {
  const { id = '' } = useParams()
  const saved = useLive(
    [],
    () =>
      call('settings:get', { key: `feedback.sheet.${id}` }) as Promise<{ markdown: string } | null>,
    [id],
  )

  useEffect(() => {
    document.documentElement.dataset.theme = 'light'
    document.body.style.overflow = 'visible'
    document.body.style.background = '#fff'
  }, [])

  useEffect(() => {
    if (saved.loading) return
    void document.fonts.ready.then(() =>
      window.setTimeout(
        () => requestAnimationFrame(() => (document.title = 'atlas-print-ready')),
        400,
      ),
    )
  }, [saved.loading])

  if (!saved.data) return null
  return (
    <article className="feedback-print">
      <Markdown className="feedback-sheet">{saved.data.markdown}</Markdown>
    </article>
  )
}
