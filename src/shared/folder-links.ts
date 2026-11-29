import { z } from 'zod'

/**
 * A folder on this computer linked to the library, usually one that Google Drive for desktop
 * keeps in sync. Atlas watches it, imports what lands there and can save copies back into it.
 */
export const FolderLinkSchema = z.object({
  id: z.string(),
  path: z.string(),
  /** The subject its files go to; null puts them in the Shared library with no subject. */
  subjectId: z.string().nullable(),
  addedAt: z.number(),
})
export type FolderLink = z.infer<typeof FolderLinkSchema>

export const FolderLinkStatusSchema = FolderLinkSchema.extend({
  /** A short name to show, e.g. "Methods notes". */
  name: z.string(),
  /** Where it lives, written for people: "Google Drive › My Drive › School". */
  place: z.string(),
  drive: z.boolean(),
  /** False while the folder cannot be reached (Drive for desktop closed, disk unplugged). */
  reachable: z.boolean(),
  /** Files Atlas can open that are in the folder now. */
  files: z.number(),
  imported: z.number(),
  /** Online-only files: Drive has not downloaded their content to this computer yet. */
  onlineOnly: z.number(),
  /** Imported earlier, since deleted from the folder. */
  gone: z.number(),
  syncing: z.boolean(),
  lastSync: z.number().nullable(),
  error: z.string().nullable(),
})
export type FolderLinkStatus = z.infer<typeof FolderLinkStatusSchema>

const DRIVE_ROOT = /[/\\]Library[/\\]CloudStorage[/\\]GoogleDrive-[^/\\]+(?:[/\\](.*))?$/

/** True for a folder inside Google Drive for desktop's synced copy (macOS File Provider). */
export function isGoogleDrivePath(path: string): boolean {
  return DRIVE_ROOT.test(path)
}

/**
 * The folder's name and a readable location. The Drive account folder carries an email
 * address, which is left out.
 */
export function describeFolder(path: string): { name: string; place: string; drive: boolean } {
  const trimmed = path.replace(/[/\\]+$/, '')
  const parts = trimmed.split(/[/\\]/).filter(Boolean)
  const name = parts.at(-1) ?? trimmed
  const drive = DRIVE_ROOT.exec(trimmed)
  if (drive) {
    const inner = (drive[1] ?? '').split(/[/\\]/).filter(Boolean)
    return {
      name: inner.length ? name : 'Google Drive',
      place: ['Google Drive', ...inner.slice(0, -1)].join(' › '),
      drive: true,
    }
  }
  const home = /^(?:\/Users|\/home)\/[^/]+\/(.*)$/.exec(trimmed)
  const shown = home ? ['~', ...(home[1] ?? '').split('/')] : parts
  return { name, place: shown.slice(0, -1).join(' › ') || '/', drive: false }
}

/** A file name that is safe to write into a folder: no separators or reserved characters. */
export function safeFileName(name: string): string {
  const cleaned = [...name]
    .map((c) => (c.charCodeAt(0) < 32 ? ' ' : c))
    .join('')
    .replace(/[/\\:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
  return cleaned.slice(0, 120) || 'Untitled'
}
