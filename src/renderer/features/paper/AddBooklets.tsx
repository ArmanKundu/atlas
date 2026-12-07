import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArrowLeft, Check, Cloud, FileText, Loader2, Upload, X } from 'lucide-react'
import {
  COPY_LABEL,
  SECTION_COPIES,
  slotFromName,
  sortWeeks,
  type ContourCopy,
  type ContourPlace,
  type ContourSection,
} from '@shared/booklets'
import { Button } from '@/design/Button'
import { Dialog } from '@/design/Dialog'
import { Select } from '@/design/Form'
import { cn } from '@/lib/cn'
import { call } from '@/lib/ipc'

interface Row {
  path: string
  name: string
  section: ContourSection
  copy: ContourCopy
  /** Not a PDF: shown, never added. */
  skip: boolean
}

const isZip = (path: string): boolean => /\.zip$/i.test(path)
const baseName = (path: string): string => path.split(/[/\\]/).pop() ?? path

function guessRow(path: string): Row {
  const name = baseName(path)
  return { path, name, ...slotFromName(name), skip: !/\.pdf$/i.test(name) }
}

const STEPS = ['Pick the week', 'Add the PDFs', 'Check and add'] as const

/**
 * Adds a whole week of Contour PDFs at once (D-090): pick Unit and Week, drop or choose every
 * PDF, then check where each one goes (sorted by the end of its name) before anything is added.
 */
export function AddBooklets({
  initial,
  weeks,
  seed,
  startAt = 0,
  onClose,
  onAdd,
}: {
  initial: { unit: 3 | 4; week: string }
  /** Week folders that already exist, per unit. */
  weeks: Record<3 | 4, string[]>
  /** Files dropped on the library before the dialog opened. */
  seed?: string[]
  /** 1 when the week is already known (opened from inside a week): go straight to the drop box. */
  startAt?: 0 | 1
  onClose: () => void
  onAdd: (items: { path: string; place: ContourPlace }[]) => Promise<void>
}) {
  const [step, setStep] = useState<number>(seed?.length ? 2 : startAt)
  const [unit, setUnit] = useState<3 | 4>(initial.unit)
  const [week, setWeek] = useState(initial.week)
  const [rows, setRows] = useState<Row[]>(() => (seed ?? []).filter((p) => !isZip(p)).map(guessRow))
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  /** Something was dropped that has no file on this Mac (e.g. dragged out of a browser tab). */
  const [noPath, setNoPath] = useState(false)
  /** Zips Atlas could not unpack. */
  const [zipFailed, setZipFailed] = useState<string[]>([])
  const input = useRef<HTMLInputElement>(null)

  /** Waiting for Google Drive downloads (D-091). */
  const [drive, setDrive] = useState<{ pending: number; failed: string[] } | null>(null)

  const addPaths = (all: string[]) => {
    setNoPath(all.some((p) => !p))
    // Zips (e.g. a Drive folder download) are unpacked by Atlas and their PDFs added instead.
    const zips = all.filter((p) => p && isZip(p))
    if (zips.length) {
      void call('drive:unzip', { paths: zips }).then(({ paths: inside, failed }) => {
        if (inside.length) addPaths(inside)
        if (failed.length) setZipFailed((f) => [...f, ...failed])
      })
    }
    const paths = all.filter((p) => !isZip(p))
    setRows((current) => {
      const known = new Set(current.map((r) => r.path))
      const fresh = paths.filter((p) => p && !known.has(p)).map(guessRow)
      return fresh.length ? [...current, ...fresh] : current
    })
  }

  async function openDrive() {
    await call('drive:open')
    setDrive((d) => d ?? { pending: 0, failed: [] })
  }

  // While waiting, collect what the Drive window downloaded, once a second.
  const waiting = drive !== null
  useEffect(() => {
    if (!waiting) return
    const timer = window.setInterval(() => {
      void call('drive:take').then(({ paths, pending, failed }) => {
        if (paths.length) {
          addPaths(paths)
          // Everything has arrived: go straight to checking where each file goes.
          if (!pending) setStep(2)
        }
        setDrive((d) => (d ? { pending, failed: [...d.failed, ...failed] } : d))
      })
    }, 1000)
    return () => window.clearInterval(timer)
    // addPaths only calls state setters and IPC, so a stale copy behaves the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting])

  // Zips dropped on the library before the dialog opened.
  useEffect(() => {
    const zips = (seed ?? []).filter(isZip)
    if (zips.length) addPaths(zips)
    // Once, when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Closing the dialog: once added, the temp copies go (Atlas has its own); if nothing was added,
  // the downloads go back to the Downloads folder rather than being thrown away.
  const added = useRef(false)
  useEffect(() => () => void call('drive:stop', { added: added.current }), [])
  const usable = rows.filter((r) => !r.skip)
  // Two files claiming the same copy of the same booklet: the second would not show.
  const clash = (r: Row): boolean =>
    usable.filter((x) => x.section === r.section && x.copy === r.copy).length > 1
  const clashes = usable.filter(clash).length
  const weekOptions = [...new Set([...weeks[unit], week])].sort(sortWeeks)

  const sorted = (['class', 'workshop'] as const).map((section) => ({
    section,
    rows: rows
      .filter((r) => r.section === section)
      .sort(
        (a, b) => SECTION_COPIES[section].indexOf(a.copy) - SECTION_COPIES[section].indexOf(b.copy),
      ),
  }))

  async function submit() {
    setBusy(true)
    try {
      await onAdd(
        usable.map((r) => ({
          path: r.path,
          place: { kind: 'booklet', unit, week, section: r.section, copy: r.copy },
        })),
      )
      added.current = true
      onClose()
    } finally {
      setBusy(false)
    }
  }

  const update = (path: string, patch: Partial<Row>) =>
    setRows(
      rows.map((r) => {
        if (r.path !== path) return r
        const next = { ...r, ...patch }
        if (next.section === 'workshop' && next.copy === 'homework') next.copy = 'tutor'
        return next
      }),
    )

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Add a week of booklets · Unit ${unit}, Week ${week}`}
      width={760}
      footer={
        <>
          {step > 0 ? (
            <Button
              variant="ghost"
              icon={<ArrowLeft className="size-4" />}
              onClick={() => setStep(step - 1)}
            >
              Back
            </Button>
          ) : (
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
          )}
          {step === 0 ? (
            <Button variant="primary" onClick={() => setStep(1)}>
              Next: add the PDFs
            </Button>
          ) : step === 1 ? (
            <Button variant="primary" disabled={!usable.length} onClick={() => setStep(2)}>
              Next: check {usable.length || ''} file{usable.length === 1 ? '' : 's'}
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={!usable.length || busy}
              icon={<Check className="size-4" />}
              onClick={() => void submit()}
            >
              {busy ? 'Adding…' : `Add ${usable.length} to Week ${week}`}
            </Button>
          )}
        </>
      }
    >
      <ol className="mb-4 flex gap-2">
        {STEPS.map((label, i) => (
          <li
            key={label}
            className={cn(
              'flex flex-1 items-center gap-2 rounded-lg px-3 py-2 text-ui',
              i === step
                ? 'bg-[#fff3e0] font-semibold text-[#8a5a14] dark:bg-[#3a2a12] dark:text-[#f3c27a]'
                : 'text-ink-3',
            )}
          >
            <span
              className={cn(
                'flex size-6 shrink-0 items-center justify-center rounded-full text-2xs font-bold',
                i < step
                  ? 'bg-[#1f7a4d] text-white'
                  : i === step
                    ? 'bg-[#d79a45] text-white'
                    : 'bg-sunken',
              )}
            >
              {i < step ? <Check className="size-3.5" /> : i + 1}
            </span>
            {label}
          </li>
        ))}
      </ol>

      {step === 0 ? (
        <div className="flex flex-col gap-5">
          <div>
            <p className="mb-2 text-ui font-medium text-ink">Unit</p>
            <div className="grid grid-cols-2 gap-3">
              {([3, 4] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUnit(u)}
                  className={cn(
                    'rounded-xl px-4 py-5 text-left text-body font-semibold ring-1 transition',
                    unit === u
                      ? 'bg-[#fff3e0] text-[#8a5a14] ring-2 ring-[#d79a45] dark:bg-[#3a2a12] dark:text-[#f3c27a]'
                      : 'text-ink ring-line hover:bg-hover',
                  )}
                >
                  Unit {u}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-ui font-medium text-ink">Week</p>
            <div className="flex flex-wrap gap-2">
              {weekOptions.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setWeek(w)}
                  className={cn(
                    'min-w-16 rounded-xl px-4 py-3 text-ui font-semibold ring-1 transition',
                    week === w
                      ? 'bg-[#fff3e0] text-[#8a5a14] ring-2 ring-[#d79a45] dark:bg-[#3a2a12] dark:text-[#f3c27a]'
                      : 'text-ink ring-line hover:bg-hover',
                  )}
                >
                  Week {w}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  const n = Math.max(0, ...weekOptions.map((w) => Math.floor(Number(w)) || 0)) + 1
                  setWeek(String(n))
                }}
                className="rounded-xl border-2 border-dashed border-line-strong px-4 py-3 text-ui text-ink-2 hover:bg-hover"
              >
                + New week
              </button>
            </div>
          </div>
        </div>
      ) : step === 1 ? (
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => input.current?.click()}
            onDragOver={(e) => {
              e.preventDefault()
              e.stopPropagation()
              setOver(true)
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              e.stopPropagation()
              setOver(false)
              const files = [...e.dataTransfer.files]
              if (!files.length) {
                setNoPath(true)
                return
              }
              addPaths(files.map((f) => window.atlas.pathForFile(f)))
            }}
            className={cn(
              'flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-12 text-center transition',
              over
                ? 'border-[#d79a45] bg-[#fff9f1] dark:bg-[#2c2112]'
                : 'border-line-strong hover:border-[#d79a45]',
            )}
          >
            <Upload className="size-10 text-[#d79a45]" />
            <span className="text-body font-semibold text-ink">
              Drop all of Week {week}&apos;s PDFs here
            </span>
            <span className="max-w-md text-ui text-ink-2">
              Drag them from Finder, including the Google Drive folder, or click here to open the
              Mac file picker (Google Drive is in its sidebar; select several with ⌘).
            </span>
            <span className="max-w-md text-2xs text-ink-3">
              The end of each name says which copy it is: nothing extra = Blank, “Homework -
              Solutions”, “Annotations” = Tutor, “(Arman)” = Mine.
            </span>
          </button>
          <button
            type="button"
            onClick={() => void openDrive()}
            className="flex items-center gap-4 rounded-2xl px-5 py-4 text-left ring-1 ring-line transition hover:bg-hover hover:ring-[#d79a45]"
          >
            <Cloud className="size-8 shrink-0 text-[#1a73e8]" />
            <span className="flex flex-col gap-0.5">
              <span className="text-body font-semibold text-ink">Pick from Google Drive</span>
              <span className="text-ui text-ink-2">
                Opens Google Drive in Chrome, where you&apos;re already signed in. Right-click the
                week folder (or ⌘-click several PDFs) › Download. Atlas takes each download as it
                lands and removes it from your Downloads folder, so there&apos;s nothing to clean
                up.
              </span>
            </span>
          </button>
          {drive ? (
            <p className="flex items-start gap-2 rounded-lg bg-sunken px-3 py-2 text-ui text-ink-2">
              {drive.pending ? (
                <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" />
              ) : (
                <Cloud className="mt-0.5 size-4 shrink-0" />
              )}
              <span>
                {drive.pending
                  ? `Downloading ${drive.pending} from Google Drive…`
                  : 'Waiting for your Google Drive downloads… (files already in Downloads are left alone)'}
                {drive.failed.length ? ` Couldn't download: ${drive.failed.join(', ')}.` : ''}
              </span>
            </p>
          ) : null}
          {zipFailed.length ? (
            <p className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-ui text-warn">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                Couldn&apos;t unzip {zipFailed.join(', ')}. Double-click it in Finder to unzip it,
                then add the PDFs inside.
              </span>
            </p>
          ) : null}
          {noPath ? (
            <p className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-ui text-warn">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                That came from a browser tab, so there is no file on your Mac to add. Use
                &ldquo;Pick from Google Drive&rdquo; below the drop box instead: download there and
                the files come straight here.
              </span>
            </p>
          ) : null}
          <input
            ref={input}
            type="file"
            accept="application/pdf,application/zip,.zip"
            multiple
            className="hidden"
            onChange={(e) => {
              addPaths([...(e.target.files ?? [])].map((f) => window.atlas.pathForFile(f)))
              e.target.value = ''
            }}
          />
          {rows.length ? (
            <ul className="flex flex-col gap-1">
              {rows.map((r) => (
                <li key={r.path} className="flex items-center gap-2 text-ui text-ink-2">
                  <FileText className="size-4 shrink-0 text-ink-3" />
                  <span className="min-w-0 flex-1 truncate">{r.name}</span>
                  <button
                    type="button"
                    onClick={() => setRows(rows.filter((x) => x.path !== r.path))}
                    className="rounded p-1 text-ink-3 hover:text-ink"
                    aria-label={`Leave out ${r.name}`}
                  >
                    <X className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {clashes ? (
            <p className="flex items-center gap-2 rounded-lg bg-warn-soft px-3 py-2 text-ui text-warn">
              <AlertTriangle className="size-4 shrink-0" /> Two files are set to the same copy.
              Change one, or remove the extra.
            </p>
          ) : null}
          {sorted.map(({ section, rows: list }) =>
            list.length ? (
              <section key={section}>
                <h4 className="mb-2 text-2xs font-bold tracking-wide text-ink-3 uppercase">
                  {section === 'class' ? 'Class booklet' : 'Workshop'}
                </h4>
                <ul className="flex flex-col gap-2">
                  {list.map((r) => (
                    <li
                      key={r.path}
                      className={cn(
                        'flex flex-wrap items-center gap-2 rounded-xl px-3 py-2.5 ring-1',
                        r.skip
                          ? 'opacity-50 ring-line'
                          : clash(r)
                            ? 'ring-2 ring-warn'
                            : 'ring-line',
                      )}
                    >
                      <FileText className="size-4 shrink-0 text-ink-3" />
                      <span className="min-w-0 flex-1 truncate text-ui text-ink" title={r.name}>
                        {r.name}
                      </span>
                      {r.skip ? (
                        <span className="text-2xs text-ink-3">Not a PDF, left out</span>
                      ) : (
                        <>
                          <Select
                            aria-label="Booklet"
                            value={r.section}
                            onChange={(e) =>
                              update(r.path, { section: e.target.value as ContourSection })
                            }
                            className="w-36"
                          >
                            <option value="class">Class booklet</option>
                            <option value="workshop">Workshop</option>
                          </Select>
                          <Select
                            aria-label="Copy"
                            value={r.copy}
                            onChange={(e) =>
                              update(r.path, { copy: e.target.value as ContourCopy })
                            }
                            className="w-44"
                          >
                            {SECTION_COPIES[r.section].map((c) => (
                              <option key={c} value={c}>
                                {COPY_LABEL[c]}
                              </option>
                            ))}
                          </Select>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setRows(rows.filter((x) => x.path !== r.path))}
                        className="rounded p-1 text-ink-3 hover:text-ink"
                        aria-label={`Leave out ${r.name}`}
                      >
                        <X className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null,
          )}
          <p className="text-2xs text-ink-3">
            Atlas keeps its own copy of each file, so you can delete the originals from your Mac
            afterwards.
          </p>
        </div>
      )}
    </Dialog>
  )
}
