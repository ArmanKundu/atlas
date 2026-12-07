import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  ArrowLeft,
  BookMarked,
  BookOpen,
  Brain as BrainIcon,
  Eye,
  Globe,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react'
import {
  areaEntries,
  entryCode,
  entryNumber,
  LOGBOOK_SUBJECTS,
  logbookSubject,
  planBook,
  readLiveMark,
  shareKey,
  type LiveMark,
  type LogbookEntry,
  type LogbookStatus,
  type LogbookSubject,
} from '@shared/logbook'
import { subjectKeyFor } from '@shared/papers'
import { Button } from '@/design/Button'
import { Dialog } from '@/design/Dialog'
import { Markdown } from '@/design/Markdown'
import { useToast } from '@/design/Toast'
import { AddEntry, DropZone } from '@/features/logbook/AddEntry'
import { artNames, renderPages } from '@/features/logbook/book'
import { BookView } from '@/features/logbook/BookView'
import { CoverBook } from '@/features/logbook/CoverBook'
import { Brain } from '@/features/logbook/Brain'
import { DrawPad, type DrawPadHandle } from '@/features/logbook/DrawPad'
import { PrintDialog } from '@/features/logbook/PrintDialog'
import {
  dismiss,
  enqueue,
  fileToImage,
  loadImages,
  removeEntry,
  retry,
  setQueueDone,
  stash,
  updateEntry,
  useAllEntries,
  useEntries,
  useQueue,
} from '@/features/logbook/store'
import { useSubjects } from '@/lib/app-state'
import { call } from '@/lib/ipc'
import { cn } from '@/lib/cn'
import { useSetting } from '@/lib/settings'

const STATUS_STYLE: Record<LogbookStatus, { label: string; cls: string }> = {
  learn: { label: 'Learn', cls: 'bg-[#e0201b] text-white' },
  slip: { label: 'Slip', cls: 'bg-[#007aff] text-white' },
  mastered: { label: 'Mastered', cls: 'bg-[#419b6d] text-white' },
}
const CHILLI = ['', '🌶', '🌶🌶', '🌶🌶🌶']

/** Logbook subjects the student takes, plus the subjects with no logbook yet. */
function useLogbookSubjects(): { ready: LogbookSubject[]; later: string[] } {
  const subjects = useSubjects()
  return useMemo(() => {
    const keys = new Set<string>()
    const later: string[] = []
    for (const s of subjects) {
      const key = subjectKeyFor(s.name)
      if (key && logbookSubject(key)) keys.add(key)
      else later.push(s.name)
    }
    const ready = keys.size ? LOGBOOK_SUBJECTS.filter((s) => keys.has(s.key)) : LOGBOOK_SUBJECTS
    return { ready, later }
  }, [subjects])
}

/** /logbook, /logbook/brain and /logbook/:subject. */
export function Logbook() {
  const { subject: key } = useParams()
  const toast = useToast()
  const navigate = useNavigate()

  // Wherever the student is, a finished entry says where it was filed.
  useEffect(() => {
    setQueueDone((entry) => {
      const s = logbookSubject(entry.subject)
      toast({
        title: `Filed: ${entry.topic}`,
        description: s
          ? `${s.name} · Area of Study ${entry.aos} · ${entry.got}/${entry.of}`
          : undefined,
        tone: 'success',
      })
    })
  }, [toast])

  if (key === 'brain') return <BrainPage />
  const subject = logbookSubject(key)
  if (key && !subject) {
    navigate('/logbook', { replace: true })
    return null
  }
  return subject ? <SubjectLogbook subject={subject} /> : <Hub />
}

function Hub() {
  const { ready, later } = useLogbookSubjects()
  const all = useAllEntries(ready.map((s) => s.key))
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1040px] px-8 py-10">
        <p className="text-2xs font-semibold tracking-wide text-ink-3 uppercase">Error logbook</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-ink">
          Every lost mark, fixed once
        </h1>
        <p className="mt-2 max-w-2xl text-ink-2">
          Snap a question you got wrong. Atlas marks it, files it under the right Area of Study and
          writes the solution, laid out like a Contour booklet. Print new sheets when you are ready
          and file them in your binder.
        </p>

        <div className="mt-10 grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-4">
          {ready.map((s) => {
            const mine = all.filter((e) => e.subject === s.key)
            const open = mine.filter((e) => e.status !== 'mastered').length
            return (
              <Link
                key={s.key}
                to={`/logbook/${s.key}`}
                className="group flex flex-col items-center gap-3 rounded-2xl p-2 outline-none focus-visible:ring-2 focus-visible:ring-blue active:scale-[0.98]"
              >
                <div className="relative">
                  <CoverBook subject={s} width={190} />
                  {open ? (
                    <span className="absolute -top-2 -right-3 z-10 flex h-7 min-w-7 items-center justify-center rounded-full bg-[#e0201b] px-2 text-ui font-bold text-white shadow-md ring-2 ring-surface transition group-hover:scale-110">
                      {open}
                    </span>
                  ) : null}
                </div>
                <div className="text-center">
                  <p className="font-semibold text-ink">{s.name}</p>
                  <p className="text-2xs text-ink-3">
                    {mine.length} {mine.length === 1 ? 'entry' : 'entries'}
                    {open ? ` · ${open} to fix` : mine.length ? ' · all fixed' : ''}
                  </p>
                </div>
              </Link>
            )
          })}
          {later.map((name) => (
            <div key={name} className="flex flex-col items-center gap-3 p-2" aria-disabled>
              <div
                className="flex flex-col items-center justify-center gap-2 rounded-r-md rounded-l-sm border-2 border-dashed border-line-strong bg-sunken text-center text-ink-3"
                style={{ width: 190, height: 190 * (297 / 210) }}
              >
                <BookMarked className="size-8 opacity-50" />
                <span className="rounded-full bg-surface px-3 py-1 text-2xs font-semibold ring-1 ring-line">
                  Not added yet
                </span>
              </div>
              <p className="font-semibold text-ink-3">{name}</p>
            </div>
          ))}
        </div>

        <Link
          to="/logbook/brain"
          className="mt-6 flex items-center gap-4 rounded-2xl bg-surface p-5 ring-1 ring-line transition hover:bg-hover active:scale-[0.995]"
        >
          <span className="flex size-12 items-center justify-center rounded-xl bg-ink text-surface">
            <BrainIcon className="size-6" />
          </span>
          <span className="flex-1">
            <span className="block font-semibold text-ink">Second brain</span>
            <span className="text-ui text-ink-2">
              A map of every mistake across your subjects, the trends, and what to fix this week.
            </span>
          </span>
          <span className="text-2xl font-bold text-ink">{all.length}</span>
        </Link>
        <p className="mt-6 flex items-center gap-1.5 text-2xs text-ink-3">
          <Lock className="size-3.5" /> Your logbook stays in your profile on this computer. Nobody
          else sees it unless you make it public.
        </p>
      </div>
    </div>
  )
}

function BrainPage() {
  const { ready } = useLogbookSubjects()
  const all = useAllEntries(ready.map((s) => s.key))
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1180px] px-8 py-8">
        <Link
          to="/logbook"
          className="inline-flex items-center gap-1 text-ui text-ink-2 hover:text-ink"
        >
          <ArrowLeft className="size-4" /> Logbooks
        </Link>
        <h1 className="mt-2 mb-5 text-2xl font-bold text-ink">Second brain</h1>
        <Brain entries={all} />
      </div>
    </div>
  )
}

function SubjectLogbook({ subject }: { subject: LogbookSubject }) {
  const toast = useToast()
  const { entries, loading } = useEntries(subject.key)
  const queue = useQueue(subject.key)
  const [adding, setAdding] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const quickFile = useRef<HTMLInputElement>(null)
  const open = entries.find((e) => e.id === openId) ?? null
  const fix = entries.filter((e) => e.status !== 'mastered').length

  const quickAdd = async (files: FileList | File[]): Promise<void> => {
    let n = 0
    for (const file of [...files].slice(0, 20)) {
      const img = await fileToImage(file)
      if (!img) continue
      enqueue(
        {
          subject,
          questionImg: img,
          questionText: '',
          workImg: null,
          workText: '',
          marks: null,
          guide: '',
          source: '',
        },
        file.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 40),
      )
      n++
    }
    if (n)
      toast({
        title: n === 1 ? 'Building 1 entry' : `Building ${n} entries`,
        description: 'Keep dropping questions in; each one is filed when it is ready.',
        tone: 'success',
      })
  }

  return (
    <div
      className="h-full overflow-y-auto"
      onPaste={(e) => {
        const files = [...e.clipboardData.files]
        if (files.length) void quickAdd(files)
      }}
    >
      <div className="mx-auto max-w-[1040px] px-8 py-8">
        <Link
          to="/logbook"
          className="inline-flex items-center gap-1 text-ui text-ink-2 hover:text-ink"
        >
          <ArrowLeft className="size-4" /> Logbooks
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <span className="flex size-14 flex-col items-center justify-center rounded-xl bg-[#0c3166] text-white">
            <span className="text-[0.625rem] font-bold">{subject.code}</span>
            <span className="text-lg leading-none font-bold">EL</span>
          </span>
          <div className="mr-auto">
            <h1 className="text-2xl font-bold text-ink">{subject.name}</h1>
            <p className="text-ui text-ink-2">
              {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
              {fix ? ` · ${fix} to fix` : ''} · {subject.areas.length} areas of study
            </p>
          </div>
          <ShareToggle subject={subject} entries={entries} />
          <Button size="md" icon={<Eye className="size-4" />} onClick={() => setPreviewing(true)}>
            Preview
          </Button>
          <Button size="md" icon={<Printer className="size-4" />} onClick={() => setPrinting(true)}>
            Print
          </Button>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex h-11 items-center gap-2 rounded-full px-5 font-semibold text-white shadow-md transition hover:brightness-105 active:scale-95"
            style={{ background: subject.colour }}
          >
            <Plus className="size-5" /> Add a mistake
          </button>
        </div>

        <DropZone
          big
          onFiles={(f) => void quickAdd(f)}
          onClick={() => quickFile.current?.click()}
          title="Drop question photos here"
          hint="One photo per question, with your marked working on it. Drop several at once, or paste a screenshot. Each one is read, marked and filed under its Area of Study."
        />
        <input
          ref={quickFile}
          type="file"
          hidden
          multiple
          accept="image/*,application/pdf"
          onChange={(e) => e.target.files && void quickAdd(e.target.files)}
        />

        {queue.length ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {queue.map((q) => (
              <div
                key={q.id}
                className="flex items-center gap-2 rounded-xl bg-surface py-1.5 pr-2 pl-1.5 ring-1 ring-line"
              >
                {q.thumb ? (
                  <img src={q.thumb} alt="" className="size-9 rounded-lg object-cover" />
                ) : (
                  <span className="size-9 rounded-lg bg-sunken" />
                )}
                <span className="max-w-48 truncate text-ui text-ink">{q.label}</span>
                {q.state === 'failed' ? (
                  <>
                    <span className="max-w-56 truncate text-2xs text-danger" title={q.error ?? ''}>
                      {q.error}
                    </span>
                    <IconTap label="Try again" onClick={() => retry(q.id)}>
                      <RefreshCw className="size-4" />
                    </IconTap>
                    <IconTap label="Remove" onClick={() => dismiss(q.id)}>
                      <X className="size-4" />
                    </IconTap>
                  </>
                ) : (
                  <span className="flex items-center gap-1.5 text-2xs text-ink-3">
                    <span
                      className="size-2 animate-pulse rounded-full"
                      style={{ background: subject.colour }}
                    />
                    {q.state === 'building' ? 'Marking and filing…' : 'Waiting'}
                  </span>
                )}
              </div>
            ))}
          </div>
        ) : null}

        <div className="mt-8 space-y-6">
          {subject.areas.map((area) => {
            const list = areaEntries(entries, area.n)
            return (
              <section key={area.n}>
                <div className="mb-2 flex items-baseline gap-3 border-b border-line pb-2">
                  <span className="text-2xl font-bold" style={{ color: subject.colour }}>
                    {area.n}
                  </span>
                  <h2 className="font-semibold text-ink">{area.title}</h2>
                  <span className="ml-auto text-2xs text-ink-3">
                    {list.length || 'No'} {list.length === 1 ? 'entry' : 'entries'}
                  </span>
                </div>
                {list.length ? (
                  <div className="grid gap-2">
                    {list.map((e, i) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => setOpenId(e.id)}
                        className="flex items-center gap-3 rounded-xl bg-surface px-3 py-2.5 text-left ring-1 ring-line transition hover:bg-hover active:scale-[0.995]"
                      >
                        <span
                          className="rounded px-1.5 py-0.5 text-2xs font-bold text-white"
                          style={{ background: subject.colour }}
                        >
                          {entryCode(subject, entryNumber(area.n, i))}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-ink">{e.topic}</span>
                          <span className="block truncate text-2xs text-ink-3">
                            {area.kk.find(([k]) => k === e.kk)?.[1] ?? ''}
                            {e.source ? ` · ${e.source}` : ''}
                          </span>
                        </span>
                        <span className="text-sm" title={`Level ${e.chilli}`}>
                          {CHILLI[e.chilli]}
                        </span>
                        <span className="w-12 text-right font-semibold text-ink">
                          {e.got}
                          <span className="text-2xs text-ink-3">/{e.of}</span>
                        </span>
                        <span
                          className={cn(
                            'w-[72px] rounded px-2 py-0.5 text-center text-2xs font-semibold',
                            STATUS_STYLE[e.status].cls,
                          )}
                        >
                          {STATUS_STYLE[e.status].label}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-2xs text-ink-3">Nothing here yet.</p>
                )}
              </section>
            )
          })}
          {loading ? <p className="text-ink-3">Loading…</p> : null}
        </div>
      </div>

      <AddEntry subject={subject} open={adding} onOpenChange={setAdding} />
      <PrintDialog subject={subject} entries={entries} open={printing} onOpenChange={setPrinting} />
      {previewing ? (
        <PreviewDialog subject={subject} entries={entries} onClose={() => setPreviewing(false)} />
      ) : null}
      {open ? (
        <EntryPanel
          subject={subject}
          entries={entries}
          entry={open}
          onClose={() => setOpenId(null)}
        />
      ) : null}
    </div>
  )
}

function IconTap({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex size-8 items-center justify-center rounded-lg text-ink-2 hover:bg-hover active:scale-90"
    >
      {children}
    </button>
  )
}

/** Renders chosen pages of the book with the artwork and photos they need. */
function usePagesHtml(
  subject: LogbookSubject,
  entries: LogbookEntry[],
  only: string | null,
): string | null {
  const [html, setHtml] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    const all = planBook(subject, entries)
    const chosen = only ? all.filter((p) => p.entry?.id === only) : all
    void (async () => {
      const [art, images] = await Promise.all([
        call('logbook:art', { names: artNames(subject) }),
        loadImages(chosen.map((p) => (p.kind === 'front' ? (p.entry?.stemImg ?? null) : null))),
      ])
      if (live) setHtml(renderPages(subject, entries, all, chosen, { art, images }))
    })()
    return () => {
      live = false
    }
  }, [subject, entries, only])
  return html
}

function PreviewDialog({
  subject,
  entries,
  onClose,
}: {
  subject: LogbookSubject
  entries: LogbookEntry[]
  onClose: () => void
}) {
  const html = usePagesHtml(subject, entries, null)
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`${subject.name} logbook`}
      description="Exactly what prints, page by page."
      width={900}
    >
      <div className="-mx-5 -my-4">
        {html ? (
          <BookView html={html} preview zoom={0.95} />
        ) : (
          <p className="p-5 text-ink-3">Laying out…</p>
        )}
      </div>
    </Dialog>
  )
}

function EntryPanel({
  subject,
  entries,
  entry,
  onClose,
}: {
  subject: LogbookSubject
  entries: LogbookEntry[]
  entry: LogbookEntry
  onClose: () => void
}) {
  const toast = useToast()
  const html = usePagesHtml(subject, entries, entry.id)
  const [redo, setRedo] = useState(false)
  const [mark, setMark] = useState<LiveMark | null>(null)
  const [checking, setChecking] = useState(false)
  const pad = useRef<DrawPadHandle>(null)
  const area = subject.areas.find((a) => a.n === entry.aos)

  const check = async (): Promise<void> => {
    const snap = pad.current?.snapshot()
    if (!snap) return
    setChecking(true)
    try {
      const files = [await stash(snap, 'redo.jpg')]
      if (entry.stemImg) {
        const img = (await loadImages([entry.stemImg]))[entry.stemImg]
        if (img) files.unshift(await stash(img, 'redo-question.jpg'))
      }
      const steps = entry.sol
        .map((s) => `${s.l}) ${s.steps.map(([t, m]) => `${t} ${m}`).join('; ')}`)
        .join('\n')
      const res = await call('ai:complete', {
        task: 'logbook_live',
        prompt: `Subject: VCE ${subject.name}.\nMarks: ${entry.of}\nQuestion: ${entry.stem || 'in the first attached photo.'}\nMarking guide:\n${steps}\n\nThe student's reattempt is the last attached image.`,
        subjectId: null,
        files,
      })
      setMark(readLiveMark(res.text))
    } catch (e) {
      toast({
        title: 'Could not mark it',
        description: e instanceof Error ? e.message : undefined,
        tone: 'info',
      })
    } finally {
      setChecking(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={entry.topic}
      description={`${area ? `Area of Study ${area.n} · ${area.title}` : ''}`}
      width={980}
    >
      <div className="grid gap-5 lg:grid-cols-[1fr_260px]">
        <div className="-my-1 overflow-hidden rounded-xl bg-[#9aa0a6]">
          {redo ? (
            <div className="space-y-3 bg-surface p-3">
              <DrawPad ref={pad} height={460} />
              <div className="flex items-center gap-2">
                <Button variant="primary" disabled={checking} onClick={() => void check()}>
                  {checking ? 'Marking…' : 'Mark my reattempt'}
                </Button>
                <Button variant="ghost" onClick={() => setRedo(false)}>
                  Back to the sheet
                </Button>
              </div>
              {mark ? (
                <div className="rounded-xl bg-sunken p-3 text-ui">
                  <p className="text-lg font-semibold">
                    {mark.score}
                    <span className="text-ui text-ink-3"> / {mark.max || entry.of}</span>
                  </p>
                  {mark.good.map((g) => (
                    <Markdown key={g} className="text-success">{`✓ ${g}`}</Markdown>
                  ))}
                  {mark.fix.map((g) => (
                    <Markdown key={g} className="text-danger">{`✗ ${g}`}</Markdown>
                  ))}
                  {mark.next ? (
                    <Markdown className="text-ink-2">{`**Next:** ${mark.next}`}</Markdown>
                  ) : null}
                  {mark.max && mark.score >= mark.max ? (
                    <Button
                      className="mt-2"
                      variant="primary"
                      onClick={() =>
                        void updateEntry(subject.key, entry.id, { status: 'mastered' }).then(() =>
                          toast({ title: 'Mastered', tone: 'success' }),
                        )
                      }
                    >
                      Mark as mastered
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : html ? (
            <BookView html={html} preview zoom={0.78} />
          ) : (
            <p className="p-5 text-white">Laying out…</p>
          )}
        </div>
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setRedo(true)}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-xl font-semibold text-white shadow-md transition active:scale-95"
            style={{ background: subject.colour }}
          >
            <BookOpen className="size-5" /> Reattempt it here
          </button>
          <Group label="Status">
            <div className="grid grid-cols-3 gap-1.5">
              {(Object.keys(STATUS_STYLE) as LogbookStatus[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void updateEntry(subject.key, entry.id, { status: s })}
                  className={cn(
                    'h-9 rounded-lg text-2xs font-semibold transition active:scale-95',
                    entry.status === s
                      ? STATUS_STYLE[s].cls
                      : 'bg-sunken text-ink-2 hover:bg-hover',
                  )}
                >
                  {STATUS_STYLE[s].label}
                </button>
              ))}
            </div>
          </Group>
          <Group label="Level">
            <div className="grid grid-cols-3 gap-1.5">
              {([1, 2, 3] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => void updateEntry(subject.key, entry.id, { chilli: n })}
                  className={cn(
                    'h-9 rounded-lg text-sm transition active:scale-95',
                    entry.chilli === n ? 'bg-ink text-surface' : 'bg-sunken hover:bg-hover',
                  )}
                >
                  {CHILLI[n]}
                </button>
              ))}
            </div>
          </Group>
          <Group label="Filed under">
            <select
              value={`${entry.aos}|${entry.kk}`}
              onChange={(e) => {
                const [aos = entry.aos, kk = ''] = e.target.value.split('|')
                void updateEntry(subject.key, entry.id, { aos, kk })
              }}
              className="h-9 w-full rounded-lg bg-sunken px-2 text-2xs text-ink ring-1 ring-line"
            >
              {subject.areas.map((a) => (
                <optgroup key={a.n} label={`${a.n} ${a.title}`}>
                  {a.kk.map(([k, t]) => (
                    <option key={k} value={`${a.n}|${k}`}>
                      {k} {t}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Group>
          <Group label="Marks">
            <div className="flex items-center gap-2 text-ui">
              <input
                type="number"
                min={0}
                max={entry.of}
                value={entry.got}
                onChange={(e) =>
                  void updateEntry(subject.key, entry.id, {
                    got: Math.max(0, Math.min(entry.of, Number(e.target.value))),
                  })
                }
                className="h-9 w-16 rounded-lg bg-sunken px-2 ring-1 ring-line"
              />
              out of {entry.of}
            </div>
          </Group>
          <Button
            variant="danger"
            icon={<Trash2 className="size-4" />}
            className="w-full justify-center"
            onClick={() => {
              void removeEntry(subject.key, entry).then(() => {
                toast({ title: 'Entry removed', tone: 'info' })
                onClose()
              })
            }}
          >
            Remove entry
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-2xs font-semibold tracking-wide text-ink-3 uppercase">{label}</p>
      {children}
    </div>
  )
}

/**
 * Private (the default) keeps the logbook on this computer. Public puts a PDF copy in the group's
 * Shared library for friends; switching back removes it.
 */
function ShareToggle({ subject, entries }: { subject: LogbookSubject; entries: LogbookEntry[] }) {
  const toast = useToast()
  const [share, setShare] = useSetting<{ itemId: string; at: number } | null>(
    shareKey(subject.key),
    null,
  )
  const [busy, setBusy] = useState(false)

  const makePublic = async (): Promise<void> => {
    const status = await call('shared:status')
    if (!status.signedIn || status.access !== 'approved')
      throw new Error('Sign in to Shared and join the group first.')
    const spaces = await call('shared:spaces')
    const space =
      spaces.find((s) => s.isGroup && s.role !== 'viewer') ??
      spaces.find((s) => s.role !== 'viewer')
    if (!space) throw new Error('Join a group in Shared first.')
    const pages = planBook(subject, entries).flatMap((p) => (p.pg === null ? [] : [p.pg]))
    const path = await call('logbook:pdf', {
      subject: subject.key,
      pages,
      cover: true,
      mode: 'share',
    })
    if (!path) throw new Error('The PDF could not be made.')
    const card = await call('shared:publish', {
      kind: 'file',
      path,
      sourceId: null,
      spaceId: space.id,
      title: `${subject.name} error logbook`,
      description: `${entries.length} logged mistakes with worked solutions, by Area of Study.`,
      subject: subject.name,
      tags: ['error logbook'],
      remixOf: null,
      units: [3, 4],
      material: 'other',
      teacher: '',
      aiSummary: false,
    })
    setShare({ itemId: card.id, at: Date.now() })
    toast({
      title: `Shared with ${space.name}`,
      description: 'Friends see a PDF copy. Switch back to Private to take it down.',
      tone: 'success',
    })
  }

  const makePrivate = async (): Promise<void> => {
    if (share) await call('shared:remove', { id: share.itemId }).catch(() => undefined)
    setShare(null)
    toast({ title: 'Private again', description: 'The shared copy was removed.', tone: 'info' })
  }

  const flip = (toPublic: boolean): void => {
    if (busy || toPublic === Boolean(share)) return
    setBusy(true)
    void (toPublic ? makePublic() : makePrivate())
      .catch((e: unknown) =>
        toast({
          title: 'Could not change sharing',
          description: e instanceof Error ? e.message : undefined,
          tone: 'info',
        }),
      )
      .finally(() => setBusy(false))
  }

  return (
    <div
      className="flex h-9 items-center rounded-full bg-sunken p-1 text-2xs font-semibold"
      role="radiogroup"
      aria-label="Who can see this logbook"
    >
      <button
        type="button"
        role="radio"
        aria-checked={!share}
        onClick={() => flip(false)}
        className={cn(
          'flex h-7 items-center gap-1 rounded-full px-3 transition',
          !share ? 'bg-surface text-ink shadow-sm' : 'text-ink-3',
        )}
      >
        <Lock className="size-3.5" /> Private
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={Boolean(share)}
        onClick={() => flip(true)}
        className={cn(
          'flex h-7 items-center gap-1 rounded-full px-3 transition',
          share ? 'bg-surface text-ink shadow-sm' : 'text-ink-3',
        )}
      >
        <Globe className="size-3.5" /> {busy ? '…' : 'Public'}
      </button>
    </div>
  )
}
