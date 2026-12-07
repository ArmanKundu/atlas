import { useEffect, useState } from 'react'
import {
  entryPrompt,
  imageKey,
  logbookKey,
  markPrinted,
  LogbookEntrySchema,
  printedKey,
  readEntry,
  type LogbookEntry,
  type LogbookSubject,
  type PageSpec,
  type PrintedLog,
} from '@shared/logbook'
import { call } from '@/lib/ipc'
import { openPdf } from '@/lib/pdf'

/**
 * The logbook's data in the renderer (D-086). Entries are kept per subject in this profile's
 * settings, photos under their own keys so the list stays small. Writes are queued so photos
 * being built in the background never overwrite each other.
 */

type Listener = () => void
const cache = new Map<string, LogbookEntry[]>()
const listeners = new Map<string, Set<Listener>>()
let chain: Promise<unknown> = Promise.resolve()

function emit(subject: string): void {
  for (const l of listeners.get(subject) ?? []) l()
}

async function load(subject: string): Promise<LogbookEntry[]> {
  const hit = cache.get(subject)
  if (hit) return hit
  const raw = await call('settings:get', { key: logbookKey(subject) })
  const list = (Array.isArray(raw) ? raw : [])
    .map((r) => LogbookEntrySchema.safeParse(r))
    .flatMap((r) => (r.success ? [r.data] : []))
  cache.set(subject, list)
  return list
}

/** Applies a change to a subject's entries, one write at a time. */
export function mutate(
  subject: string,
  change: (list: LogbookEntry[]) => LogbookEntry[],
): Promise<void> {
  const run = chain.then(async () => {
    const next = change(await load(subject))
    cache.set(subject, next)
    emit(subject)
    await call('settings:set', { key: logbookKey(subject), value: next })
  })
  chain = run.catch(() => undefined)
  return run
}

export function useEntries(subject: string | null): {
  entries: LogbookEntry[]
  loading: boolean
} {
  const [state, setState] = useState<{ entries: LogbookEntry[]; loading: boolean }>({
    entries: subject ? (cache.get(subject) ?? []) : [],
    loading: Boolean(subject && !cache.has(subject)),
  })
  useEffect(() => {
    if (!subject) return
    let live = true
    const refresh = (): void => {
      void load(subject).then((entries) => live && setState({ entries, loading: false }))
    }
    const set = listeners.get(subject) ?? new Set()
    set.add(refresh)
    listeners.set(subject, set)
    refresh()
    return () => {
      live = false
      set.delete(refresh)
    }
  }, [subject])
  return state
}

/** Every subject's entries at once, for the hub counts and the brain. */
export async function loadAll(subjects: string[]): Promise<LogbookEntry[]> {
  const lists = await Promise.all(subjects.map((s) => load(s)))
  return lists.flat()
}

export function useAllEntries(subjects: string[]): LogbookEntry[] {
  const [all, setAll] = useState<LogbookEntry[]>([])
  const joined = subjects.join(',')
  useEffect(() => {
    const keys = joined ? joined.split(',') : []
    let live = true
    const refresh = (): void => {
      void loadAll(keys).then((list) => live && setAll(list))
    }
    const sets = keys.map((k) => {
      const set = listeners.get(k) ?? new Set()
      set.add(refresh)
      listeners.set(k, set)
      return set
    })
    refresh()
    return () => {
      live = false
      sets.forEach((s) => s.delete(refresh))
    }
  }, [joined])
  return all
}

export const updateEntry = (subject: string, id: string, patch: Partial<LogbookEntry>) =>
  mutate(subject, (list) =>
    list.map((e) => (e.id === id ? { ...e, ...patch, updatedAt: Date.now() } : e)),
  )

export async function removeEntry(subject: string, entry: LogbookEntry): Promise<void> {
  await mutate(subject, (list) => list.filter((e) => e.id !== entry.id))
  for (const key of [entry.stemImg, entry.workImg])
    if (key) await call('settings:set', { key, value: null })
}

/* ---------- photos ---------- */

/** Shrinks a photo, screenshot or drawing to a JPEG data URL (long side at most `max` px). */
export async function toJpeg(source: Blob | HTMLCanvasElement, max = 1600): Promise<string> {
  let canvas: HTMLCanvasElement
  if (source instanceof HTMLCanvasElement) canvas = source
  else {
    const bitmap = await createImageBitmap(source)
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
    canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('This computer cannot draw pictures here.')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
  }
  return canvas.toDataURL('image/jpeg', 0.86)
}

/** The first page of a PDF as a picture, for a question saved as a PDF. */
export async function pdfFirstPage(file: File): Promise<string> {
  const doc = await openPdf(new Uint8Array(await file.arrayBuffer()))
  const pageOne = await doc.getPage(1)
  const viewport = pageOne.getViewport({ scale: 2 })
  const canvas = document.createElement('canvas')
  canvas.width = viewport.width
  canvas.height = viewport.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This computer cannot draw pictures here.')
  await pageOne.render({ canvas, canvasContext: ctx, viewport }).promise
  return toJpeg(canvas)
}

function bytesOf(dataUrl: string): Uint8Array<ArrayBuffer> {
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
  const bin = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** Puts a picture where the AI can read it (a temp file the main process checks). */
export const stash = (dataUrl: string, name: string): Promise<string> =>
  call('files:stashBytes', { bytes: bytesOf(dataUrl), name })

export async function loadImages(keys: (string | null)[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const key of keys) {
    if (!key) continue
    const v = await call('settings:get', { key })
    if (typeof v === 'string') out[key] = v
  }
  return out
}

/* ---------- building entries with the AI ---------- */

export interface BuildInput {
  subject: LogbookSubject
  /** The question as a picture (photo, screenshot, drawn) and/or as text. */
  questionImg: string | null
  questionText: string
  /** What the student wrote: a photo, a drawing, or typed. */
  workImg: string | null
  workText: string
  marks: number | null
  guide: string
  source: string
}

export async function buildEntry(input: BuildInput): Promise<LogbookEntry> {
  const id = crypto.randomUUID()
  const files: string[] = []
  if (input.questionImg) files.push(await stash(input.questionImg, `question-${id}.jpg`))
  if (input.workImg) files.push(await stash(input.workImg, `working-${id}.jpg`))
  const res = await call('ai:complete', {
    task: 'logbook_entry',
    prompt: entryPrompt({
      subject: input.subject,
      question: input.questionText,
      working: input.workText,
      marks: input.marks,
      guide: input.guide,
      source: input.source,
      photos: { question: Boolean(input.questionImg), working: Boolean(input.workImg) },
    }),
    subjectId: null,
    files: files.length ? files : undefined,
  })
  const entry = readEntry(res.text, input.subject, {
    id,
    now: Date.now(),
    source: input.source,
    marks: input.marks,
  })
  if (!entry) throw new Error('The AI’s reply could not be read. Try again.')
  if (input.questionImg) {
    entry.stemImg = imageKey(id, 'q')
    await call('settings:set', { key: entry.stemImg, value: input.questionImg })
  }
  if (input.workImg) {
    entry.workImg = imageKey(id, 'w')
    await call('settings:set', { key: entry.workImg, value: input.workImg })
  }
  if (!entry.stem && input.questionText) entry.stem = input.questionText.slice(0, 6000)
  await mutate(input.subject.key, (list) => [...list, entry])
  return entry
}

/* ---------- the background queue: keep adding while earlier ones build ---------- */

export interface QueueItem {
  id: string
  subject: string
  label: string
  thumb: string | null
  state: 'waiting' | 'building' | 'failed'
  error: string | null
  input: BuildInput
}

let queue: QueueItem[] = []
const queueListeners = new Set<Listener>()
let running = false

function setQueue(next: QueueItem[]): void {
  queue = next
  queueListeners.forEach((l) => l())
}

async function pump(onDone: (entry: LogbookEntry) => void): Promise<void> {
  if (running) return
  running = true
  try {
    for (;;) {
      const item = queue.find((q) => q.state === 'waiting')
      if (!item) break
      setQueue(queue.map((q) => (q.id === item.id ? { ...q, state: 'building' } : q)))
      try {
        const entry = await buildEntry(item.input)
        setQueue(queue.filter((q) => q.id !== item.id))
        onDone(entry)
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Something went wrong.'
        setQueue(
          queue.map((q) => (q.id === item.id ? { ...q, state: 'failed', error: message } : q)),
        )
      }
    }
  } finally {
    running = false
  }
}

let doneHandler: (entry: LogbookEntry) => void = () => undefined

export function setQueueDone(handler: (entry: LogbookEntry) => void): void {
  doneHandler = handler
}

export function enqueue(input: BuildInput, label: string): void {
  setQueue([
    ...queue,
    {
      id: crypto.randomUUID(),
      subject: input.subject.key,
      label,
      thumb: input.questionImg,
      state: 'waiting',
      error: null,
      input,
    },
  ])
  void pump((e) => doneHandler(e))
}

export function retry(id: string): void {
  setQueue(queue.map((q) => (q.id === id ? { ...q, state: 'waiting', error: null } : q)))
  void pump((e) => doneHandler(e))
}

export function dismiss(id: string): void {
  setQueue(queue.filter((q) => q.id !== id))
}

export function useQueue(subject: string | null): QueueItem[] {
  const [, force] = useState(0)
  useEffect(() => {
    const l = (): void => force((n) => n + 1)
    queueListeners.add(l)
    return () => {
      queueListeners.delete(l)
    }
  }, [])
  return subject ? queue.filter((q) => q.subject === subject) : queue
}

/* ---------- printing ---------- */

export async function loadPrinted(subject: string): Promise<PrintedLog> {
  const raw = await call('settings:get', { key: printedKey(subject) })
  return raw && typeof raw === 'object' ? (raw as PrintedLog) : {}
}

/** Records pages as printed now and saves the log. */
export async function recordPrinted(
  subject: string,
  log: PrintedLog,
  pages: PageSpec[],
): Promise<PrintedLog> {
  const next = markPrinted(log, pages, Date.now())
  await call('settings:set', { key: printedKey(subject), value: next })
  return next
}

/** Reads a dropped, picked or pasted file as a picture (the first page of a PDF). */
export async function fileToImage(file: File): Promise<string | null> {
  if (file.type === 'application/pdf') return pdfFirstPage(file)
  if (file.type.startsWith('image/')) return toJpeg(file)
  return null
}
