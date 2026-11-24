import { MISTAKE_TYPES } from './models'

/**
 * Mistakes found in a scanned page of the student's own work. The tutor returns a JSON list; this
 * reads it tolerantly (code fences, stray prose) and keeps only well-formed entries.
 */

export type MistakeType = (typeof MISTAKE_TYPES)[number]

export interface ScanMistake {
  question: string
  type: MistakeType
  note: string
  fix: string
}

function firstJsonArray(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)
  const body = (fenced?.[1] ?? text).trim()
  const start = body.indexOf('[')
  const end = body.lastIndexOf(']')
  if (start === -1 || end <= start) return []
  try {
    return JSON.parse(body.slice(start, end + 1))
  } catch {
    return []
  }
}

const str = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : ''

export function parseScanMistakes(text: string): ScanMistake[] {
  const raw = firstJsonArray(text)
  if (!Array.isArray(raw)) return []
  const out: ScanMistake[] = []
  for (const item of raw.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue
    const r = item as Record<string, unknown>
    const note = str(r.note, 1000)
    if (!note) continue
    const type = (MISTAKE_TYPES as readonly string[]).includes(String(r.type))
      ? (r.type as MistakeType)
      : 'concept'
    out.push({ question: str(r.question, 200), type, note, fix: str(r.fix, 1000) })
  }
  return out
}

/** The note saved on the mistake: which question, then what went wrong. */
export function mistakeNote(m: ScanMistake, title: string): string {
  const where = m.question ? `${title}, ${m.question}` : title
  return `${where}: ${m.note}`
}
