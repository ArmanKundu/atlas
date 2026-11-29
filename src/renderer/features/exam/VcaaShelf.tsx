import { useState } from 'react'
import { Link } from 'react-router'
import { ArrowUpRight, Check } from 'lucide-react'
import { subjectKeyFor } from '@shared/papers'
import { VCAA_SUBJECT_NAMES } from '@shared/vcaa'
import { SubjectDot } from '@/design/Form'
import { SkeletonList } from '@/design/States'
import { useLive } from '@/lib/api'
import { useSubjects } from '@/lib/app-state'
import { cn } from '@/lib/cn'
import { call } from '@/lib/ipc'
import { useSetting } from '@/lib/settings'
import { VcaaLibrary } from './VcaaLibrary'

/**
 * The Shared library home's first shelf: every VCAA subject as a card with how many exams and
 * reports there are and how many are in the student's library. Opening a card lists its years.
 */
export function VcaaShelf() {
  const subjects = useSubjects()
  const overview = useLive(['sources'], () => call('vcaa:overview'))
  const [open, setOpen] = useState<string | null>(null)
  const [auto, setAuto] = useSetting<boolean>('vcaa.autoAdd', true)
  const state = overview.data?.state
  if (state === 'unavailable' || state === 'signedOut') return null

  const local = (key: string) => subjects.find((s) => subjectKeyFor(s.name) === key)
  const cards = overview.data?.subjects ?? []
  const opened = cards.find((c) => c.key === open)
  const openSubject = opened ? local(opened.key) : undefined

  return (
    <section>
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-[1.0625rem] font-semibold text-ink">VCAA exams and reports</h2>
          <p className="text-2xs text-ink-3">
            Every official past exam with its examiner&rsquo;s report, by subject.
          </p>
        </div>
        {state === 'ready' ? (
          <label className="flex shrink-0 items-center gap-2 text-2xs text-ink-2 select-none">
            <input
              type="checkbox"
              checked={auto}
              onChange={(e) => setAuto(e.target.checked)}
              className="size-3.5 accent-[var(--color-ink)]"
            />
            Add new papers to my subjects automatically
          </label>
        ) : null}
      </div>

      {overview.error ? (
        <p className="text-ink-3">Could not reach the VCAA library. {overview.error}</p>
      ) : null}
      {state === 'noAccess' ? (
        <p className="rounded-xl p-4 text-ink-2 ring-1 ring-line ring-inset">
          Your account is waiting for approval. The VCAA library opens once you are approved.
        </p>
      ) : null}
      {!overview.data && !overview.error ? <SkeletonList rows={2} /> : null}

      {state === 'ready' ? (
        <>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2.5">
            {cards.map((c) => {
              const mine = local(c.key)
              const total = c.exams + c.reports
              const done = mine && total > 0 && c.added >= total
              return (
                <li key={c.key}>
                  <button
                    type="button"
                    aria-expanded={open === c.key}
                    onClick={() => setOpen((o) => (o === c.key ? null : c.key))}
                    className={cn(
                      'flex h-full w-full flex-col rounded-[16px] p-3.5 text-left ring-1 ring-line transition-[transform,background-color] duration-150 ease-out ring-inset hover:bg-sunken active:scale-[0.985]',
                      open === c.key && 'bg-sunken ring-line-strong',
                    )}
                  >
                    <span className="flex items-center gap-2 font-medium text-ink">
                      {mine ? <SubjectDot colour={mine.colour} className="size-2" /> : null}
                      <span className="truncate">{VCAA_SUBJECT_NAMES[c.key] ?? c.key}</span>
                    </span>
                    <span className="mt-1 text-2xs text-ink-2 tabular-nums">
                      {c.exams} exams · {c.reports} reports
                    </span>
                    <span className="text-2xs text-ink-3 tabular-nums">
                      {c.from && c.to ? `${c.from}–${c.to}` : 'No papers yet'}
                    </span>
                    <span
                      className={cn(
                        'mt-2.5 inline-flex items-center gap-1 text-2xs font-medium',
                        done ? 'text-success' : 'text-ink-3',
                      )}
                    >
                      {done ? <Check className="size-3" aria-hidden /> : null}
                      {!mine
                        ? 'Not one of your subjects'
                        : done
                          ? 'All in your library'
                          : `${c.added} of ${total} in your library`}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>

          {opened ? (
            <div className="mt-3 rounded-[16px] p-4 ring-1 ring-line ring-inset">
              <div className="mb-1 flex items-center justify-between gap-3">
                <h3 className="font-semibold text-ink">{VCAA_SUBJECT_NAMES[opened.key]}</h3>
                {openSubject ? (
                  <Link
                    to={`/exam?subject=${openSubject.id}`}
                    className="inline-flex items-center gap-1 text-2xs font-medium text-ink-2 hover:text-ink"
                  >
                    Sit them on the Exam page
                    <ArrowUpRight className="size-3.5" aria-hidden />
                  </Link>
                ) : null}
              </div>
              <VcaaLibrary subject={openSubject} subjectKey={opened.key} title={null} />
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  )
}
