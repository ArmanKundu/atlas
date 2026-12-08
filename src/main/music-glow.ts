import { join } from 'node:path'
import { BrowserWindow, screen } from 'electron'
import { APP_ORIGIN } from '@shared/constants'

export interface GlowConfig {
  on: boolean
  a: string
  b: string
  size: number
  mode: 'sync' | 'idle' | 'still'
}

/**
 * The edge glow: one see-through window the size of the main screen, above everything, that lets
 * every click through. It draws a soft coloured light round the screen's edge (the page is
 * `#/glow/...` in the same renderer, which pulses with the lyrics). Mac and Windows only.
 */
export class MusicGlow {
  private win: BrowserWindow | null = null

  constructor(private readonly deps: { devServerUrl?: string }) {}

  set(config: GlowConfig): void {
    if (!config.on) {
      this.close()
      return
    }
    const area = screen.getPrimaryDisplay().bounds
    const base = this.deps.devServerUrl ?? `${APP_ORIGIN}/index.html`
    const url = `${base}#/glow/${encodeURIComponent(JSON.stringify(config))}`
    if (this.win && !this.win.isDestroyed()) {
      this.win.setBounds(area)
      void this.win.loadURL(url)
      return
    }
    const win = new BrowserWindow({
      ...area,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      focusable: false,
      skipTaskbar: true,
      resizable: false,
      movable: false,
      enableLargerThanScreen: true,
      ...(process.platform === 'darwin' ? { type: 'panel' as const } : {}),
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        backgroundThrottling: false,
      },
    })
    win.setIgnoreMouseEvents(true)
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    })
    win.webContents.on('will-navigate', (event) => event.preventDefault())
    win.once('ready-to-show', () => win.showInactive())
    win.on('closed', () => {
      if (this.win === win) this.win = null
    })
    this.win = win
    void win.loadURL(url)
  }

  close(): void {
    if (this.win && !this.win.isDestroyed()) this.win.destroy()
    this.win = null
  }
}
