import { useEffect } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { ExamPaper } from '@/features/exam/ExamPaper'
import { formatForSpec, type ExamSpec } from '@shared/vcaa-format'
import { examPageUrl, EXAM_PAGE_SLUG } from '@shared/constants'
import { db, useLive } from '@/lib/api'
import { call } from '@/lib/ipc'

/**
 * Print layout for an exam, opened in a hidden window by the main process and saved as a PDF.
 * It sets the document title to `atlas-print-ready` once fonts and maths have been laid out.
 */
export function PrintExam() {
  const { examId = '' } = useParams()
  const [params] = useSearchParams()
  const solutions = params.get('variant') === 'solutions'
  const withQr = params.get('qr') === '1'
  const exam = useLive([], () => db.get('exams', examId), [examId])
  const subjectId = exam.data?.subjectId ?? null
  const subject = useLive(
    [],
    () => (subjectId ? db.get('subjects', subjectId) : Promise.resolve(null)),
    [subjectId],
  )

  useEffect(() => {
    document.documentElement.dataset.theme = 'light'
    document.body.style.overflow = 'visible'
    document.body.style.background = '#fff'
  }, [])

  const meta = useLive([], () => call('profile:meta').catch(() => null), [])

  const ready = !exam.loading && !subject.loading && !meta.loading
  useEffect(() => {
    if (!ready) return
    // Past questions are crops drawn from their PDFs; wait for them (at most 30 s).
    const started = Date.now()
    const done = (): void => {
      if (document.querySelector('[data-crop-pending]') && Date.now() - started < 30_000) {
        window.setTimeout(done, 200)
        return
      }
      requestAnimationFrame(() => (document.title = 'atlas-print-ready'))
    }
    void document.fonts.ready.then(() => window.setTimeout(done, 300))
  }, [ready])

  if (!exam.data || !ready) return null
  const slug = (exam.data.config as { webSlug?: unknown }).webSlug
  const qrUrl =
    withQr && typeof slug === 'string' && EXAM_PAGE_SLUG.test(slug) ? examPageUrl(slug) : null
  return (
    <ExamPaper
      title={exam.data.title}
      bodyMd={(solutions ? exam.data.solutionsMd : exam.data.bodyMd) ?? ''}
      subjectName={subject.data?.name ?? ''}
      kind={subject.data?.kind ?? 'other'}
      colour={subject.data?.colour}
      minutes={Number((exam.data.config as { minutes?: number }).minutes ?? 60)}
      solutions={solutions}
      format={formatForSpec((exam.data.config as { spec?: ExamSpec }).spec)}
      qrUrl={qrUrl}
      studentName={meta.data?.name ?? null}
      paperMd={solutions ? exam.data.bodyMd : null}
    />
  )
}
