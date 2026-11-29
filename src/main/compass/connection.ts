import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BrowserWindow, session } from 'electron'
import { parseLearningTasks, type CompassTask } from '@shared/compass-tasks'
import { refreshBody } from '@shared/compass-requests'
import { AtlasError } from '@shared/errors'
import type { CompassStatus } from '@shared/ipc'
import type { Logger } from '../log'
import type { ProfileManager } from '../profiles'

/**
 * Compass connection. The student signs in themselves in an Atlas window showing the real Compass
 * page; Atlas never sees the password, it only keeps the signed-in session (cookies in a separate
 * store per profile). While that window is open, Atlas notes which data requests each Compass page
 * makes ("the map"), so the sync can ask for the same data later. Read-only: Atlas only replays
 * requests that Compass's own pages made to read data, never ones that save or post anything.
 * The map and the synced data stay in the profile folder on this computer.
 */

interface MappedRequest {
  path: string
  method: string
  body: string | null
  sample: string | null
  count: number
  seenAt: number
}

interface CompassMap {
  baseUrl: string
  requests: Record<string, MappedRequest>
}

const SYNC_MS = 30 * 60_000
const SAMPLE_LIMIT = 60_000
/** Requests that read data. Anything that sounds like it changes something is never recorded. */
export const WRITE_VERB =
  /^(save|update|delete|remove|create|add|insert|submit|post|send|upload|set|mark|toggle|change|edit|log(?:in|out)|auth|sign)/i

/** Whether a Compass service method only reads (judged by the verb its name starts with). */
export const isReadMethod = (name: string): boolean => !WRITE_VERB.test(name)

export const SECTIONS = {
  calendar: /calendar/i,
  tasks: /learningtask/i,
  lessons: /(activity|lesson|class)/i,
  resources: /(fileasset|resource|document|folder)/i,
  news: /newsfeed|news/i,
  results: /(result|grade|report|assessment)/i,
} as const

export function normaliseBaseUrl(raw: string): string {
  let url: URL
  try {
    url = new URL(raw.trim().startsWith('http') ? raw.trim() : `https://${raw.trim()}`)
  } catch {
    throw new AtlasError('bad_request', 'That does not look like a Compass address.')
  }
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.compass.education'))
    throw new AtlasError(
      'bad_request',
      'Use your school’s Compass address, like yourschool.compass.education.',
    )
  return `https://${url.hostname}`
}

export class CompassConnection {
  private timer: ReturnType<typeof setInterval> | undefined
  private window: BrowserWindow | null = null

  constructor(
    private readonly profiles: ProfileManager,
    private readonly log: Logger,
    private readonly onChange: () => void,
  ) {}

  private profileId(): string {
    const id = this.profiles.current?.id
    if (!id) throw new AtlasError('unavailable', 'Open a profile first.')
    return id
  }

  private ses(): Electron.Session {
    const web = session.fromPartition(`persist:compass-${this.profileId()}`)
    web.setUserAgent(
      web
        .getUserAgent()
        .replace(/\s?Electron\/\S+/, '')
        .replace(/\s?Atlas\/\S+/i, ''),
    )
    return web
  }

  private file(name: string): string {
    return join(this.profiles.filesDir(this.profileId()), '..', name)
  }

  private readMap(): CompassMap | null {
    const path = this.file('compass-map.json')
    if (!existsSync(path)) return null
    try {
      return JSON.parse(readFileSync(path, 'utf8')) as CompassMap
    } catch {
      return null
    }
  }

  private writeMap(map: CompassMap): void {
    writeFileSync(this.file('compass-map.json'), JSON.stringify(map, null, 2))
  }

  status(): CompassStatus {
    if (!this.profiles.current)
      return {
        baseUrl: null,
        connected: false,
        lastSyncedAt: null,
        error: null,
        mapped: [],
        requests: 0,
        mapping: false,
      }
    const db = this.profiles.db()
    const map = this.readMap()
    const paths = Object.keys(map?.requests ?? {})
    return {
      baseUrl: db.getSetting<string | null>('compass.baseUrl', null),
      connected: db.getSetting<number | null>('compass.signedInAt', null) !== null,
      lastSyncedAt: db.getSetting<number | null>('compass.lastSyncedAt', null),
      error: db.getSetting<string | null>('compass.lastError', null),
      // Grades arrive inside the learning-tasks answer, so finding tasks means results too.
      mapped: (Object.keys(SECTIONS) as (keyof typeof SECTIONS)[]).filter((k) =>
        paths.some((p) => SECTIONS[k].test(p) || (k === 'results' && SECTIONS.tasks.test(p))),
      ),
      requests: paths.length,
      mapping: this.window !== null,
    }
  }

  /** Opens Compass for the student to sign in, then keeps the window open to map their pages. */
  connect(rawUrl: string, parent?: BrowserWindow): CompassStatus {
    const baseUrl = normaliseBaseUrl(rawUrl)
    const db = this.profiles.db()
    db.setSetting('compass.baseUrl', baseUrl)
    if (this.window) {
      this.window.focus()
      return this.status()
    }
    const host = new URL(baseUrl).hostname
    const win = new BrowserWindow({
      width: 1200,
      height: 840,
      title: 'Compass · Atlas',
      autoHideMenuBar: true,
      ...(parent ? { x: parent.getBounds().x + 40, y: parent.getBounds().y + 40 } : {}),
      webPreferences: {
        session: this.ses(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
      },
    })
    this.window = win
    const contents = win.webContents
    // Sign-in pop-ups (school Google or Microsoft accounts) stay in this window's cookie store.
    contents.setWindowOpenHandler(({ url }) =>
      url.startsWith('https:')
        ? { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true } }
        : { action: 'deny' },
    )
    contents.on('page-title-updated', (event, title) => {
      event.preventDefault()
      win.setTitle(
        this.status().connected
          ? `${title} · Atlas is mapping your Compass: open a class, Learning Tasks, Resources and the News Feed, then close this window`
          : `${title} · Sign in to Compass`,
      )
    })
    contents.on('did-navigate', (_e, url) => {
      let next: URL
      try {
        next = new URL(url)
      } catch {
        return
      }
      if (next.hostname === host && !/login|authenticate|logout/i.test(next.pathname)) {
        if (db.getSetting<number | null>('compass.signedInAt', null) === null) {
          db.setSetting('compass.signedInAt', Date.now())
          db.setSetting('compass.lastError', null)
          this.onChange()
        }
        startRecording()
      }
    })
    // The recorder starts only once signed in, so the sign-in step is never watched.
    let recording = false
    const startRecording = (): void => {
      if (recording) return
      recording = true
      this.record(contents, host, baseUrl)
    }
    if (db.getSetting<number | null>('compass.signedInAt', null) !== null) startRecording()
    win.on('closed', () => {
      this.window = null
      this.onChange()
      if (this.status().connected) void this.sync().catch(() => undefined)
    })
    void win.loadURL(`${baseUrl}/`)
    this.onChange()
    return this.status()
  }

  /** Notes the data requests Compass pages make, with a sample of each answer, through DevTools. */
  private record(contents: Electron.WebContents, host: string, baseUrl: string): void {
    const pending = new Map<string, { path: string; method: string; body: string | null }>()
    try {
      contents.debugger.attach('1.3')
    } catch (error) {
      this.log.warn('compass recorder could not attach', { error: String(error) })
      return
    }
    void contents.debugger.sendCommand('Network.enable')
    contents.debugger.on('message', (_event, method, params: Record<string, unknown>) => {
      if (method === 'Network.requestWillBeSent') {
        const request = params['request'] as { url: string; method: string; postData?: string }
        let url: URL
        try {
          url = new URL(request.url)
        } catch {
          return
        }
        if (url.hostname !== host || !/\/services\//i.test(url.pathname)) return
        const name = url.pathname.split('/').pop() ?? ''
        if (!isReadMethod(name)) return
        pending.set(String(params['requestId']), {
          path: url.pathname + url.search,
          method: request.method,
          body: request.postData?.slice(0, 8000) ?? null,
        })
      } else if (method === 'Network.loadingFinished') {
        const id = String(params['requestId'])
        const seen = pending.get(id)
        if (!seen) return
        pending.delete(id)
        void contents.debugger
          .sendCommand('Network.getResponseBody', { requestId: id })
          .then((result: { body: string }) => {
            const map = this.readMap() ?? { baseUrl, requests: {} }
            const key = seen.path.split('?')[0] ?? seen.path
            const before = map.requests[key]
            map.requests[key] = {
              path: seen.path,
              method: seen.method,
              body: seen.body,
              sample: result.body.slice(0, SAMPLE_LIMIT),
              count: (before?.count ?? 0) + 1,
              seenAt: Date.now(),
            }
            this.writeMap(map)
            this.onChange()
          })
          .catch(() => undefined)
      }
    })
  }

  /** The learning tasks from the last sync, with their grades and feedback. */
  tasks(): { at: number | null; tasks: CompassTask[] } {
    if (!this.profiles.current) return { at: null, tasks: [] }
    try {
      const data = JSON.parse(readFileSync(this.file('compass-data.json'), 'utf8')) as {
        at?: number
        results?: Record<string, unknown>
      }
      return { at: data.at ?? null, tasks: parseLearningTasks(data.results ?? {}) }
    } catch {
      return { at: null, tasks: [] }
    }
  }

  /** Asks Compass again for everything on the map and keeps the latest answers. */
  async sync(): Promise<CompassStatus> {
    const db = this.profiles.db()
    const map = this.readMap()
    if (!map || db.getSetting<number | null>('compass.signedInAt', null) === null)
      return this.status()
    const results: Record<string, unknown> = {}
    let expired = false
    for (const request of Object.values(map.requests)) {
      try {
        const response = await this.ses().fetch(`${map.baseUrl}${request.path}`, {
          method: request.method,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            Accept: 'application/json',
          },
          body:
            request.method === 'GET'
              ? undefined
              : (refreshBody(request.path, request.body, Date.now()) ?? undefined),
          redirect: 'manual',
        })
        if (
          response.status === 401 ||
          response.status === 403 ||
          (response.status >= 300 && response.status < 400)
        ) {
          expired = true
          break
        }
        if (!response.ok) continue
        const text = await response.text()
        results[request.path.split('?')[0] ?? request.path] = JSON.parse(text) as unknown
      } catch (error) {
        this.log.warn('compass sync request failed', { error: String(error) })
      }
    }
    if (expired) {
      db.setSetting('compass.signedInAt', null)
      db.setSetting('compass.lastError', 'Compass signed you out. Reconnect to keep syncing.')
    } else {
      writeFileSync(this.file('compass-data.json'), JSON.stringify({ at: Date.now(), results }))
      db.setSetting('compass.lastSyncedAt', Date.now())
      db.setSetting('compass.lastError', null)
    }
    this.onChange()
    return this.status()
  }

  start(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = setInterval(() => {
      if (this.profiles.current && this.status().connected) void this.sync().catch(() => undefined)
    }, SYNC_MS)
  }

  /** Signs out of Compass in Atlas and forgets the map and synced data. */
  async disconnect(): Promise<CompassStatus> {
    this.window?.close()
    await this.ses().clearStorageData()
    const db = this.profiles.db()
    for (const key of ['compass.signedInAt', 'compass.lastSyncedAt', 'compass.lastError'])
      db.setSetting(key, null)
    for (const name of ['compass-map.json', 'compass-data.json'])
      rmSync(this.file(name), { force: true })
    this.onChange()
    return this.status()
  }
}
