import { execFile } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { mkdir, readdir, rm, stat } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { promisify } from 'node:util'
import { app, type Session } from 'electron'

const run = promisify(execFile)

/**
 * "Pick from Google Drive" (D-091): while the Add dialog waits, anything downloaded in Atlas's own
 * Google Drive window is saved to a private temp folder and handed to the dialog, instead of
 * asking where to save. Drive zips several files into one download; those are unpacked. Nothing
 * lands in the user's Downloads folder, and the temp folder is deleted once the files are added.
 */
interface Capture {
  dir: string
  ready: string[]
  pending: number
  failed: string[]
}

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

async function unzip(zip: string, into: string): Promise<string[]> {
  await mkdir(into, { recursive: true })
  if (process.platform === 'darwin') await run('/usr/bin/ditto', ['-x', '-k', zip, into])
  else await run('tar', ['-xf', zip, '-C', into])
  await rm(zip, { force: true })
  return filesUnder(into)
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
    const target = join(current.dir, `${Date.now()}-${Math.random().toString(36).slice(2)}`, name)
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
          if (extname(name).toLowerCase() === '.zip') {
            current.ready.push(...(await unzip(target, join(target, '..', 'unzipped'))))
          } else {
            current.ready.push(target)
          }
        } catch {
          current.failed.push(name)
        } finally {
          current.pending--
        }
      })()
    })
  })
}

/** Starts (or keeps) waiting for Drive downloads; old temp folders from earlier runs go. */
export async function startDriveCapture(): Promise<void> {
  if (capture) return
  const temp = app.getPath('temp')
  for (const name of await readdir(temp).catch(() => [] as string[])) {
    if (name.startsWith(PREFIX)) await rm(join(temp, name), { recursive: true, force: true })
  }
  const dir = join(temp, `${PREFIX}${Date.now()}`)
  await mkdir(dir, { recursive: true })
  capture = { dir, ready: [], pending: 0, failed: [] }
}

/** Files finished since the last call, how many are still downloading, and any that failed. */
export function takeDriveFiles(): { paths: string[]; pending: number; failed: string[] } {
  if (!capture) return { paths: [], pending: 0, failed: [] }
  const out = { paths: capture.ready, pending: capture.pending, failed: capture.failed }
  capture.ready = []
  capture.failed = []
  return out
}

/** Stops waiting and deletes the temp folder (call after the files were added, or on cancel). */
export async function stopDriveCapture(): Promise<void> {
  const current = capture
  capture = null
  if (current) await rm(current.dir, { recursive: true, force: true })
}
