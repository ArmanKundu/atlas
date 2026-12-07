import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import {
  BookMarked,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderSync,
  MoreHorizontal,
  MoveRight,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  COPY_LABEL,
  SECTION_LABEL,
  placeFiles,
  placeFolder,
  sortWeeks,
  weekTitle,
  type ContourCopy,
  type ContourFile,
  type ContourPlace,
  type ContourSection,
  type PlaceOverride,
} from '@shared/booklets'
import type { Paper, SearchHit, Source, Subject } from '@shared/models'
import { Button } from '@/design/Button'
import { Dialog } from '@/design/Dialog'
import { Field, Input, Select } from '@/design/Form'
import { Menu } from '@/design/Menu'
import { useToast } from '@/design/Toast'
import { processImportQueue } from '@/features/library/ingest'
import { useLive, db, changed } from '@/lib/api'
import { cn } from '@/lib/cn'
import { call } from '@/lib/ipc'
import { openPdf, closePdf } from '@/lib/pdf'
import { useSetting } from '@/lib/settings'
import { syncPapers } from './data'

type File = { id: string; name: string; subjectId: string | null }
type Placed = ContourFile<File>

/** Where the browser is: each level is one click deeper, like Drive. */
interface Path {
  area?: 'unit' | 'databook' | 'notes'
  unit?: 3 | 4
  week?: string
  section?: ContourSection
  copy?: ContourCopy
}

const NAVY = 'bg-[#16305f] text-white'
const GREEN = 'bg-[#1f7a4d] text-white'
const ORANGE = '#d79a45'

/* ---------- covers ---------- */

const covers = new Map<string, Promise<string | null>>()

function coverOf(sourceId: string): Promise<string | null> {
  let hit = covers.get(sourceId)
  if (!hit) {
    hit = (async () => {
      const doc = await openPdf(await call('library:fileBytes', { sourceId }))
      try {
        const page = await doc.getPage(1)
        const view = page.getViewport({ scale: 1 })
        const vp = page.getViewport({ scale: 360 / view.width })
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

/** Where a file opens: the booklet's paper (its Solutions tab for a solved copy) or the viewer. */
function hrefFor(fileId: string, papers: Paper[], page?: number | null): string {
  const at = page ? `page=${page}` : ''
  const asPaper = papers.find((p) => p.paperSourceId === fileId)
  if (asPaper) return `/paper/${asPaper.id}${at ? `?${at}` : ''}`
  const asSolutions = papers.find((p) => p.solutionsSourceId === fileId)
  if (asSolutions) return `/paper/${asSolutions.id}?view=solutions${at ? `&${at}` : ''}`
  return `/viewer/${fileId}`
}

const titleFor = (f: Placed, files: Placed[]): string =>
  f.place.unit && f.place.week ? weekTitle(files, f.place.unit, f.place.week) : ''

/**
 * A subject's Contour library (D-086…D-088), browsed like the Drive folder it comes from:
 * Unit 3, Unit 4, the data book and notes; each unit's weeks; each week's Class notes and
 * Workshops; each of those Blank and Annotated. Files arrive from the linked Google Drive folder
 * (live, no AI), by dropping them here, or by import; a sorted copy is kept beside the Drive
 * folder. Everything stays on this computer.
 */
export function Booklets({ subject }: { subject: Subject }) {
  const toast = useToast()
  const [path, setPath] = useState<Path>({})
  const [query, setQuery] = useState('')
  const [dragging, setDragging] = useState(false)
  const [moving, setMoving] = useState<Placed | null>(null)
  const replaceFor = useRef<Placed | null>(null)
  const replaceInput = useRef<HTMLInputElement>(null)
  const [overrides, setOverrides] = useSetting<Record<string, PlaceOverride>>(
    `contour.overrides.${subject.id}`,
    {},
  )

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
  const links = useLive(['folders'], () => call('folders:list'), [])
  const link = (links.data ?? []).find((l) => l.subjectId === subject.id) ?? null

  useEffect(() => {
    if (!sources.data) return
    void syncPapers(subject, sources.data).then((made) => made && changed('papers'))
  }, [subject, sources.data])

  const files = useMemo(() => {
    const list: File[] = (sources.data ?? [])
      .filter((s) => s.mime === 'application/pdf' && !s.originMissing)
      .map((s) => ({ id: s.id, name: s.fileName ?? s.title, subjectId: s.subjectId }))
    return placeFiles(list, overrides)
  }, [sources.data, overrides])

  // Keep the sorted copy beside the Drive folder up to date (copies only what is new).
  const [mirror, setMirror] = useState<string | null>(null)
  const runMirror = useRef<(announce: boolean) => Promise<void>>(async () => undefined)
  useEffect(() => {
    runMirror.current = async (announce: boolean) => {
      if (!link || !files.length) return
      const items = files.map((f) => ({
        sourceId: f.file.id,
        folder: placeFolder(f.place, titleFor(f, files)),
        name: /\.pdf$/i.test(f.file.name) ? f.file.name : `${f.file.name}.pdf`,
      }))
      try {
        const res = await call('contour:mirror', { linkId: link.id, items })
        setMirror(res.root)
        if (announce)
          toast({
            tone: 'success',
            title: res.copied
              ? `Copied ${res.copied} into the sorted folder`
              : 'The sorted folder is up to date',
            description: res.root,
          })
      } catch {
        // The Drive folder may be offline; the next change tries again.
      }
    }
  })
  const mirrorKey = `${link?.id ?? ''}|${files.map((f) => `${f.file.id}:${placeFolder(f.place, '')}`).join('|')}`
  useEffect(() => {
    const t = setTimeout(() => void runMirror.current(false), 1500)
    return () => clearTimeout(t)
  }, [mirrorKey])

  async function linkFolder() {
    const picked = await call('folders:pick')
    if (!picked.path) return
    await call('folders:link', { path: picked.path, subjectId: subject.id })
    changed('library')
    changed('folders')
    toast({
      tone: 'success',
      title: 'Folder linked',
      description: 'New files in it appear here as soon as Google Drive downloads them.',
    })
  }

  const leaf: ContourPlace | null =
    path.area === 'unit' && path.unit && path.week && path.section && path.copy
      ? {
          kind: 'booklet',
          unit: path.unit,
          week: path.week,
          section: path.section,
          copy: path.copy,
        }
      : path.area === 'databook' || path.area === 'notes'
        ? { kind: path.area, unit: null, week: null, section: null, copy: null }
        : null

  async function importHere(paths: string[]) {
    const rows = (await call('library:importPaths', { subjectId: subject.id, paths })) as {
      id: string
    }[]
    if (leaf && rows.length) {
      const next = { ...overrides }
      for (const r of rows) next[r.id] = leaf
      setOverrides(next)
    }
    changed('sources')
    void processImportQueue()
    toast({
      tone: 'success',
      title: rows.length === 1 ? 'Added 1 file' : `Added ${rows.length} files`,
      description: leaf ? 'Filed into this folder.' : 'Sorted by name into its week.',
    })
  }

  async function remove(f: Placed) {
    await call('library:remove', { sourceId: f.file.id })
    changed('sources')
    toast({ title: 'Removed from Atlas', description: 'Your Google Drive copy is untouched.' })
  }

  async function replaceWith(paths: string[]) {
    const old = replaceFor.current
    replaceFor.current = null
    if (!old || !paths.length) return
    const rows = (await call('library:importPaths', {
      subjectId: subject.id,
      paths: paths.slice(0, 1),
    })) as { id: string }[]
    const fresh = rows[0]
    if (!fresh) return
    setOverrides({ ...overrides, [fresh.id]: old.place })
    await call('library:remove', { sourceId: old.file.id })
    changed('sources')
    void processImportQueue()
    toast({
      tone: 'success',
      title: 'Replaced',
      description: 'The new file sits in the same folder.',
    })
  }

  const actions: Actions = (f) => ({
    onMove: () => setMoving(f),
    onReplace: () => {
      replaceFor.current = f
      replaceInput.current?.click()
    },
    onRemove: () => void remove(f),
  })

  return (
    <div
      className={cn(
        'relative rounded-2xl bg-surface p-4 ring-1 ring-line transition',
        dragging && 'ring-2 ring-[#d79a45]',
      )}
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes('Files')) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
        setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const paths = [...e.dataTransfer.files]
          .map((file) => window.atlas.pathForFile(file))
          .filter(Boolean)
        if (paths.length) void importHere(paths)
      }}
    >
      <input
        ref={replaceInput}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => {
          const paths = [...(e.target.files ?? [])].map((f) => window.atlas.pathForFile(f))
          e.target.value = ''
          void replaceWith(paths.filter(Boolean))
        }}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${subject.name} booklets: names, questions, any text…`}
            aria-label="Search booklets"
            className="pl-9"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-ink-3 hover:text-ink"
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => void linkFolder()}
          className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-2xs font-medium text-ink-2 ring-1 ring-line hover:bg-hover hover:text-ink"
          title="Link the Google Drive folder these come from"
        >
          <FolderPlus className="size-3.5" /> {link ? 'Change folder' : 'Link Drive folder'}
        </button>
      </div>

      {query.trim() ? (
        <SearchResults
          subjectId={subject.id}
          query={query.trim()}
          files={files}
          papers={papers.data ?? []}
        />
      ) : files.length === 0 ? (
        <button
          type="button"
          onClick={() => void linkFolder()}
          className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line-strong px-4 py-10 text-center transition hover:border-[#d79a45] hover:bg-[#fff9f1]"
        >
          <FolderPlus className="size-9 text-[#d79a45]" />
          <span className="text-body font-semibold text-ink">Link your Contour Drive folder</span>
          <span className="max-w-lg text-ui text-ink-2">
            Pick the {subject.name} folder in Google Drive (Drive for desktop). Atlas files every
            booklet into Unit › Week › Class notes or Workshops › Blank or Annotated, and keeps up
            as you add more. You can also drop PDFs right here.
          </span>
        </button>
      ) : (
        <>
          <Crumbs path={path} files={files} onGo={setPath} />
          <Browser
            path={path}
            files={files}
            papers={papers.data ?? []}
            onGo={setPath}
            actions={actions}
          />
        </>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-ink-3">
        <span className="flex items-center gap-1.5">
          <Upload className="size-3" /> Drop PDFs anywhere here
          {leaf ? ' to file them into this folder' : ''}
        </span>
        {link ? (
          <span className="flex items-center gap-1.5" title={link.path}>
            <FolderSync className="size-3" /> Syncing from {link.name}
          </span>
        ) : null}
        {mirror ? (
          <button
            type="button"
            onClick={() => void runMirror.current(true)}
            className="flex items-center gap-1.5 hover:text-ink"
            title={mirror}
          >
            <RefreshCw className="size-3" /> Sorted copy beside it in Drive
          </button>
        ) : null}
      </div>

      {dragging ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-2xl bg-[#fff9f1]/85 text-body font-semibold text-[#a26a1e]">
          <Upload className="mr-2 size-5" /> Drop to add{' '}
          {leaf ? 'to this folder' : 'and sort by name'}
        </div>
      ) : null}

      {moving ? (
        <MoveDialog
          file={moving}
          files={files}
          onClose={() => setMoving(null)}
          onSave={(place) => {
            setOverrides({ ...overrides, [moving.file.id]: place })
            setMoving(null)
          }}
        />
      ) : null}
    </div>
  )
}

/* ---------- navigation ---------- */

function Crumbs({ path, files, onGo }: { path: Path; files: Placed[]; onGo: (p: Path) => void }) {
  const parts: { label: string; to: Path }[] = []
  if (path.area === 'databook') parts.push({ label: 'Data book', to: path })
  if (path.area === 'notes') parts.push({ label: 'Notes', to: path })
  if (path.unit) parts.push({ label: `Unit ${path.unit}`, to: { area: 'unit', unit: path.unit } })
  if (path.unit && path.week) {
    const title = weekTitle(files, path.unit, path.week)
    parts.push({
      label: `Week ${path.week}${title ? ` - ${title}` : ''}`,
      to: { area: 'unit', unit: path.unit, week: path.week },
    })
  }
  if (path.section)
    parts.push({ label: SECTION_LABEL[path.section], to: { ...path, copy: undefined } })
  if (path.copy) parts.push({ label: COPY_LABEL[path.copy], to: path })
  return (
    <div className="mb-3 flex min-w-0 flex-wrap items-center gap-1 text-ui">
      <button
        type="button"
        onClick={() => onGo({})}
        className={cn(
          'flex items-center gap-1.5 rounded-md px-1.5 py-0.5 font-medium whitespace-nowrap',
          parts.length ? 'text-ink-2 hover:bg-hover hover:text-ink' : 'text-ink',
        )}
      >
        <FolderOpen className="size-4" style={{ color: ORANGE }} /> Contour
      </button>
      {parts.map((p, i) => (
        <span key={p.label} className="flex min-w-0 items-center gap-1">
          <ChevronRight className="size-3.5 shrink-0 text-ink-3" />
          <button
            type="button"
            onClick={() => onGo(p.to)}
            className={cn(
              'truncate rounded-md px-1.5 py-0.5',
              i === parts.length - 1
                ? 'font-medium text-ink'
                : 'text-ink-2 hover:bg-hover hover:text-ink',
            )}
          >
            {p.label}
          </button>
        </span>
      ))}
    </div>
  )
}

type Actions = (f: Placed) => { onMove: () => void; onReplace: () => void; onRemove: () => void }

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5'

function Browser({
  path,
  files,
  papers,
  onGo,
  actions,
}: {
  path: Path
  files: Placed[]
  papers: Paper[]
  onGo: (p: Path) => void
  actions: Actions
}) {
  if (!path.area) {
    const databook = files.filter((f) => f.place.kind === 'databook')
    const notes = files.filter((f) => f.place.kind === 'notes')
    const unit = (u: 3 | 4) => files.filter((f) => f.place.kind === 'booklet' && f.place.unit === u)
    const weeks = (u: 3 | 4) => new Set(unit(u).map((f) => f.place.week)).size
    const only = databook.length === 1 ? databook[0] : undefined
    return (
      <div className={GRID}>
        {([3, 4] as const).map((u) => (
          <FolderTile
            key={u}
            big
            label={`Unit ${u}`}
            sub={
              unit(u).length
                ? `${weeks(u)} week${weeks(u) === 1 ? '' : 's'} · ${unit(u).length} file${unit(u).length === 1 ? '' : 's'}`
                : 'Nothing yet'
            }
            onOpen={() => onGo({ area: 'unit', unit: u })}
          />
        ))}
        {only ? (
          <FileCard f={only} papers={papers} badge="Data book" tone={NAVY} actions={actions} />
        ) : (
          <FolderTile
            big
            label="Data book"
            sub={
              databook.length
                ? `${databook.length} file${databook.length === 1 ? '' : 's'}`
                : 'Drop the data book here'
            }
            onOpen={() => onGo({ area: 'databook' })}
          />
        )}
        <FolderTile
          big
          label="Notes"
          sub={
            notes.length
              ? `${notes.length} file${notes.length === 1 ? '' : 's'}`
              : 'Extra notes land here'
          }
          onOpen={() => onGo({ area: 'notes' })}
        />
      </div>
    )
  }

  if (path.area === 'databook' || path.area === 'notes') {
    const list = files.filter((f) => f.place.kind === path.area)
    return list.length ? (
      <div className={GRID}>
        {list.map((f) => (
          <FileCard key={f.file.id} f={f} papers={papers} actions={actions} />
        ))}
      </div>
    ) : (
      <Empty>Drop PDFs here to add them.</Empty>
    )
  }

  const unit = path.unit ?? 3
  const inUnit = files.filter((f) => f.place.kind === 'booklet' && f.place.unit === unit)

  if (!path.week) {
    const weeks = [...new Set(inUnit.map((f) => f.place.week ?? '?'))].sort(sortWeeks)
    return weeks.length ? (
      <div className={GRID}>
        {weeks.map((w) => {
          const inWeek = inUnit.filter((f) => f.place.week === w)
          const title = weekTitle(files, unit, w)
          return (
            <FolderTile
              key={w}
              eyebrow={`Week ${w}`}
              label={title || 'Untitled week'}
              sub={`${inWeek.length} file${inWeek.length === 1 ? '' : 's'}`}
              dots={(['class', 'workshop'] as const).flatMap((s) =>
                (['blank', 'annotated'] as const).map((c) => ({
                  on: inWeek.some((f) => f.place.section === s && f.place.copy === c),
                  tone: c === 'blank' ? 'bg-[#16305f]' : 'bg-[#1f7a4d]',
                  title: `${SECTION_LABEL[s]} · ${COPY_LABEL[c]}`,
                })),
              )}
              onOpen={() => onGo({ area: 'unit', unit, week: w })}
            />
          )
        })}
      </div>
    ) : (
      <Empty>No Unit {unit} booklets yet.</Empty>
    )
  }

  const inWeek = inUnit.filter((f) => f.place.week === path.week)

  if (!path.section) {
    return (
      <div className={GRID}>
        {(['class', 'workshop'] as const).map((s) => {
          const list = inWeek.filter((f) => f.place.section === s)
          const blank = list.filter((f) => f.place.copy === 'blank').length
          return (
            <FolderTile
              key={s}
              big
              label={SECTION_LABEL[s]}
              sub={`${blank} blank · ${list.length - blank} annotated`}
              onOpen={() => onGo({ ...path, section: s })}
            />
          )
        })}
      </div>
    )
  }

  const inSection = inWeek.filter((f) => f.place.section === path.section)

  if (!path.copy) {
    return (
      <div className={GRID}>
        {(['blank', 'annotated'] as const).map((c) => {
          const n = inSection.filter((f) => f.place.copy === c).length
          return (
            <FolderTile
              key={c}
              big
              label={COPY_LABEL[c]}
              sub={`${n} file${n === 1 ? '' : 's'}`}
              tint={c === 'annotated' ? '#1f7a4d' : undefined}
              onOpen={() => onGo({ ...path, copy: c })}
            />
          )
        })}
      </div>
    )
  }

  const copy = path.copy
  const list = inSection.filter((f) => f.place.copy === copy)
  return list.length ? (
    <div className={GRID}>
      {list.map((f) => (
        <FileCard
          key={f.file.id}
          f={f}
          papers={papers}
          tone={copy === 'annotated' ? GREEN : NAVY}
          badge={
            f.guess?.kind === 'homework'
              ? 'Homework solutions'
              : `${path.section === 'workshop' ? 'Workshop' : 'Class'} · ${COPY_LABEL[copy]}`
          }
          actions={actions}
        />
      ))}
    </div>
  ) : (
    <Empty>Nothing here yet. Drop the PDF here, or it arrives from Drive.</Empty>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border-2 border-dashed border-line px-4 py-10 text-center text-ui text-ink-3">
      {children}
    </div>
  )
}

function FolderTile({
  label,
  sub,
  eyebrow,
  big,
  tint = ORANGE,
  dots,
  onOpen,
}: {
  label: string
  sub: string
  eyebrow?: string
  big?: boolean
  tint?: string
  dots?: { on: boolean; tone: string; title: string }[]
  onOpen: () => void
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex flex-col items-start gap-1.5 rounded-xl bg-sunken/60 p-3 text-left ring-1 ring-line transition hover:-translate-y-0.5 hover:bg-surface hover:shadow-md active:scale-[0.98]"
    >
      <Folder
        className={cn(big ? 'size-9' : 'size-7', 'transition group-hover:scale-105')}
        style={{ color: tint, fill: `${tint}33` }}
      />
      {eyebrow ? (
        <span className="text-2xs font-bold tracking-wide uppercase" style={{ color: tint }}>
          {eyebrow}
        </span>
      ) : null}
      <span className={cn('line-clamp-2 font-semibold text-ink', big ? 'text-body' : 'text-ui')}>
        {label}
      </span>
      <span className="text-2xs text-ink-3">{sub}</span>
      {dots ? (
        <span className="mt-0.5 flex gap-1">
          {dots.map((d) => (
            <span
              key={d.title}
              title={d.title}
              className={cn('h-1.5 w-4 rounded-full', d.on ? d.tone : 'bg-line')}
            />
          ))}
        </span>
      ) : null}
    </button>
  )
}

function FileCard({
  f,
  papers,
  badge,
  tone = NAVY,
  actions,
}: {
  f: Placed
  papers: Paper[]
  badge?: string
  tone?: string
  actions: Actions
}) {
  const a = actions(f)
  const name = f.file.name.replace(/\.pdf$/i, '')
  return (
    <div className="group relative flex flex-col overflow-hidden rounded-xl bg-surface ring-1 ring-line transition hover:-translate-y-0.5 hover:shadow-lg">
      <Link
        to={hrefFor(f.file.id, papers)}
        className="relative block aspect-[3/4] overflow-hidden bg-white"
      >
        <Cover sourceId={f.file.id} />
        {badge ? (
          <span
            className={cn(
              'absolute top-2 left-2 max-w-[85%] truncate rounded-full px-2 py-0.5 text-2xs font-semibold shadow',
              tone,
            )}
          >
            {badge}
          </span>
        ) : null}
        <span className="absolute right-2 bottom-2 left-2 flex items-center justify-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-2xs font-medium text-white opacity-0 transition group-hover:opacity-100">
          <BookMarked className="size-3" /> Box a question to log it
        </span>
      </Link>
      <div className="flex items-center gap-1 px-2.5 py-1.5">
        <FileText className="size-3.5 shrink-0 text-ink-3" />
        <span className="min-w-0 flex-1 truncate text-2xs text-ink-2" title={name}>
          {name}
        </span>
        <Menu
          trigger={
            <button
              type="button"
              aria-label={`More for ${name}`}
              className="rounded-md p-1 text-ink-3 hover:bg-hover hover:text-ink"
            >
              <MoreHorizontal className="size-4" />
            </button>
          }
          items={[
            {
              label: 'Move to another folder…',
              icon: <MoveRight className="size-4" />,
              onSelect: a.onMove,
            },
            {
              label: 'Replace with another PDF…',
              icon: <RefreshCw className="size-4" />,
              onSelect: a.onReplace,
            },
            {
              label: 'Remove from Atlas',
              icon: <Trash2 className="size-4" />,
              onSelect: a.onRemove,
            },
          ]}
        />
      </div>
    </div>
  )
}

/* ---------- move ---------- */

function MoveDialog({
  file,
  files,
  onClose,
  onSave,
}: {
  file: Placed
  files: Placed[]
  onClose: () => void
  onSave: (place: ContourPlace) => void
}) {
  const [place, setPlace] = useState<ContourPlace>({
    ...file.place,
    unit: file.place.unit ?? 3,
    week: file.place.week ?? '1',
    section: file.place.section ?? 'class',
    copy: file.place.copy ?? 'blank',
  })
  const weeks = [
    ...new Set(files.filter((f) => f.place.kind === 'booklet').map((f) => f.place.week ?? '1')),
  ].sort(sortWeeks)
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Move to another folder"
      description={file.file.name}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onSave(place)}>
            Move
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Goes in">
          <Select
            value={place.kind}
            onChange={(e) => setPlace({ ...place, kind: e.target.value as ContourPlace['kind'] })}
          >
            <option value="booklet">A unit&apos;s week</option>
            <option value="databook">Data book</option>
            <option value="notes">Notes</option>
          </Select>
        </Field>
        {place.kind === 'booklet' ? (
          <>
            <Field label="Unit">
              <Select
                value={String(place.unit)}
                onChange={(e) => setPlace({ ...place, unit: Number(e.target.value) as 3 | 4 })}
              >
                <option value="3">Unit 3</option>
                <option value="4">Unit 4</option>
              </Select>
            </Field>
            <Field label="Week">
              <Input
                list="contour-weeks"
                value={place.week ?? ''}
                onChange={(e) => setPlace({ ...place, week: e.target.value.trim() || '1' })}
              />
              <datalist id="contour-weeks">
                {weeks.map((w) => (
                  <option key={w} value={w} />
                ))}
              </datalist>
            </Field>
            <Field label="Folder">
              <Select
                value={place.section ?? 'class'}
                onChange={(e) => setPlace({ ...place, section: e.target.value as ContourSection })}
              >
                <option value="class">Class notes</option>
                <option value="workshop">Workshops</option>
              </Select>
            </Field>
            <Field label="Copy">
              <Select
                value={place.copy ?? 'blank'}
                onChange={(e) => setPlace({ ...place, copy: e.target.value as ContourCopy })}
              >
                <option value="blank">Blank</option>
                <option value="annotated">Annotated</option>
              </Select>
            </Field>
          </>
        ) : null}
      </div>
    </Dialog>
  )
}

/* ---------- search ---------- */

/** A search snippet with its matches ([[…]] from the database) shown as marks, as plain text. */
function Snippet({ text }: { text: string }) {
  const parts = text.split(/(\[\[[^\]]*\]\])/g)
  return (
    <span className="line-clamp-2 text-2xs text-ink-2">
      {parts.map((p, i) =>
        p.startsWith('[[') ? (
          <mark key={i} className="rounded bg-[#ffe9b8] px-0.5 text-ink">
            {p.slice(2, -2)}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </span>
  )
}

function SearchResults({
  subjectId,
  query,
  files,
  papers,
}: {
  subjectId: string
  query: string
  files: Placed[]
  papers: Paper[]
}) {
  const [hits, setHits] = useState<{ query: string; list: SearchHit[] } | null>(null)
  useEffect(() => {
    let live = true
    const t = setTimeout(() => {
      void call('search:query', { query, subjectId, limit: 60 })
        .then((list) => live && setHits({ query, list }))
        .catch(() => live && setHits({ query, list: [] }))
    }, 200)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [query, subjectId])

  const ids = new Set(files.map((f) => f.file.id))
  const byId = new Map(files.map((f) => [f.file.id, f]))
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const named = files.filter((f) => words.every((w) => f.file.name.toLowerCase().includes(w)))
  const ready = hits?.query === query
  const inside = ready ? hits.list.filter((h) => h.sourceId && ids.has(h.sourceId)) : []

  return (
    <div className="flex flex-col gap-4">
      {named.length ? (
        <div>
          <p className="mb-1.5 text-2xs font-semibold text-ink-3">Files</p>
          <div className="flex flex-col">
            {named.slice(0, 20).map((f) => (
              <Link
                key={f.file.id}
                to={hrefFor(f.file.id, papers)}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-hover"
              >
                <FileText className="size-4 shrink-0 text-ink-3" />
                <span className="min-w-0 flex-1 truncate text-ui text-ink">{f.file.name}</span>
                <span className="truncate text-2xs text-ink-3">
                  {placeFolder(f.place, titleFor(f, files))}
                </span>
              </Link>
            ))}
          </div>
        </div>
      ) : null}
      <div>
        <p className="mb-1.5 text-2xs font-semibold text-ink-3">Inside the booklets</p>
        {!ready ? (
          <p className="px-2 text-ui text-ink-3">Searching…</p>
        ) : inside.length === 0 ? (
          <p className="px-2 text-ui text-ink-3">
            No matches in the text yet. New PDFs become searchable a moment after they arrive.
          </p>
        ) : (
          <div className="flex flex-col">
            {inside.slice(0, 40).map((h) => {
              const f = h.sourceId ? byId.get(h.sourceId) : undefined
              return (
                <Link
                  key={`${h.type}-${h.id}`}
                  to={h.sourceId ? hrefFor(h.sourceId, papers, h.page) : '#'}
                  className="flex flex-col gap-0.5 rounded-lg px-2 py-1.5 hover:bg-hover"
                >
                  <span className="flex items-center gap-2 text-ui text-ink">
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {f?.file.name.replace(/\.pdf$/i, '') ?? h.title}
                    </span>
                    {h.type === 'question' ? (
                      <span className="rounded-full bg-blue-soft px-1.5 text-2xs text-blue">
                        Question
                      </span>
                    ) : null}
                    {h.page ? <span className="text-2xs text-ink-3">p. {h.page}</span> : null}
                  </span>
                  <Snippet text={h.snippet} />
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
