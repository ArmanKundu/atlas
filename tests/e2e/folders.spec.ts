import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  rm,
  truncate,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchAtlas } from './launch'

/**
 * A linked folder stands in for Google Drive for desktop's synced copy of a shared folder:
 * the same files on disk, with an online-only placeholder among them.
 */
test('link a shared folder: files import, new ones arrive live, deleted ones are marked', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'atlas-drive-'))
  const shared = join(folder, 'Methods notes')
  await mkdir(join(shared, 'Unit 3'), { recursive: true })
  await writeFile(join(shared, 'Cells summary.md'), '# Cells\n\nMitochondria make ATP.')
  await copyFile(
    resolve('tests/fixtures/sample-practice-exam-2024.pdf'),
    join(shared, 'Unit 3', 'Practice exam 2024.pdf'),
  )
  // Sparse: a size but no content on disk, which is how Drive leaves an online-only file.
  await writeFile(join(shared, 'Big textbook.pdf'), '')
  await truncate(join(shared, 'Big textbook.pdf'), 8 * 1024 * 1024)

  const atlas = await launchAtlas()
  try {
    const { app, page } = atlas
    await page.getByLabel('Your name').fill('Sam')
    await page.getByRole('button', { name: 'Create profile' }).click()
    await page.getByRole('button', { name: 'Get started' }).waitFor()
    // Onboarding now needs a Compass sign-in; skip it, with one subject to link files to.
    await page.evaluate(async () => {
      await window.atlas.invoke('db:create', {
        entity: 'subjects',
        values: { name: 'Biology', kind: 'science', colour: 'green', active: true },
      })
      await window.atlas.invoke('profile:updateMeta', { onboardingDone: true })
    })
    await page.reload()
    await page.getByRole('navigation', { name: 'Main' }).waitFor()
    // The folder picker is a native dialog: answer it with the temporary folder.
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = (() =>
        Promise.resolve({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
    }, shared)

    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Settings', exact: true })
      .click()
    await page.getByRole('button', { name: 'Linked folders' }).click()
    await page.getByRole('button', { name: 'Link a folder' }).click()

    const row = page.getByTestId('linked-folder')
    await expect(row).toContainText('Methods notes')
    await expect(row).toContainText('2 files in Atlas')
    await expect(row).toContainText('1 online only')
    await expect(row.getByRole('button', { name: 'Download 1' })).toBeVisible()
    await page.screenshot({ path: 'test-results/linked-folder-settings.png' })

    // A friend adds a file in Drive: it shows up without doing anything.
    await writeFile(join(shared, 'Unit 3', 'Enzymes.txt'), 'Enzymes lower activation energy.')
    await expect(row).toContainText('3 files in Atlas', { timeout: 15_000 })

    await page.evaluate(() => (window.location.hash = '#/library'))
    await expect(page.getByRole('link', { name: 'Enzymes' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Cells summary' })).toBeVisible()
    await expect(page.getByText('Reading…')).toHaveCount(0, { timeout: 20_000 })

    // A file deleted in Drive stays in Atlas, marked.
    await unlink(join(shared, 'Cells summary.md'))
    await expect(page.getByText('Deleted from folder')).toBeVisible({ timeout: 15_000 })
    await page.screenshot({ path: 'test-results/linked-folder-library.png' })

    // Save an annotated copy back into the folder (and so into Drive).
    // Open the linked exam as a paper and save an annotated copy back into the folder.
    const paperId = await page.evaluate(async () => {
      const list = await window.atlas.invoke('db:list', { entity: 'sources' })
      if (!list.ok) throw new Error('no sources')
      const exam = list.data.find((s) => s['title'] === 'Practice exam 2024')
      const paper = await window.atlas.invoke('db:create', {
        entity: 'papers',
        values: { title: 'Practice exam 2024', paperSourceId: String(exam?.['id']) },
      })
      if (!paper.ok) throw new Error('no paper')
      return String(paper.data['id'])
    })
    await page.evaluate((id) => (window.location.hash = `#/paper/${id}`), paperId)
    await expect(page.getByText('Sample Practice Examination 2024').first()).toBeVisible()
    await page.getByRole('button', { name: 'More' }).click()
    await page.getByRole('menuitem', { name: 'Save annotated copy' }).click()
    const save = page.getByRole('dialog', { name: 'Save annotated copy' })
    await expect(save).toBeVisible()
    await page.screenshot({ path: 'test-results/linked-folder-save.png' })
    await save.getByRole('button', { name: /Save to Methods notes/ }).click()
    await expect(page.getByText('It is in the linked folder.')).toBeVisible()
    await expect
      .poll(async () => (await readdir(shared)).filter((f) => f.endsWith('(annotated).pdf')))
      .toHaveLength(1)

    expect(atlas.errors).toEqual([])
  } finally {
    await atlas.close()
    await rm(folder, { recursive: true, force: true })
  }
})
