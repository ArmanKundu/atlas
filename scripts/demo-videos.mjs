// Records short demo clips of the built app for the download site, using a throwaway sample profile.
// Usage: npm run build && node scripts/demo-videos.mjs [output-folder]
// Everything shown is made up here (sample subjects, notes, flashcards, Shared library items).
// Needs ffmpeg. Nothing is fetched or posted, and no AI is called.
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from '@playwright/test'

const outDir = resolve(process.argv[2] ?? 'site/demos')
await mkdir(outDir, { recursive: true })
const userData = await mkdtemp(join(tmpdir(), 'atlas-demo-'))
const frameDir = await mkdtemp(join(tmpdir(), 'atlas-demo-frames-'))
const SIZE = { width: 1280, height: 800 }

const app = await electron.launch({
  args: ['.'],
  colorScheme: null,
  env: { ...process.env, ATLAS_USER_DATA: userData, ELECTRON_RENDERER_URL: '' },
})
const watchdog = setTimeout(() => app.process().kill('SIGKILL'), 300_000)

try {
  const page = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }, size) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.setContentSize(size.width, size.height)
    win.center()
    win.show()
    win.focus()
  }, SIZE)
  await page.waitForLoadState('domcontentloaded').catch(() => undefined)
  const invoke = (channel, payload) =>
    page.evaluate(([c, p]) => window.atlas.invoke(c, p), [channel, payload])
  const go = async (hash, wait = 1300) => {
    await page.evaluate((h) => (window.location.hash = h), hash)
    await page.waitForTimeout(wait)
  }

  // Setup, not shown in the final clip (it is trimmed off below).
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
  await page.reload()
  await page.getByRole('navigation', { name: 'Main' }).waitFor()

  // A visible pointer, because recordings do not draw the real one.
  await page.addStyleTag({
    content: `#demo-cursor{position:fixed;z-index:2147483647;left:0;top:0;width:22px;height:22px;margin:-4px 0 0 -4px;pointer-events:none;
      border-radius:50%;background:rgba(31,107,255,.28);border:2px solid #1f6bff;transition:transform .08s linear}
      #demo-cursor.down{transform:scale(.7)}`,
  })
  await page.evaluate(() => {
    const dot = document.createElement('div')
    dot.id = 'demo-cursor'
    document.body.append(dot)
    addEventListener(
      'mousemove',
      (e) => (dot.style.transform = `translate(${e.clientX}px,${e.clientY}px)`),
    )
    addEventListener('mousedown', () => dot.classList.add('down'))
    addEventListener('mouseup', () => dot.classList.remove('down'))
  })
  // Frames are grabbed from the page itself (no screen-recording permission needed), with their
  // timestamps, then stitched into a video.
  const frames = []
  let capturing = true
  const clipStart = Date.now()
  const grabber = (async () => {
    while (capturing) {
      const t = Date.now()
      const file = join(frameDir, `f${String(frames.length).padStart(5, '0')}.jpg`)
      await page.screenshot({ path: file, type: 'jpeg', quality: 82 }).catch(() => undefined)
      frames.push({ file, t })
    }
  })()
  const glide = async (locator) => {
    const box = await locator.boundingBox()
    if (!box) return
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 24 })
    await page.waitForTimeout(250)
  }
  const press = async (locator) => {
    await glide(locator)
    await page.mouse.down()
    await page.waitForTimeout(90)
    await page.mouse.up()
    await page.waitForTimeout(900)
  }
  const nav = (name) =>
    press(page.getByRole('navigation', { name: 'Main' }).getByText(name, { exact: true }).first())

  // Scene 1: ask a question on the home screen.
  await go('#/', 1000)
  const box = page.locator('textarea, [contenteditable="true"]').first()
  await press(box)
  await page.keyboard.type('Explain galvanic cells like I’m new to this', { delay: 55 })
  await page.waitForTimeout(1200)
  // Scene 2: Today, Study, Flashcards.
  await nav('Today')
  await page.waitForTimeout(1200)
  await nav('Study')
  await page.waitForTimeout(1500)
  await page.mouse.wheel(0, 380)
  await page.waitForTimeout(1200)
  await go('#/flashcards', 1500)
  const start = page.getByRole('button', { name: 'Start review' })
  if (await start.isVisible().catch(() => false)) {
    await press(start)
    await page.waitForTimeout(900)
    await page.keyboard.press('Space')
    await page.waitForTimeout(1400)
    await page.keyboard.press('3')
    await page.waitForTimeout(900)
  }
  await page.waitForTimeout(1500)
  // Scene 3: the same app in dark mode.
  await invoke('prefs:set', { theme: 'dark' })
  await go('#/', 1500)
  await page.waitForTimeout(1200)

  capturing = false
  await grabber
  await page.close().catch(() => undefined)
  await app.close()
  clearTimeout(watchdog)

  const list = frames
    .map((f, i) => {
      const next = frames[i + 1]?.t ?? f.t + 100
      return `file '${f.file}'\nduration ${((next - f.t) / 1000).toFixed(3)}`
    })
    .join('\n')
  const listFile = join(frameDir, 'frames.txt')
  await writeFile(listFile, `${list}\nfile '${frames.at(-1).file}'\n`)
  const mp4 = join(outDir, 'tour.mp4')
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listFile,
      '-an',
      '-r',
      '30',
      '-c:v',
      'libx264',
      '-crf',
      '27',
      '-preset',
      'slow',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      '-vf',
      'scale=1280:-2',
      mp4,
    ],
    { stdio: 'ignore' },
  )
  execFileSync(
    'ffmpeg',
    ['-y', '-i', frames[Math.min(frames.length - 1, 12)].file, join(outDir, 'tour.jpg')],
    {
      stdio: 'ignore',
    },
  )
  console.warn(
    `saved ${mp4}: ${frames.length} frames over ${((Date.now() - clipStart) / 1000).toFixed(1)}s`,
  )
} finally {
  clearTimeout(watchdog)
  await app.close().catch(() => undefined)
  await rm(userData, { recursive: true, force: true }).catch(() => undefined)
  await rm(frameDir, { recursive: true, force: true }).catch(() => undefined)
}
