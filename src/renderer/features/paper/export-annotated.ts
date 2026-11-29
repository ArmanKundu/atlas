import { BlendMode, PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import type { Annotation } from '@shared/models'
import { arrowHead, widthOf } from './ink'

function colour(hex: string | null | undefined) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? '')
  const n = m?.[1] ? parseInt(m[1], 16) : 0xfacc15
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

/** The standard PDF fonts only cover Latin-1, so anything else becomes "?". */
function latin(text: string): string {
  return text.replace(/[^\n\x20-\x7e\xa0-\xff]/g, '?')
}

function wrap(text: string, font: PDFFont, size: number, max: number): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word
      if (font.widthOfTextAtSize(next, size) > max && line) {
        out.push(line)
        line = word
      } else line = next
    }
    out.push(line)
  }
  return out
}

/**
 * Draws one annotation onto a page. Annotations are stored as page fractions with y going down;
 * PDF space has y going up from the bottom, so every y is flipped. `u` turns the stored
 * 1/1000-of-the-width units (stroke widths, font sizes) into points.
 */
function draw(page: PDFPage, a: Annotation, font: PDFFont): void {
  const { width: W, height: H } = page.getSize()
  const u = W / 1000
  const X = (x: number | undefined): number => (x ?? 0) * W
  const Y = (y: number | undefined): number => H - (y ?? 0) * H
  const color = colour(a.color)
  const w = widthOf(a) * u
  switch (a.kind) {
    case 'highlight':
      for (const r of a.path)
        page.drawRectangle({
          x: X(r[0]),
          y: Y((r[1] ?? 0) + (r[3] ?? 0)),
          width: (r[2] ?? 0) * W,
          height: (r[3] ?? 0) * H,
          color,
          opacity: 0.35,
          blendMode: BlendMode.Multiply,
        })
      return
    case 'underline':
    case 'strike':
      for (const r of a.path) {
        const y = Y((r[1] ?? 0) + (r[3] ?? 0) * (a.kind === 'strike' ? 0.5 : 1))
        page.drawLine({
          start: { x: X(r[0]), y },
          end: { x: X((r[0] ?? 0) + (r[2] ?? 0)), y },
          thickness: 2.5 * u,
          color,
        })
      }
      return
    case 'pen':
    case 'marker': {
      if (a.path.length < 2) return
      const d = a.path
        .map(
          ([x, y], i) =>
            `${i ? 'L' : 'M'}${((x ?? 0) * W).toFixed(2)} ${((y ?? 0) * H).toFixed(2)}`,
        )
        .join(' ')
      page.drawSvgPath(d, {
        x: 0,
        y: H,
        borderColor: color,
        borderWidth: w,
        borderLineCap: 1,
        borderOpacity: a.kind === 'marker' ? 0.35 : 1,
        ...(a.kind === 'marker' ? { blendMode: BlendMode.Multiply } : {}),
      })
      return
    }
    case 'line':
    case 'arrow': {
      const [p, q] = a.path
      if (!p || !q) return
      const start = { x: X(p[0]), y: Y(p[1]) }
      const end = { x: X(q[0]), y: Y(q[1]) }
      page.drawLine({ start, end, thickness: w, color, lineCap: 1 })
      if (a.kind === 'arrow') {
        // Work out the head in stored units (y down), then flip each point.
        const R = H / W
        const head = arrowHead(
          (p[0] ?? 0) * 1000,
          (p[1] ?? 0) * 1000 * R,
          (q[0] ?? 0) * 1000,
          (q[1] ?? 0) * 1000 * R,
          widthOf(a),
        )
        for (const [hx, hy] of head)
          page.drawLine({
            start: end,
            end: { x: hx * u, y: H - hy * u },
            thickness: w,
            color,
            lineCap: 1,
          })
      }
      return
    }
    case 'rect':
      page.drawRectangle({
        x: X(a.rect.x),
        y: Y((a.rect.y ?? 0) + (a.rect.h ?? 0)),
        width: (a.rect.w ?? 0) * W,
        height: (a.rect.h ?? 0) * H,
        borderColor: color,
        borderWidth: w,
      })
      return
    case 'ellipse':
      page.drawEllipse({
        x: X((a.rect.x ?? 0) + (a.rect.w ?? 0) / 2),
        y: Y((a.rect.y ?? 0) + (a.rect.h ?? 0) / 2),
        xScale: ((a.rect.w ?? 0) * W) / 2,
        yScale: ((a.rect.h ?? 0) * H) / 2,
        borderColor: color,
        borderWidth: w,
      })
      return
    case 'text': {
      const size = widthOf(a) * u
      latin(a.bodyMd ?? '')
        .split('\n')
        .forEach((line, i) =>
          page.drawText(line, {
            x: X(a.rect.x),
            y: Y(a.rect.y) - size * (0.8 + i * 1.25),
            size,
            font,
            color,
          }),
        )
      return
    }
    case 'comment': {
      const x = X(a.rect.x)
      const y = Y(a.rect.y)
      const size = 8
      const lines = wrap(latin(a.bodyMd ?? ''), font, size, 150).slice(0, 12)
      const boxW = Math.max(...lines.map((l) => font.widthOfTextAtSize(l, size))) + 10
      const boxH = lines.length * size * 1.25 + 8
      const left = Math.min(x, W - boxW - 4)
      page.drawRectangle({
        x: left,
        y: y - boxH,
        width: boxW,
        height: boxH,
        color: rgb(1, 0.97, 0.75),
        borderColor: colour(a.color ?? '#facc15'),
        borderWidth: 0.8,
        opacity: 0.95,
      })
      lines.forEach((line, i) =>
        page.drawText(line, {
          x: left + 5,
          y: y - 4 - size - i * size * 1.25,
          size,
          font,
          color: rgb(0.1, 0.1, 0.1),
        }),
      )
      return
    }
    case 'flag':
      page.drawSvgPath('M0 0 L0 -14 L10 -10 L0 -6', {
        x: X(a.rect.x),
        y: Y(a.rect.y),
        color,
        borderColor: color,
        borderWidth: 1.2,
      })
      return
    default:
      return
  }
}

/**
 * A new PDF: the original with the student's annotations drawn into the pages. The original file
 * in the library is not touched; the copy is saved wherever the student picks.
 */
export async function annotatedCopy(
  original: Uint8Array,
  annotations: Annotation[],
): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(original, { ignoreEncryption: true })
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const pages = pdf.getPages()
  for (const a of annotations) {
    if (a.kind === 'bookmark' || !a.page) continue
    const page = pages[a.page - 1]
    if (!page) continue
    draw(page, a, font)
  }
  pdf.setTitle(`${pdf.getTitle() ?? 'Paper'} (annotated)`)
  return pdf.save()
}
