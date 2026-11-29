import { readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { BrowserWindow, dialog } from 'electron'
import type { FolderLinks } from '../../folder-links'
import type { IpcRegistry } from '../registry'

/** Google Drive for desktop's synced folder on macOS, one per signed-in account. */
function driveRoots(): string[] {
  const base = join(homedir(), 'Library', 'CloudStorage')
  try {
    return readdirSync(base)
      .filter((name) => name.startsWith('GoogleDrive-'))
      .map((name) => join(base, name))
  } catch {
    return []
  }
}

export function registerFolderHandlers({
  registry,
  folders,
}: {
  registry: IpcRegistry
  folders: FolderLinks
}): void {
  registry.handle('folders:list', () => folders.list())

  registry.handle('folders:pick', async () => {
    const roots = driveRoots()
    const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const options = {
      title: 'Link a folder',
      buttonLabel: 'Link folder',
      defaultPath: roots[0],
      properties: ['openDirectory'] as 'openDirectory'[],
    }
    const picked = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    return {
      path: picked.canceled ? null : (picked.filePaths[0] ?? null),
      driveFound: roots.length > 0,
    }
  })

  registry.handle('folders:link', (input) => folders.add(input))
  registry.handle('folders:unlink', ({ id }) => folders.remove(id))
  registry.handle('folders:setSubject', ({ id, subjectId }) => folders.setSubject(id, subjectId))
  registry.handle('folders:sync', ({ id }) => folders.sync(id))
  registry.handle('folders:download', ({ id }) => folders.download(id))
  registry.handle('folders:saveInto', async (input) => ({ path: await folders.saveInto(input) }))
}
