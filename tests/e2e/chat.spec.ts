import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { goto, launchReady } from './launch'

const fixtures = resolve('tests/fixtures')

test('attach files on a new chat, and delete chats from Recents with undo', async () => {
  const atlas = await launchReady()
  try {
    const { page } = atlas
    await goto(page, '/')

    // The paperclip on the empty start screen attaches a file; it shows as a chip.
    await page
      .locator('input[type=file]')
      .setInputFiles(resolve(fixtures, 'sample-class-notes.txt'))
    await expect(page.getByText('sample-class-notes.txt', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled()
    await page.getByRole('button', { name: 'Remove sample-class-notes.txt' }).click()
    await expect(page.getByText('sample-class-notes.txt', { exact: true })).toHaveCount(0)

    // Two chats in Recents.
    for (const title of ['Rubbish chat', 'Keep this one']) {
      await page.evaluate(
        (t) =>
          window.atlas.invoke('db:create', {
            entity: 'chats',
            values: { title: t, agent: 'tutor' },
          }),
        title,
      )
    }
    // Made behind the app's back: reload so the sidebar reads them.
    await page.reload()
    await goto(page, '/study')
    const recents = page.getByRole('navigation', { name: 'Main' })
    await expect(recents.getByRole('link', { name: 'Rubbish chat' })).toBeVisible()

    // Delete one from its menu; Undo brings it back.
    await recents.getByRole('link', { name: 'Rubbish chat' }).hover()
    await recents.getByRole('button', { name: 'Options for Rubbish chat' }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await expect(recents.getByRole('link', { name: 'Rubbish chat' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(recents.getByRole('link', { name: 'Rubbish chat' })).toBeVisible()

    // Delete it for good: after the undo time it is gone from the database too.
    await recents.getByRole('link', { name: 'Rubbish chat' }).hover()
    await recents.getByRole('button', { name: 'Options for Rubbish chat' }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await expect
      .poll(
        async () => {
          const res = (await page.evaluate(() =>
            window.atlas.invoke('db:list', { entity: 'chats' }),
          )) as unknown as { data: { title: string }[] }
          return res.data.map((c) => c.title)
        },
        { timeout: 12_000 },
      )
      .toEqual(['Keep this one'])

    // The Study page no longer lists the removed tools.
    await expect(page.getByRole('link', { name: /Drills/ })).toHaveCount(0)
    await expect(page.getByRole('link', { name: /Calculator/ })).toHaveCount(0)
    await expect(page.getByRole('link', { name: /^Notes/ })).toHaveCount(0)
    await expect(page.getByRole('link', { name: /Explainer/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /^Timer Focus/ })).toBeVisible()
    expect(atlas.errors).toEqual([])
  } finally {
    await atlas.close()
  }
})
