// Drives the built app with a throwaway sample profile and saves the README screenshots.
// Usage: npm run build && node scripts/screenshots.mjs [output-folder]
// Everything shown is made up here: sample subjects, notes and flashcards, and sample Shared library items fed to the page (nothing is fetched or posted).
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from '@playwright/test'

const outDir = resolve(process.argv[2] ?? 'docs/screenshots')
await mkdir(outDir, { recursive: true })
const userData = await mkdtemp(join(tmpdir(), 'atlas-shots-'))

const app = await electron.launch({
  args: ['.'],
  colorScheme: null,
  env: { ...process.env, ATLAS_USER_DATA: userData, ELECTRON_RENDERER_URL: '' },
})
// Never leave a window behind, even if a step hangs.
const watchdog = setTimeout(() => app.process().kill('SIGKILL'), 240_000)
const errors = []

try {
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.waitForLoadState('domcontentloaded')
  const invoke = (channel, payload) =>
    page.evaluate(([c, p]) => window.atlas.invoke(c, p), [channel, payload])
  const shot = async (name) => {
    await page.waitForTimeout(900)
    for (const close of await page.getByRole('button', { name: 'Dismiss' }).all())
      await close.click().catch(() => undefined)
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(outDir, `${name}.jpg`), type: 'jpeg', quality: 86 })
    console.warn(`saved ${name}.jpg`)
  }
  const go = async (hash) => {
    await page.evaluate((h) => (window.location.hash = h), hash)
    await page.waitForTimeout(1200)
  }

  // A profile with three subjects. Onboarding needs a real Compass sign-in, so it is marked done.
  await page.getByLabel('Your name').waitFor()
  await invoke('prefs:set', { theme: 'light' })
  await page.getByLabel('Your name').fill('Sam')
  await page.getByRole('button', { name: 'Create profile' }).click()
  await page.waitForTimeout(1500)
  const subjects = {}
  for (const [name, colour] of [
    ['Chemistry', 'teal'],
    ['Mathematical Methods', 'orange'],
    ['Biology', 'green'],
  ]) {
    const row = await invoke('db:create', { entity: 'subjects', values: { name, colour } })
    if (!row.ok) throw new Error(`subject: ${JSON.stringify(row.error)}`)
    subjects[name] = row.data.id
  }
  await invoke('profile:updateMeta', { onboardingDone: true })
  // Shown as connected so the pages are not covered by the "connect AI" prompt. Nothing is asked.
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('ai:status')
    ipcMain.handle('ai:status', async () => ({
      ok: true,
      data: [
        {
          id: 'claude-code',
          name: 'Claude',
          kind: 'subscription',
          description: '',
          termsUrl: '',
          installHint: null,
          installed: true,
          ready: true,
          detail: 'Signed in',
          model: null,
        },
      ],
    }))
  })
  await invoke('ai:setConfig', { defaultProvider: 'claude-code' })
  await page.reload()
  await page.getByRole('navigation', { name: 'Main' }).waitFor()

  const cards = [
    ['What does a catalyst do to activation energy?', 'Lowers it, by giving another pathway.'],
    ['Oxidation is…', 'Loss of electrons (OIL RIG).'],
    ['Units of the equilibrium constant Kc', 'Depend on the equation; work them out each time.'],
  ]
  for (const [frontMd, backMd] of cards)
    await invoke('db:create', {
      entity: 'flashcards',
      values: { subjectId: subjects.Chemistry, frontMd, backMd, origin: 'manual', due: Date.now() },
    })
  await invoke('db:create', {
    entity: 'notes',
    values: {
      subjectId: subjects.Chemistry,
      title: 'Galvanic cells',
      bodyMd:
        '# Galvanic cells\n\nOxidation at the **anode** (−), reduction at the **cathode** (+).\n\n$E^\\circ_{cell} = E^\\circ_{cathode} - E^\\circ_{anode}$',
    },
  })

  await go('#/')
  await shot('01-home')
  await go('#/today')
  await shot('02-today')

  // Sample Shared library items, served to the page in place of the online library.
  await app.evaluate(({ ipcMain }) => {
    const now = Date.now()
    const card = (i, kind, title, subject, author) => ({
      id: `sample-${i}`,
      spaceId: 'sample',
      spaceName: 'Study group',
      owner: 'sample',
      kind,
      title,
      description: '',
      subject,
      tags: [],
      fileName: kind === 'file' ? 'sheet.pdf' : null,
      fileSize: kind === 'file' ? 640000 : null,
      linkUrl: kind === 'link' ? 'https://example.com' : null,
      remixOf: null,
      downloads: 3,
      createdAt: new Date(now - i * 3_600_000).toISOString(),
      updatedAt: new Date(now - i * 3_600_000).toISOString(),
      author,
      ups: (i * 2) % 5,
      downs: 0,
      myReaction: 0,
      remixes: 0,
      bodyLength: 2400,
      canEdit: false,
      units: [3, 4],
      material: 'notes',
      teacher: '',
      aiSummary: 'The key ideas with a worked example and the common mistakes.',
      aiBy: 'Claude',
      aiTextLength: 0,
      aiPending: false,
    })
    const items = [
      card(1, 'lesson', 'How a galvanic cell makes electricity', 'Chemistry', 'Maya'),
      card(2, 'note', 'Integration by parts, step by step', 'Mathematical Methods', 'Sam'),
      card(3, 'deck', 'Cell biology flashcards', 'Biology', 'Leo'),
      card(4, 'file', 'Equilibrium summary sheet', 'Chemistry', 'Maya'),
      card(5, 'note', 'Redox in five minutes', 'Chemistry', 'Leo'),
      card(6, 'deck', 'Chain rule drills', 'Mathematical Methods', 'Sam'),
    ]
    const swap = (channel, fn) => {
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, fn)
    }
    swap('shared:status', async () => ({
      ok: true,
      data: {
        configured: true,
        signedIn: true,
        userId: 'me',
        email: null,
        profile: { userId: 'me', username: 'sam', displayName: 'Sam', avatarColor: '#3b82f6' },
        unread: 0,
        access: 'approved',
        isAdmin: false,
        features: {},
        capacity: 4,
        used: 3,
      },
    }))
    swap('shared:spaces', async () => ({
      ok: true,
      data: [
        {
          id: 'sample',
          owner: 'me',
          name: 'Study group',
          description: '',
          icon: 'users',
          color: '#3b82f6',
          banner: '',
          visibility: 'private',
          requireApproval: false,
          defaultRole: 'editor',
          createdAt: new Date(now).toISOString(),
          role: 'owner',
          joinCode: null,
          memberCount: 3,
          itemCount: items.length,
        },
      ],
    }))
    swap('shared:list', async (_event, q) => ({
      ok: true,
      data: {
        items: items.filter((i) => (!q?.subject || i.subject === q.subject) && !q?.mine),
        subjects: ['Biology', 'Chemistry', 'Mathematical Methods'],
        teachers: [],
        storageUsed: 640000,
      },
    }))
  })
  await go('#/shared')
  await shot('04-shared')
  await page.getByRole('tab', { name: 'Subjects' }).click()
  await page
    .getByRole('button', { name: /Chemistry/ })
    .first()
    .click()
  await shot('05-shared-subject')

  await go('#/study')
  await shot('06-study')
  await go('#/flashcards')
  await shot('07-flashcards')
  await invoke('prefs:set', { theme: 'dark' })
  await go('#/')
  await shot('08-home-dark')
} finally {
  clearTimeout(watchdog)
  if (errors.length) console.warn(`page errors:\n${[...new Set(errors)].join('\n')}`)
  await app.close().catch(() => app.process().kill('SIGKILL'))
  await rm(userData, { recursive: true, force: true })
}
