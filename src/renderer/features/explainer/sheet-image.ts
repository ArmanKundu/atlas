import type { LessonSheet } from '@shared/lesson'
import { closePdf, openPdf } from '@/lib/pdf'

/** Most pages a lesson shows: one IPC request carries at most 8 files. */
export const MAX_SHEETS = 8
const LONG_SIDE = 1500

export interface PreparedSheet {
  /** The clean page shown on the board. */
  sheet: LessonSheet
  /** The same page with a labelled 10% grid, for the AI to place its marks. */
  gridded: Uint8Array<ArrayBuffer>
}

function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

async function fromImage(blob: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob)
  const k = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height))
  const c = canvasOf(bitmap.width * k, bitmap.height * k)
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('no canvas')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(bitmap, 0, 0, c.width, c.height)
  bitmap.close()
  return c
}

async function fromPdf(
  bytes: Uint8Array,
  limit: number,
  only?: number,
): Promise<HTMLCanvasElement[]> {
  const doc = await openPdf(bytes)
  try {
    const pages: HTMLCanvasElement[] = []
    const first = only ? Math.min(only, doc.numPages) : 1
    const last = only ? first : Math.min(doc.numPages, limit)
    for (let n = first; n <= last; n++) {
      const page = await doc.getPage(n)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({
        scale: LONG_SIDE / Math.max(base.width, base.height),
      })
      const c = canvasOf(viewport.width, viewport.height)
      await page.render({ canvas: c, viewport, background: '#ffffff' }).promise
      page.cleanup()
      pages.push(c)
    }
    return pages
  } finally {
    await closePdf(doc)
  }
}

async function jpegBytes(c: HTMLCanvasElement): Promise<Uint8Array<ArrayBuffer>> {
  const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, 'image/jpeg', 0.85))
  if (!blob) throw new Error('no image')
  return new Uint8Array(await blob.arrayBuffer())
}

/** The page with a faint grid every 10% and its numbers, so the AI can say where things are. */
function withGrid(page: HTMLCanvasElement, label: string): HTMLCanvasElement {
  const c = canvasOf(page.width, page.height)
  const ctx = c.getContext('2d')
  if (!ctx) return page
  ctx.drawImage(page, 0, 0)
  const font = Math.max(14, Math.round(Math.min(c.width, c.height) * 0.018))
  ctx.font = `bold ${font}px sans-serif`
  for (let i = 1; i < 10; i++) {
    const x = (c.width * i) / 10
    const y = (c.height * i) / 10
    ctx.strokeStyle = 'rgba(0, 120, 255, 0.35)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, c.height)
    ctx.moveTo(0, y)
    ctx.lineTo(c.width, y)
    ctx.stroke()
    ctx.fillStyle = 'rgba(0, 90, 220, 0.9)'
    ctx.fillText(String(i * 10), x + 3, font + 2)
    ctx.fillText(String(i * 10), 3, y - 4)
  }
  ctx.fillStyle = 'rgba(220, 0, 0, 0.9)'
  ctx.fillText(label, c.width - ctx.measureText(label).width - 8, c.height - 10)
  return c
}

/**
 * Turns the attached question (images and PDF pages, in order) into pages for the board, up to
 * `MAX_SHEETS`. Each comes with a gridded copy for the AI.
 */
export type SheetInput =
  | { kind: 'image'; blob: Blob }
  | {
      kind: 'pdf'
      bytes: Uint8Array
      /** Just part of one page (a question's box), in 0–1 page coordinates. */
      crop?: { page: number; x: number; y: number; w: number; h: number }
    }

/** A page already on a lesson, back as an image (for a follow-up question about it). */
export function sheetBlob(sheet: LessonSheet): Blob {
  const [head, data = ''] = sheet.src.split(',')
  const type = /data:([^;]+)/.exec(head ?? '')?.[1] ?? 'image/jpeg'
  const raw = atob(data)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return new Blob([bytes], { type })
}

function cropped(page: HTMLCanvasElement, r: { x: number; y: number; w: number; h: number }) {
  const pad = 0.02
  const x = Math.max(0, r.x - pad) * page.width
  const y = Math.max(0, r.y - pad) * page.height
  const w = Math.min(page.width - x, (r.w + pad * 2) * page.width)
  const h = Math.min(page.height - y, (r.h + pad * 2) * page.height)
  const c = canvasOf(w, h)
  c.getContext('2d')?.drawImage(page, x, y, w, h, 0, 0, w, h)
  return c
}

export async function prepareSheets(inputs: SheetInput[]): Promise<PreparedSheet[]> {
  const pages: HTMLCanvasElement[] = []
  for (const input of inputs) {
    if (pages.length >= MAX_SHEETS) break
    if (input.kind === 'image') pages.push(await fromImage(input.blob))
    else if (input.crop) {
      const [page] = await fromPdf(input.bytes, 1, input.crop.page)
      if (page) pages.push(cropped(page, input.crop))
    } else pages.push(...(await fromPdf(input.bytes, MAX_SHEETS - pages.length)))
  }
  const out: PreparedSheet[] = []
  for (const [i, page] of pages.entries()) {
    const bytes = await jpegBytes(page)
    const src = `data:image/jpeg;base64,${toBase64(bytes)}`
    out.push({
      sheet: { src, w: page.width, h: page.height },
      gridded: await jpegBytes(withGrid(page, `Page ${i + 1}`)),
    })
  }
  return out
}

function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
