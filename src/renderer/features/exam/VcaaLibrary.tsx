import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Check, Download, ExternalLink, Loader2 } from 'lucide-react'
import type { Subject } from '@shared/models'
import { subjectKeyFor } from '@shared/papers'
import { officialYears, type OfficialDoc } from '@shared/vcaa'
import { Button } from '@/design/Button'
import { SkeletonList } from '@/design/States'
import { useToast } from '@/design/Toast'
import { changed, useLive } from '@/lib/api'
import { cn } from '@/lib/cn'
import { call } from '@/lib/ipc'
import { useSetting } from '@/lib/settings'
import { syncAllPapers } from './useVcaaAutoAdd'

const KIND_LABEL: Partial<Record<OfficialDoc['kind'], string>> = {
  study_design: 'Study design',
  specs: 'Exam specifications',
  sample: 'Sample exam',
  aid: 'Formula sheet or data book',
}

function docLabel(doc: OfficialDoc): string {
  if (doc.kind === 'exam') return doc.examNo ? `Exam ${doc.examNo}` : 'Exam'
  const guide = /assessment guide/i.test(doc.title)
  const name = guide ? 'Guide' : 'Report'
  return doc.examNo ? `${name} ${doc.examNo}` : name
}

/**
 * Every official VCAA exam and examiner report for the subject, from the shared library. One tap
 * adds a paper (and its report) to this profile's library, where it becomes a paper to sit and
 * mark. Without a local subject (the Shared library home, for a subject the student does not
 * take) each file opens instead. Reports that only exist as Word files open in the computer's app.
 */
export function VcaaLibrary({
  subject,
  subjectKey,
  title = 'VCAA exams and reports',
}: {
  subject?: Subject
  subjectKey?: string
  title?: string | null
}) {
  const toast = useToast()
  const key = subjectKey ?? (subject ? subjectKeyFor(subject.name) : null)
  const lib = useLive(
    ['sources'],
    async () => (key ? call('vcaa:list', { subjectKey: key }) : null),
    [key],
  )
  const [busy, setBusy] = useState<Set<string>>(new Set())
  const [showAll, setShowAll] = useState(false)
  const [autoAdd, , autoLoaded] = useSetting<boolean>('vcaa.autoAdd', true)
  const autoTried = useRef<string | null>(null)

  const state = lib.data?.state
  const docs = lib.data?.docs ?? []
  const years = officialYears(docs)
  const pending = years
    .flatMap((y) => [...y.exams, ...y.reports])
    .filter((d) => d.hasPdf && !d.added && subject)

  // Papers uploaded to the shared library after launch are added here without a tap (D-062).
  const adding = state === 'ready' && autoAdd && autoLoaded && pending.length > 0
  useEffect(() => {
    if (!adding || !subject || autoTried.current === subject.id) return
    autoTried.current = subject.id
    void call('vcaa:autoAdd')
      .then(async () => {
        await syncAllPapers()
        changed('papers')
        lib.reload()
      })
      .catch(() => {
        autoTried.current = null
      })
  }, [adding, subject, lib])

  if (!key) return null
  if (state === 'unknownSubject' || state === 'unavailable') return null

  const run = async (docs: OfficialDoc[]): Promise<void> => {
    const add = subject ? docs.filter((d) => d.hasPdf && !d.added) : []
    const open = subject ? docs.filter((d) => !d.hasPdf) : docs
    const ids = [...add, ...open].map((d) => d.id)
    setBusy((b) => new Set([...b, ...ids]))
    try {
      for (const d of open) await call('vcaa:open', { id: d.id })
      if (add.length && subject) {
        const { count } = await call('vcaa:import', {
          subjectId: subject.id,
          ids: add.map((d) => d.id),
        })
        toast({
          title: `Added ${count} VCAA ${count === 1 ? 'file' : 'files'} to ${subject.name}`,
          tone: 'success',
        })
        await syncAllPapers()
        changed('papers')
        lib.reload()
      }
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : 'Could not get that VCAA file' })
    } finally {
      setBusy((b) => new Set([...b].filter((id) => !ids.includes(id))))
    }
  }

  const shown = showAll ? years : years.slice(0, 6)
  const resources = docs.filter((d) => KIND_LABEL[d.kind])

  return (
    <section className={title ? 'mb-10' : undefined}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        {title ? (
          <div>
            <h2 className="text-[1.0625rem] font-semibold text-ink">{title}</h2>
            <p className="text-2xs text-ink-3">
              Every official {subject?.name ?? ''} paper. New ones are added to your library by
              themselves.
            </p>
          </div>
        ) : (
          <p className="text-2xs text-ink-3">
            {subject
              ? `Tap a paper to add it to ${subject.name}.`
              : 'Not one of your subjects: tap a paper to open it.'}
          </p>
        )}
        {adding ? (
          <span className="inline-flex items-center gap-1.5 text-2xs text-ink-3">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            Adding {pending.length} new {pending.length === 1 ? 'file' : 'files'}…
          </span>
        ) : state === 'ready' && pending.length ? (
          <Button
            size="sm"
            variant="secondary"
            icon={<Download className="size-3.5" />}
            disabled={busy.size > 0}
            onClick={() => void run(pending)}
          >
            Add all {pending.length}
          </Button>
        ) : null}
      </div>

      {lib.loading && !lib.data ? <SkeletonList rows={3} /> : null}
      {lib.error ? (
        <p className="text-ink-3">Could not reach the VCAA library. {lib.error}</p>
      ) : null}

      {state === 'signedOut' ? (
        <div className="rounded-xl p-4 ring-1 ring-line ring-inset">
          <p className="font-medium text-ink">Sign in to get every VCAA exam</p>
          <p className="mt-0.5 text-ink-2">
            Past exams and examiner reports come from the shared library.{' '}
            <Link to="/shared" className="text-blue hover:underline">
              Sign in on the Shared page
            </Link>
            .
          </p>
        </div>
      ) : null}
      {state === 'noAccess' ? (
        <p className="rounded-xl p-4 text-ink-2 ring-1 ring-line ring-inset">
          Your account is waiting for approval. The VCAA library opens once you are approved.
        </p>
      ) : null}

      {state === 'ready' ? (
        <div className="rounded-xl ring-1 ring-line ring-inset">
          <ul className="divide-y divide-line">
            {shown.map((y) => (
              <li key={y.key} className="flex items-center gap-3 px-3.5 py-2">
                <span className="w-24 shrink-0 font-medium text-ink tabular-nums">
                  {y.year}
                  {y.sitting === 'nht' ? (
                    <span className="ml-1 text-2xs text-ink-3">NHT</span>
                  ) : null}
                </span>
                <span className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                  {[...y.exams, ...y.reports].map((doc) => {
                    const working = busy.has(doc.id)
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        disabled={(doc.added && Boolean(subject)) || working}
                        onClick={() => void run([doc])}
                        title={
                          doc.added && subject
                            ? 'In your library'
                            : doc.hasPdf && subject
                              ? `Add ${doc.title}`
                              : `Open ${doc.title} (Word file)`
                        }
                        className={cn(
                          'inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-2xs font-medium transition-colors',
                          doc.added
                            ? 'bg-sunken text-ink-3'
                            : 'text-ink ring-1 ring-line-strong ring-inset hover:bg-hover',
                        )}
                      >
                        {working ? (
                          <Loader2 className="size-3 animate-spin" aria-hidden />
                        ) : doc.added ? (
                          <Check className="size-3" aria-hidden />
                        ) : doc.hasPdf && subject ? (
                          <Download className="size-3" aria-hidden />
                        ) : (
                          <ExternalLink className="size-3" aria-hidden />
                        )}
                        {docLabel(doc)}
                      </button>
                    )
                  })}
                </span>
              </li>
            ))}
          </ul>
          {years.length > 6 ? (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="w-full border-t border-line px-3.5 py-2 text-left text-2xs font-medium text-ink-2 hover:bg-hover"
            >
              {showAll ? 'Show fewer years' : `Show all ${years.length} years`}
            </button>
          ) : null}
          {resources.length ? (
            <div className="flex flex-wrap gap-1.5 border-t border-line px-3.5 py-2.5">
              {resources.map((doc) => (
                <Button
                  key={doc.id}
                  size="sm"
                  variant="ghost"
                  disabled={(doc.added && Boolean(subject)) || busy.has(doc.id)}
                  icon={
                    doc.added ? (
                      <Check className="size-3.5" />
                    ) : doc.hasPdf && subject ? (
                      <Download className="size-3.5" />
                    ) : (
                      <ExternalLink className="size-3.5" />
                    )
                  }
                  onClick={() => void run([doc])}
                >
                  {KIND_LABEL[doc.kind]}
                  {doc.kind === 'aid' || doc.kind === 'sample' ? `: ${doc.title.slice(0, 40)}` : ''}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
