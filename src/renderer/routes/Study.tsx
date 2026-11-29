import { Link } from 'react-router'
import { useSharedStatus } from '@/features/shared/useSharedStatus'
import { useLive } from '@/lib/api'
import { call } from '@/lib/ipc'
import { STUDY_GROUPS } from '@/shell/nav'

/** One line on what each tool is for. */
const ABOUT: Record<string, string> = {
  '/exam': 'Find any VCAA question, with the examiner’s report',
  '/questions': 'Your question bank and the mistakes to fix',
  '/exam-builder': 'A printable practice exam, marked when you scan it back',
  '/drills': 'Command terms and explain-it-back practice',
  '/explain': 'A whiteboard lesson on any idea',
  '/notes': 'Notes in your own words',
  '/flashcards': 'Spaced review of what you need to remember',
  '/calculator': 'Scientific and graphing calculator',
  '/periodic-table': 'Elements, configurations and trends',
  '/data-book': 'The chemistry data book, searchable',
  '/formulas': 'Maths formula sheets',
  '/essay': 'Plan and write English essays with feedback',
  '/accounting': 'Journals, ledgers and reports',
  '/library': 'Your PDFs, papers and imported files',
  '/shared': 'Resources shared by friends and the community',
  '/results': 'Marks, SAC scores and what-ifs',
  '/timer': 'Focus sessions and study time',
}

/** Every study tool in one place, so the sidebar can stay short (D-059). */
export function Study() {
  const stats = useLive(['stats', 'flashcards', 'mistakes'], () => call('stats:summary'))
  const shared = useSharedStatus()
  const badge: Record<string, number> = {
    '/flashcards': stats.data?.dueCards ?? 0,
    '/questions': stats.data?.openMistakes ?? 0,
    '/shared': shared.data?.unread ?? 0,
  }
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[980px] px-8 py-10">
        <h1 className="text-[1.75rem] leading-9 font-semibold tracking-[-0.025em] text-ink">
          Study
        </h1>
        <p className="mt-1 text-[0.9375rem] text-ink-2">
          Every tool, grouped by what you want to do. You can also just ask in chat.
        </p>
        {STUDY_GROUPS.map((group) => (
          <section key={group.title} className="mt-9">
            <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-ink">
              {group.title}
            </h2>
            <p className="text-2xs text-ink-3">{group.blurb}</p>
            <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2.5">
              {group.items.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="flex h-full items-start gap-3 rounded-xl bg-surface p-3.5 shadow-pill transition-[transform,box-shadow] duration-150 ease-out hover:shadow-pop active:scale-[0.985]"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-blue-soft text-blue">
                      <item.icon className="size-[18px]" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 font-medium text-ink">
                        {item.label}
                        {badge[item.to] ? (
                          <span className="rounded-full bg-blue px-1.5 text-2xs font-medium text-white tabular-nums">
                            {badge[item.to]}
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block text-2xs leading-4 text-ink-3">
                        {ABOUT[item.to] ?? ''}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
