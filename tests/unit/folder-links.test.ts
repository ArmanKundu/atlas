import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  truncateSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { readFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { describeFolder, isGoogleDrivePath, safeFileName } from '../../src/shared/folder-links'
import { Database } from '../../src/main/db/database'
import { FolderLinks, isOnlineOnly, scanFolder, syncFolder } from '../../src/main/folder-links'
import type { Logger } from '../../src/main/log'

let dir: string
let shared: string
let filesDir: string
let db: Database
const link = { id: 'link1', path: '', subjectId: null, addedAt: 0 }

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'atlas-links-'))
  shared = join(dir, 'Shared notes')
  filesDir = join(dir, 'files')
  mkdirSync(join(shared, 'Unit 3'), { recursive: true })
  link.path = shared
  db = new Database(join(dir, 'atlas.db'))
  db.migrate()
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const linked = () =>
  db.list('sources', { linkId: 'link1' }).map((r) => ({
    title: r['title'],
    missing: r['originMissing'],
  }))

describe('describing folders', () => {
  it('names a Drive folder without the account email', () => {
    const path =
      '/Users/sam/Library/CloudStorage/GoogleDrive-sam@example.com/My Drive/School/Methods notes'
    expect(isGoogleDrivePath(path)).toBe(true)
    expect(describeFolder(path)).toEqual({
      name: 'Methods notes',
      place: 'Google Drive › My Drive › School',
      drive: true,
    })
    expect(describeFolder('/Users/sam/Documents/Notes')).toMatchObject({
      name: 'Notes',
      place: '~ › Documents',
      drive: false,
    })
    expect(isGoogleDrivePath('/Users/sam/Documents')).toBe(false)
  })

  it('makes file names safe to write', () => {
    expect(safeFileName('Exam 1: 2023/24 (annotated).pdf')).toBe('Exam 1 2023 24 (annotated).pdf')
    expect(safeFileName('..hidden')).toBe('hidden')
    expect(safeFileName('   ')).toBe('Untitled')
  })
})

describe('syncing a linked folder', () => {
  it('imports files, picks up edits in place, and marks deleted files as gone', async () => {
    writeFileSync(join(shared, 'Cells.md'), '# Cells\n\nMitochondria make ATP.')
    writeFileSync(join(shared, 'Unit 3', 'Enzymes.txt'), 'Enzymes lower activation energy.')
    writeFileSync(join(shared, '.DS_Store'), 'x')
    writeFileSync(join(shared, 'Sheet.gsheet'), '{}')

    const first = await syncFolder(db, filesDir, link)
    expect(first).toMatchObject({ imported: 2, updated: 0, gone: 0, files: 2 })
    expect(linked()).toHaveLength(2)

    // Nothing changed: nothing to do.
    expect(await syncFolder(db, filesDir, link)).toMatchObject({ imported: 0, updated: 0 })

    const cells = db.list('sources', { originPath: join(shared, 'Cells.md') })[0]
    writeFileSync(join(shared, 'Cells.md'), '# Cells\n\nRibosomes make proteins. Longer now.')
    const later = new Date(Date.now() + 5000)
    utimesSync(join(shared, 'Cells.md'), later, later)
    expect(await syncFolder(db, filesDir, link)).toMatchObject({ updated: 1 })
    const after = db.get('sources', String(cells?.['id']))
    expect(after?.['id']).toBe(cells?.['id'])
    expect(after?.['checksum']).not.toBe(cells?.['checksum'])
    const text = db.all('SELECT text FROM pages WHERE source_id = ?', String(cells?.['id']))
    expect(String(text[0]?.['text'])).toContain('Ribosomes')

    await unlink(join(shared, 'Unit 3', 'Enzymes.txt'))
    expect(await syncFolder(db, filesDir, link)).toMatchObject({ gone: 1 })
    expect(linked().find((r) => r.title === 'Enzymes')?.missing).toBe(true)

    // Back again: no longer gone, and not imported twice.
    writeFileSync(join(shared, 'Unit 3', 'Enzymes.txt'), 'Enzymes lower activation energy.')
    await syncFolder(db, filesDir, link)
    expect(linked()).toHaveLength(2)
    expect(linked().every((r) => r.missing === false)).toBe(true)
  })

  it('leaves files the student removed out of later syncs', async () => {
    writeFileSync(join(shared, 'Cells.md'), 'Cells')
    await syncFolder(db, filesDir, link)
    const row = db.list('sources')[0]
    db.remove('sources', String(row?.['id']))
    expect(await syncFolder(db, filesDir, link)).toMatchObject({ imported: 0 })
    expect(db.list('sources')).toHaveLength(0)
  })

  it('waits for online-only files instead of importing empty placeholders', async () => {
    const placeholder = join(shared, 'Textbook.pdf')
    writeFileSync(placeholder, '')
    truncateSync(placeholder, 4 * 1024 * 1024) // sparse: a size but no blocks, like Drive's
    const sparse = isOnlineOnly(statSync(placeholder))
    const entries = await scanFolder(shared)
    expect(entries.find((e) => e.path === placeholder)?.onlineOnly).toBe(sparse)
    if (!sparse) return // this file system fills sparse files in; nothing more to check
    const result = await syncFolder(db, filesDir, link)
    expect(result.onlineOnly).toEqual([placeholder])
    expect(result.imported).toBe(0)
    expect(db.list('sources')).toHaveLength(0)
  })

  it('does not mark anything gone while the folder cannot be reached', async () => {
    writeFileSync(join(shared, 'Cells.md'), 'Cells')
    await syncFolder(db, filesDir, link)
    await expect(
      syncFolder(db, filesDir, { ...link, path: join(dir, 'unplugged') }),
    ).rejects.toThrow(/cannot be reached/)
    expect(linked()[0]?.missing).toBe(false)
  })
})

describe('the folder service', () => {
  const log: Logger = { info: () => undefined, warn: () => undefined, error: () => undefined }

  it('links a folder, saves a copy into it, and unlinks without losing files', async () => {
    writeFileSync(join(shared, 'Cells.md'), 'Cells')
    const folders = new FolderLinks({
      profile: () => ({ db, filesDir, dataDir: join(dir, 'userData') }),
      log,
      onChanged: () => undefined,
    })
    const status = await folders.add({ path: shared, subjectId: null })
    expect(status).toMatchObject({ name: 'Shared notes', imported: 1, reachable: true })
    await expect(folders.add({ path: join(shared, 'Unit 3'), subjectId: null })).rejects.toThrow(
      /linked already/,
    )

    const saved = await folders.saveInto({
      linkId: status.id,
      name: 'Cells (annotated).pdf',
      bytes: new Uint8Array([37, 80, 68, 70]),
    })
    expect(saved).toBe(join(shared, 'Cells (annotated).pdf'))
    const again = await folders.saveInto({
      linkId: status.id,
      name: 'Cells (annotated).pdf',
      bytes: new Uint8Array([1]),
    })
    expect(again).toBe(join(shared, 'Cells (annotated) 2.pdf'))
    expect([...(await readFile(saved))]).toEqual([37, 80, 68, 70])

    folders.remove(status.id)
    expect(folders.list()).toEqual([])
    expect(db.list('sources')).toHaveLength(1)
    expect(db.list('sources')[0]?.['linkId']).toBeNull()
    folders.stop()
  })
})
