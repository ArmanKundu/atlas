import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import {
  ArrowLeft,
  BookMarked,
  ChevronRight,
  ExternalLink,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderSync,
  MoreHorizontal,
  MoveRight,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  COPY_LABEL,
  SECTION_COPIES,
  SECTION_LABEL,
  groupBooklets,
  placeFiles,
  placeFolder,
  placeFromPath,
  sortWeeks,
  weekTitle,
  type ContourCopy,
  type ContourFile,
  type ContourPlace,
  type ContourSection,
  type PlaceOverride,
  type PlacedBooklet,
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
import { AddBooklets } from './AddBooklets'
import { syncPapers } from './data'

type File = { id: string; name: string; subjectId: string | null; path?: string | null }
type Placed = ContourFile<File>
type Booklet = PlacedBooklet<File>

/** Where the browser is: Contour › Unit › Week, like the Drive folder (D-090). */
interface Path {
  area?: 'unit' | 'databook' | 'notes'
  unit?: 3 | 4
  week?: string
}

const NAVY = 'bg-[#16305f] text-white'
const ORANGE = '#d79a45'

const COPY_TONE: Record<ContourCopy, string> = {
  blank: 'bg-[#16305f]',
  homework: 'bg-[#b7791f]',
  tutor: 'bg-[#5b4bb7]',
  mine: 'bg-[#1f7a4d]',
}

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

/** Where a file opens: its booklet's paper on the copy's tab, or the plain viewer. */
function hrefFor(
  fileId: string,
  papers: Paper[],
  mine: Record<string, string>,
  page?: number | null,
): string {
  const at = page ? `page=${page}` : ''
  const open = (p: Paper, view: string) => `/paper/${p.id}?view=${view}${at ? `&${at}` : ''}`
  for (const p of papers) {
    if (p.solutionsSourceId === fileId) return open(p, 'solutions')
    if (p.aidSourceId === fileId) return open(p, p.grp === 'booklet' ? 'tutor' : 'paper')
    if (mine[p.id] === fileId) return open(p, 'mine')
  }
  const asPaper = papers.find((p) => p.paperSourceId === fileId)
  if (asPaper) return open(asPaper, 'paper')
  return `/viewer/${fileId}`
}

const titleFor = (f: Placed, files: Placed[]): string =>
  f.place.unit && f.place.week ? weekTitle(files, f.place.unit, f.place.week) : ''

const pdfName = (name: string): string => name.replace(/(\.pdf)+$/i, '')

/**
 * A subject's Contour library (D-086…D-090), browsed like a Drive folder: Unit 3, Unit 4, the
 * data book and notes; each unit's weeks; in each week one card per booklet with its copies
 * (Blank, Homework solutions, Tutor, Mine), each opened, updated or deleted from its row. Files
 * come from dropping them here, a copy's Add button, or a linked Google Drive folder. Atlas keeps
 * its own copy of every file, so the original can be deleted from the Mac afterwards.
 */
export function Booklets({ subject }: { subject: Subject }) {
  const toast = useToast()
  const [path, setPath] = useState<Path>({})
  const [query, setQuery] = useState('')
  const [dragging, setDragging] = useState(false)
  const [moving, setMoving] = useState<Placed | null>(null)
  const [removing, setRemoving] = useState<{ file: File; label: string } | null>(null)
  /** The "Add a week" dialog, with any files dropped before it opened. */
  const [adding, setAdding] = useState<{ seed?: string[] } | null>(null)
  /** What the hidden file picker is for: a new copy in a slot, or a replacement. */
  const picking = useRef<
    | { mode: 'add'; place: ContourPlace }
    | { mode: 'replace'; file: File; place: ContourPlace }
    | null
  >(null)
  const picker = useRef<HTMLInputElement>(null)
  const [overrides, setOverrides, overridesLoaded] = useSetting<Record<string, PlaceOverride>>(
    `contour.overrides.${subject.id}`,
    {},
  )
  /** Week folders made by hand before anything is in them: "3|5". */
  const [madeWeeks, setMadeWeeks] = useSetting<string[]>(`contour.weeks.${subject.id}`, [])
  // Re-read whenever papers change: syncing the booklets writes "My paper" alongside them.
  const mineSetting = useLive(['papers'], () => call('settings:get', { key: 'paper.mine' }), [])
  const mine = (mineSetting.data ?? {}) as Record<string, string>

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

  // The linked Contour folder plus every file added or filed here (each carries an override,
  // even an empty one), so nothing drops out if the Drive folder is unlinked.
  const files = useMemo(() => {
    const root = link?.path ?? null
    const list: File[] = (sources.data ?? [])
      .filter(
        (s) =>
          s.mime === 'application/pdf' &&
          !s.originMissing &&
          ((link && s.linkId === link.id) || s.id in overrides),
      )
      .map((s) => ({
        id: s.id,
        name: s.fileName ?? s.title,
        subjectId: s.subjectId,
        path: root && s.originPath?.startsWith(root) ? s.originPath.slice(root.length + 1) : null,
      }))
    return placeFiles(list, overrides)
  }, [sources.data, overrides, link])

  // Remember linked files (and what their Drive folders said) so they stay after an unlink.
  useEffect(() => {
    if (!overridesLoaded) return
    const fresh = files.filter((f) => !(f.file.id in overrides))
    if (!fresh.length) return
    const next = { ...overrides }
    for (const f of fresh) next[f.file.id] = placeFromPath(f.file.path)
    setOverrides(next)
  }, [files, overrides, overridesLoaded, setOverrides])

  const booklets = useMemo(() => groupBooklets(files), [files])
  const weeksByUnit = useMemo(() => {
    const of = (u: 3 | 4) =>
      [
        ...new Set([
          ...booklets.filter((b) => b.unit === u).map((b) => b.week),
          ...madeWeeks.filter((k) => k.startsWith(`${u}|`)).map((k) => k.split('|')[1] ?? '1'),
        ]),
      ].sort(sortWeeks)
    return { 3: of(3), 4: of(4) } as Record<3 | 4, string[]>
  }, [booklets, madeWeeks])

  // Each booklet opens as one paper with a tab per copy (D-090).
  const bookletsKey = JSON.stringify(
    booklets.map((b) => [b.title, ...Object.entries(b.copies).map(([k, f]) => `${k}:${f?.id}`)]),
  )
  useEffect(() => {
    if (!sources.data) return
    void syncPapers(subject, sources.data, booklets).then((made) => made && changed('papers'))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-syncs only when the booklets change
  }, [subject, bookletsKey])

  // Drive keeps files "online-only" until something reads them; fetch them so they can sort.
  const fetching = useRef(new Set<string>())
  useEffect(() => {
    if (!link || link.syncing || !link.onlineOnly || fetching.current.has(link.id)) return
    fetching.current.add(link.id)
    void call('folders:download', { id: link.id })
      .catch(() => undefined)
      .finally(() => fetching.current.delete(link.id))
  }, [link])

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

  async function unlinkFolder() {
    if (!link) return
    await call('folders:unlink', { id: link.id })
    changed('library')
    changed('folders')
    toast({
      title: 'Stopped syncing from Google Drive',
      description: 'Every booklet stays here. Add new ones by dropping them in.',
    })
  }

  /** The folder dropped files land in, from where the browser is. */
  const here: PlaceOverride | null =
    path.area === 'unit' && path.unit
      ? { kind: 'booklet', unit: path.unit, ...(path.week ? { week: path.week } : {}) }
      : path.area === 'databook' || path.area === 'notes'
        ? { kind: path.area, unit: null, week: null, section: null, copy: null }
        : null

  async function importFiles(paths: string[], place: PlaceOverride | null) {
    const rows = (await call('library:importPaths', { subjectId: subject.id, paths })) as {
      id: string
    }[]
    if (!rows.length) return []
    // An empty override still marks the file as part of this library (sorted by its name).
    const next = { ...overrides }
    for (const r of rows) next[r.id] = place ?? {}
    setOverrides(next)
    changed('sources')
    void processImportQueue()
    return rows
  }

  async function dropHere(paths: string[]) {
    const rows = await importFiles(paths, here)
    if (!rows.length) return
    toast({
      tone: 'success',
      title: rows.length === 1 ? 'Added 1 file' : `Added ${rows.length} files`,
      description: path.week
        ? `Filed into Week ${path.week}; the name says which booklet and copy.`
        : 'Sorted by name into its week. Atlas keeps its own copy: the original can go.',
    })
  }

  /** Adds a week's files from the "Add a week" dialog, each into the slot it was given. */
  async function addMany(items: { path: string; place: ContourPlace }[]) {
    const next = { ...overrides }
    let added = 0
    // One file failing (e.g. an online-only Google Drive file while Drive is paused) must not
    // lose the others: each is imported on its own and failures are listed at the end.
    const failed: string[] = []
    for (const item of items) {
      try {
        const rows = (await call('library:importPaths', {
          subjectId: subject.id,
          paths: [item.path],
        })) as { id: string }[]
        for (const r of rows) {
          next[r.id] = item.place
          added++
        }
      } catch {
        failed.push(item.path.split(/[/\\]/).pop() ?? item.path)
      }
    }
    setOverrides(next)
    const first = items[0]?.place
    if (first?.unit && first.week) {
      setMadeWeeks([...new Set([...madeWeeks, `${first.unit}|${first.week}`])])
      setPath({ area: 'unit', unit: first.unit, week: first.week })
    }
    changed('sources')
    void processImportQueue()
    toast({
      tone: 'success',
      title: `Added ${added} file${added === 1 ? '' : 's'}`,
      description: 'Atlas keeps its own copy, so you can delete the originals from your Mac.',
    })
    if (failed.length) {
      toast({
        tone: 'info',
        title: `Couldn't add ${failed.length} file${failed.length === 1 ? '' : 's'}`,
        description: `${failed.join(', ')}. If they are in Google Drive, make sure Drive is running (not paused) or download them first, then add them again.`,
      })
    }
  }

  /** Points the booklet's paper (and "My paper") at the new file before the old one goes. */
  async function swapInPapers(oldId: string, newId: string) {
    for (const p of papers.data ?? []) {
      const patch: Partial<Paper> = {}
      if (p.paperSourceId === oldId) patch.paperSourceId = newId
      if (p.solutionsSourceId === oldId) patch.solutionsSourceId = newId
      if (p.aidSourceId === oldId) patch.aidSourceId = newId
      if (Object.keys(patch).length) await db.update('papers', p.id, patch)
    }
    const map = ((await call('settings:get', { key: 'paper.mine' })) ?? {}) as Record<
      string,
      string
    >
    const keys = Object.keys(map).filter((k) => map[k] === oldId)
    if (keys.length) {
      for (const k of keys) map[k] = newId
      await call('settings:set', { key: 'paper.mine', value: map })
    }
  }

  async function picked(paths: string[]) {
    const job = picking.current
    picking.current = null
    if (!job || !paths.length) return
    if (job.mode === 'add') {
      const rows = await importFiles(paths.slice(0, 1), job.place)
      if (rows.length)
        toast({
          tone: 'success',
          title: `Added the ${COPY_LABEL[job.place.copy ?? 'blank'].toLowerCase()} copy`,
        })
      return
    }
    await replaceFile(job.file, job.place, paths)
  }

  async function replaceFile(file: File, place: ContourPlace, paths: string[]) {
    const rows = await importFiles(paths.slice(0, 1), place)
    const fresh = rows[0]
    if (!fresh || fresh.id === file.id) return
    await swapInPapers(file.id, fresh.id)
    await call('library:remove', { sourceId: file.id })
    const next = Object.fromEntries(Object.entries(overrides).filter(([k]) => k !== file.id))
    setOverrides({ ...next, [fresh.id]: place })
    changed('sources')
    changed('papers')
    toast({
      tone: 'success',
      title: 'Updated',
      description: 'The new version took its place, on the same tab.',
    })
  }

  function pick(job: NonNullable<typeof picking.current>) {
    picking.current = job
    picker.current?.click()
  }

  async function remove(file: File) {
    await call('library:remove', { sourceId: file.id })
    setOverrides(Object.fromEntries(Object.entries(overrides).filter(([k]) => k !== file.id)))
    changed('sources')
    toast({
      title: 'Deleted from Atlas',
      description: link ? 'Any Google Drive copy is untouched.' : undefined,
    })
  }

  function addWeek(unit: 3 | 4) {
    const used = [
      ...files.filter((f) => f.place.unit === unit).map((f) => f.place.week ?? ''),
      ...madeWeeks.filter((k) => k.startsWith(`${unit}|`)).map((k) => k.split('|')[1] ?? ''),
    ]
    const n = Math.max(0, ...used.map((w) => Math.floor(Number(w)) || 0)) + 1
    setMadeWeeks([...madeWeeks, `${unit}|${n}`])
    setPath({ area: 'unit', unit, week: String(n) })
  }

  function removeWeek(unit: 3 | 4, week: string) {
    setMadeWeeks(madeWeeks.filter((k) => k !== `${unit}|${week}`))
    setPath({ area: 'unit', unit })
  }

  const ops: Ops = {
    open: (fileId, page) => hrefFor(fileId, papers.data ?? [], mine, page),
    add: (place) => pick({ mode: 'add', place }),
    replace: (file, place) => pick({ mode: 'replace', file, place }),
    replaceWith: (file, place, paths) => void replaceFile(file, place, paths),
    remove: (file, label) => setRemoving({ file, label }),
    move: (f) => setMoving(f),
    drop: (paths, place) =>
      void importFiles(paths.slice(0, 1), place).then(
        (rows) =>
          rows.length &&
          toast({
            tone: 'success',
            title: `Added the ${COPY_LABEL[place.copy ?? 'blank'].toLowerCase()} copy`,
          }),
      ),
  }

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
        if (!paths.length) return
        if (path.area === 'databook' || path.area === 'notes') void dropHere(paths)
        else setAdding({ seed: paths })
      }}
    >
      <input
        ref={picker}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => {
          const paths = [...(e.target.files ?? [])].map((f) => window.atlas.pathForFile(f))
          e.target.value = ''
          void picked(paths.filter(Boolean))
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
        <Button
          variant="primary"
          icon={<Upload className="size-4" />}
          onClick={() => setAdding({})}
        >
          Add a week&apos;s PDFs
        </Button>
        <Menu
          trigger={
            <button
              type="button"
              className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-2xs font-medium text-ink-2 ring-1 ring-line hover:bg-hover hover:text-ink"
              title="Sync from a Google Drive folder (optional)"
            >
              <FolderSync className="size-3.5" /> {link ? 'Drive: on' : 'Google Drive'}
            </button>
          }
          items={[
            {
              label: link ? 'Link a different Drive folder…' : 'Sync from a Drive folder…',
              icon: <FolderPlus className="size-4" />,
              onSelect: () => void linkFolder(),
            },
            ...(link
              ? [
                  {
                    label: 'Stop syncing from Drive',
                    icon: <X className="size-4" />,
                    onSelect: () => void unlinkFolder(),
                  },
                ]
              : []),
          ]}
        />
      </div>

      {query.trim() ? (
        <SearchResults subjectId={subject.id} query={query.trim()} files={files} open={ops.open} />
      ) : (
        <>
          <Crumbs path={path} files={files} onGo={setPath} />
          <Browser
            path={path}
            files={files}
            booklets={booklets}
            madeWeeks={madeWeeks}
            onGo={setPath}
            onAddWeek={addWeek}
            onRemoveWeek={removeWeek}
            ops={ops}
          />
        </>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-ink-3">
        <span className="flex items-center gap-1.5">
          <Upload className="size-3" /> Drop PDFs anywhere here
          {path.week ? ` to file them into Week ${path.week}` : ' to sort them by name'}
        </span>
        <span>Atlas keeps its own copy, so you can delete the original from your Mac.</span>
        {link ? (
          <span className="flex items-center gap-1.5" title={link.path}>
            <FolderSync className="size-3" />
            {link.onlineOnly
              ? `Waiting on Google Drive: ${link.onlineOnly} file${link.onlineOnly === 1 ? ' is' : 's are'} still only online (Drive paused or slow). Add them by hand instead, or stop syncing from Drive.`
              : `Also syncing from ${link.name}`}
          </span>
        ) : null}
      </div>

      {dragging ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-2xl bg-[#fff9f1]/85 text-body font-semibold text-[#a26a1e]">
          <Upload className="mr-2 size-5" /> Drop to add{' '}
          {path.week ? `to Week ${path.week}` : 'and sort by name'}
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

      {adding ? (
        <AddBooklets
          initial={{
            unit: path.unit ?? 3,
            week: path.week ?? weeksByUnit[path.unit ?? 3].at(-1) ?? '1',
          }}
          weeks={weeksByUnit}
          seed={adding.seed}
          startAt={path.week ? 1 : 0}
          onClose={() => setAdding(null)}
          onAdd={addMany}
        />
      ) : null}

      {removing ? (
        <Dialog
          open
          onOpenChange={(o) => !o && setRemoving(null)}
          title={`Delete the ${removing.label} copy?`}
          description={pdfName(removing.file.name)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setRemoving(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  void remove(removing.file)
                  setRemoving(null)
                }}
              >
                Delete
              </Button>
            </>
          }
        >
          <p className="text-ui text-ink-2">
            Atlas removes its copy and any boxes or notes on it. Files in Google Drive or on your
            Mac are not touched.
          </p>
        </Dialog>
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
    parts.push({ label: `Week ${path.week}${title ? ` - ${title}` : ''}`, to: path })
  }
  const up = parts.length > 1 ? parts[parts.length - 2]?.to : {}
  return (
    <div className="mb-3 flex min-w-0 flex-wrap items-center gap-1 text-ui">
      {parts.length && up ? (
        <button
          type="button"
          onClick={() => onGo(up)}
          aria-label="Back"
          title="Back"
          className="mr-1 flex items-center gap-1 rounded-full border border-line px-2.5 py-1 font-medium text-ink-2 hover:bg-hover hover:text-ink"
        >
          <ArrowLeft className="size-3.5" /> Back
        </button>
      ) : null}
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

interface Ops {
  open: (fileId: string, page?: number | null) => string
  add: (place: ContourPlace) => void
  replace: (file: File, place: ContourPlace) => void
  replaceWith: (file: File, place: ContourPlace, paths: string[]) => void
  remove: (file: File, label: string) => void
  move: (f: Placed) => void
  drop: (paths: string[], place: ContourPlace) => void
}

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5'

function Browser({
  path,
  files,
  booklets,
  madeWeeks,
  onGo,
  onAddWeek,
  onRemoveWeek,
  ops,
}: {
  path: Path
  files: Placed[]
  booklets: Booklet[]
  madeWeeks: string[]
  onGo: (p: Path) => void
  onAddWeek: (unit: 3 | 4) => void
  onRemoveWeek: (unit: 3 | 4, week: string) => void
  ops: Ops
}) {
  if (!path.area) {
    const databook = files.filter((f) => f.place.kind === 'databook')
    const notes = files.filter((f) => f.place.kind === 'notes')
    const unit = (u: 3 | 4) => booklets.filter((b) => b.unit === u)
    const weeks = (u: 3 | 4) => new Set(unit(u).map((b) => b.week)).size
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
                ? `${weeks(u)} week${weeks(u) === 1 ? '' : 's'} · ${unit(u).length} booklet${unit(u).length === 1 ? '' : 's'}`
                : 'Nothing yet'
            }
            onOpen={() => onGo({ area: 'unit', unit: u })}
          />
        ))}
        {only ? (
          <FileCard f={only} badge="Data book" tone={NAVY} ops={ops} />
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
          <FileCard key={f.file.id} f={f} ops={ops} />
        ))}
      </div>
    ) : (
      <Empty>Drop PDFs here to add them.</Empty>
    )
  }

  const unit = path.unit ?? 3
  const inUnit = booklets.filter((b) => b.unit === unit)

  if (!path.week) {
    const weeks = [
      ...new Set([
        ...inUnit.map((b) => b.week),
        ...madeWeeks.filter((k) => k.startsWith(`${unit}|`)).map((k) => k.split('|')[1] ?? '1'),
      ]),
    ].sort(sortWeeks)
    return (
      <div className={GRID}>
        {weeks.map((w) => {
          const inWeek = inUnit.filter((b) => b.week === w)
          const title = weekTitle(files, unit, w)
          return (
            <FolderTile
              key={w}
              eyebrow={`Week ${w}`}
              label={title || (inWeek.length ? 'Untitled week' : 'Empty week')}
              sub={`${inWeek.length} booklet${inWeek.length === 1 ? '' : 's'}`}
              dots={inWeek.flatMap((b) =>
                SECTION_COPIES[b.section].map((c) => ({
                  on: Boolean(b.copies[c]),
                  tone: COPY_TONE[c],
                  title: `${b.title} · ${COPY_LABEL[c]}`,
                })),
              )}
              onOpen={() => onGo({ area: 'unit', unit, week: w })}
            />
          )
        })}
        <button
          type="button"
          onClick={() => onAddWeek(unit)}
          className="flex flex-col items-start justify-center gap-1.5 rounded-xl border-2 border-dashed border-line-strong p-3 text-left text-ink-2 transition hover:border-[#d79a45] hover:text-ink"
        >
          <FolderPlus className="size-7" style={{ color: ORANGE }} />
          <span className="text-ui font-semibold">New week folder</span>
          <span className="text-2xs text-ink-3">Then drop that week&apos;s booklets in</span>
        </button>
      </div>
    )
  }

  const week = path.week
  const inWeek = inUnit.filter((b) => b.week === week)
  return (
    <div className="flex flex-col gap-5">
      {(['class', 'workshop'] as const).map((section) => {
        const list = inWeek.filter((b) => b.section === section)
        const blankPlace = (copy: ContourCopy): ContourPlace => ({
          kind: 'booklet',
          unit,
          week,
          section,
          copy,
        })
        return (
          <section key={section}>
            <h3 className="mb-2 text-2xs font-bold tracking-wide text-ink-3 uppercase">
              {SECTION_LABEL[section]}
            </h3>
            <div className="grid gap-3 lg:grid-cols-2">
              {list.map((b) => (
                <BookletCard key={b.key} booklet={b} files={files} ops={ops} />
              ))}
              {list.length === 0 ? (
                <BookletCard
                  booklet={{
                    key: `new-${section}`,
                    title: section === 'class' ? 'Class booklet' : 'Workshop',
                    unit,
                    week,
                    section,
                    copies: {},
                  }}
                  files={files}
                  ops={ops}
                  placeholder={blankPlace}
                />
              ) : null}
            </div>
          </section>
        )
      })}
      {inWeek.length === 0 ? (
        <button
          type="button"
          onClick={() => onRemoveWeek(unit, week)}
          className="self-start text-2xs text-ink-3 hover:text-danger"
        >
          Delete this empty week folder
        </button>
      ) : null}
    </div>
  )
}

/** One booklet: its cover and a row per copy with Open, Update, Delete, or Add. */
function BookletCard({
  booklet,
  files,
  ops,
  placeholder,
}: {
  booklet: Booklet
  files: Placed[]
  ops: Ops
  placeholder?: (copy: ContourCopy) => ContourPlace
}) {
  const copies = SECTION_COPIES[booklet.section]
  const cover = copies.map((c) => booklet.copies[c]).find(Boolean)
  const placeOf = (copy: ContourCopy): ContourPlace =>
    placeholder?.(copy) ?? {
      kind: 'booklet',
      unit: booklet.unit,
      week: booklet.week,
      section: booklet.section,
      copy,
    }
  return (
    <div className="flex gap-3 rounded-xl bg-surface p-3 ring-1 ring-line">
      <Link
        to={cover ? ops.open(cover.id) : '#'}
        className={cn(
          'relative block aspect-[3/4] w-28 shrink-0 overflow-hidden rounded-lg bg-white ring-1 ring-line',
          !cover && 'pointer-events-none',
        )}
        title={cover ? 'Open' : undefined}
      >
        {cover ? (
          <Cover sourceId={cover.id} />
        ) : (
          <div className="flex size-full items-center justify-center bg-sunken/60">
            <FileText className="size-6 text-ink-3" />
          </div>
        )}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="truncate text-ui font-semibold text-ink" title={booklet.title}>
          {placeholder ? `No ${booklet.title.toLowerCase()} yet` : booklet.title}
        </p>
        {copies.map((copy) => {
          const file = booklet.copies[copy]
          const label = COPY_LABEL[copy]
          return (
            <div
              key={copy}
              className="group flex min-h-10 items-center gap-2 rounded-lg px-2 py-1.5 ring-1 ring-transparent hover:bg-hover hover:ring-line"
              onDragOver={(e) => {
                if (![...e.dataTransfer.types].includes('Files')) return
                e.preventDefault()
                e.stopPropagation()
              }}
              onDrop={(e) => {
                e.preventDefault()
                e.stopPropagation()
                const paths = [...e.dataTransfer.files]
                  .map((f) => window.atlas.pathForFile(f))
                  .filter(Boolean)
                if (!paths.length) return
                if (file) ops.replaceWith(file, placeOf(copy), paths)
                else ops.drop(paths, placeOf(copy))
              }}
            >
              <span
                className={cn('size-2.5 shrink-0 rounded-full', file ? COPY_TONE[copy] : 'bg-line')}
              />
              <span
                className={cn(
                  'w-40 shrink-0 text-ui font-medium',
                  file ? 'text-ink' : 'text-ink-3',
                )}
              >
                {label}
              </span>
              {file ? (
                <>
                  <Link
                    to={ops.open(file.id)}
                    className="flex min-w-0 flex-1 items-center gap-1 truncate text-ui text-ink-2 hover:text-ink"
                    title={pdfName(file.name)}
                  >
                    <ExternalLink className="size-3 shrink-0" />
                    <span className="truncate">Open</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => ops.replace(file, placeOf(copy))}
                    className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-2xs text-ink-2 hover:bg-surface hover:text-ink"
                    title="Pick a newer PDF to take its place"
                  >
                    <RefreshCw className="size-3" /> Update
                  </button>
                  <button
                    type="button"
                    onClick={() => ops.remove(file, label.toLowerCase())}
                    className="rounded-md p-1 text-ink-3 hover:bg-danger-soft hover:text-danger"
                    aria-label={`Delete the ${label.toLowerCase()} copy`}
                    title="Delete"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                  <MoveButton f={files.find((x) => x.file.id === file.id)} ops={ops} />
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => ops.add(placeOf(copy))}
                  className="flex items-center gap-1 rounded-lg border border-dashed border-line-strong px-2.5 py-1 text-2xs font-medium text-ink-2 hover:border-[#d79a45] hover:text-ink"
                  title="Pick a PDF, or drop one on this row"
                >
                  <Plus className="size-3" /> Add
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function MoveButton({ f, ops }: { f: Placed | undefined; ops: Ops }) {
  if (!f) return null
  return (
    <button
      type="button"
      onClick={() => ops.move(f)}
      className="rounded-md p-1 text-ink-3 hover:bg-surface hover:text-ink"
      aria-label="Move to another week or copy"
      title="Move"
    >
      <MoveRight className="size-3.5" />
    </button>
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
  badge,
  tone = NAVY,
  ops,
}: {
  f: Placed
  badge?: string
  tone?: string
  ops: Ops
}) {
  const name = pdfName(f.file.name)
  const place: ContourPlace = f.place
  return (
    <div className="group relative flex flex-col overflow-hidden rounded-xl bg-surface ring-1 ring-line transition hover:-translate-y-0.5 hover:shadow-lg">
      <Link
        to={ops.open(f.file.id)}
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
              onSelect: () => ops.move(f),
            },
            {
              label: 'Update with a newer PDF…',
              icon: <RefreshCw className="size-4" />,
              onSelect: () => ops.replace(f.file, place),
            },
            {
              label: 'Delete from Atlas',
              icon: <Trash2 className="size-4" />,
              onSelect: () => ops.remove(f.file, 'this'),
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
                onChange={(e) => {
                  const section = e.target.value as ContourSection
                  const copy =
                    section === 'workshop' && place.copy === 'homework' ? 'tutor' : place.copy
                  setPlace({ ...place, section, copy })
                }}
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
                {SECTION_COPIES[place.section ?? 'class'].map((c) => (
                  <option key={c} value={c}>
                    {COPY_LABEL[c]}
                  </option>
                ))}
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
  open,
}: {
  subjectId: string
  query: string
  files: Placed[]
  open: (fileId: string, page?: number | null) => string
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
                to={open(f.file.id)}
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
                  to={h.sourceId ? open(h.sourceId, h.page) : '#'}
                  className="flex flex-col gap-0.5 rounded-lg px-2 py-1.5 hover:bg-hover"
                >
                  <span className="flex items-center gap-2 text-ui text-ink">
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {f ? pdfName(f.file.name) : h.title}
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
