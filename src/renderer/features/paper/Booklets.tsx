import { useEffect, useMemo } from 'react'
import { Link } from 'react-router'
import { BookOpenCheck, FileText, FolderSync } from 'lucide-react'
import type { Paper, Source, Subject } from '@shared/models'
import { useLive, db, changed } from '@/lib/api'
import { syncPapers } from './data'

/**
 * A subject's Contour booklets (D-086), week by week: the blank booklet opens in the paper
 * workspace with every annotation tool, and its solutions or class annotations sit in the
 * Solutions tab beside it. Files arrive by importing them or linking the Drive folder.
 */
export function Booklets({ subject }: { subject: Subject }) {
  const sources = useLive(
    ['sources', 'library'],
    () => db.list('sources', { where: { subjectId: subject.id } }) as Promise<Source[]>,
    [subject.id],
  )
  const papers = useLive(
    ['papers'],
    () =>
      db.list('papers', {
        where: { subjectId: subject.id, grp: 'booklet' },
        orderBy: 'title',
      }) as Promise<Paper[]>,
    [subject.id],
  )

  useEffect(() => {
    if (!sources.data) return
    void syncPapers(subject, sources.data).then((made) => made && changed('papers'))
  }, [subject, sources.data])

  const weeks = useMemo(() => {
    const map = new Map<string, Paper[]>()
    for (const p of papers.data ?? []) {
      const week = /^\[([^\]]+)\]/.exec(p.title)?.[1] ?? '·'
      map.set(week, [...(map.get(week) ?? []), p])
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
  }, [papers.data])

  return (
    <div className="rounded-xl bg-surface ring-1 ring-line">
      {weeks.length === 0 ? (
        <div className="flex items-start gap-3 px-4 py-4 text-ink-2">
          <FolderSync className="mt-0.5 size-4 shrink-0 text-ink-3" />
          <p className="text-ui">
            Import your Contour PDFs (class booklets, homework, workshops and their solutions) or{' '}
            <Link to="/library" className="text-blue hover:underline">
              link the Drive folder
            </Link>{' '}
            to this subject. Each booklet pairs with its solutions automatically.
          </p>
        </div>
      ) : (
        weeks.map(([week, list]) => (
          <div key={week} className="border-b border-line px-4 py-2.5 last:border-b-0">
            <p className="mb-1.5 text-2xs font-semibold text-ink-3">Week {week}</p>
            <div className="flex flex-col gap-1">
              {list.map((p) => (
                <div key={p.id} className="flex items-center gap-2">
                  <FileText className="size-3.5 shrink-0 text-ink-3" />
                  <Link
                    to={`/paper/${p.id}`}
                    className="min-w-0 flex-1 truncate text-ui text-ink hover:underline"
                  >
                    {p.title.replace(/^\[[^\]]+\]\s*/, '')}
                  </Link>
                  {p.solutionsSourceId ? (
                    <Link
                      to={`/paper/${p.id}?view=solutions`}
                      className="flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-2xs font-medium text-success hover:brightness-95"
                    >
                      <BookOpenCheck className="size-3" /> Solutions
                    </Link>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  )
}
