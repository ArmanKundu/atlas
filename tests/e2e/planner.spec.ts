import { expect, test } from '@playwright/test'
import { goto, launchReady } from './launch'

const local = (d: Date): string => {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

test('add a weekly class with an online link and address, then skip one week', async () => {
  const atlas = await launchReady()
  try {
    const { page } = atlas
    await goto(page, '/planner')

    const start = new Date()
    start.setHours(10, 0, 0, 0)
    const end = new Date(start)
    end.setHours(12)

    await page.getByRole('button', { name: 'New event' }).click()
    const editor = page.getByRole('dialog')
    await editor.getByLabel('Title').fill('Maths tuition')
    await editor.getByLabel('Starts').fill(local(start))
    await editor.getByLabel('Ends').fill(local(end))
    await editor.getByLabel('Repeat', { exact: true }).selectOption('weekly')
    await editor.getByLabel('Online link').fill('zoom.us/j/123')
    await editor.getByLabel('Address (in person)').fill('1 Example St')
    await editor.getByRole('button', { name: 'Save' }).click()
    await expect(editor).toBeHidden()

    // This week and next week both have it.
    const block = page.getByRole('button', { name: /Maths tuition/ })
    await expect(block).toHaveCount(1)
    await page.getByRole('button', { name: 'Next week' }).click()
    await expect(block).toHaveCount(1)
    await page.getByRole('button', { name: 'Today' }).click()

    // The popup shows Join, the address and how it repeats.
    await block.click()
    const details = page.getByRole('dialog')
    await expect(details.getByRole('button', { name: 'Join online' })).toBeVisible()
    await expect(details.getByRole('button', { name: '1 Example St' })).toBeVisible()
    await expect(details.getByText(/^Every /)).toBeVisible()

    // Delete just this week's: next week's stays.
    await details.getByRole('button', { name: 'Delete' }).click()
    await details.getByRole('button', { name: 'This one' }).click()
    await expect(details).toBeHidden()
    await expect(block).toHaveCount(0)
    await page.getByRole('button', { name: 'Next week' }).click()
    await expect(block).toHaveCount(1)

    const saved = (await page.evaluate(() =>
      window.atlas.invoke('db:list', { entity: 'calendarEvents' }),
    )) as { ok: boolean; data: { title: string; url: string | null; exdates: string[] }[] }
    const row = saved.data.find((e) => e.title === 'Maths tuition')
    expect(row?.url).toBe('https://zoom.us/j/123')
    expect(row?.exdates).toHaveLength(1)
    expect(atlas.errors).toEqual([])
  } finally {
    await atlas.close()
  }
})
