import { readdirSync } from 'node:fs'
import { copyFile, mkdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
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

/** A folder or file name safe to write: no separators, no "..", nothing hidden. */
const safePart = (part: string): string =>
  part
    .replace(/[/\\:\0]/g, '-')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 120) || 'Untitled'

export function registerFolderHandlers({
  registry,
  folders,
  sourceFile,
}: {
  registry: IpcRegistry
  folders: FolderLinks
  /** Absolute path of a library file's stored copy, or null. */
  sourceFile: (sourceId: string) => string | null
}): void {
  registry.handle('contour:mirror', async ({ linkId, items }) => {
    const link = folders.list().find((l) => l.id === linkId)
    if (!link) throw new Error('That linked folder is gone.')
    // Beside the linked folder, so the folder watch never picks the copies up again.
    const root = join(dirname(link.path), `${basename(link.path)} (sorted by Atlas)`)
    let copied = 0
    for (const item of items) {
      const from = sourceFile(item.sourceId)
      if (!from) continue
      const dir = join(root, ...item.folder.split('/').filter(Boolean).map(safePart))
      const to = join(dir, safePart(item.name))
      const [src, dst] = await Promise.all([
        stat(from).catch(() => null),
        stat(to).catch(() => null),
      ])
      if (!src || (dst && dst.size === src.size)) continue
      await mkdir(dir, { recursive: true })
      await copyFile(from, to)
      copied++
    }
    return { root, copied }
  })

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
