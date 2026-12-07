import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import {
  BookOpenCheck,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  NotebookPen,
  PenLine,
  Presentation,
  Sparkles,
} from 'lucide-react'
import {
  SLOT_LABEL,
  SLOT_ORDER,
  weekFolderName,
  weekFolders,
  type BookletSlot,
  type BookletWeekFolder,
} from '@shared/booklets'
import type { Paper, Source, Subject } from '@shared/models'
import { useToast } from '@/design/Toast'
import { useLive, db, changed } from '@/lib/api'
import { cn } from '@/lib/cn'
import { call } from '@/lib/ipc'
import { openPdf, closePdf } from '@/lib/pdf'
import { syncPapers } from './data'

/** The slots a normal week has; the welcome week only has its workbook. */
const WEEK_SLOTS: BookletSlot[] = SLOT_ORDER.filter((s) => s !== 'workbook')

const SLOT_ICON: Record<BookletSlot, typeof FileText> = {
  class: NotebookPen,
  annotations: PenLine,
  homework: BookOpenCheck,
  workshop: Presentation,
  workshopAnnotations: Sparkles,
  workbook: FileText,
}

/** Blank booklets in navy, solved copies in green: the two halves of a Contour week. */
const SLOT_TONE: Record<BookletSlot, string> = {
  class: 'bg-[#16305f] text-white',
  annotations: 'bg-[#1f7a4d] text-white',
  homework: 'bg-[#1f7a4d] text-white',
  workshop: 'bg-[#16305f] text-white',
  workshopAnnotations: 'bg-[#1f7a4d] text-white',
  workbook: 'bg-[#d79a45] text-white',
}

type File = { id: string; name: string; subjectId: string | null }

/** First-page pictures, kept for the session so reopening a folder is instant. */
const covers = new Map<string, Promise<string | null>>()

function coverOf(sourceId: string): Promise<string | null> {
  let hit = covers.get(sourceId)
  if (!hit) {
    hit = (async () => {
      const doc = await openPdf(await call('library:fileBytes', { sourceId }))
      try {
        const page = await doc.getPage(1)
        const view = page.getViewport({ scale: 1 })
        const scale = 360 / view.width
        const vp = page.getViewport({ scale })
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(vp.width)
        canvas.height = Math.round(vp.height)
        const ctx = canvas.getContext('2d')
        if (!ctx) return null
        await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise
        return canvas.toDataURL('image/jpeg', 0.8)
      } finally {
        void closePdf(doc)
      }
    })().catch(() => null)
    covers.set(sourceId, hit)
  }
  return hit
}

function Cover({ sourceId }: { sourceId: string }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void coverOf(sourceId).then((url) => live && setSrc(url))
    return () => {
      live = false
    }
  }, [sourceId])
  return src ? (
    <img src={src} alt="" className="size-full object-cover object-top" draggable={false} />
  ) : (
    <div className="size-full animate-pulse bg-sunken" />
  )
}

/** Where a file opens: the booklet's paper, on its own tab or the Solutions tab. */
function hrefFor(fileId: string, papers: Paper[]): string {
  const asPaper = papers.find((p) => p.paperSourceId === fileId)
  if (asPaper) return `/paper/${asPaper.id}`
  const asSolutions = papers.find((p) => p.solutionsSourceId === fileId)
  if (asSolutions) return `/paper/${asSolutions.id}?view=solutions`
  return `/viewer/${fileId}`
}

/**
 * A subject's Contour booklets (D-086, D-087), laid out like the Drive folder they come from:
 * one folder per week ("Week 1 - Thermochemistry") holding the class booklet, its annotations,
 * the homework solutions, the workshop and the workshop annotations. Each opens in the paper
 * workspace, where a question can be boxed and sent to the error logbook.
 */
export function Booklets({ subject }: { subject: Subject }) {
  const toast = useToast()
  const [open, setOpen] = useState<string | null>(null)
  const sources = useLive(
    ['sources', 'library'],
    () => db.list('sources', { where: { subjectId: subject.id } }) as Promise<Source[]>,
    [subject.id],
  )
  const papers = useLive(
    ['papers'],
    () =>
      db.list('papers', { where: { subjectId: subject.id, grp: 'booklet' } }) as Promise<Paper[]>,
    [subject.id],
  )

  useEffect(() => {
    if (!sources.data) return
    void syncPapers(subject, sources.data).then((made) => made && changed('papers'))
  }, [subject, sources.data])

  const folders = useMemo(() => {
    const files: File[] = (sources.data ?? [])
      .filter((s) => s.mime === 'application/pdf' && !s.originMissing)
      .map((s) => ({ id: s.id, name: s.fileName ?? s.title, subjectId: s.subjectId }))
    return weekFolders(files)
  }, [sources.data])

  const current = folders.find((f) => f.week === open) ?? null

  async function linkFolder() {
    const picked = await call('folders:pick')
    if (!picked.path) return
    await call('folders:link', { path: picked.path, subjectId: subject.id })
    changed('library')
    toast({
      tone: 'success',
      title: 'Folder linked',
      description: 'New booklets appear here as you add them.',
    })
  }

  return (
    <div className="rounded-2xl bg-surface p-4 ring-1 ring-line">
      <div className="mb-3 flex items-center gap-1.5 text-ui">
        <button
          type="button"
          onClick={() => setOpen(null)}
          className={cn(
            'flex items-center gap-1.5 rounded-md px-1.5 py-0.5 font-medium whitespace-nowrap',
            current ? 'text-ink-2 hover:bg-hover hover:text-ink' : 'text-ink',
          )}
        >
          <FolderOpen className="size-4 text-[#d79a45]" /> Contour booklets
        </button>
        {current ? (
          <>
            <ChevronRight className="size-3.5 text-ink-3" />
            <span className="truncate font-medium text-ink">{weekFolderName(current)}</span>
          </>
        ) : null}
        <button
          type="button"
          onClick={() => void linkFolder()}
          className="ml-auto flex items-center gap-1.5 rounded-full px-2.5 py-1 text-2xs font-medium text-ink-2 hover:bg-hover hover:text-ink"
          title="Link a folder of Contour PDFs to this subject"
        >
          <FolderPlus className="size-3.5" /> Link folder
        </button>
      </div>

      {folders.length === 0 ? (
        <button
          type="button"
          onClick={() => void linkFolder()}
          className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line-strong px-4 py-8 text-center transition hover:border-[#d79a45] hover:bg-[#fff9f1]"
        >
          <FolderPlus className="size-8 text-[#d79a45]" />
          <span className="text-body font-semibold text-ink">Link your Contour folder</span>
          <span className="max-w-md text-ui text-ink-2">
            Pick the folder with this subject&apos;s booklets (for example Downloads › Contour ›{' '}
            {subject.name}). Atlas sorts them into week folders and pairs each booklet with its
            annotations.
          </span>
        </button>
      ) : current ? (
        <WeekView folder={current} papers={papers.data ?? []} />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {folders.map((f) => (
            <FolderCard key={f.week} folder={f} onOpen={() => setOpen(f.week)} />
          ))}
        </div>
      )}
    </div>
  )
}

function FolderCard({ folder, onOpen }: { folder: BookletWeekFolder<File>; onOpen: () => void }) {
  const welcome = folder.week === '0'
  const have = folder.files.length
  const of = welcome ? 1 : WEEK_SLOTS.length
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex flex-col items-start gap-2 rounded-xl bg-sunken/60 p-3 text-left ring-1 ring-line transition hover:-translate-y-0.5 hover:bg-surface hover:shadow-md active:scale-[0.98]"
    >
      <div className="flex w-full items-center gap-2">
        <Folder className="size-7 fill-[#d79a45]/25 text-[#d79a45] transition group-hover:fill-[#d79a45]/40" />
        <span className="ml-auto rounded-full bg-surface px-2 py-0.5 text-2xs font-medium text-ink-3 ring-1 ring-line">
          {have}/{of}
        </span>
      </div>
      <span className="text-2xs font-bold tracking-wide text-[#d79a45] uppercase">
        Week {folder.week}
      </span>
      <span className="line-clamp-2 text-ui font-semibold text-ink">{folder.title}</span>
      {!welcome ? (
        <span className="flex gap-1">
          {WEEK_SLOTS.map((slot) => (
            <span
              key={slot}
              title={SLOT_LABEL[slot]}
              className={cn(
                'h-1.5 w-4 rounded-full',
                folder.files.some((f) => f.slot === slot)
                  ? SLOT_TONE[slot].split(' ')[0]
                  : 'bg-line',
              )}
            />
          ))}
        </span>
      ) : null}
    </button>
  )
}

function WeekView({ folder, papers }: { folder: BookletWeekFolder<File>; papers: Paper[] }) {
  const slots = folder.week === '0' ? folder.files.map((f) => f.slot) : WEEK_SLOTS
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {slots.map((slot) => {
        const hit = folder.files.find((f) => f.slot === slot)
        const Icon = SLOT_ICON[slot]
        if (!hit)
          return (
            <div
              key={slot}
              className="flex aspect-[3/4] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line p-3 text-center"
            >
              <Icon className="size-6 text-ink-4" />
              <span className="text-ui font-medium text-ink-3">{SLOT_LABEL[slot]}</span>
              <span className="text-2xs text-ink-4">Not in the folder yet</span>
            </div>
          )
        return (
          <Link
            key={slot}
            to={hrefFor(hit.file.id, papers)}
            className="group flex flex-col overflow-hidden rounded-xl bg-surface ring-1 ring-line transition hover:-translate-y-0.5 hover:shadow-lg active:scale-[0.98]"
          >
            <div className="relative aspect-[3/4] overflow-hidden bg-white">
              <Cover sourceId={hit.file.id} />
              <span
                className={cn(
                  'absolute top-2 left-2 flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-semibold shadow',
                  SLOT_TONE[slot],
                )}
              >
                <Icon className="size-3" /> {SLOT_LABEL[slot]}
              </span>
            </div>
            <span className="truncate px-2.5 py-2 text-2xs text-ink-2 group-hover:text-ink">
              {hit.file.name.replace(/\.pdf$/i, '')}
            </span>
          </Link>
        )
      })}
    </div>
  )
}
