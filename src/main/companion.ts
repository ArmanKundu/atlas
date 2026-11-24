import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { extname, isAbsolute, join, normalize, relative } from 'node:path'
import { app } from 'electron'
import QRCode from 'qrcode'
import { AtlasError } from '@shared/errors'
import type { CompanionStatus } from '@shared/companion'
import { IPC_EVENTS } from '@shared/ipc-channels'
import { eventTaps } from './ipc/handlers/app'
import type { IpcRegistry } from './ipc/registry'
import type { Logger } from './log'
import { PHONE_BRIDGE } from './companion-bridge'
import { decodeFromPhone, encodeForPhone, phoneMayCall } from './companion-wire'
import { buildCsp } from './security'
import { isPrivate, lanAddress } from './scanner'

/** Tried first so the link on a phone's home screen stays the same between launches. */
const PREFERRED_PORT = 47_900
const MAX_BODY = 40 * 1024 * 1024
const COOKIE = 'atlas_phone'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
}

/** The same policy as the desktop window. */
const CSP = buildCsp()

const MANIFEST = JSON.stringify({
  name: 'Atlas',
  short_name: 'Atlas',
  start_url: '/',
  display: 'standalone',
  background_color: '#ffffff',
  theme_color: '#ffffff',
  icons: [{ src: '/phone-icon.png', sizes: '512x512', type: 'image/png' }],
})

const HEAD_TAGS = [
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-title" content="Atlas">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
  '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
  '<link rel="manifest" href="/manifest.webmanifest">',
  '<script src="/phone-bridge.js"></script>',
].join('')

function page(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>body{font:17px/1.45 -apple-system,system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#f6f6f3;color:#15171a;padding:24px;box-sizing:border-box}main{max-width:420px}h1{font-size:22px;margin:0 0 8px}p{color:#5b616b;margin:0}</style></head><body><main><h1>${title}</h1><p>${body}</p></main></body></html>`
}

interface Saved {
  token: string
  on: boolean
}

/**
 * Atlas on a phone or iPad, without an app store. The computer serves Atlas's own screens on the
 * home network; a phone pairs once by scanning a QR code (which sets a long random key in a
 * cookie) and can then be added to its home screen. Every action the phone takes runs here, on
 * this computer, through the same checked handlers as the desktop window; live updates (replies
 * as they are written, lessons as they stream) are forwarded to it. Nothing goes through the
 * internet or a server of ours, and only addresses on the local network may connect.
 */
export class PhoneCompanion {
  private server: Server | null = null
  private url: string | null = null
  private streams = new Set<ServerResponse>()
  private saved: Saved
  private tap = (event: string, data: unknown): void => {
    if (this.streams.size === 0) return
    const line = `event: ${event}\ndata: ${JSON.stringify(encodeForPhone(data))}\n\n`
    for (const res of this.streams) res.write(line)
  }

  constructor(
    private readonly deps: {
      registry: IpcRegistry
      rendererRoot: string
      log: Logger
    },
  ) {
    this.saved = this.load()
  }

  private file(): string {
    return join(app.getPath('userData'), 'phone-companion.json')
  }

  private load(): Saved {
    try {
      const parsed = JSON.parse(readFileSync(this.file(), 'utf8')) as Partial<Saved>
      if (typeof parsed.token === 'string' && parsed.token.length >= 32)
        return { token: parsed.token, on: parsed.on === true }
    } catch {
      // first run
    }
    return { token: randomBytes(24).toString('base64url'), on: false }
  }

  private save(): void {
    try {
      writeFileSync(this.file(), JSON.stringify(this.saved), { mode: 0o600 })
    } catch (error) {
      this.deps.log.warn('phone companion: could not save its settings', error)
    }
  }

  /** Turns the companion back on at launch if it was on when Atlas quit. */
  async resume(): Promise<void> {
    if (this.saved.on) await this.start().catch(() => undefined)
  }

  async status(): Promise<CompanionStatus> {
    if (!this.server || !this.url)
      return { on: false, url: null, pairUrl: null, qr: null, phones: 0 }
    const pairUrl = `${this.url}/pair/${this.saved.token}`
    const qr = await QRCode.toDataURL(pairUrl, { margin: 1, width: 360, errorCorrectionLevel: 'M' })
    return { on: true, url: this.url, pairUrl, qr, phones: this.streams.size }
  }

  async start(): Promise<CompanionStatus> {
    if (this.server) return this.status()
    const host = lanAddress()
    if (!host)
      throw new AtlasError(
        'unavailable',
        'This computer is not on a Wi-Fi or wired network. Connect it, then try again.',
      )
    const server = createServer((req, res) => {
      this.handle(req, res).catch((error: unknown) => {
        this.deps.log.warn('phone companion: request failed', error)
        if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' })
        res.end('Something went wrong')
      })
    })
    const listen = (port: number): Promise<void> =>
      new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(port, '0.0.0.0', () => {
          server.off('error', reject)
          resolve()
        })
      })
    await listen(PREFERRED_PORT).catch(() => listen(0))
    const address = server.address()
    const port = typeof address === 'object' && address ? address.port : 0
    this.server = server
    this.url = `http://${host}:${port}`
    eventTaps.add(this.tap)
    this.saved.on = true
    this.save()
    this.deps.log.info(`phone companion: serving on port ${port}`)
    return this.status()
  }

  async stop(remember = true): Promise<CompanionStatus> {
    eventTaps.delete(this.tap)
    for (const res of this.streams) res.end()
    this.streams.clear()
    const server = this.server
    this.server = null
    this.url = null
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()))
    if (remember) {
      this.saved.on = false
      this.save()
    }
    return this.status()
  }

  /** A new key: every phone paired so far has to scan the new QR code. */
  async forgetPhones(): Promise<CompanionStatus> {
    this.saved.token = randomBytes(24).toString('base64url')
    this.save()
    for (const res of this.streams) res.end()
    this.streams.clear()
    return this.status()
  }

  private paired(req: IncomingMessage): boolean {
    const cookie = req.headers.cookie ?? ''
    const match = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(cookie)
    const given = Buffer.from(match?.[1] ?? '')
    const want = Buffer.from(this.saved.token)
    return given.length === want.length && timingSafeEqual(given, want)
  }

  private send(
    res: ServerResponse,
    status: number,
    type: string,
    data: string | Buffer,
    extra: Record<string, string> = {},
  ): void {
    res.writeHead(status, {
      'Content-Type': type,
      'Cache-Control': type.startsWith('text/html') ? 'no-store' : 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': CSP,
      ...extra,
    })
    res.end(data)
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!isPrivate(req.socket.remoteAddress)) {
      res.writeHead(403).end()
      return
    }
    const url = new URL(req.url ?? '/', 'http://atlas.local')
    const path = url.pathname

    const pair = /^\/pair\/([\w-]+)$/.exec(path)
    if (pair) {
      const given = Buffer.from(pair[1] ?? '')
      const want = Buffer.from(this.saved.token)
      if (given.length !== want.length || !timingSafeEqual(given, want)) {
        this.send(
          res,
          404,
          'text/html; charset=utf-8',
          page(
            'This link has expired',
            'Open Atlas on your computer, go to Settings, then Phone and iPad, and scan the new QR code.',
          ),
        )
        return
      }
      res.writeHead(302, {
        Location: '/',
        'Set-Cookie': `${COOKIE}=${this.saved.token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`,
        'Cache-Control': 'no-store',
      })
      res.end()
      return
    }

    // Icons and the manifest are public so "Add to Home Screen" can fetch them.
    if (path === '/manifest.webmanifest') {
      this.send(res, 200, TYPES['.webmanifest'] ?? 'application/json', MANIFEST)
      return
    }
    if (path === '/phone-icon.png' || path === '/apple-touch-icon.png') {
      await this.serveFile(res, path)
      return
    }

    if (!this.paired(req)) {
      this.send(
        res,
        401,
        'text/html; charset=utf-8',
        page(
          'Pair this phone first',
          'Open Atlas on your computer, go to Settings, then Phone and iPad, and scan the QR code with this phone’s camera.',
        ),
      )
      return
    }

    if (path === '/phone-bridge.js') {
      this.send(res, 200, TYPES['.js'] ?? 'text/javascript', PHONE_BRIDGE)
      return
    }
    if (path === '/rpc' && req.method === 'POST') {
      await this.rpc(req, res)
      return
    }
    if (path === '/events') {
      this.events(req, res)
      return
    }
    if (path === '/' || path === '/index.html') {
      const html = await readFile(join(this.deps.rendererRoot, 'index.html'), 'utf8')
      const withBridge = html
        .replace(/<meta[^>]+Content-Security-Policy[^>]*>/i, '')
        .replace('<head>', `<head>${HEAD_TAGS}`)
      this.send(res, 200, TYPES['.html'] ?? 'text/html', withBridge)
      return
    }
    await this.serveFile(res, path)
  }

  private async serveFile(res: ServerResponse, path: string): Promise<void> {
    let decoded: string
    try {
      decoded = decodeURIComponent(path)
    } catch {
      res.writeHead(400).end()
      return
    }
    const root = this.deps.rendererRoot
    const target = normalize(join(root, decoded))
    const rel = relative(root, target)
    if (!rel || rel.startsWith('..') || isAbsolute(rel) || decoded.includes('\0')) {
      res.writeHead(404).end()
      return
    }
    try {
      const data = await readFile(target)
      this.send(res, 200, TYPES[extname(target)] ?? 'application/octet-stream', data)
    } catch {
      res.writeHead(404).end()
    }
  }

  private async rpc(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of req as AsyncIterable<Buffer>) {
      size += chunk.length
      if (size > MAX_BODY) {
        res.writeHead(413).end()
        return
      }
      chunks.push(chunk)
    }
    let body: { channel?: unknown; payload?: unknown }
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as typeof body
    } catch {
      res.writeHead(400).end()
      return
    }
    const channel = typeof body.channel === 'string' ? body.channel : ''
    const result = phoneMayCall(channel)
      ? await this.deps.registry.call(channel, decodeFromPhone(body.payload))
      : {
          ok: false,
          error: { code: 'forbidden', message: 'That only works in Atlas on the computer.' },
        }
    this.send(res, 200, 'application/json', JSON.stringify(encodeForPhone(result)))
  }

  private events(req: IncomingMessage, res: ServerResponse): void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    res.write(`retry: 3000\n: ${IPC_EVENTS.length} events\n\n`)
    this.streams.add(res)
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000)
    req.on('close', () => {
      clearInterval(ping)
      this.streams.delete(res)
    })
  }
}
