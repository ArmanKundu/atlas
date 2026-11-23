import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { BrowserWindow } from 'electron'
import { APP_ORIGIN } from '@shared/constants'
import type { Logger } from './log'

const W = 640
const H = 360

interface Job {
  lesson: string
  window: BrowserWindow
  ready: () => void
}

/**
 * Pictures for the lesson cards. A hidden offscreen window draws one moment of the lesson (3D
 * models included), Atlas copies it as a small JPEG and keeps it in the profile's files folder,
 * so each lesson is drawn once. One lesson is drawn at a time.
 */
export class LessonThumbs {
  private job: Job | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private made = new Map<string, Promise<string>>()

  constructor(private readonly deps: { devServerUrl?: string; log: Logger; dir: () => string }) {}

  /** The lesson the hidden window should draw. */
  current(): string {
    return this.job?.lesson ?? ''
  }

  drawn(): void {
    this.job?.ready()
  }

  /** A data URL of the lesson's picture, drawing it the first time. */
  thumbnail(lesson: string): Promise<string> {
    const dir = join(this.deps.dir(), 'thumbs')
    const key = createHash('sha256').update('v1').update(lesson).digest('hex').slice(0, 32)
    const file = join(dir, `${key}.jpg`)
    const cached = this.made.get(file)
    if (cached) return cached
    const work = readFile(file)
      .catch(async () => {
        const run = this.queue.then(() => this.draw(lesson))
        this.queue = run.catch(() => undefined)
        const jpeg = await run
        await mkdir(dir, { recursive: true })
        await writeFile(file, jpeg)
        return jpeg
      })
      .then((jpeg) => `data:image/jpeg;base64,${jpeg.toString('base64')}`)
    work.catch(() => this.made.delete(file))
    this.made.set(file, work)
    return work
  }

  private async draw(lesson: string): Promise<Buffer> {
    const window = new BrowserWindow({
      show: false,
      width: W,
      height: H,
      useContentSize: true,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        offscreen: true,
      },
    })
    window.webContents.setAudioMuted(true)
    let timer: NodeJS.Timeout | undefined
    try {
      await new Promise<void>((resolve, reject) => {
        this.job = { lesson, window, ready: resolve }
        timer = setTimeout(() => reject(new Error('timed out')), 20_000)
        window.webContents.on('render-process-gone', () => reject(new Error('stopped')))
        const base = this.deps.devServerUrl ?? `${APP_ORIGIN}/index.html`
        window.loadURL(`${base}#/thumb`).catch(reject)
      })
      const image = await window.webContents.capturePage()
      return image.resize({ width: W, height: H, quality: 'best' }).toJPEG(82)
    } catch (error) {
      this.deps.log.warn(`lesson picture failed: ${String(error)}`)
      throw error
    } finally {
      clearTimeout(timer)
      this.job = null
      if (!window.isDestroyed()) window.destroy()
    }
  }
}
