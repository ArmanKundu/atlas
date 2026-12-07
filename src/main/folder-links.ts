import { createReadStream, watch, type FSWatcher, type Stats } from 'node:fs'
import { readdir, stat, writeFile } from 'node:fs/promises'
import { extname, join, parse, relative, resolve, sep } from 'node:path'
import { AtlasError } from '@shared/errors'
import {
  FolderLinkSchema,
  describeFolder,
  safeFileName,
  type FolderLink,
  type FolderLinkStatus,
} from '@shared/folder-links'
import type { Database, Row } from './db/database'
import { newId } from './db/database'
import { IMPORTABLE_EXTENSIONS, importPaths, replaceSourceFile } from './library'
import type { Logger } from './log'

const SETTING = 'folderLinks'
const IMPORTABLE = new Set(IMPORTABLE_EXTENSIONS.map((e) => `.${e}`))
const SCAN_LIMIT = 3000
/** Drive writes a file in pieces; wait for the events to settle before reading. */
const DEBOUNCE_MS = 1200
/** A full rescan now and then, in case a change event was missed. */
const RESCAN_MS = 2 * 60_000
/** Asking Drive to fetch one online-only file gives up after this long. */
const DOWNLOAD_TIMEOUT_MS = 3 * 60_000
/**
 * After one online-only file fails (Drive paused, offline or stuck), leave that folder alone this
 * long. A stuck Drive read keeps one of Node's four file threads busy until macOS gives up, so
 * queueing more of them stalls every other file task in Atlas (D-091).
 */
const DOWNLOAD_BACKOFF_MS = 15 * 60_000

export interface FolderEntry {
  path: string
  size: number
  mtimeMs: number
  /** No content on disk yet (Drive's "online-only" placeholder). */
  onlineOnly: boolean
}

/**
 * Google Drive for desktop (macOS File Provider) leaves online-only files "dataless": the real
 * size is reported but no blocks are allocated until something reads the file.
 */
export function isOnlineOnly(info: Pick<Stats, 'size' | 'blocks'>): boolean {
  return process.platform !== 'win32' && info.size > 0 && info.blocks === 0
}

/** Every importable file under `root`, skipping hidden files and folders. */
export async function scanFolder(root: string, limit = SCAN_LIMIT): Promise<FolderEntry[]> {
  const out: FolderEntry[] = []
  const walk = async (dir: string): Promise<void> => {
    let names: string[]
    try {
      names = await readdir(dir)
    } catch {
      return
    }
    for (const name of names.sort()) {
      if (out.length >= limit) return
      if (name.startsWith('.') || name.startsWith('~$')) continue
      const path = join(dir, name)
      const info = await stat(path).catch(() => null)
      if (!info) continue
      if (info.isDirectory()) await walk(path)
      else if (info.isFile() && IMPORTABLE.has(extname(name).toLowerCase())) {
        out.push({ path, size: info.size, mtimeMs: info.mtimeMs, onlineOnly: isOnlineOnly(info) })
      }
    }
  }
  await walk(root)
  return out
}

/** Soft-deleted: the student removed it from the library. */
const isRemoved = (row: Row): boolean => row['deletedAt'] !== null && row['deletedAt'] !== undefined

export interface SyncResult {
  imported: number
  updated: number
  gone: number
  onlineOnly: string[]
  files: number
}

/**
 * Brings the library in line with one linked folder. New files are imported (through the same
 * path as any import), edited files replace their stored copy in place, deleted files are
 * marked as gone, and online-only files are left until Drive has their content. If the folder
 * itself cannot be reached nothing is marked gone: Drive may just not be running.
 */
export async function syncFolder(
  db: Database,
  filesDir: string,
  link: FolderLink,
): Promise<SyncResult> {
  const root = await stat(link.path).catch(() => null)
  if (!root?.isDirectory()) {
    throw new AtlasError('unavailable', 'That folder cannot be reached right now.')
  }
  const entries = await scanFolder(link.path)
  const rows = db
    .all('SELECT * FROM sources WHERE link_id = ?', link.id)
    .map((r) => db.decode('sources', r))
  const byPath = new Map<string, Row>()
  for (const row of rows) {
    const path = String(row['originPath'] ?? '')
    // A live row wins over one the student removed; a removed one is remembered so it stays out.
    if (!byPath.has(path) || !isRemoved(row)) byPath.set(path, row)
  }
  const result: SyncResult = { imported: 0, updated: 0, gone: 0, onlineOnly: [], files: 0 }
  const seen = new Set<string>()

  for (const entry of entries) {
    seen.add(entry.path)
    const row = byPath.get(entry.path)
    if (entry.onlineOnly) {
      if (!row) result.onlineOnly.push(entry.path)
      else if (row['originMissing'])
        db.update('sources', String(row['id']), { originMissing: false })
      continue
    }
    result.files++
    if (row && isRemoved(row)) continue
    if (row) {
      const id = String(row['id'])
      const same = row['originMtime'] === entry.mtimeMs && row['size'] === entry.size
      if (!same) {
        await replaceSourceFile(db, filesDir, id, entry.path)
        result.updated++
      }
      db.update('sources', id, { originMtime: entry.mtimeMs, originMissing: false })
      continue
    }
    const [created] = await importPaths(db, filesDir, {
      subjectId: link.subjectId,
      paths: [entry.path],
    }).catch(() => [] as Row[]) // gone again between the scan and now: picked up next time
    if (!created) continue
    // The same bytes may already be in the library: link that row unless another file owns it.
    if (created['linkId'] && created['originPath'] !== entry.path) continue
    db.update('sources', String(created['id']), {
      linkId: link.id,
      originPath: entry.path,
      originMtime: entry.mtimeMs,
      originMissing: false,
    })
    result.imported++
  }

  for (const [path, row] of byPath) {
    if (seen.has(path) || isRemoved(row) || row['originMissing']) continue
    db.update('sources', String(row['id']), { originMissing: true })
    result.gone++
  }
  return result
}

/** Reads a file to the end, which makes Drive for desktop download an online-only file. */
function materialise(path: string): Promise<void> {
  return new Promise((done, fail) => {
    const stream = createReadStream(path, { highWaterMark: 1 << 20 })
    const timer = setTimeout(() => {
      stream.destroy()
      fail(new Error('Google Drive took too long to download it.'))
    }, DOWNLOAD_TIMEOUT_MS)
    stream.on('data', () => undefined)
    stream.on('end', () => {
      clearTimeout(timer)
      done()
    })
    stream.on('error', (error) => {
      clearTimeout(timer)
      fail(error)
    })
  })
}

/** A name in `dir` that is not taken yet: "Name.pdf", then "Name 2.pdf", and so on. */
async function freeName(dir: string, name: string): Promise<string> {
  const { name: base, ext } = parse(name)
  for (let n = 1; n < 500; n++) {
    const candidate = join(dir, n === 1 ? `${base}${ext}` : `${base} ${n}${ext}`)
    if (!(await stat(candidate).catch(() => null))) return candidate
  }
  return join(dir, `${base} ${Date.now()}${ext}`)
}

interface Live {
  link: FolderLink
  watcher: FSWatcher | null
  timer: ReturnType<typeof setTimeout> | null
  running: Promise<void> | null
  again: boolean
  state: Omit<FolderLinkStatus, keyof FolderLink | 'name' | 'place' | 'drive'>
}

export interface FolderLinksDeps {
  /** The open profile's database and files folder, or null while no profile is open. */
  profile: () => { db: Database; filesDir: string; dataDir: string } | null
  log: Logger
  /** The library or a link's state changed. */
  onChanged: (what: 'library' | 'links') => void
}

/**
 * The linked folders of the open profile: each is watched (recursively) while the app runs and
 * rescanned every couple of minutes in case an event was missed.
 */
export class FolderLinks {
  private live = new Map<string, Live>()
  /** Folder link id → time before which online-only downloads are not tried again. */
  private stalledUntil = new Map<string, number>()
  private interval: ReturnType<typeof setInterval> | null = null

  constructor(private readonly deps: FolderLinksDeps) {}

  private stored(db: Database): FolderLink[] {
    const raw = db.getSetting<unknown[]>(SETTING, [])
    return (Array.isArray(raw) ? raw : []).flatMap((item) => {
      const parsed = FolderLinkSchema.safeParse(item)
      return parsed.success ? [parsed.data] : []
    })
  }

  private profile() {
    const p = this.deps.profile()
    if (!p) throw new AtlasError('unavailable', 'Open a profile first.')
    return p
  }

  /** Stops watching and starts again for whichever profile is open now. */
  restart(): void {
    this.stop()
    const p = this.deps.profile()
    if (!p) return
    for (const link of this.stored(p.db)) this.start(link)
  }

  private ensureInterval(): void {
    if (this.interval) return
    this.interval = setInterval(() => {
      for (const id of this.live.keys()) this.schedule(id, 0)
    }, RESCAN_MS)
    this.interval.unref?.()
  }

  stop(): void {
    if (this.interval) clearInterval(this.interval)
    this.interval = null
    for (const entry of this.live.values()) {
      entry.watcher?.close()
      if (entry.timer) clearTimeout(entry.timer)
    }
    this.live.clear()
  }

  private start(link: FolderLink): void {
    const entry: Live = {
      link,
      watcher: null,
      timer: null,
      running: null,
      again: false,
      state: {
        reachable: true,
        files: 0,
        imported: 0,
        onlineOnly: 0,
        gone: 0,
        syncing: false,
        lastSync: null,
        error: null,
      },
    }
    this.live.set(link.id, entry)
    this.ensureInterval()
    this.watch(entry)
    this.schedule(link.id, 0)
  }

  private watch(entry: Live): void {
    if (entry.watcher) return
    try {
      entry.watcher = watch(entry.link.path, { recursive: true }, (_event, name) => {
        const file = typeof name === 'string' ? name : ''
        if (file.split(/[/\\]/).some((part) => part.startsWith('.'))) return
        this.schedule(entry.link.id, DEBOUNCE_MS)
      })
      entry.watcher.on('error', () => {
        entry.watcher?.close()
        entry.watcher = null
        this.schedule(entry.link.id, DEBOUNCE_MS)
      })
    } catch {
      entry.watcher = null // retried on the next sync
    }
  }

  private schedule(id: string, delay: number): void {
    const entry = this.live.get(id)
    if (!entry) return
    if (entry.timer) clearTimeout(entry.timer)
    entry.timer = setTimeout(() => {
      entry.timer = null
      void this.sync(id)
    }, delay)
  }

  /** Runs one sync of a link, or queues one more if a sync is already running. */
  sync(id: string): Promise<void> {
    const entry = this.live.get(id)
    if (!entry) return Promise.resolve()
    if (entry.running) {
      entry.again = true
      return entry.running
    }
    entry.running = (async () => {
      do {
        entry.again = false
        await this.syncOnce(entry)
      } while (entry.again && this.live.get(id) === entry)
    })().finally(() => {
      entry.running = null
    })
    return entry.running
  }

  private async syncOnce(entry: Live): Promise<void> {
    const p = this.deps.profile()
    if (!p) return
    entry.state.syncing = true
    this.deps.onChanged('links')
    try {
      const result = await syncFolder(p.db, p.filesDir, entry.link)
      this.watch(entry)
      const counts = p.db.one(
        `SELECT COUNT(*) FILTER (WHERE origin_missing = 0) AS here,
                COUNT(*) FILTER (WHERE origin_missing = 1) AS gone
         FROM sources WHERE link_id = ? AND deleted_at IS NULL`,
        entry.link.id,
      )
      Object.assign(entry.state, {
        reachable: true,
        files: result.files + result.onlineOnly.length,
        imported: Number(counts?.['here'] ?? 0),
        onlineOnly: result.onlineOnly.length,
        gone: Number(counts?.['gone'] ?? 0),
        lastSync: Date.now(),
        error: null,
      })
      if (result.imported || result.updated || result.gone) {
        this.deps.log.info('linked folder synced', {
          imported: result.imported,
          updated: result.updated,
          gone: result.gone,
        })
        this.deps.onChanged('library')
      }
    } catch (error) {
      const unreachable = error instanceof AtlasError && error.code === 'unavailable'
      entry.state.reachable = !unreachable
      entry.state.error = unreachable
        ? 'Atlas cannot reach this folder. If it is in Google Drive, check Drive for desktop is running.'
        : error instanceof Error
          ? error.message
          : 'Could not read this folder.'
      if (!unreachable) this.deps.log.warn('linked folder sync failed', { error: String(error) })
    } finally {
      entry.state.syncing = false
      this.deps.onChanged('links')
    }
  }

  list(): FolderLinkStatus[] {
    const p = this.deps.profile()
    if (!p) return []
    return this.stored(p.db).map((link) => {
      const state = this.live.get(link.id)?.state
      return {
        ...link,
        ...describeFolder(link.path),
        reachable: state?.reachable ?? false,
        files: state?.files ?? 0,
        imported: state?.imported ?? 0,
        onlineOnly: state?.onlineOnly ?? 0,
        gone: state?.gone ?? 0,
        syncing: state?.syncing ?? false,
        lastSync: state?.lastSync ?? null,
        error: state?.error ?? null,
      }
    })
  }

  async add(input: { path: string; subjectId: string | null }): Promise<FolderLinkStatus> {
    const p = this.profile()
    const path = resolve(input.path)
    const info = await stat(path).catch(() => null)
    if (!info?.isDirectory()) throw new AtlasError('bad_request', 'Pick a folder, not a file.')
    const inside = (a: string, b: string): boolean => {
      const rel = relative(b, a)
      return rel === '' || (!rel.startsWith('..') && !rel.startsWith(sep) && !/^[a-z]:/i.test(rel))
    }
    if (inside(p.dataDir, path) || inside(path, p.dataDir)) {
      throw new AtlasError('bad_request', "That folder holds Atlas's own data. Pick another one.")
    }
    const links = this.stored(p.db)
    const clash = links.find((l) => inside(path, l.path) || inside(l.path, path))
    if (clash) throw new AtlasError('conflict', 'That folder, or one around it, is linked already.')
    const link: FolderLink = { id: newId(), path, subjectId: input.subjectId, addedAt: Date.now() }
    p.db.setSetting(SETTING, [...links, link])
    this.start(link)
    await this.sync(link.id)
    const status = this.list().find((l) => l.id === link.id)
    if (!status) throw new AtlasError('internal', 'The folder was linked but cannot be shown.')
    return status
  }

  /** Stops watching a folder. Files already imported stay in the library, no longer linked. */
  remove(id: string): void {
    const p = this.profile()
    const entry = this.live.get(id)
    entry?.watcher?.close()
    if (entry?.timer) clearTimeout(entry.timer)
    this.live.delete(id)
    p.db.setSetting(
      SETTING,
      this.stored(p.db).filter((l) => l.id !== id),
    )
    p.db.tx(() =>
      p.db.run(
        'UPDATE sources SET link_id = NULL, origin_missing = 0, updated_at = ? WHERE link_id = ?',
        Date.now(),
        id,
      ),
    )
    this.deps.onChanged('library')
    this.deps.onChanged('links')
  }

  setSubject(id: string, subjectId: string | null): void {
    const p = this.profile()
    p.db.setSetting(
      SETTING,
      this.stored(p.db).map((l) => (l.id === id ? { ...l, subjectId } : l)),
    )
    const entry = this.live.get(id)
    if (entry) entry.link = { ...entry.link, subjectId }
    this.deps.onChanged('links')
  }

  /** Asks Drive for every online-only file in a folder, one at a time, then imports them. */
  async download(id: string): Promise<{ downloaded: number; failed: number }> {
    const entry = this.live.get(id)
    if (!entry) throw new AtlasError('not_found', 'That folder is no longer linked.')
    const pending = (await scanFolder(entry.link.path)).filter((e) => e.onlineOnly)
    if (Date.now() < (this.stalledUntil.get(id) ?? 0))
      return { downloaded: 0, failed: pending.length }
    let downloaded = 0
    let failed = 0
    for (const [index, file] of pending.entries()) {
      try {
        await materialise(file.path)
        downloaded++
      } catch (error) {
        // Drive is not answering: stop here rather than tie up more file threads.
        failed += pending.length - index
        this.stalledUntil.set(id, Date.now() + DOWNLOAD_BACKOFF_MS)
        this.deps.log.warn('online-only file did not download; pausing Drive downloads', {
          error: String(error),
        })
        break
      }
    }
    await this.sync(id)
    return { downloaded, failed }
  }

  /**
   * Writes a file into a linked folder (Drive for desktop then uploads it). The watcher imports
   * it like any other new file.
   */
  async saveInto(input: { linkId: string; name: string; bytes: Uint8Array }): Promise<string> {
    const entry = this.live.get(input.linkId)
    if (!entry) throw new AtlasError('not_found', 'That folder is no longer linked.')
    const dir = await stat(entry.link.path).catch(() => null)
    if (!dir?.isDirectory()) {
      throw new AtlasError('unavailable', 'Atlas cannot reach that folder right now.')
    }
    const target = await freeName(entry.link.path, safeFileName(input.name))
    await writeFile(target, input.bytes, { flag: 'wx' })
    this.schedule(input.linkId, 300)
    return target
  }
}
