import { expect, test, type Page } from '@playwright/test'
import { launchReady } from './launch'

const go = async (page: Page, hash: string): Promise<void> => {
  await page.evaluate((h) => (window.location.hash = h), hash)
}

test('study tools open and work without AI', async () => {
  const atlas = await launchReady()
  try {
    const { page } = atlas

    // Calculator: a calculation lands in the history.
    await go(page, '#/calculator')
    await page.getByLabel('Calculation').fill('2^10 + 24')
    await page.keyboard.press('Enter')
    await expect(page.getByLabel('History').getByText('1048')).toBeVisible()

    // Periodic table links through to the data book; the cell builder gives the Daniell cell.
    await go(page, '#/periodic-table')
    await page.getByRole('link', { name: 'Data book' }).click()
    await expect(page.getByRole('heading', { name: 'Chemistry data book' })).toBeVisible()
    await page.getByText('Electrochemical series', { exact: true }).first().click()
    await expect(page.getByText('1.10 V')).toBeVisible()

    // Formula sheet renders maths.
    await go(page, '#/formulas')
    await expect(page.getByText('Chain rule')).toBeVisible()
    await expect(page.locator('.katex').first()).toBeVisible()

    // Accounting: the example month balances.
    await go(page, '#/accounting')
    await page.getByRole('button', { name: 'Load the example month' }).click()
    await page.getByText('Trial balance', { exact: true }).first().click()
    await expect(page.getByText('Debits equal credits.')).toBeVisible()

    // Essay: start one, write, and the quick checks run.
    await go(page, '#/essay')
    await page.getByRole('button', { name: 'Start an essay' }).click()
    await page.getByLabel('Prompt', { exact: true }).fill('Is fear stronger than truth?')
    await page.getByText('Write', { exact: true }).first().click()
    await page.getByLabel('Draft').fill('I think the play is about fear.')
    await page.getByText('Feedback', { exact: true }).first().click()
    await expect(page.getByText('Formal voice')).toBeVisible()
    await expect(page.getByText(/appears 1 time/)).toBeVisible()

    // Drills and Results open.
    await go(page, '#/drills')
    await expect(page.getByText('Command terms').first()).toBeVisible()
    await go(page, '#/results')
    await expect(page.getByRole('heading', { name: 'Results' })).toBeVisible()

    expect(atlas.errors).toEqual([])
  } finally {
    await atlas.close()
  }
})
