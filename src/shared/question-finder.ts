import type { Region } from './models'

/** One line the OCR read: its text and box, as fractions of the page (y runs top-down). */
export type OcrLine = [text: string, x: number, y: number, w: number, h: number]

export interface OcrPage {
  n: number
  lines: OcrLine[]
}

export interface FoundQuestion {
  number: string
  marks: number | null
  page: number
  region: Region
  text: string
}

/** "Question 3 (2 marks)", "Question 12a", "QUESTION 4 - 1 mark". */
const HEAD = /^\s*question\s+(\d{1,3}[a-z]?)\b/i
const MARKS = /\(?\s*(\d{1,2})\s*marks?\b/i
/** What starts the next block on a Contour page, so a question stops there. */
const STOP =
  /^\s*(space for notes|your turn|let'?s (take a look|try)|sub-?section|section\b|walkthrough|exploration|discussion|definition|extension|reminder|context|activity|summary|key takeaways?|homework)/i
/** Running headers and footers (logo, "1.2 Energy Calculations … Class", page numbers). */
const TOP = 0.06
const BOTTOM = 0.94

const round = (v: number): number => Math.round(v * 10_000) / 10_000

/** Text of a page in reading order: lines on the same row joined left to right. */
export function pageTextFromLines(lines: OcrLine[]): string {
  const sorted = [...lines].sort((a, b) => a[2] - b[2] || a[1] - b[1])
  const rows: OcrLine[][] = []
  for (const line of sorted) {
    const row = rows.at(-1)
    const first = row?.[0]
    if (row && first && Math.abs(first[2] - line[2]) < 0.008) row.push(line)
    else rows.push([line])
  }
  return rows
    .map((row) =>
      row
        .sort((a, b) => a[1] - b[1])
        .map((l) => l[0])
        .join(' '),
    )
    .join('\n')
    .trim()
}

/**
 * Finds the questions on OCR'd pages without any AI: each "Question N" heading starts one, and
 * it runs down to the next heading, the next block (Space for notes, Your Turn!, a new
 * section) or the footer. The box spans the page's width so diagrams and answer space come too.
 */
export function findQuestions(pages: OcrPage[]): FoundQuestion[] {
  const out: FoundQuestion[] = []
  for (const page of [...pages].sort((a, b) => a.n - b.n)) {
    const lines = page.lines
      .filter((l) => l[2] >= TOP * 0.5 && l[2] < BOTTOM)
      .sort((a, b) => a[2] - b[2] || a[1] - b[1])
    const heads = lines.filter((l) => HEAD.test(l[0]) && l[1] < 0.5)
    for (const head of heads) {
      const top = head[2]
      const nextHead = heads.find((h) => h[2] > top + 0.01)
      const stop = lines.find((l) => l[2] > top + 0.02 && STOP.test(l[0]))
      const end = Math.min(nextHead?.[2] ?? BOTTOM, stop?.[2] ?? BOTTOM, BOTTOM)
      const y = Math.max(0, top - 0.012)
      const h = Math.max(0.05, end - 0.006 - y)
      const body = lines.filter((l) => l !== head && l[2] > top - 0.004 && l[2] < end)
      const number = HEAD.exec(head[0])?.[1] ?? String(out.length + 1)
      const marks = MARKS.exec(head[0])
      out.push({
        number,
        marks: marks ? Number(marks[1]) : null,
        page: page.n,
        region: { page: page.n, x: 0.04, y: round(y), w: 0.92, h: round(Math.min(1 - y, h)) },
        text: [head[0].trim(), pageTextFromLines(body)].filter(Boolean).join('\n'),
      })
    }
  }
  return out
}

/** Pages whose own text is this thin are pictures (GoodNotes, scans) and need OCR. */
export function needsOcr(pageTexts: string[]): boolean {
  if (!pageTexts.length) return false
  const total = pageTexts.reduce((sum, t) => sum + t.replace(/\s+/g, '').length, 0)
  return total / pageTexts.length < 120
}
