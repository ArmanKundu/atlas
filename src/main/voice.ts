import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { app } from 'electron'
import { AtlasError } from '@shared/errors'
import type { Logger } from './log'

/**
 * Narration for the whiteboard with Kokoro, an open-source (Apache 2.0) text-to-speech model.
 * It runs on this computer in a worker thread. The model (about 90 MB) downloads from Hugging
 * Face the first time and is cached in Atlas's own folder; nothing you type is sent anywhere.
 */
/** The model files the worker can load (fast fp32, or small q8), relative to the models folder. */
const MODEL_FILES = [
  'onnx-community/Kokoro-82M-v1.0-ONNX/onnx/model.onnx',
  'onnx-community/Kokoro-82M-v1.0-ONNX/onnx/model_quantized.onnx',
]

interface Job {
  id: number
  group: string | null
  msg: Record<string, unknown>
  resolve: (r: Done) => void
  reject: (e: Error) => void
}

export type VoiceState = 'missing' | 'downloading' | 'ready' | 'error'

type Reply =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'done'; id: number; wav?: Uint8Array; seconds?: number }
  | { type: 'error'; id: number; message: string }
type Done = Extract<Reply, { type: 'done' }>

export class Voice {
  state: VoiceState = 'missing'
  private worker: Worker | null = null
  private nextId = 1
  private pending = new Map<number, Job>()
  /**
   * Lines wait here and go to the worker one at a time. Lines for the lesson opened most recently
   * go first, and lines for lessons left two or more lessons ago are dropped, so the lesson being
   * watched is never stuck behind an old lesson's prefetch.
   */
  private queue: Job[] = []
  private busy = false
  private groups: string[] = []

  constructor(
    private readonly deps: {
      log: Logger
      progress: (p: { id: string; state: VoiceState; loaded: number; total: number }) => void
    },
  ) {
    // A voice downloaded in an earlier session is ready to use: it loads on the first line spoken.
    // Without this every lesson stayed silent until something happened to warm the voice up.
    if (MODEL_FILES.some((f) => existsSync(join(this.cacheDir(), f)))) this.state = 'ready'
  }

  private cacheDir(): string {
    return join(app.getPath('userData'), 'models')
  }

  private thread(): Worker {
    if (this.worker) return this.worker
    const worker = new Worker(join(__dirname, 'voice-worker.js'), {
      workerData: { cacheDir: this.cacheDir() },
    })
    worker.on('message', (reply: Reply) => {
      if (reply.type === 'progress') {
        this.deps.progress({ id: 'voice', state: 'downloading', ...reply })
        return
      }
      const job = this.pending.get(reply.id)
      if (!job) return
      this.pending.delete(reply.id)
      if (reply.type === 'done') {
        if (this.state !== 'ready') {
          this.state = 'ready'
          this.deps.progress({ id: 'voice', state: 'ready', loaded: 0, total: 0 })
        }
        job.resolve(reply)
        return
      }
      this.state = 'error'
      this.deps.progress({ id: 'voice', state: 'error', loaded: 0, total: 0 })
      this.deps.log.warn(`voice failed: ${reply.message}`)
      job.reject(
        new AtlasError(
          'unavailable',
          'The voice could not be downloaded. Check the internet and try again.',
        ),
      )
    })
    worker.on('error', (err) => {
      this.deps.log.warn(`voice worker stopped: ${String(err)}`)
      for (const job of this.pending.values())
        job.reject(new AtlasError('unavailable', 'The voice stopped. Try again.'))
      this.pending.clear()
      this.worker = null
      this.state = 'error'
    })
    this.worker = worker
    return worker
  }

  private send(msg: Record<string, unknown>, group: string | null = null): Promise<Done> {
    const id = this.nextId++
    if (this.state !== 'ready') this.state = 'downloading'
    if (group && this.groups[0] !== group) {
      this.groups = [group, ...this.groups.filter((g) => g !== group)].slice(0, 2)
      const dropped = this.queue.filter((j) => j.group && !this.groups.includes(j.group))
      this.queue = this.queue.filter((j) => !dropped.includes(j))
      for (const job of dropped)
        job.reject(new AtlasError('conflict', 'A newer lesson is playing.'))
    }
    return new Promise((resolve, reject) => {
      this.queue.push({ id, group, msg, resolve, reject })
      this.pump()
    })
  }

  private rank(job: Job): number {
    if (!job.group) return -1
    const at = this.groups.indexOf(job.group)
    return at < 0 ? 9 : at
  }

  private pump(): void {
    if (this.busy || this.queue.length === 0) return
    let best = 0
    for (let i = 1; i < this.queue.length; i++) {
      const a = this.queue[i]
      const b = this.queue[best]
      if (a && b && this.rank(a) < this.rank(b)) best = i
    }
    const [job] = this.queue.splice(best, 1)
    if (!job) return
    this.busy = true
    const finish = (): void => {
      this.busy = false
      this.pump()
    }
    this.pending.set(job.id, {
      ...job,
      resolve: (r) => {
        job.resolve(r)
        finish()
      },
      reject: (e) => {
        job.reject(e)
        finish()
      },
    })
    this.thread().postMessage({ id: job.id, ...job.msg })
  }

  async prepare(): Promise<VoiceState> {
    await this.send({ prepare: true })
    return this.state
  }

  /** Speaks `text` and returns a WAV file. */
  async speak(input: {
    text: string
    voice?: string
    speed?: number
    group?: string
  }): Promise<{ wav: Uint8Array<ArrayBuffer>; seconds: number }> {
    const t0 = Date.now()
    const { group, ...line } = input
    const reply = await this.send(line, group ?? null)
    this.deps.log.info(
      `voice: ${(reply.seconds ?? 0).toFixed(1)} s of speech in ${((Date.now() - t0) / 1000).toFixed(1)} s`,
    )
    return { wav: new Uint8Array(reply.wav ?? new Uint8Array()), seconds: reply.seconds ?? 0 }
  }

  stop(): void {
    void this.worker?.terminate()
    this.worker = null
  }
}
