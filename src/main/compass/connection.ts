import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BrowserWindow, Notification, session } from 'electron'
import {
  classIdsFrom,
  localDay,
  parseLessons,
  PLAN_URL_GUESSES,
  planUrl,
  schoolBriefing,
  templateFrom,
  type CompassLesson,
  type LessonPlanRef,
} from '@shared/compass-lessons'
import { parseLearningTasks, stripHtml, tidyText, type CompassTask } from '@shared/compass-tasks'
import { refreshBody } from '@shared/compass-requests'
import { schoolAlerts } from '@shared/school-alerts'
import { AtlasError } from '@shared/errors'
import type { CompassStatus } from '@shared/ipc'
import { extractText } from '../extract-text'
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
  /** How Compass serves a lesson-plan file, as a template with `{fa}` and `{wnid}`. */
  lessonPlan?: string
}

interface LessonsFile {
  at: number
  lessons: CompassLesson[]
  /** 'ok' once plans can be read; 'needs-sample' until Atlas has seen Compass open one. */
  planStatus: 'ok' | 'needs-sample' | 'none'
}

/** Per-class or binary requests: the sync handles lessons itself and skips files. */
const SKIP_REPLAY = /GetLessonsByActivityId|ByActivityId$|FileDownload|GetHeaderImageUrl/i
const LESSONS_PATH = '/Services/Activity.svc/GetLessonsByActivityId'
const DAY = 86_400_000
const KEEP_SIGNED_IN_DAYS = 30
/** Requests every student can make: a refusal here means the sign-in has ended. */
const CORE = /GetMyToolbarClasses|GetAllLearningTasksByUserId|GetCalendarEventsByUser/i
/** Compass answers a signed-out request with HTTP 500 and this body. */
const isDenied = (status: number, text: string): boolean =>
  status === 500 && /"denied"\s*:\s*true/.test(text)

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
  private watchingDownloads = false
  private timer: ReturnType<typeof setInterval> | undefined
  private window: BrowserWindow | null = null

  constructor(
    private readonly profiles: ProfileManager,
    private readonly log: Logger,
    private readonly onChange: () => void,
  ) {}

  private keeping = new WeakSet<Electron.Session>()

  /**
   * Compass signs in with session cookies, which a browser forgets when it quits, so every
   * restart of Atlas signed the student out. Like a "remember me" box, Atlas gives Compass's own
   * cookies an expiry so they survive a restart. They stay in this profile's private cookie store;
   * Atlas never reads their values for anything else.
   */
  private keepSignedIn(web: Electron.Session): void {
    if (this.keeping.has(web)) return
    this.keeping.add(web)
    web.cookies.on('changed', (_event, cookie, _cause, removed) => {
      if (removed || !cookie.session || !cookie.domain) return
      if (!/compass\.education$/i.test(cookie.domain.replace(/^\./, ''))) return
      const host = cookie.domain.replace(/^\./, '')
      void web.cookies
        .set({
          url: `https://${host}${cookie.path ?? '/'}`,
          name: cookie.name,
          value: cookie.value,
          ...(cookie.hostOnly ? {} : { domain: cookie.domain }),
          path: cookie.path,
          secure: cookie.secure,
          httpOnly: cookie.httpOnly,
          sameSite: cookie.sameSite,
          expirationDate: Date.now() / 1000 + KEEP_SIGNED_IN_DAYS * 86_400,
        })
        .catch(() => undefined)
    })
  }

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
    this.keepSignedIn(web)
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
    // Lesson plans can open in a pop-up or as a download: learn their address from those too.
    contents.on('did-create-window', (child) => {
      if (recording) this.record(child.webContents, host, baseUrl)
    })
    if (!this.watchingDownloads) {
      this.watchingDownloads = true
      this.ses().on('will-download', (_event, item) => {
        try {
          const url = new URL(item.getURL())
          if (url.hostname === host) this.learnPlanUrl(url.pathname + url.search)
        } catch {
          // not a URL Atlas can use
        }
      })
    }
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
        if (url.hostname !== host) return
        if (request.method === 'GET') this.learnPlanUrl(url.pathname + url.search)
        if (!/\/services\//i.test(url.pathname)) return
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

  /** When Compass opens a lesson plan in its window, remember how it asked for the file. */
  private learnPlanUrl(path: string): void {
    const lessons = this.readLessons()
    if (!lessons) return
    for (const l of lessons.lessons) {
      if (!l.plan) continue
      const template = templateFrom(path, l.plan)
      if (!template) continue
      const map = this.readMap()
      if (!map || map.lessonPlan === template) return
      map.lessonPlan = template
      this.writeMap(map)
      this.log.info('compass lesson-plan address learned')
      return
    }
  }

  private readLessons(): LessonsFile | null {
    try {
      return JSON.parse(readFileSync(this.file('compass-lessons.json'), 'utf8')) as LessonsFile
    } catch {
      return null
    }
  }

  private readPlans(): Record<string, string> {
    try {
      return JSON.parse(readFileSync(this.file('compass-plans.json'), 'utf8')) as Record<
        string,
        string
      >
    } catch {
      return {}
    }
  }

  private async postJson(baseUrl: string, path: string, body: string): Promise<unknown> {
    const response = await this.ses().fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' },
      body,
      redirect: 'manual',
    })
    if (!response.ok) return null
    return JSON.parse(await response.text()) as unknown
  }

  /** Downloads one lesson plan and returns its text, or null if that address didn't give a file. */
  private async fetchPlan(baseUrl: string, template: string, plan: LessonPlanRef) {
    const response = await this.ses().fetch(`${baseUrl}${planUrl(template, plan)}`, {
      redirect: 'manual',
    })
    if (!response.ok) return null
    const type = response.headers.get('content-type') ?? ''
    const buf = Buffer.from(await response.arrayBuffer())
    if (!buf.length || /json/i.test(type)) return null
    const head = buf.subarray(0, 8).toString('latin1')
    if (/html/i.test(type) || head.trimStart().startsWith('<')) {
      const html = buf.toString('utf8')
      // A sign-in page or the full Compass app is not a plan.
      if (/<html[\s>]/i.test(html) && /(login|sign in|compass\.education\/assets)/i.test(html))
        return null
      return stripHtml(html)
    }
    const ext = head.startsWith('%PDF')
      ? '.pdf'
      : head.startsWith('PK')
        ? /presentation/i.test(type)
          ? '.pptx'
          : '.docx'
        : /text\/plain/i.test(type)
          ? '.txt'
          : null
    if (!ext) return null
    if (ext === '.txt') return buf.toString('utf8')
    const dir = mkdtempSync(join(tmpdir(), 'atlas-plan-'))
    try {
      const path = join(dir, `plan${ext}`)
      writeFileSync(path, buf)
      return (await extractText(path)).text
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }

  /**
   * Lessons for every class (not just the one opened while mapping), and the text of the plans
   * teachers attached to lessons from a week back to a week ahead.
   */
  private async syncLessons(map: CompassMap, results: Record<string, unknown>): Promise<void> {
    const template = map.requests[LESSONS_PATH]
    const toolbarKey = Object.keys(results).find((k) => /GetMyToolbarClasses$/i.test(k))
    const ids = classIdsFrom(toolbarKey ? results[toolbarKey] : null)
    if (!template || !ids.length) return
    const now = Date.now()
    let base: Record<string, unknown>
    try {
      base = JSON.parse(template.body ?? '{}') as Record<string, unknown>
    } catch {
      base = {}
    }
    const lessons: CompassLesson[] = []
    for (const id of ids) {
      try {
        const answer = await this.postJson(
          map.baseUrl,
          LESSONS_PATH,
          JSON.stringify({ ...base, activityId: id }),
        )
        if (answer) lessons.push(...parseLessons(answer, now))
      } catch (error) {
        this.log.warn('compass lessons request failed', { error: String(error) })
      }
    }
    lessons.sort((a, b) => a.start.localeCompare(b.start))

    const plans = this.readPlans()
    const wanted = lessons.filter(
      (l) =>
        l.plan &&
        Date.parse(l.start) > now - 7 * DAY &&
        Date.parse(l.start) < now + 8 * DAY &&
        plans[l.plan.fileAssetId] === undefined,
    )
    let working = map.lessonPlan ?? null
    let failures = 0
    for (const lesson of wanted.slice(0, 40)) {
      const plan = lesson.plan
      if (!plan) continue
      const candidates = working ? [working] : [...PLAN_URL_GUESSES]
      let text: string | null = null
      for (const candidate of candidates) {
        try {
          text = await this.fetchPlan(map.baseUrl, candidate, plan)
        } catch {
          text = null
        }
        if (text !== null) {
          working = candidate
          break
        }
      }
      if (text === null) {
        // Don't keep knocking: after a few misses, wait until Compass shows how it's done.
        if (++failures >= 3) break
        continue
      }
      plans[plan.fileAssetId] = text.replace(/\s+\n/g, '\n').trim().slice(0, 6000)
    }
    // Keep plans only for lessons still in the window, so the file stays small.
    const keep = new Set(lessons.flatMap((l) => (l.plan ? [l.plan.fileAssetId] : [])))
    const kept = Object.fromEntries(
      Object.entries(plans)
        .filter(([key]) => keep.has(key))
        .map(([key, text]) => [key, tidyText(text)]),
    )
    if (working && working !== map.lessonPlan) {
      const latest = this.readMap()
      if (latest) this.writeMap({ ...latest, lessonPlan: working })
    }
    const anyPlans = lessons.some((l) => l.plan)
    const file: LessonsFile = {
      at: now,
      lessons,
      planStatus: !anyPlans ? 'none' : working ? 'ok' : 'needs-sample',
    }
    writeFileSync(this.file('compass-lessons.json'), JSON.stringify(file))
    writeFileSync(this.file('compass-plans.json'), JSON.stringify(kept))
  }

  /**
   * System notifications for anything new from school: lesson plans posted and results
   * released, each with a tip. The first run only records what is already there.
   */
  announce(): void {
    if (!this.profiles.current || !Notification.isSupported()) return
    try {
      const path = this.file('compass-seen.json')
      const seen = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as string[]) : null
      const { alerts, seen: next } = schoolAlerts({
        seen,
        tasks: this.tasks().tasks,
        lessons: this.lessons().lessons,
        now: Date.now(),
      })
      writeFileSync(path, JSON.stringify(next))
      for (const alert of alerts.slice(0, 4)) {
        const note = new Notification({ title: alert.title, body: alert.body })
        note.on('click', () => {
          const win = BrowserWindow.getAllWindows()[0]
          if (!win) return
          if (win.isMinimized()) win.restore()
          win.focus()
          void win.webContents.executeJavaScript(`location.hash = '#${alert.route}'`)
        })
        note.show()
      }
    } catch (error) {
      this.log.warn('school alerts failed', { error: String(error) })
    }
  }

  /** Lessons near today with any plan text Atlas has read. */
  lessons(): {
    at: number | null
    planStatus: LessonsFile['planStatus']
    lessons: (CompassLesson & { planText: string | null })[]
  } {
    if (!this.profiles.current) return { at: null, planStatus: 'none', lessons: [] }
    const file = this.readLessons()
    const plans = this.readPlans()
    return {
      at: file?.at ?? null,
      planStatus: file?.planStatus ?? 'none',
      lessons: (file?.lessons ?? []).map((l) => ({
        ...l,
        planText: l.plan ? (plans[l.plan.fileAssetId] ?? null) : null,
      })),
    }
  }

  /** What the chat assistant is told about the student's day: classes, plans, due work, results. */
  briefing(): string {
    if (!this.profiles.current) return ''
    const now = Date.now()
    const lessons = this.readLessons()?.lessons ?? []
    const startOfToday = new Date(`${localDay(now)}T00:00:00`).getTime()
    let events: { title: string; start: string; kind?: string }[]
    try {
      events = this.profiles
        .db()
        .all(
          `SELECT title, kind, source, starts_at FROM calendar_events
           WHERE deleted_at IS NULL AND starts_at >= ? AND starts_at < ?`,
          startOfToday,
          startOfToday + 2 * DAY,
        )
        // With Compass lessons synced, the school iCal timetable would only repeat them.
        .filter(
          (r) => !(lessons.length && r['source'] === 'compass_ical' && r['kind'] === 'lesson'),
        )
        .map((r) => ({
          title: String(r['title']),
          start: new Date(Number(r['starts_at'])).toISOString(),
          kind: String(r['kind']),
        }))
    } catch {
      events = []
    }
    return schoolBriefing({
      now,
      lessons,
      tasks: this.tasks().tasks,
      plans: this.readPlans(),
      events,
      syncedAt: this.profiles.db().getSetting<number | null>('compass.lastSyncedAt', null),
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
      // Subjects the student removed (say, last year's Units 1&2) stay out on every sync.
      const hidden = new Set(this.profiles.db().getSetting<string[]>('compass.hiddenSubjects', []))
      const tasks = parseLearningTasks(data.results ?? {}).filter((t) => !hidden.has(t.subject))
      return { at: data.at ?? null, tasks }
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
      if (SKIP_REPLAY.test(request.path.split('?')[0] ?? '')) continue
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
        const text = await response.text()
        if (isDenied(response.status, text)) {
          // Some requests are refused to students even when signed in (a staff list); only a
          // refusal of the basics means Compass has signed the student out.
          if (CORE.test(request.path)) {
            expired = true
            break
          }
          continue
        }
        if (!response.ok) continue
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
      try {
        await this.syncLessons(map, results)
      } catch (error) {
        this.log.warn('compass lesson sync failed', { error: String(error) })
      }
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
    for (const name of [
      'compass-map.json',
      'compass-data.json',
      'compass-lessons.json',
      'compass-plans.json',
      'compass-seen.json',
    ])
      rmSync(this.file(name), { force: true })
    this.onChange()
    return this.status()
  }
}
