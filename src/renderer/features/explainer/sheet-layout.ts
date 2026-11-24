/** Where the student's page sits on the board, and where its marks are. */
import type { LessonItem, LessonSheet } from '@shared/lesson'

type Mark = Extract<LessonItem, { t: 'mark' }>
type Box4 = [number, number, number, number]

const WHOLE: Box4 = [0, 0, 100, 100]

export const ease = (p: number): number => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2)

export interface SheetZoom {
  from: Box4
  to: Box4
  p: number
}

export interface SheetPlacement {
  /** The page's size on the board before zooming, and the zoom and offset applied to it. */
  w: number
  h: number
  k: number
  tx: number
  ty: number
}

function clampBox(b: Box4): Box4 {
  const x0 = Math.max(0, Math.min(100, Math.min(b[0], b[2])))
  const x1 = Math.max(0, Math.min(100, Math.max(b[0], b[2])))
  const y0 = Math.max(0, Math.min(100, Math.min(b[1], b[3])))
  const y1 = Math.max(0, Math.min(100, Math.max(b[1], b[3])))
  return x1 - x0 < 2 || y1 - y0 < 2 ? WHOLE : [x0, y0, x1, y1]
}

/** Where the page sits inside `frame` (board pixels), zoomed in on part of it when asked. */
export function placeSheet(
  sheet: LessonSheet,
  frame: { w: number; h: number },
  zoom: SheetZoom | null,
): SheetPlacement {
  const fit = Math.min(frame.w / sheet.w, frame.h / sheet.h)
  const w = sheet.w * fit
  const h = sheet.h * fit
  const a = clampBox(zoom?.from ?? WHOLE)
  const b = clampBox(zoom?.to ?? WHOLE)
  const e = ease(zoom ? Math.max(0, Math.min(1, zoom.p)) : 1)
  const box = a.map((v, i) => v + ((b[i] ?? v) - v) * e) as Box4
  const rw = ((box[2] - box[0]) / 100) * w
  const rh = ((box[3] - box[1]) / 100) * h
  // A little margin round the zoomed part, and never more than 3.5× so text stays crisp.
  const k = Math.max(1, Math.min(3.5, Math.min(frame.w / (rw * 1.12), frame.h / (rh * 1.12))))
  const cx = ((box[0] + box[2]) / 200) * w
  const cy = ((box[1] + box[3]) / 200) * h
  let tx = frame.w / 2 - k * cx
  let ty = frame.h / 2 - k * cy
  // Keep the page filling the frame where it can, instead of sliding off to show the background.
  const pw = w * k
  const ph = h * k
  tx = pw <= frame.w ? (frame.w - pw) / 2 : Math.min(0, Math.max(frame.w - pw, tx))
  ty = ph <= frame.h ? (frame.h - ph) / 2 : Math.min(0, Math.max(frame.h - ph, ty))
  return { w, h, k, tx, ty }
}

/** The centre of a mark in board pixels, for the tutor to point at. */
export function markCentre(
  mark: Mark,
  place: SheetPlacement,
  frame: { x: number; y: number },
): [number, number] {
  const [x0, y0, x1, y1] = mark.at
  const cx = ((x0 + x1) / 200) * place.w
  const cy = ((y0 + y1) / 200) * place.h
  return [frame.x + place.tx + place.k * cx, frame.y + place.ty + place.k * cy]
}
