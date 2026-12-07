import { execFile } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { copyFile, mkdir, readdir, rename, rm, stat, unlink } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { promisify } from 'node:util'
import { app, type Session } from 'electron'

const run = promisify(execFile)

/**
 * "Pick from Google Drive" (D-091): while the Add dialog waits, PDFs and zips downloaded from
 * Google Drive are moved into a private temp folder and handed to the dialog. Google refuses
 * sign-in inside app windows, so Drive opens in the user's own browser and Atlas watches the
 * Downloads folder for new files (moving them out, so nothing is left to clean up). Downloads in
 * Atlas's own web window are caught directly too. Drive zips a folder or several files into one
 * download; those are unpacked. Each download keeps its original (PDF or zip) under
 * `<id>/original/`: once the files are added the temp folder is deleted, but if the dialog closes
 * without adding (or Atlas quit mid-way) the originals go back to Downloads, so nothing a user
 * downloaded is ever thrown away.
 */
interface Capture {
  dir: string
  ready: string[]
  pending: number
  failed: string[]
  /** Downloads folder: names there before waiting began (never touched), and sizes seen last tick. */
  seen: Set<string>
  sizes: Map<string, number>
  watching: ReturnType<typeof setInterval> | null
  /** Browser downloads still in progress (.crdownload / .download / .part). */
  inBrowser: number
}

const PARTIAL = /\.(crdownload|download|part)$/i
const WANTED = /\.(pdf|zip)$/i

let capture: Capture | null = null
const attached = new WeakSet<Session>()

const PREFIX = 'atlas-drive-'

/** A file name safe to write: no separators, nothing hidden. */
const safeName = (name: string): string =>
  basename(name)
    .replace(/[/\\:\0]/g, '-')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 180) || 'Download'

/** Every file under `dir`, skipping hidden files and macOS zip leftovers. */
async function filesUnder(dir: string): Promise<string[]> {
  const out: string[] = []
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    if (name.startsWith('.') || name === '__MACOSX') continue
    const path = join(dir, name)
    const info = await stat(path).catch(() => null)
    if (info?.isDirectory()) out.push(...(await filesUnder(path)))
    else if (info) out.push(path)
  }
  return out
}

/** Unpacks a zip, keeping the zip itself (it is the original that may go back to Downloads). */
async function unzip(zip: string, into: string): Promise<string[]> {
  await mkdir(into, { recursive: true })
  if (process.platform === 'darwin') await run('/usr/bin/ditto', ['-x', '-k', zip, into])
  else await run('tar', ['-xf', zip, '-C', into])
  return filesUnder(into)
}

/** A fresh folder for one download: `<id>/original/` holds the file as downloaded. */
function slot(dir: string): string {
  return join(dir, `${Date.now()}-${Math.random().toString(36).slice(2)}`)
}

/** The files the dialog gets from one finished download (the PDF, or the zip's contents). */
async function unpack(original: string): Promise<string[]> {
  if (extname(original).toLowerCase() !== '.zip') return [original]
  return unzip(original, join(original, '..', '..', 'unzipped'))
}

/** "Name.pdf", or "Name 2.pdf" and so on if Downloads already has one. */
async function freeIn(dir: string, name: string): Promise<string> {
  const ext = extname(name)
  const stem = name.slice(0, name.length - ext.length)
  for (let n = 1; n < 500; n++) {
    const path = join(dir, n === 1 ? name : `${stem} ${n}${ext}`)
    if (!(await stat(path).catch(() => null))) return path
  }
  return join(dir, `${stem} ${Date.now()}${ext}`)
}

/** Puts every original under a capture folder back in Downloads, then deletes the folder. */
async function restore(dir: string): Promise<void> {
  const downloads = app.getPath('downloads')
  for (const id of await readdir(dir).catch(() => [] as string[])) {
    const originals = join(dir, id, 'original')
    for (const name of await readdir(originals).catch(() => [] as string[])) {
      if (name.startsWith('.')) continue
      await move(join(originals, name), await freeIn(downloads, name)).catch(() => undefined)
    }
  }
  await rm(dir, { recursive: true, force: true })
}

/** Hooks the Drive window's session once; downloads are only captured while a dialog waits. */
export function attachDriveCapture(web: Session): void {
  if (attached.has(web)) return
  attached.add(web)
  web.on('will-download', (_event, item) => {
    const current = capture
    if (!current) return // not waiting: the normal "save as" behaviour
    const name = safeName(item.getFilename())
    current.pending++
    // Each download gets its own folder, so two files with the same name never clash.
    const target = join(slot(current.dir), 'original', name)
    mkdirSync(join(target, '..'), { recursive: true }) // setSavePath must be called synchronously
    item.setSavePath(target)
    item.once('done', (_e, state) => {
      void (async () => {
        try {
          if (capture !== current) return
          if (state !== 'completed') {
            current.failed.push(name)
            return
          }
          current.ready.push(...(await unpack(target)))
        } catch {
          current.failed.push(name)
        } finally {
          current.pending--
        }
      })()
    })
  })
}

/** Moves a file, copying across volumes when a rename can't. */
async function move(from: string, to: string): Promise<void> {
  try {
    await rename(from, to)
  } catch {
    await copyFile(from, to)
    await unlink(from)
  }
}

/** One look at the Downloads folder: takes new PDFs and zips once their size has settled. */
async function scanDownloads(current: Capture): Promise<void> {
  const downloads = app.getPath('downloads')
  const names = await readdir(downloads).catch(() => [] as string[])
  current.inBrowser = names.filter((n) => !current.seen.has(n) && PARTIAL.test(n)).length
  for (const name of names) {
    if (current.seen.has(name) || name.startsWith('.') || !WANTED.test(name)) continue
    const from = join(downloads, name)
    const info = await stat(from).catch(() => null)
    if (!info?.isFile()) continue
    // Wait one more tick if the size is still changing.
    if (current.sizes.get(name) !== info.size) {
      current.sizes.set(name, info.size)
      continue
    }
    current.seen.add(name)
    if (capture !== current) return
    current.pending++
    try {
      const folder = join(slot(current.dir), 'original')
      await mkdir(folder, { recursive: true })
      const to = join(folder, safeName(name))
      await move(from, to)
      current.ready.push(...(await unpack(to)))
    } catch {
      current.failed.push(name)
    } finally {
      current.pending--
    }
  }
}

/** Starts (or keeps) waiting for Drive downloads; leftovers from an earlier run go back first. */
export async function startDriveCapture(): Promise<void> {
  if (capture) return
  const temp = app.getPath('temp')
  for (const name of await readdir(temp).catch(() => [] as string[])) {
    if (name.startsWith(PREFIX)) await restore(join(temp, name))
  }
  const dir = join(temp, `${PREFIX}${Date.now()}`)
  await mkdir(dir, { recursive: true })
  const seen = new Set(await readdir(app.getPath('downloads')).catch(() => [] as string[]))
  const current: Capture = {
    dir,
    ready: [],
    pending: 0,
    failed: [],
    seen,
    sizes: new Map(),
    watching: null,
    inBrowser: 0,
  }
  capture = current
  let busy = false
  current.watching = setInterval(() => {
    if (busy) return
    busy = true
    void scanDownloads(current).finally(() => {
      busy = false
    })
  }, 1000)
}

/** Temp folders holding zips the user dropped or picked in the dialog, unpacked. */
let zipDirs: string[] = []

/**
 * Unpacks zips dropped or picked in the Add dialog (the zip itself is left where it is) and
 * returns the files inside. The folders go when the dialog closes.
 */
export async function unzipForDialog(
  paths: string[],
): Promise<{ paths: string[]; failed: string[] }> {
  const out: string[] = []
  const failed: string[] = []
  for (const zip of paths) {
    if (!/\.zip$/i.test(zip)) continue
    const dir = join(
      app.getPath('temp'),
      `${PREFIX}zip-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    )
    zipDirs.push(dir)
    try {
      out.push(...(await unzip(zip, dir)))
    } catch {
      failed.push(basename(zip))
    }
  }
  return { paths: out, failed }
}

/** Files finished since the last call, how many are still downloading, and any that failed. */
export function takeDriveFiles(): { paths: string[]; pending: number; failed: string[] } {
  if (!capture) return { paths: [], pending: 0, failed: [] }
  const out = {
    paths: capture.ready,
    pending: capture.pending + capture.inBrowser,
    failed: capture.failed,
  }
  capture.ready = []
  capture.failed = []
  return out
}

/**
 * Stops waiting. If the files were added, Atlas has its own copies and the temp folder goes;
 * otherwise every original download goes back to the Downloads folder.
 */
export async function stopDriveCapture(added: boolean): Promise<void> {
  for (const dir of zipDirs) await rm(dir, { recursive: true, force: true })
  zipDirs = []
  const current = capture
  capture = null
  if (!current) return
  if (current.watching) clearInterval(current.watching)
  if (added) await rm(current.dir, { recursive: true, force: true })
  else await restore(current.dir)
}
