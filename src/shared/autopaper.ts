/**
 * Finds the questions in an exam PDF and the matching places in its examiner report, from the
 * PDF's text layer alone (no AI, works offline). VCAA papers and reports are laid out very
 * regularly: a bold "Question 3 (5 marks)" at the left margin, parts "a." "b.", options "A."–"D.",
 * and in the report a multiple-choice table and "Question 3a." headings with a marks table.
 * Coordinates are PDF points measured from the top-left of the page.
 */

export interface TextItem {
  str: string
  x: number
  /** Baseline, measured down from the top of the page. */
  y: number
  w: number
  /** Font size in points. */
  fs: number
}

export interface PageText {
  page: number
  width: number
  height: number
  items: TextItem[]
}

export interface Box {
  page: number
  x: number
  y: number
  w: number
  h: number
}

export interface FoundPart {
  part: string
  marks: number | null
  stats?: { labels: string[]; pct: number[] } | null
  text?: string
}

export interface FoundQuestion {
  /** "A", "B" … or "" when the paper has no sections. */
  section: string
  number: string
  label: string | null
  marks: number | null
  qtype: 'mc' | 'written' | 'essay'
  stem: string
  regions: Box[]
  options: string[]
  parts: FoundPart[]
}

export interface ReportLink {
  reportRegions: Box[]
  mc?: { answer?: string; options?: string[]; pct?: Record<string, number>; comment?: string }
  parts: FoundPart[]
  stateAverage: number | null
  mistakes: string[]
}

interface Line {
  page: number
  y: number
  top: number
  bottom: number
  x0: number
  x1: number
  fs: number
  text: string
}

const round = (v: number): number => Math.round(v * 10_000) / 10_000
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

const NOISE = /do not write in this area|^\s*©\s*vcaa|^turn over$|^this page is blank/i
const FOOTER = /^(page \d+ of \d+|\d{1,3}|.*\bcontinued\b.*|turn over)$/i
const END = /^end of (section|question and answer book|examination|task book|the examination)/i

/** Groups a page's text into lines, dropping the margins (running header, page number, strip). */
function lines(page: PageText): { body: Line[]; header: string } {
  const out: Line[] = []
  const items = page.items
    .filter((i) => i.str.trim() && !NOISE.test(i.str.trim()) && i.x < page.width * 0.9)
    .sort((a, b) => a.y - b.y || a.x - b.x)
  for (const item of items) {
    let line = out.find((l) => Math.abs(l.y - item.y) < 2.6)
    if (!line) {
      line = {
        page: page.page,
        y: item.y,
        top: item.y - item.fs * 0.85,
        bottom: item.y + item.fs * 0.25,
        x0: item.x,
        x1: item.x + item.w,
        fs: item.fs,
        text: '',
      }
      out.push(line)
      ;(line as Line & { parts: TextItem[] }).parts = []
    }
    ;(line as Line & { parts: TextItem[] }).parts.push(item)
    line.x0 = Math.min(line.x0, item.x)
    line.x1 = Math.max(line.x1, item.x + item.w)
    line.fs = Math.max(line.fs, item.fs)
    line.top = Math.min(line.top, item.y - item.fs * 0.85)
    line.bottom = Math.max(line.bottom, item.y + item.fs * 0.25)
  }
  for (const line of out) {
    const parts = (line as Line & { parts: TextItem[] }).parts.sort((a, b) => a.x - b.x)
    let text = ''
    let end = -Infinity
    for (const p of parts) {
      text += (text && p.x - end > 1 && !text.endsWith(' ') ? ' ' : '') + p.str
      end = p.x + p.w
    }
    line.text = text.replace(/\s+/g, ' ').trim()
    delete (line as Partial<Line & { parts: TextItem[] }>).parts
  }
  out.sort((a, b) => a.y - b.y)
  // The running header's baseline sits within the top 5% of the page on every VCAA layout.
  const headerLine = page.height * 0.052
  const bottomBand = page.height * 0.952
  const header = out
    .filter((l) => l.y < headerLine)
    .map((l) => l.text)
    .join(' ')
  // The "Do not write in this area" strip sits in the outer margin; older papers spell it out
  // one spaced letter at a time ("d o  n o t"), and scans read it as noise.
  const body = out.filter(
    (l) =>
      l.y >= headerLine &&
      !/^(?:\S ){1,}\S$/.test(l.text) &&
      l.y <= bottomBand &&
      l.x0 < page.width * 0.88 &&
      !(FOOTER.test(l.text) && l.fs <= 12.5),
  )
  return { body, header }
}

function boxOf(page: PageText, left: number, right: number, top: number, bottom: number): Box {
  const x = clamp01(left / page.width)
  const y = clamp01(top / page.height)
  return {
    page: page.page,
    x: round(x),
    y: round(y),
    w: round(clamp01(right / page.width) - x),
    h: round(Math.max(0.02, clamp01(bottom / page.height) - y)),
  }
}

const SECTION = /^section\s+([a-d])\b/i

/* ---------------------------------- the paper ---------------------------------- */

const Q_START = /^question\s+(\d{1,2})\b\s*(?:\((\d{1,3})\s*marks?\))?/i
const PART = /^\(?([a-h])[.)]\s+\S/
const OPTION = /^([A-E])\.\s/
const MARKS = /\b(\d{1,2})\s*marks?\b/gi

interface Open {
  section: string
  number: string
  label: string | null
  headMarks: number | null
  segments: { page: PageText; top: number; bottom: number; left: number; right: number }[]
  text: Line[]
}

/** Every question on an exam paper, with boxes around each, in reading order. */
export function findQuestions(pages: PageText[]): FoundQuestion[] {
  const parsed = pages.map((p) => ({ page: p, ...lines(p) }))
  const hasQuestions = parsed.some(({ body }) =>
    body.some((l) => Q_START.test(l.text) && /^question/i.test(l.text)),
  )
  if (!hasQuestions) return prompts(parsed)
  // A paper with a separate answer book repeats each question; keep one, with both boxes.
  const found: FoundQuestion[] = []
  for (const q of numbered(parsed)) {
    const twin = found.find((f) => f.section === q.section && f.number === q.number)
    if (!twin) found.push(q)
    else twin.regions = [...twin.regions, ...q.regions].slice(0, 20)
  }
  // In a multiple-choice section, a question whose options are pictures is still multiple choice.
  for (const section of new Set(found.map((q) => q.section))) {
    const inSection = found.filter((q) => q.section === section)
    const mc = inSection.filter((q) => q.qtype === 'mc').length
    if (mc < inSection.length * 0.6) continue
    for (const q of inSection) {
      if (q.qtype === 'mc' || q.parts.length || (q.marks !== null && q.marks > 1)) continue
      q.qtype = 'mc'
      q.marks = 1
      if (!q.options.length) q.options = ['A', 'B', 'C', 'D']
    }
  }
  return found
}

function margins(body: Line[], page: PageText): { left: number; right: number } {
  // Scanned papers read the margin strip as short junk ("OY", "®"); only real lines count.
  const usable = body.filter((l) => l.x0 < page.width * 0.85 && l.text.length >= 8)
  if (!usable.length) return { left: page.width * 0.08, right: page.width * 0.88 }
  // The left margin is where most lines start (a few stray items can sit further out).
  const starts = usable.map((l) => Math.round(l.x0)).sort((a, b) => a - b)
  const need = Math.max(2, Math.ceil(starts.length * 0.15))
  const common = starts.filter((x) => starts.filter((y) => Math.abs(y - x) < 3).length >= need)
  const left = common[0] ?? starts[0] ?? page.width * 0.08
  const right = Math.max(...usable.map((l) => l.x1))
  return { left: left - 6, right: Math.min(page.width - 4, right + 6) }
}

function finish(open: Open, kind: 'numbered' | 'prompt'): FoundQuestion {
  const text = open.text.map((l) => l.text)
  const optionLetters = [
    ...new Set(text.map((t) => OPTION.exec(t)?.[1]).filter((t): t is string => Boolean(t))),
  ].sort()
  const mc = kind === 'numbered' && optionLetters.length >= 3 && open.headMarks === null
  const parts: FoundPart[] = []
  if (!mc) {
    const pageLeft = new Map(open.segments.map((sg) => [sg.page.page, sg.left + 6]))
    let current: FoundPart | null = null
    for (const line of open.text.slice(1)) {
      const m = PART.exec(line.text)
      const left = pageLeft.get(line.page) ?? line.x0
      if (m && m[1] && line.x0 <= left + 22 && !parts.some((p) => p.part === m[1])) {
        current = { part: m[1], marks: null }
        parts.push(current)
      }
      const marks = /(\d{1,2})\s*marks?\s*$/i.exec(line.text)
      if (current && marks?.[1] && current.marks === null) current.marks = Number(marks[1])
    }
  }
  const summed = parts.reduce((s, p) => s + (p.marks ?? 0), 0)
  let marks = open.headMarks
  if (marks === null && mc) marks = 1
  if (marks === null && summed > 0) marks = summed
  if (marks === null) {
    const all = text.flatMap((t) => [...t.matchAll(MARKS)].map((m) => Number(m[1])))
    if (all.length) marks = all.reduce((s, n) => s + n, 0)
  }
  const regions = open.segments.map((s) => boxOf(s.page, s.left, s.right, s.top, s.bottom))
  return {
    section: open.section,
    number: open.number,
    label: open.label,
    marks,
    qtype: mc ? 'mc' : kind === 'prompt' ? 'essay' : 'written',
    stem: text.join('\n').slice(0, 20_000),
    regions,
    options: mc ? optionLetters : [],
    parts,
  }
}

type Parsed = { page: PageText; body: Line[]; header: string }

function numbered(parsed: Parsed[]): FoundQuestion[] {
  const found: FoundQuestion[] = []
  let section = ''
  let open: Open | null = null
  const close = (): void => {
    if (open && open.text.length) found.push(finish(open, 'numbered'))
    open = null
  }
  for (const { page, body, header } of parsed) {
    const { left, right } = margins(body, page)
    const headerSection = SECTION.exec(header.replace(/^.*?(section\s+[a-d]).*$/i, '$1'))
    if (headerSection?.[1] && /section\s+[a-d]/i.test(header))
      section = headerSection[1].toUpperCase()
    let segment: Open['segments'][number] | null = null
    for (const line of body) {
      const sec = SECTION.exec(line.text)
      if (sec?.[1] && line.fs >= 12.5 && line.x0 < left + 40) {
        close()
        segment = null
        section = sec[1].toUpperCase()
        continue
      }
      if (END.test(line.text)) {
        close()
        segment = null
        continue
      }
      const start = Q_START.exec(line.text)
      if (start?.[1] && line.x0 <= left + 30 && /^question/i.test(line.text)) {
        if (segment) segment.bottom = Math.max(segment.top + 12, line.top - 8)
        close()
        open = {
          section,
          number: start[1],
          label: null,
          headMarks: start[2] ? Number(start[2]) : null,
          segments: [],
          text: [],
        }
        segment = { page, top: line.top - 5, bottom: line.bottom + 4, left, right }
        open.segments.push(segment)
        open.text.push(line)
        continue
      }
      if (!open) continue
      const current = open as Open
      if (!segment) {
        segment = { page, top: line.top - 5, bottom: line.bottom + 4, left, right }
        current.segments.push(segment)
      }
      segment.bottom = line.bottom + 5
      current.text.push(line)
    }
  }
  close()
  return found
}

/** English: numbered prompts per text ("1. Title" then "i." / "ii."), and the Section C task. */
function prompts(parsed: Parsed[]): FoundQuestion[] {
  const found: FoundQuestion[] = []
  let section = ''
  let open: Open | null = null
  const close = (): void => {
    if (open && open.text.length) found.push(finish(open, 'prompt'))
    open = null
  }
  for (const { page, body } of parsed) {
    const { left, right } = margins(body, page)
    let segment: Open['segments'][number] | null = null
    body.forEach((line, i) => {
      const sec = SECTION.exec(line.text)
      if (sec?.[1] && line.fs >= 12.5) {
        close()
        segment = null
        section = sec[1].toUpperCase()
        if (section === 'C') {
          open = {
            section,
            number: 'C',
            label: line.text.replace(SECTION, '').replace(/^[\s–-]+/, '') || null,
            headMarks: null,
            segments: [],
            text: [],
          }
          segment = { page, top: line.top - 5, bottom: line.bottom + 4, left, right }
          open.segments.push(segment)
          open.text.push(line)
        }
        return
      }
      if (END.test(line.text) || /^assessment criteria/i.test(line.text)) {
        close()
        segment = null
        return
      }
      const m = /^(\d{1,2})\.\s+(\S.*)$/.exec(line.text)
      const next = body.slice(i + 1, i + 4).map((l) => l.text)
      if (m?.[1] && section !== 'C' && line.x0 <= left + 20 && next.some((t) => /^i\.\s/.test(t))) {
        if (segment) segment.bottom = Math.max(segment.top + 12, line.top - 8)
        close()
        open = {
          section,
          number: m[1],
          label: m[2] ?? null,
          headMarks: null,
          segments: [],
          text: [],
        }
        segment = { page, top: line.top - 5, bottom: line.bottom + 4, left, right }
        open.segments.push(segment)
        open.text.push(line)
        return
      }
      if (!open) return
      const current = open as Open
      if (!segment) {
        segment = { page, top: line.top - 5, bottom: line.bottom + 4, left, right }
        current.segments.push(segment)
      }
      segment.bottom = line.bottom + 5
      current.text.push(line)
    })
  }
  close()
  return found
}

/* --------------------------------- the report ---------------------------------- */

const R_HEAD = /^question\s+(\d{1,2})\s*((?:[a-h]|\.|i|v|x|\s)*)$/i
const MC_ROW =
  /^(\d{1,2})\.?\s+(?:([A-E])\s+)?(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s+(\d{1,3}))?(?=\s|$)(.*)$/
// "3   AC   Both options…" in tables with no percentages (NHT reports).
const MC_ANSWER_ROW = /^(\d{1,2})\.?\s+([A-E](?:\s*(?:,|and|or|\/)?\s*[A-E])?)(?:\s+(.*))?$/
const MC_ALL = /^(\d{1,2})\.?\s+(?:all|as a result|this question|due to)/i
const MISTAKE =
  /(did not|didn['’]t|failed|incorrect|common error|commonly|confus|omitt?ed|errors?|mistak|misread|misinterpret|unable|not (?:able|well|correctly|always)|forgot|neglected|many students|some students)/i

interface Block {
  key: string
  section: string
  number: string
  part: string
  lines: Line[]
  head: Line | null
}

/** Normalises a part suffix: "a.", "b.i.", "bii" → display "a", "b.i", "b.ii". */
function partLabel(raw: string): string {
  const s = raw.replace(/[.\s]/g, '').toLowerCase()
  const m = /^([a-h])?((?:i|v|x)+)?$/.exec(s)
  if (!m) return s
  return [m[1], m[2]].filter(Boolean).join('.')
}

function paragraphs(lines: Line[]): string {
  let out = ''
  let prev: Line | null = null
  for (const l of lines) {
    const t = l.text.replace(/^[•▪●]\s*/, '- ')
    if (!prev) out = t
    else if (l.page !== prev.page || l.top - prev.bottom > l.fs * 0.9 || /^- /.test(t))
      out += `\n\n${t}`
    else out += ` ${t}`
    prev = l
  }
  return out.replace(/\n\n- /g, '\n- ').trim()
}

/** Matches report entries to the paper's questions, keyed `${section}|${number}`. */
export function readReport(
  pages: PageText[],
  questions: Pick<FoundQuestion, 'section' | 'number'>[],
): Map<string, ReportLink> {
  const parsed = pages.map((p) => ({ page: p, ...lines(p) }))
  const all: (Line & { left: number; right: number; pageText: PageText })[] = []
  for (const { page, body } of parsed) {
    const { left, right } = margins(body, page)
    for (const l of body) all.push({ ...l, left, right, pageText: page })
  }
  const blocks: Block[] = []
  const mcRows: {
    section: string
    number: string
    line: Line
    m: RegExpExecArray | null
    /** Answer-only tables (NHT reports): the answer and the comment beside it. */
    answer?: string
    first?: string
    rest: Line[]
  }[] = []
  let section = ''
  let block: Block | null = null
  let row: (typeof mcRows)[number] | null = null
  let noAnswerColumn = false
  // Answer-only rows ("3  B  comment") are read only once the table's heading has been seen.
  let answerTable = false
  const bodyFs = median(all.map((l) => l.fs))
  for (const line of all) {
    const sec = SECTION.exec(line.text)
    if (sec?.[1] && line.fs >= bodyFs + 3) {
      section = sec[1].toUpperCase()
      block = null
      row = null
      continue
    }
    // Older reports set the "%No answer" column beside %A–%D; it is not an option.
    if (/%\s*no\s*answer|%\s*n\/a\b|^n\/a$|^no\s*answer$/i.test(line.text) && !block) {
      noAnswerColumn = true
      continue
    }
    const head = R_HEAD.exec(line.text)
    // Headings are larger than body text, or (older reports) body-sized bold at the margin.
    if (head?.[1] && (line.fs >= bodyFs + 1.5 || line.x0 <= line.left + 12)) {
      row = null
      block = {
        key: `${section}|${head[1]}`,
        section,
        number: head[1],
        part: partLabel(head[2] ?? ''),
        lines: [],
        head: line,
      }
      blocks.push(block)
      continue
    }
    const m = MC_ROW.exec(line.text)
    if ((m || MC_ALL.test(line.text)) && line.x0 <= line.left + 30 && !block) {
      const number = (m?.[1] ?? /^(\d{1,2})/.exec(line.text)?.[1]) as string
      row = { section, number, line, m, rest: [] }
      mcRows.push(row)
      continue
    }
    if (/^question\b.*\b(answer|comments?)$/i.test(line.text) && !block) answerTable = true
    const a = answerTable ? MC_ANSWER_ROW.exec(line.text) : null
    if (a?.[1] && a[2] && line.x0 <= line.left + 30 && !block) {
      row = {
        section,
        number: a[1],
        line,
        m: null,
        answer: a[2].replace(/[^A-E]/g, ''),
        first: a[3] ?? '',
        rest: [],
      }
      mcRows.push(row)
      continue
    }
    if (line.fs >= bodyFs + 3) {
      // Another big heading ("Specific information", "Section B") ends whatever was open.
      row = null
      if (!R_HEAD.test(line.text)) block = null
      continue
    }
    if (
      /^question\s+correct|^answer\s+[a-e]\b|^question\s+%/i.test(line.text) ||
      /^%?\s*[A-E](\s+%?\s*[A-E]){3}/.test(line.text)
    )
      continue
    if (row) row.rest.push(line)
    else if (block) block.lines.push(line)
  }

  const lineBox = (l: (typeof all)[number], top: number, bottom: number): Box =>
    boxOf(l.pageText, l.left, l.right, top, bottom)
  const regionsFor = (ls: Line[]): Box[] => {
    const byPage = new Map<number, Line[]>()
    for (const l of ls) byPage.set(l.page, [...(byPage.get(l.page) ?? []), l])
    return [...byPage.values()].map((group) => {
      const first = group[0] as (typeof all)[number]
      const last = group[group.length - 1] as Line
      return lineBox(first, first.top - 5, last.bottom + 5)
    })
  }

  const sections = new Set(questions.map((q) => q.section))
  const keyOf = (s: string, n: string): string => {
    if (sections.has(s)) return `${s}|${n}`
    // The report names sections the paper's text did not (or the other way round).
    const match = questions.find((q) => q.number === n)
    return match ? `${match.section}|${n}` : `${s}|${n}`
  }
  const out = new Map<string, ReportLink>()
  const get = (key: string): ReportLink => {
    let link = out.get(key)
    if (!link) {
      link = { reportRegions: [], parts: [], stateAverage: null, mistakes: [] }
      out.set(key, link)
    }
    return link
  }

  for (const r of mcRows) {
    const link = get(keyOf(r.section, r.number))
    if (link.mc) continue
    const pct: Record<string, number> = {}
    const letters = ['A', 'B', 'C', 'D', 'E']
    const nums = r.m
      ? [r.m[3], r.m[4], r.m[5], r.m[6], noAnswerColumn ? undefined : r.m[7]].filter(
          (n): n is string => n !== undefined,
        )
      : []
    nums.forEach((n, i) => {
      const letter = letters[i]
      if (letter) pct[letter] = Number(n)
    })
    const first = r.m?.[8]?.trim() ?? r.first?.trim() ?? r.line.text.replace(/^\d{1,2}\.?\s+/, '')
    const comment = [first, paragraphs(r.rest)].filter(Boolean).join(' ').trim()
    const answer = r.m?.[2] ?? r.answer
    link.mc = {
      ...(answer ? { answer } : {}),
      ...(nums.length ? { options: Object.keys(pct), pct } : {}),
      ...(comment ? { comment: comment.slice(0, 5000) } : {}),
    }
    link.reportRegions.push(...regionsFor([r.line, ...r.rest]))
    if (r.m?.[2] && pct[r.m[2]] !== undefined) link.stateAverage = pct[r.m[2]] ?? null
    link.mistakes.push(...mistakes(comment))
  }

  for (const b of blocks) {
    const link = get(keyOf(b.section, b.number))
    let stats: FoundPart['stats'] = null
    const rest: Line[] = []
    for (let i = 0; i < b.lines.length; i++) {
      const l = b.lines[i] as Line
      const marks = /^marks?\s+((?:\d+\s*)+)(?:averag\w*)?$/i.exec(l.text)
      if (marks?.[1] && !stats) {
        const ahead = b.lines.slice(i + 1, i + 4)
        const at = ahead.findIndex((n) => /^%\s+[\d.\s]+$/.test(n.text))
        const pctLine = at >= 0 ? ahead[at] : undefined
        if (pctLine) {
          const labels = [...marks[1].trim().split(/\s+/), 'Average']
          let values = pctLine.text.replace(/^%\s+/, '').trim().split(/\s+/).map(Number)
          // Some reports set the percentages a few points lower than the "%" and the average,
          // so they read as a separate line just after: "% 0.6" then "38 62".
          const next = ahead[at + 1]
          let used = at + 1
          if (values.length < labels.length && next && /^[\d.\s]+$/.test(next.text)) {
            const extra = next.text.trim().split(/\s+/).map(Number)
            if (extra.length + values.length === labels.length) {
              values = [...extra, ...values]
              used += 1
            }
          }
          if (values.length === labels.length) stats = { labels, pct: values }
          i += used
          continue
        }
      }
      if (/^e$/i.test(l.text)) continue
      rest.push(l)
    }
    const text = paragraphs(rest).slice(0, 12_000)
    const maxMark = stats ? Number(stats.labels[stats.labels.length - 2]) : null
    link.parts.push({ part: b.part, marks: Number.isFinite(maxMark) ? maxMark : null, stats, text })
    link.reportRegions.push(...regionsFor([...(b.head ? [b.head] : []), ...b.lines]))
    link.mistakes.push(...mistakes(text))
  }

  for (const link of out.values()) {
    const scored = link.parts.filter((p) => p.stats && p.marks)
    if (!link.mc && scored.length && scored.length === link.parts.length) {
      const avg = scored.reduce((s, p) => s + (p.stats?.pct[p.stats.pct.length - 1] ?? 0), 0)
      const max = scored.reduce((s, p) => s + (p.marks ?? 0), 0)
      link.stateAverage = max > 0 ? Math.round((avg / max) * 1000) / 10 : null
    }
    link.mistakes = [...new Set(link.mistakes)].slice(0, 5)
    link.reportRegions = link.reportRegions.slice(0, 20)
  }
  return out
}

function mistakes(text: string): string[] {
  return text
    .replace(/\n+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z])/)
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length > 30 &&
        s.length < 400 &&
        /\bstudents?\b|\bresponses?\b/i.test(s) &&
        MISTAKE.test(s),
    )
}

function median(values: number[]): number {
  if (!values.length) return 10
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 10
}

/** The key readReport() uses for a question. */
export const reportKey = (q: Pick<FoundQuestion, 'section' | 'number'>): string =>
  `${q.section}|${q.number}`
