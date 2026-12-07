import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, shell } from 'electron'
import { AtlasError } from '@shared/errors'
import { logbookSubject } from '@shared/logbook'
import type { ProfileManager } from '../../profiles'
import type { IpcRegistry } from '../registry'

/** Where the print template's pictures were saved; used when no folder has been picked. */
const DEFAULT_ART = join(homedir(), 'Downloads', 'Atlas Error Logbooks', 'template', 'assets')
const ART_SETTING = 'logbook.artDir'
const ART_NAME = /^[\w-]{1,60}\.png$/

/**
 * The error logbook's main-process side (D-086): printing the book to a PDF (opened in the
 * system viewer to print or AirDrop, saved where the student picks, or kept for sharing) and an
 * optional folder of artwork the printed pages use in place of the drawn icons.
 */
export function registerLogbookHandlers(deps: {
  registry: IpcRegistry
  profiles: ProfileManager
  printRoute: (hash: string) => Promise<Buffer>
}): void {
  const { registry, profiles } = deps

  const artDir = (): string | null => {
    const picked = profiles.db().getSetting<string | null>(ART_SETTING, null)
    if (picked && existsSync(picked)) return picked
    return existsSync(DEFAULT_ART) ? DEFAULT_ART : null
  }

  registry.handle('logbook:pdf', async ({ subject, pages, cover, mode }) => {
    const info = logbookSubject(subject)
    if (!info) throw new AtlasError('not_found', 'That subject has no logbook yet.')
    const query = new URLSearchParams({ pages: pages.join(','), cover: cover ? '1' : '0' })
    const bytes = await deps.printRoute(`/print/logbook/${subject}?${query.toString()}`)
    const name = `Atlas Error Logbook - ${info.name}.pdf`
    if (mode === 'save') {
      const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
      const options = {
        title: 'Save logbook pages',
        defaultPath: name,
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      }
      const picked = window
        ? await dialog.showSaveDialog(window, options)
        : await dialog.showSaveDialog(options)
      if (picked.canceled || !picked.filePath) return null
      await writeFile(picked.filePath, bytes)
      return picked.filePath
    }
    const folder = join(app.getPath('userData'), 'logbooks', mode === 'share' ? 'shared' : 'print')
    await mkdir(folder, { recursive: true })
    const path = join(folder, name)
    await writeFile(path, bytes)
    if (mode === 'open') {
      const failed = await shell.openPath(path)
      if (failed) throw new AtlasError('unavailable', failed)
    }
    return path
  })

  registry.handle('logbook:art', async ({ names }) => {
    const dir = artDir()
    const out: Record<string, string> = {}
    if (!dir) return out
    for (const name of names) {
      if (!ART_NAME.test(name)) continue
      const path = join(dir, name)
      if (!existsSync(path)) continue
      const bytes = await readFile(path).catch(() => null)
      if (bytes) out[name] = `data:image/png;base64,${bytes.toString('base64')}`
    }
    return out
  })

  registry.handle('logbook:artFolder', () => artDir())

  registry.handle('logbook:pickArt', async ({ clear }) => {
    if (clear) {
      profiles.db().setSetting(ART_SETTING, null)
      return artDir()
    }
    const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const options = {
      title: 'Choose the folder with your logbook pictures',
      properties: ['openDirectory'] as 'openDirectory'[],
    }
    const picked = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    const path = picked.filePaths[0]
    if (picked.canceled || !path) return artDir()
    profiles.db().setSetting(ART_SETTING, path)
    return path
  })
}
