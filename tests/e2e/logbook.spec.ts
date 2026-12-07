import { copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { goto, launchReady } from './launch'

/** Set LOGBOOK_SHOTS to a folder to keep screenshots and the printed PDF for a visual check. */
const shots = process.env['LOGBOOK_SHOTS']

const entry = (id: string, aos: string, kk: string, topic: string, at: number, status: string) => ({
  id,
  subject: 'chemistry',
  aos,
  kk,
  topic,
  source: 'VCAA-style · Section B',
  qno: '4',
  of: 3,
  got: 1,
  chilli: 2,
  status,
  mistake: 'concept',
  slip: status === 'slip' ? 'You know $q = mc\\Delta T$. You used the mass of the fuel.' : '',
  stem: 'Students burnt butan-1-ol, $\\ce{C4H9OH}$, in a spirit burner to heat $300\\,\\text{g}$ of water from $18.0\\,^{\\circ}\\text{C}$ to $31.5\\,^{\\circ}\\text{C}$. The burner lost $0.850\\,\\text{g}$.',
  stemImg: null,
  workImg: null,
  parts: [
    {
      l: 'a',
      q: 'Calculate the experimental molar heat of combustion of butan-1-ol.',
      short: 'Molar heat of combustion.',
      m: 3,
      space: 'lines',
    },
  ],
  wrote: [
    {
      l: 'a',
      hw: '$q = mc\\Delta T = 0.850 \\times 4.18 \\times 13.5$',
      pen: '✗ $m$ is the mass of the water',
      ok: false,
    },
  ],
  sol: [
    {
      l: 'a',
      trig: 'Calorimetry → energy absorbed by the water, then divide by mol of fuel.',
      steps: [
        ['$q = 300 \\times 4.18 \\times 13.5 = 16.9\\,\\text{kJ}$', '(1M)'],
        ['$n = 0.850 / 74.0 = 0.0115\\,\\text{mol}$', '(1M)'],
        ['$\\Delta H = -16.9 / 0.0115 = -1.47 \\times 10^3\\,\\text{kJ mol}^{-1}$', '(1A)'],
      ],
    },
  ],
  mis: {
    q: '“The $m$ in $q = mc\\Delta T$ is the mass of fuel burnt.”',
    truth: '$m$ is the mass of the **water** being heated.',
  },
  kt: [
    '**$q = mc\\Delta T$** uses the water: 1 mL of water = 1 g.',
    '**Negative** $\\Delta H$ for combustion.',
  ],
  createdAt: at,
  updatedAt: at,
})

test('error logbook: hub, subject page, preview, print and the second brain', async () => {
  const atlas = await launchReady()
  try {
    const { page } = atlas
    const now = Date.now()
    await page.evaluate(
      (list) => window.atlas.invoke('settings:set', { key: 'logbook.chemistry', value: list }),
      [
        entry(
          'e1',
          '3.1',
          '3.1.2',
          'Calorimetry: Molar Heat of Combustion',
          now - 86_400_000 * 8,
          'learn',
        ),
        entry('e2', '3.1', '3.1.2', 'Specific Heat Units', now - 86_400_000, 'slip'),
        entry('e3', '4.2', '4.2.2', 'NMR Splitting Patterns', now, 'mastered'),
      ],
    )

    await goto(page, '/logbook')
    await expect(page.getByRole('heading', { name: 'Every lost mark, fixed once' })).toBeVisible()
    await expect(page.getByRole('link', { name: /Chemistry/ }).first()).toBeVisible()
    if (shots) await page.screenshot({ path: join(shots, '1-hub.png') })

    await goto(page, '/logbook/chemistry')
    await expect(page.getByText('Calorimetry: Molar Heat of Combustion')).toBeVisible()
    await expect(page.getByText('CH 3.1.02')).toBeVisible()
    if (shots) await page.screenshot({ path: join(shots, '2-subject.png') })

    await page.getByRole('button', { name: 'Add a mistake' }).click()
    await expect(page.getByRole('button', { name: 'Find a past exam question' })).toBeVisible()
    await page.getByRole('button', { name: 'Write it here' }).click()
    if (shots) await page.screenshot({ path: join(shots, '3-add.png') })
    await page.keyboard.press('Escape')

    await page.getByText('Calorimetry: Molar Heat of Combustion').click()
    await expect(page.getByRole('button', { name: 'Reattempt it here' })).toBeVisible()
    await page.waitForTimeout(800)
    if (shots) await page.screenshot({ path: join(shots, '4-entry.png') })
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: 'Print' }).click()
    await expect(page.getByText('New only (17)')).toBeVisible()
    if (shots) await page.screenshot({ path: join(shots, '5-print.png') })
    await page.keyboard.press('Escape')

    // The PDF the Print button makes, without the system viewer.
    const path = await page.evaluate(() =>
      window.atlas.invoke('logbook:pdf', {
        subject: 'chemistry',
        pages: Array.from({ length: 17 }, (_, i) => i + 1),
        cover: true,
        mode: 'share',
      }),
    )
    expect(path).toMatchObject({ ok: true })
    if (
      shots &&
      path &&
      typeof path === 'object' &&
      'data' in path &&
      typeof path.data === 'string'
    )
      await copyFile(path.data, join(shots, 'logbook.pdf'))

    await goto(page, '/logbook/brain')
    await expect(page.getByText('Mistakes logged')).toBeVisible()
    if (shots) await page.screenshot({ path: join(shots, '6-brain.png') })

    expect(atlas.errors).toEqual([])
  } finally {
    await atlas.close()
  }
})
