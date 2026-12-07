import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, nativeTheme, shell } from 'electron'
import { AtlasError } from '@shared/errors'
import { PlatformSchema, ipcEvents, type IpcEvent, type IpcEventPayload } from '@shared/ipc'
import { startDriveCapture, stopDriveCapture, takeDriveFiles } from '../../drive-capture'
import type { Logger } from '../../log'
import type { PrefsStore } from '../../prefs'
import { isSafeExternalUrl } from '../../security'
import { openWebWindow } from '../../web-window'
import type { IpcRegistry } from '../registry'

export interface AppHandlerDeps {
  registry: IpcRegistry
  prefs: PrefsStore
  log: Logger
  windows: () => BrowserWindow[]
}

/** Sends a validated push event to every open window. */
/** Other listeners for app events (the phone companion forwards them to paired phones). */
export const eventTaps = new Set<(event: IpcEvent, data: unknown) => void>()

/** Sends one event to one window (the screen helper's own events). */
export function broadcastTo<E extends IpcEvent>(
  window: BrowserWindow,
  event: E,
  payload: IpcEventPayload<E>,
): void {
  const data = ipcEvents[event].parse(payload)
  if (!window.isDestroyed()) window.webContents.send(event, data)
}

export function broadcast<E extends IpcEvent>(
  windows: BrowserWindow[],
  event: E,
  payload: IpcEventPayload<E>,
): void {
  const data = ipcEvents[event].parse(payload)
  for (const window of windows) {
    if (!window.isDestroyed()) window.webContents.send(event, data)
  }
  for (const tap of eventTaps) tap(event, data)
}

export function registerAppHandlers({ registry, prefs, log, windows }: AppHandlerDeps): void {
  registry.handle('app:info', () => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: PlatformSchema.catch('linux').parse(process.platform),
    arch: process.arch,
    electron: process.versions.electron ?? '',
    chrome: process.versions.chrome ?? '',
    node: process.versions.node,
    isPackaged: app.isPackaged,
    systemDark: nativeTheme.shouldUseDarkColors,
  }))

  registry.handle('prefs:get', () => prefs.get())

  registry.handle('prefs:set', async (patch) => {
    const next = await prefs.set(patch)
    if (patch.theme) nativeTheme.themeSource = next.theme
    broadcast(windows(), 'prefs:changed', next)
    return next
  })

  registry.handle('shell:openExternal', async ({ url }) => {
    if (!isSafeExternalUrl(url)) {
      throw new AtlasError('forbidden', 'Atlas only opens https and mail links.')
    }
    await shell.openExternal(url)
  })

  registry.handle('shell:openWeb', ({ url }) => {
    if (!url.startsWith('https:'))
      throw new AtlasError('forbidden', 'Atlas only opens https links.')
    openWebWindow(url, log, BrowserWindow.getFocusedWindow() ?? undefined)
  })

  // "Pick from Google Drive" (D-091): Atlas's own Drive window, reopened where it was last left.
  let driveWindow: BrowserWindow | null = null
  const lastDriveFile = (): string => join(app.getPath('userData'), 'drive-last-url.txt')
  registry.handle('drive:open', async () => {
    await startDriveCapture()
    if (driveWindow && !driveWindow.isDestroyed()) {
      driveWindow.show()
      driveWindow.focus()
      return
    }
    let url = 'https://drive.google.com/drive/my-drive'
    try {
      const saved = readFileSync(lastDriveFile(), 'utf8').trim()
      if (/^https:\/\/drive\.google\.com\//.test(saved)) url = saved
    } catch {
      // first time: My Drive
    }
    const win = openWebWindow(url, log, BrowserWindow.getFocusedWindow() ?? undefined)
    driveWindow = win
    win.on('close', () => {
      const now = win.webContents.getURL()
      if (/^https:\/\/drive\.google\.com\//.test(now)) {
        try {
          writeFileSync(lastDriveFile(), now)
        } catch {
          // not worth failing over
        }
      }
    })
    win.on('closed', () => {
      if (driveWindow === win) driveWindow = null
    })
  })
  registry.handle('drive:take', () => takeDriveFiles())
  registry.handle('drive:stop', () => stopDriveCapture())

  registry.handle('log:rendererError', ({ scope, message, stack }) => {
    log.error(`renderer ${scope}: ${message}`, stack)
  })
}
