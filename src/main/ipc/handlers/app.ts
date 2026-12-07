import { app, BrowserWindow, nativeTheme, shell } from 'electron'
import { AtlasError } from '@shared/errors'
import { PlatformSchema, ipcEvents, type IpcEvent, type IpcEventPayload } from '@shared/ipc'
import {
  startDriveCapture,
  stopDriveCapture,
  takeDriveFiles,
  unzipForDialog,
} from '../../drive-capture'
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

  // "Pick from Google Drive" (D-091): Drive opens in the user's own browser, where they are
  // already signed in (Google refuses sign-in inside app windows); Atlas watches Downloads.
  registry.handle('drive:open', async () => {
    await startDriveCapture()
    await shell.openExternal('https://drive.google.com/drive/my-drive')
  })
  registry.handle('drive:take', () => takeDriveFiles())
  registry.handle('drive:unzip', ({ paths }) => unzipForDialog(paths))
  registry.handle('drive:stop', ({ added }) => stopDriveCapture(added))

  registry.handle('log:rendererError', ({ scope, message, stack }) => {
    log.error(`renderer ${scope}: ${message}`, stack)
  })
}
