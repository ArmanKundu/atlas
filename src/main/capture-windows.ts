import { join } from 'node:path'
import {
  BrowserWindow,
  Notification,
  app,
  globalShortcut,
  screen,
  shell,
  type BrowserWindowConstructorOptions,
  type MenuItemConstructorOptions,
  type Rectangle,
} from 'electron'
import { APP_ORIGIN } from '@shared/constants'
import { shortcutLabel } from '@shared/buddy'
import { readTags } from '@shared/captures'
import { broadcastTo } from './ipc/handlers/app'
import type { Logger } from './log'
import type { ProfileManager } from './profiles'

/** The default key for quick capture. Changed in Settings → Capture. */
export const DEFAULT_CAPTURE_SHORTCUT = 'Control+Alt+N'

const CARD_WIDTH = 560
const STICKY_DEFAULT = { width: 300, height: 380 }
const WATCH_MS = 5000

type Bounds = Pick<Rectangle, 'x' | 'y' | 'width' | 'height'>

interface TimerSaved {
  mode: 'focus' | 'stopwatch'
  runningSince: number | null
  banked: number
  startedAt: number | null
}

/** Seconds studied in a saved timer state, counting the run in progress. */
export function timerElapsed(state: TimerSaved, now: number): number {
  return (
    state.banked +
    (state.runningSince ? Math.max(0, Math.floor((now - state.runningSince) / 1000)) : 0)
  )
}

/** "12:05" or "1:02:03", for the menu bar. */
export function clockText(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

/**
 * The small floating windows that work over any app, even with Atlas's own window closed:
 * the quick-capture card (opened by a global shortcut), pinned stickies, and the timer pill.
 * It also watches the study timer in the background, so a finished focus session or a reached
 * daily goal sends a notification and the menu bar shows the time.
 *
 * Every window is the same renderer, at `#/capture`, `#/sticky/<tag>` and `#/pill`. On a Mac
 * the card and stickies sit on the system's translucent material (vibrancy).
 */
export class CaptureWindows {
  private card: BrowserWindow | null = null
  private pill: BrowserWindow | null = null
  private readonly stickies = new Map<string, BrowserWindow>()
  private shortcut = DEFAULT_CAPTURE_SHORTCUT
  private registered = false
  /** True while windows are being closed by us (quit, profile switch), not by the student. */
  private closing = false
  private watchTimer: ReturnType<typeof setInterval> | null = null
  private notifiedFocusFor = 0
  private notifiedGoalDay = ''
  private goalSeenDay = ''

  constructor(
    private readonly deps: {
      devServerUrl?: string
      log: Logger
      profiles: ProfileManager
      openMain: (hash?: string) => void
      /** Shows text beside the menu bar icon (the running timer); empty clears it. */
      setTrayTitle: (text: string) => void
    },
  ) {}

  /* ---------- Settings kept in the open profile ---------- */

  private read<T>(key: string, fallback: T): T {
    try {
      return this.deps.profiles.current
        ? this.deps.profiles.db().getSetting<T>(key, fallback)
        : fallback
    } catch {
      return fallback
    }
  }

  private write(key: string, value: unknown): void {
    try {
      if (this.deps.profiles.current) this.deps.profiles.db().setSetting(key, value)
    } catch (error) {
      this.deps.log.warn(`capture: could not save ${key}: ${String(error)}`)
    }
  }

  /* ---------- Lifecycle ---------- */

  /** Starts the shortcut, brings back the stickies and pill left open, and starts the watch. */
  start(): void {
    app.on('before-quit', () => {
      this.closing = true
    })
    this.apply()
    if (!this.watchTimer) this.watchTimer = setInterval(() => this.watch(), WATCH_MS)
  }

  /** Re-reads everything after the profile changed. */
  apply(): void {
    this.closing = true
    for (const window of this.stickies.values()) window.destroy()
    this.stickies.clear()
    this.pill?.destroy()
    this.pill = null
    this.card?.destroy()
    this.card = null
    this.closing = false
    this.notifiedFocusFor = 0
    if (!this.deps.profiles.current) {
      this.unregister()
      this.deps.setTrayTitle('')
      return
    }
    this.register(this.read<string>('capture.shortcut', DEFAULT_CAPTURE_SHORTCUT))
    for (const tag of this.read<string[]>('capture.stickies.open', [])) this.openSticky(tag, false)
    if (this.read<boolean>('capture.pill.open', false)) this.setPill(true, false)
  }

  stop(): void {
    this.closing = true
    this.unregister()
    if (this.watchTimer) clearInterval(this.watchTimer)
    this.watchTimer = null
    for (const window of [this.card, this.pill, ...this.stickies.values()]) window?.destroy()
  }

  /* ---------- The shortcut ---------- */

  private unregister(): void {
    if (this.shortcut && this.registered) globalShortcut.unregister(this.shortcut)
    this.registered = false
  }

  /** Makes `accelerator` the capture key. False when another app already has it. */
  register(accelerator: string): boolean {
    this.unregister()
    this.shortcut = accelerator
    try {
      this.registered = globalShortcut.register(accelerator, () => this.showCapture())
    } catch (error) {
      this.registered = false
      this.deps.log.warn(`capture: shortcut ${accelerator} failed: ${String(error)}`)
    }
    if (!this.registered) this.deps.log.warn(`capture: shortcut ${accelerator} is taken`)
    return this.registered
  }

  setShortcut(accelerator: string): boolean {
    const ok = this.register(accelerator)
    // Keep the old key if the new one is unusable.
    if (ok) this.write('capture.shortcut', accelerator)
    else this.register(this.read<string>('capture.shortcut', DEFAULT_CAPTURE_SHORTCUT))
    return ok
  }

  status(): { shortcut: string; registered: boolean; openStickies: string[]; pill: boolean } {
    return {
      shortcut: this.shortcut,
      registered: this.registered,
      openStickies: [...this.stickies.keys()],
      pill: Boolean(this.pill && !this.pill.isDestroyed() && this.pill.isVisible()),
    }
  }

  /* ---------- Window plumbing ---------- */

  private base(): string {
    return this.deps.devServerUrl ?? `${APP_ORIGIN}/index.html`
  }

  /** A frameless always-on-top window of the app, shown over everything, on every space. */
  private float(
    hash: string,
    options: BrowserWindowConstructorOptions,
    material: 'glass' | 'clear',
    level: 'floating' | 'screen-saver' = 'floating',
  ): BrowserWindow {
    const mac = process.platform === 'darwin'
    const win = new BrowserWindow({
      show: false,
      frame: false,
      hasShadow: material === 'glass',
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      ...(material === 'glass'
        ? mac
          ? {
              transparent: true,
              backgroundColor: '#00000000',
              vibrancy: 'under-window' as const,
              visualEffectState: 'active' as const,
            }
          : process.platform === 'win32'
            ? { backgroundMaterial: 'acrylic' as const }
            : { transparent: true, backgroundColor: '#00000000' }
        : { transparent: true, backgroundColor: '#00000000' }),
      ...(mac ? { type: 'panel' as const } : {}),
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        backgroundThrottling: false,
      },
      ...options,
    })
    win.setAlwaysOnTop(true, level)
    win.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    })
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://')) void shell.openExternal(url)
      return { action: 'deny' }
    })
    win.webContents.on('will-navigate', (event) => event.preventDefault())
    void win.loadURL(`${this.base()}#${hash}`)
    return win
  }

  /** A saved position, only if it is still on a screen that exists. */
  private onScreen(bounds: Bounds | undefined): Bounds | null {
    if (!bounds) return null
    const area = screen.getDisplayMatching(bounds).workArea
    const visible =
      bounds.x + bounds.width > area.x + 40 &&
      bounds.x < area.x + area.width - 40 &&
      bounds.y + 40 > area.y &&
      bounds.y < area.y + area.height - 40
    return visible ? bounds : null
  }

  /* ---------- Quick capture card ---------- */

  showCapture(): void {
    if (!this.deps.profiles.current) {
      this.deps.openMain()
      return
    }
    if (!this.card || this.card.isDestroyed()) {
      const card = this.float(
        '/capture',
        { width: CARD_WIDTH, height: 150, resizable: false },
        'glass',
      )
      // Closes when you click away, like a launcher.
      card.on('blur', () => {
        if (!card.webContents.isDevToolsOpened()) card.hide()
      })
      // Drag it anywhere: it opens there next time.
      let moveTimer: ReturnType<typeof setTimeout> | null = null
      card.on('moved', () => {
        if (moveTimer) clearTimeout(moveTimer)
        moveTimer = setTimeout(() => {
          if (card.isDestroyed()) return
          const [x = 0, y = 0] = card.getPosition()
          this.write('capture.card', { x, y })
        }, 300)
      })
      card.on('closed', () => {
        if (moveTimer) clearTimeout(moveTimer)
        this.card = null
      })
      this.card = card
    }
    const card = this.card
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
    const [width = CARD_WIDTH] = card.getSize()
    const [, height = 150] = card.getSize()
    const dragged = this.read<{ x: number; y: number } | null>('capture.card', null)
    const spot = dragged ? this.onScreen({ ...dragged, width, height }) : null
    card.setPosition(
      spot?.x ?? Math.round(area.x + (area.width - width) / 2),
      spot?.y ?? Math.round(area.y + area.height * 0.2),
    )
    const tell = (): void => broadcastTo(card, 'capture:shown', { at: Date.now() })
    card.show()
    card.focus()
    if (card.webContents.isLoading()) card.webContents.once('did-finish-load', tell)
    else tell()
  }

  hideCapture(): void {
    if (this.card && !this.card.isDestroyed()) this.card.hide()
  }

  /** The card or pill asks to be as big as its content. */
  resize(kind: 'card' | 'pill', width: number, height: number): void {
    const window = kind === 'card' ? this.card : this.pill
    if (!window || window.isDestroyed()) return
    const [w = width, h = height] = window.getContentSize()
    if (w === width && h === height) return
    window.setContentSize(width, height)
  }

  /* ---------- Stickies ---------- */

  private stickyOpenList(): string[] {
    return [...this.stickies.keys()]
  }

  /** Opens (or brings forward) the sticky for one tag. */
  openSticky(tag: string, focus = true): void {
    const existing = this.stickies.get(tag)
    if (existing && !existing.isDestroyed()) {
      if (focus) {
        existing.show()
        existing.focus()
      }
      return
    }
    const saved = this.onScreen(this.read<Record<string, Bounds>>('capture.stickies', {})[tag])
    const area = screen.getPrimaryDisplay().workArea
    const slot = this.stickies.size
    const bounds: Bounds = saved ?? {
      ...STICKY_DEFAULT,
      x: area.x + area.width - STICKY_DEFAULT.width - 24 - slot * 28,
      y: area.y + 48 + slot * 28,
    }
    const float = this.read<{ float?: boolean } | null>('capture.look', null)?.float ?? true
    const win = this.float(
      `/sticky/${encodeURIComponent(tag)}`,
      { ...bounds, resizable: true, minWidth: 230, minHeight: 150 },
      'glass',
    )
    if (!float) {
      win.setAlwaysOnTop(false)
      win.setVisibleOnAllWorkspaces(false)
    }
    let timer: ReturnType<typeof setTimeout> | null = null
    const remember = (): void => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        if (win.isDestroyed()) return
        const all = this.read<Record<string, Bounds>>('capture.stickies', {})
        this.write('capture.stickies', { ...all, [tag]: win.getBounds() })
      }, 400)
    }
    win.on('moved', remember)
    win.on('resized', remember)
    win.on('closed', () => {
      if (timer) clearTimeout(timer)
      this.stickies.delete(tag)
      if (!this.closing) this.write('capture.stickies.open', this.stickyOpenList())
    })
    this.stickies.set(tag, win)
    if (focus) win.show()
    else win.showInactive()
    this.write('capture.stickies.open', this.stickyOpenList())
  }

  closeSticky(tag: string): void {
    const window = this.stickies.get(tag)
    if (window && !window.isDestroyed()) window.close()
  }

  toggleSticky(tag: string): void {
    if (this.stickies.has(tag)) this.closeSticky(tag)
    else this.openSticky(tag)
  }

  /* ---------- Timer pill ---------- */

  setPill(open: boolean, remember = true): void {
    if (remember) this.write('capture.pill.open', open)
    if (!open) {
      if (this.pill && !this.pill.isDestroyed()) this.pill.hide()
      return
    }
    if (!this.deps.profiles.current) return
    if (!this.pill || this.pill.isDestroyed()) {
      const area = screen.getPrimaryDisplay().workArea
      const size = { width: 380, height: 84 }
      const saved = this.onScreen(this.read<Bounds | undefined>('capture.pill', undefined))
      const pill = this.float(
        '/pill',
        {
          width: saved?.width ?? size.width,
          height: saved?.height ?? size.height,
          x: saved?.x ?? Math.round(area.x + (area.width - size.width) / 2),
          y: saved?.y ?? Math.round(area.y + area.height - size.height - 96),
          resizable: false,
        },
        'clear',
        'screen-saver',
      )
      let timer: ReturnType<typeof setTimeout> | null = null
      pill.on('moved', () => {
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => {
          if (!pill.isDestroyed()) this.write('capture.pill', pill.getBounds())
        }, 400)
      })
      pill.on('closed', () => {
        if (timer) clearTimeout(timer)
        this.pill = null
      })
      this.pill = pill
    }
    this.pill.showInactive()
  }

  /* ---------- Menu bar entries ---------- */

  /** Items for the menu bar icon's menu. */
  menuItems(): MenuItemConstructorOptions[] {
    const mac = process.platform === 'darwin'
    const tags = readTags(this.read<unknown>('capture.tags', null))
    return [
      {
        label: `Quick capture    ${shortcutLabel(this.shortcut, mac)}`,
        click: () => this.showCapture(),
      },
      {
        label: 'Stickies',
        submenu: tags.map((tag) => ({
          label: tag.label,
          type: 'checkbox' as const,
          checked: this.stickies.has(tag.id),
          click: () => this.toggleSticky(tag.id),
        })),
      },
      {
        label: this.status().pill ? 'Hide timer pill' : 'Show timer pill',
        click: () => this.setPill(!this.status().pill),
      },
      { type: 'separator' },
    ]
  }

  /* ---------- Watching the study timer in the background ---------- */

  private watch(): void {
    if (!this.deps.profiles.current) return
    try {
      const db = this.deps.profiles.db()
      const now = Date.now()
      const state = db.getSetting<TimerSaved | null>('timer.state', null)
      const goals = readGoals(
        db.one("SELECT study_goals AS g FROM profile_meta WHERE id = 'me'")?.['g'],
      )
      const active = state !== null && (state.runningSince !== null || state.banked > 0)
      const elapsed = state && active ? timerElapsed(state, now) : 0
      const target = goals.focusMinutes * 60
      const running = (state?.runningSince ?? null) !== null

      // Beside the menu bar icon: the time left (focus) or time studied (stopwatch).
      this.deps.setTrayTitle(
        !state || !active
          ? ''
          : state.mode === 'focus'
            ? clockText(Math.max(0, target - elapsed))
            : clockText(elapsed),
      )

      if (
        state &&
        state.mode === 'focus' &&
        running &&
        elapsed >= target &&
        state.startedAt &&
        this.notifiedFocusFor !== state.startedAt
      ) {
        this.notifiedFocusFor = state.startedAt
        this.notify(
          'Focus session complete',
          'Take a break, or keep going. Stop the timer to log it.',
          '/timer',
        )
      }

      const day = new Date(now)
      day.setHours(0, 0, 0, 0)
      const key = `${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`
      if (goals.dailyMinutes > 0) {
        const done = Number(
          db.one(
            'SELECT COALESCE(SUM(seconds), 0) AS n FROM study_sessions WHERE deleted_at IS NULL AND started_at >= ?',
            day.getTime(),
          )?.['n'] ?? 0,
        )
        const reached = done + (running ? elapsed : 0) >= goals.dailyMinutes * 60
        // The first look each day only learns where things stand: a goal already met before
        // Atlas started is not announced again.
        if (this.goalSeenDay !== key) {
          this.goalSeenDay = key
          if (reached) this.notifiedGoalDay = key
        }
        if (reached && this.notifiedGoalDay !== key) {
          this.notifiedGoalDay = key
          this.notify(
            'Daily goal reached',
            `You have studied ${goals.dailyMinutes} minutes today. Well done.`,
            '/timer',
          )
        }
      }
    } catch (error) {
      this.deps.log.warn(`capture: timer watch failed: ${String(error)}`)
    }
  }

  private notify(title: string, body: string, hash: string): void {
    if (!Notification.isSupported()) return
    const note = new Notification({ title, body })
    note.on('click', () => this.deps.openMain(hash))
    note.show()
  }
}

function readGoals(raw: unknown): { focusMinutes: number; dailyMinutes: number } {
  try {
    const parsed = JSON.parse(String(raw ?? '{}')) as Record<string, unknown>
    const focus = Number(parsed['focusMinutes'])
    const daily = Number(parsed['dailyMinutes'])
    return {
      focusMinutes: Number.isFinite(focus) && focus > 0 ? focus : 25,
      dailyMinutes: Number.isFinite(daily) && daily >= 0 ? daily : 120,
    }
  } catch {
    return { focusMinutes: 25, dailyMinutes: 120 }
  }
}
