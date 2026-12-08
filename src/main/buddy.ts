import { join } from 'node:path'
import {
  app,
  BrowserWindow,
  desktopCapturer,
  globalShortcut,
  Menu,
  nativeImage,
  screen,
  shell,
  systemPreferences,
  Tray,
  type Display,
} from 'electron'
import { APP_ORIGIN } from '@shared/constants'
import {
  BUDDY_SHORTCUTS,
  shortcutLabel,
  type BuddyDisplay,
  type BuddyInvoke,
  type BuddyShortcut,
} from '@shared/buddy'
import { broadcastTo } from './ipc/handlers/app'
import type { Logger } from './log'
import { TRAY_ICON_1X, TRAY_ICON_2X } from './buddy-icon'

type Permission = BuddyInvoke['permission']
type Mode = BuddyInvoke['mode']

/**
 * The screen helper (D-068): an icon in the menu bar and global shortcuts that work over any app.
 * One see-through window covers the screen the student is on. It lets clicks through to the app
 * underneath except where the helper draws something you can press (the side panel, the board
 * card), and it is left out of screenshots so it never sees itself.
 */
export class ScreenBuddy {
  private tray: Tray | null = null
  private window: BrowserWindow | null = null
  private displayId: number | null = null
  private escapeHeld = false
  private registered: string[] = []
  private failed: string[] = []

  constructor(
    private readonly deps: {
      devServerUrl?: string
      log: Logger
      openMain: (hash?: string) => void
      /** More menu entries (quick capture, stickies, the timer pill) shown above "Open Atlas". */
      extraMenu?: () => Electron.MenuItemConstructorOptions[]
    },
  ) {}

  /** Turns the helper on (menu bar icon and shortcuts) or off. */
  setEnabled(on: boolean): void {
    if (on) {
      this.createTray()
      this.registerShortcuts()
    } else {
      this.unregisterShortcuts()
      this.tray?.destroy()
      this.tray = null
      this.hide()
    }
  }

  /** Which shortcuts are in use, and any another app already took. */
  shortcuts(): { keys: Record<BuddyShortcut, string>; failed: string[] } {
    return { keys: { ...BUDDY_SHORTCUTS }, failed: [...this.failed] }
  }

  stop(): void {
    this.unregisterShortcuts()
    this.tray?.destroy()
    this.window?.destroy()
  }

  private createTray(): void {
    if (this.tray) return
    const image = nativeImage.createFromDataURL(TRAY_ICON_1X)
    image.addRepresentation({ scaleFactor: 2, dataURL: TRAY_ICON_2X })
    if (process.platform === 'darwin') image.setTemplateImage(true)
    this.tray = new Tray(image)
    this.tray.setToolTip('Atlas: ask about your screen')
    const mac = process.platform === 'darwin'
    const key = (k: BuddyShortcut) => shortcutLabel(BUDDY_SHORTCUTS[k], mac)
    const buildMenu = (): Menu =>
      Menu.buildFromTemplate([
        ...(this.deps.extraMenu?.() ?? []),
        { label: `Ask about my screen    ${key('ask')}`, click: () => void this.invoke('ask') },
        { label: `Ask out loud    ${key('voice')}`, click: () => void this.invoke('voice') },
        { label: `Select an area    ${key('select')}`, click: () => void this.invoke('select') },
        {
          label: `Explain my screen    ${key('explain')}`,
          click: () => void this.invoke('explain'),
        },
        { type: 'separator' },
        { label: 'Open Atlas', click: () => this.deps.openMain() },
        {
          label: 'Screen helper settings…',
          click: () => this.deps.openMain('/settings?tab=helper'),
        },
        { type: 'separator' },
        { label: 'Quit Atlas', role: 'quit' },
      ])
    // Left click opens the panel straight away (what people expect from a menu bar buddy);
    // right click shows the menu.
    this.tray.on('click', () => void this.invoke('ask'))
    // Rebuilt each time it opens, so stickies and the timer pill show their current state.
    this.tray.on('right-click', () => this.tray?.popUpContextMenu(buildMenu()))
    if (!mac) this.tray.setContextMenu(buildMenu())
    if (this.trayTitle) this.tray.setTitle(this.trayTitle)
  }

  private trayTitle = ''

  /** Text beside the menu bar icon (macOS), such as the running study timer. Empty clears it. */
  setTrayTitle(text: string): void {
    this.trayTitle = text
    if (process.platform === 'darwin') this.tray?.setTitle(text)
  }

  private registerShortcuts(): void {
    this.unregisterShortcuts()
    for (const [mode, accelerator] of Object.entries(BUDDY_SHORTCUTS) as [
      BuddyShortcut,
      string,
    ][]) {
      try {
        const ok = globalShortcut.register(accelerator, () => void this.invoke(mode))
        if (ok) this.registered.push(accelerator)
        else this.failed.push(accelerator)
      } catch (error) {
        this.failed.push(accelerator)
        this.deps.log.warn(`screen helper: shortcut ${accelerator} failed: ${String(error)}`)
      }
    }
    if (this.failed.length)
      this.deps.log.warn(`screen helper: shortcuts taken by another app: ${this.failed.join(', ')}`)
  }

  private unregisterShortcuts(): void {
    for (const accelerator of this.registered) globalShortcut.unregister(accelerator)
    this.registered = []
    this.failed = []
    this.releaseEscape()
  }

  /** Escape closes the helper even while another app has the keyboard, but only while it shows. */
  private holdEscape(): void {
    if (this.escapeHeld) return
    try {
      this.escapeHeld = globalShortcut.register('Escape', () => {
        if (this.window && !this.window.isDestroyed())
          broadcastTo(this.window, 'buddy:escape', { at: Date.now() })
      })
    } catch {
      this.escapeHeld = false
    }
  }

  private releaseEscape(): void {
    if (!this.escapeHeld) return
    globalShortcut.unregister('Escape')
    this.escapeHeld = false
  }

  /** The display under the mouse, where the student is working. */
  private activeDisplay(): Display {
    return screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  }

  private describe(display: Display): BuddyDisplay {
    return {
      id: display.id,
      bounds: { ...display.bounds },
      scale: display.scaleFactor,
    }
  }

  permission(): Permission {
    if (process.platform !== 'darwin') return 'unknown'
    return systemPreferences.getMediaAccessStatus('screen') as Permission
  }

  /**
   * A picture of one display as JPEG, or null when macOS refused (no Screen Recording permission
   * gives an empty or all-black picture). The helper's own window is left out of screenshots.
   */
  async capture(displayId?: number): Promise<Uint8Array<ArrayBuffer> | null> {
    const display =
      screen.getAllDisplays().find((d) => d.id === (displayId ?? this.displayId)) ??
      this.activeDisplay()
    const size = {
      width: Math.round(display.bounds.width * display.scaleFactor),
      height: Math.round(display.bounds.height * display.scaleFactor),
    }
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size })
      const source =
        sources.find((s) => s.display_id === String(display.id)) ??
        (sources.length === 1 ? sources[0] : undefined)
      if (!source || source.thumbnail.isEmpty()) return null
      const bitmap = source.thumbnail.resize({ width: 4, height: 4 }).toBitmap()
      // A refused capture on macOS comes back as a picture of nothing but black.
      if (bitmap.every((v, i) => i % 4 === 3 || v === 0)) return null
      const jpeg = source.thumbnail.toJPEG(88)
      const bytes = new Uint8Array(new ArrayBuffer(jpeg.byteLength))
      bytes.set(jpeg)
      return bytes
    } catch (error) {
      this.deps.log.warn(`screen helper: capture failed: ${String(error)}`)
      return null
    }
  }

  /** Opens the helper on the screen the student is looking at. */
  async invoke(mode: Mode): Promise<void> {
    const display = this.activeDisplay()
    const cursor = screen.getCursorScreenPoint()
    // Look first, before the helper shows anything, so the picture is what the student saw.
    const shot = mode === 'open' ? null : await this.capture(display.id)
    const window = this.ensureWindow(display)
    const payload: BuddyInvoke = {
      mode,
      display: this.describe(display),
      shot,
      cursor: { x: cursor.x - display.bounds.x, y: cursor.y - display.bounds.y },
      permission: this.permission(),
    }
    const send = (): void => broadcastTo(window, 'buddy:invoked', payload)
    if (window.webContents.isLoading()) window.webContents.once('did-finish-load', send)
    else send()
    window.showInactive()
    // Typing needs the keyboard; a panel window takes it without bringing Atlas's main window up.
    if (mode === 'ask' || mode === 'open' || mode === 'select') window.focus()
    this.holdEscape()
  }

  /** The see-through window over one display, made on first use and moved between screens. */
  private ensureWindow(display: Display): BrowserWindow {
    const mac = process.platform === 'darwin'
    let window = this.window
    if (!window || window.isDestroyed()) {
      window = new BrowserWindow({
        ...display.bounds,
        show: false,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        hasShadow: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        enableLargerThanScreen: true,
        roundedCorners: false,
        ...(mac ? { type: 'panel' as const } : { type: 'toolbar' as const }),
        webPreferences: {
          preload: join(__dirname, '../preload/index.js'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          webSecurity: true,
          backgroundThrottling: false,
        },
      })
      window.setAlwaysOnTop(true, 'screen-saver')
      window.setVisibleOnAllWorkspaces(true, {
        visibleOnFullScreen: true,
        skipTransformProcessType: true,
      })
      // Never in its own screenshots, nor in screen shares or recordings.
      window.setContentProtection(true)
      window.setIgnoreMouseEvents(true, { forward: true })
      window.webContents.setWindowOpenHandler(({ url }) => {
        if (url.startsWith('https://')) void shell.openExternal(url)
        return { action: 'deny' }
      })
      window.webContents.on('will-navigate', (event) => event.preventDefault())
      window.on('closed', () => {
        this.window = null
        this.releaseEscape()
      })
      const base = this.deps.devServerUrl ?? `${APP_ORIGIN}/index.html`
      void window.loadURL(`${base}#/buddy`)
      this.window = window
    }
    if (this.displayId !== display.id) {
      window.setBounds(display.bounds)
      this.displayId = display.id
    }
    return window
  }

  /** Lets clicks reach the helper (over its panel or card) or pass through to the app below. */
  setInteractive(on: boolean): void {
    const window = this.window
    if (!window || window.isDestroyed()) return
    if (on) window.setIgnoreMouseEvents(false)
    else window.setIgnoreMouseEvents(true, { forward: true })
  }

  /** Takes the keyboard, for typing into the panel. */
  focus(): void {
    const window = this.window
    if (!window || window.isDestroyed()) return
    window.focus()
  }

  hide(): void {
    this.releaseEscape()
    const window = this.window
    if (!window || window.isDestroyed()) return
    window.setIgnoreMouseEvents(true, { forward: true })
    window.hide()
  }

  /** Opens System Settings at Screen Recording (macOS). */
  openPermissionSettings(): void {
    if (process.platform === 'darwin')
      void shell.openExternal(
        'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
      )
  }

  /** Starts Atlas with the computer, quietly in the menu bar. */
  setOpenAtLogin(on: boolean): void {
    if (!app.isPackaged) return
    app.setLoginItemSettings({ openAtLogin: on })
  }
}
