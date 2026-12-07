import katex from 'katex'
import 'katex/dist/contrib/mhchem.mjs'
import {
  areaEntries,
  areaRanges,
  entryCode,
  type LogbookArea,
  type LogbookEntry,
  type LogbookStatus,
  type LogbookSubject,
  type PageSpec,
} from '@shared/logbook'

/**
 * The printed logbook pages as HTML (D-086), ported from the print template in
 * `~/Downloads/Atlas Error Logbooks/template`: the same frame, cards, callouts and spacing as a
 * Contour booklet, with the Atlas mark in place of Contour's. Pictures come from the optional
 * artwork folder; without it every icon is drawn here.
 */

export interface BookAssets {
  /** Artwork by file name (data URLs); missing names fall back to drawn icons. */
  art: Record<string, string>
  /** Entry photos by settings key (data URLs). */
  images: Record<string, string>
}

/* ---------- text ---------- */

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const tex = (s: string, display = false): string =>
  katex.renderToString(s, { throwOnError: false, displayMode: display, output: 'html' })

/** Plain text with $maths$, $$display$$, \ce{…}, **bold** and \$ for a dollar; HTML is escaped. */
export function t(input = ''): string {
  const parts = String(input)
    .replace(/\\\$/g, '\uE000')
    .split(/(\$\$[^$]+\$\$|\$[^$]+\$)/g)
  return parts
    .map((p) => {
      if (p.startsWith('$$') && p.endsWith('$$') && p.length > 4) return tex(p.slice(2, -2), true)
      if (p.startsWith('$') && p.endsWith('$') && p.length > 2) return tex(p.slice(1, -1))
      return esc(p)
        .replace(/\\ce\{([^}]*)\}/g, (_, m: string) => tex(`\\ce{${m}}`))
        .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
        .replace(/\n/g, '<br>')
    })
    .join('')
    .replace(/\uE000/g, '$')
}

/* ---------- the Atlas character and drawn art ---------- */

const BODY =
  'M30 14H66C80 14 90 24 90 38V80C90 87.5 84.5 93 77 93C71.5 93 67.5 90 65.5 85.5C59.5 90.5 51.5 93 43 93C25 93 11 80 11 62C11 51 16 42.5 23.5 37.5C16.5 35.5 12 30 12 24C12 18 19 14 30 14Z'
const EYES = 'M52.4 37.5L57.6 50.5M68.4 34.5L73.6 47.5'

export const mark = (fill = '#212121', eye = '#fff', w = 6.5): string =>
  `<svg viewBox="9 12 83 83"><path d="${BODY}" fill="${fill}"/><path d="${EYES}" stroke="${eye}" stroke-width="${w}" stroke-linecap="round"/></svg>`

const bullets = (items: string[], colour: string, eye = '#fff'): string =>
  `<ul class="ab">${items.map((i) => `<li>${mark(colour, eye, 8)}<span>${t(i)}</span></li>`).join('')}</ul>`

const logo = (ink = '#212121', paper = '#fff'): string =>
  `<div class="logo" style="color:${ink}">${mark(ink, paper)}<span class="w">atlas</span><span class="e">EDUCATION</span></div>`

const CHILLI_COLOUR = ['#3fae49', '#f7931e', '#e0201b'] as const

function chilliSvg(n: 1 | 2 | 3, h: number): string {
  const c = CHILLI_COLOUR[n - 1]
  return `<svg class="art" viewBox="0 0 40 64" style="height:${h}px;width:${(h * 40) / 64}px"><path d="M23 3c0 6-2 9-6 11" stroke="#2e7d32" stroke-width="3.2" fill="none" stroke-linecap="round"/><path d="M13 14c9-4 18 1 17 11-1 12-7 25-18 35-2 2-6 0-4-3 5-9 6-19 3-29-2-6-3-12 2-14z" fill="${c}"/><path d="M17 20c-1 6 0 12-1.5 18" stroke="#fff" stroke-opacity=".45" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>`
}

/** A drawn stand-in for a callout picture: the Atlas character in the callout's colour. */
const markIcon = (fill: string, h: number, eye = '#fff'): string =>
  `<div style="width:${h}px;height:${h}px">${mark(fill, eye, 7)}</div>`

const ARROW = `<svg class="art" viewBox="0 0 60 50" style="height:40px;width:48px"><path d="M8 8c22-6 40 6 38 26" stroke="#212121" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M34 30l12 14 10-16z" fill="#00a651" stroke="#212121" stroke-width="2.5" stroke-linejoin="round"/></svg>`

function coverArt(colour: string): string {
  return `<svg viewBox="0 0 400 400" style="width:100%;height:100%"><circle cx="200" cy="210" r="170" fill="${colour}" opacity=".18"/><circle cx="300" cy="90" r="40" fill="${colour}" opacity=".35"/><circle cx="80" cy="320" r="26" fill="#fff" opacity=".18"/><g transform="translate(80 80) scale(2.9)">${mark(colour, '#0c3166', 7).replace('<svg viewBox="9 12 83 83">', '<svg viewBox="9 12 83 83" width="83" height="83">')}</g></svg>`
}

function areaIcon(colour: string, h: number): string {
  return `<div style="width:${h}px;height:${h}px;border-radius:14px;background:${colour}22;display:flex;align-items:center;justify-content:center"><div style="width:${h * 0.6}px;height:${h * 0.6}px">${mark(colour, '#fff', 7)}</div></div>`
}

/* ---------- small pieces ---------- */

const STATUS: Record<LogbookStatus, [string, string]> = {
  learn: ['Learn', '#e0201b'],
  slip: ['Slip', '#007aff'],
  mastered: ['Mastered', '#419b6d'],
}
const status = (s: LogbookStatus): string =>
  `<span class="stat" style="background:${STATUS[s][1]}">${STATUS[s][0]}</span>`

const marksLabel = (m: number): string => `${m} mark${m === 1 ? '' : 's'}`

const page = (inner: string, cls = ''): string => `<section class="page ${cls}">${inner}</section>`

function makeKit(S: LogbookSubject, assets: BookAssets) {
  const art = (name: string, h: number, fallback: string, extra = ''): string =>
    assets.art[name] ? `<img src="${assets.art[name]}" style="height:${h}px${extra}">` : fallback
  const chilli = (n: 1 | 2 | 3, h = 62): string => art(`ic-chilli${n}.png`, h, chilliSvg(n, h))
  const header = `<div class="hd">${logo()}<div class="r"><b>${esc(S.name)}</b> Error Logbook · Units 3&nbsp;&amp;&nbsp;4</div></div>`
  const footer = (left: string, pg: number | null, kind = 'Logbook'): string =>
    `<div class="ft"><span>${esc(left)}</span><span class="r"><span class="kind" style="${kind === 'Solutions' ? 'color:#e00000' : ''}">${kind}</span><span class="pg" style="background:${S.colour}">${pg ?? ''}</span></span></div>`
  const callout = (kind: string, pill: string, title: string, html: string, icon: string): string =>
    `<div class="co ${kind}">${icon ? `<div class="ic">${icon}</div>` : ''}<span class="pill">${pill}</span>${title ? `<h4>${t(title)}</h4>` : ''}${html}</div>`
  const areaFoot = (a: LogbookArea): string => `Area of Study ${a.n} · ${a.short}`
  const coverImg = assets.art[S.cover]
  return {
    art,
    chilli,
    header,
    footer,
    callout,
    areaFoot,
    cover: coverImg ? `<img src="${coverImg}">` : null,
  }
}

/* ---------- pages ---------- */

function cover(S: LogbookSubject, kit: ReturnType<typeof makeKit>): string {
  return page(
    `<div class="strip" style="background:${S.colour}"></div>
    <div class="code">${S.code}</div><div class="big">EL</div>
    <div class="vert"><span>VCE ${esc(S.name)} Units 3/4</span></div>
    <div class="lg">${logo('#fff', '#0c3166')}</div><div class="yr">${new Date().getFullYear() + (new Date().getMonth() >= 9 ? 1 : 0)}</div>
    <div class="cp" style="background:${S.colour}">Error Logbook</div>
    <h1>${S.coverTitle ?? esc(S.name)}</h1>
    <div class="art">${kit.cover ?? coverArt(S.colour)}</div>
    <div class="cft"><span>atlas · error logbook</span><span style="color:${S.colour}">${S.code}</span></div>`,
    'cover',
  )
}

function contents(
  S: LogbookSubject,
  entries: LogbookEntry[],
  pages: PageSpec[],
  pg: number | null,
  kit: ReturnType<typeof makeKit>,
): string {
  const ranges = areaRanges(pages)
  const rows = S.areas
    .map((a) => {
      const count = areaEntries(entries, a.n).length
      const r = ranges[a.n]
      return `<div class="rmr"><span class="n">${a.n}</span><div><div class="tt">${esc(a.title)}</div><div class="s">Area of Study ${a.n}</div></div>
      <div class="pp">${count} ${count === 1 ? 'entry' : 'entries'}<b>${r ? `p. ${r.from}–${r.to}` : ''}</b></div>${kit.art(a.icon, 70, areaIcon(S.colour, 64), ';max-width:76px;object-fit:contain')}</div>`
    })
    .join('')
  const key = `<div class="legend" style="display:grid;grid-template-columns:1fr 1fr;gap:10px 30px">
    <div class="lr">${kit.chilli(1, 38)}<span><b>Easy</b> · quick marks</span></div>
    <div class="lr">${status('learn')}<span>Something to learn</span></div>
    <div class="lr">${kit.chilli(2, 38)}<span><b>Medium</b> · multi-step</span></div>
    <div class="lr">${status('slip')}<span>You knew it, it was a slip</span></div>
    <div class="lr">${kit.chilli(3, 38)}<span><b>Hard</b> · exam-day stretch</span></div>
    <div class="lr">${status('mastered')}<span>Reattempted and correct</span></div></div>`
  return page(
    `<div class="edge-r" style="background:${S.colour}"></div>${kit.header}
    <div class="body" style="right:54px;gap:0">
      <div class="rmhead"><div class="sq" style="background:${S.colour}"><div style="width:40px;height:40px">${mark('#fff', S.colour, 7)}</div></div><div><div class="k">Error Logbook · ${esc(S.name)}</div><div class="t">Contents</div></div></div>
      <div class="rm">${rows}</div>
      <div style="flex:1"></div>
      ${kit.callout('tip', 'Key', 'Reading an entry', `<p style="margin:0 0 12px">Each mistake gets one sheet: the question and your reattempt on the front, the worked solution on the back. File new sheets behind their Area of Study divider, in entry order.</p>${key}`, kit.art('ic-note.png', 58, markIcon('#ffc000', 52, '#fffdf6')))}
    </div>${kit.footer('Error Logbook · Contents', pg)}`,
    'cream',
  )
}

function divider(
  S: LogbookSubject,
  a: LogbookArea,
  entries: LogbookEntry[],
  pg: number | null,
  kit: ReturnType<typeof makeKit>,
): string {
  const list = areaEntries(entries, a.n)
  const items = a.kk
    .map(
      ([code, title], j) =>
        `<div class="si"><span class="sq" style="background:${S.colour}">${String.fromCharCode(65 + j)}</span><div><div class="k">Key knowledge ${code}</div><div class="tt">${esc(title)}</div></div>
      <span class="pp">${list.filter((e) => e.kk === code).length || '–'}</span></div>`,
    )
    .join('')
  return page(
    `<div class="edge-l" style="background:${S.colour}"></div>${kit.header}
    <div class="body" style="left:54px;gap:0">
      <div class="dv-num" style="color:${S.colour}">${a.n}</div>
      <div><span class="dv-pill">Area of Study ${a.n}</span></div>
      <div class="dv-t">${esc(a.title)}</div>
      <div class="ib">In this section</div>
      <div class="secs">${items}</div>
      <div style="flex:1"></div>
      ${kit.callout(
        'kt',
        'Key takeaways',
        'How to use this section',
        bullets(
          [
            `**Log it:** every lost mark becomes a sheet behind this divider, numbered ${S.code.slice(0, 2)} ${a.n}.01, .02, …`,
            '**Reattempt it:** cover the back, redo the question on the front a few days later.',
            '**Check it:** mark yourself against the solution, then tick it off in the entry log overleaf.',
          ],
          '#419b6d',
          '#f8fcf9',
        ),
        kit.art('ic-takeaways.png', 70, markIcon('#419b6d', 60, '#f8fcf9')),
      )}
    </div>${kit.footer(kit.areaFoot(a), pg)}`,
    'cream',
  )
}

const DAY = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
const logged = (e: LogbookEntry): string => DAY.format(new Date(e.createdAt))

function entryLog(
  S: LogbookSubject,
  a: LogbookArea,
  entries: LogbookEntry[],
  pg: number | null,
  kit: ReturnType<typeof makeKit>,
): string {
  const list = areaEntries(entries, a.n)
  const rows: string[] = []
  const box = '<td class="c"><span class="box"></span></td>'
  for (let r = 0; r < Math.max(18, list.length); r++) {
    const e = list[r]
    rows.push(
      e
        ? `<tr><td><span class="idc" style="background:${S.colour}">${entryCode(S, `${a.n}.${String(r + 1).padStart(2, '0')}`)}</span></td><td>${esc(e.topic)}</td><td>${logged(e)}</td><td class="c">${kit.chilli(e.chilli, 22)}</td><td class="c">${status(e.status)}</td><td class="c"><span class="box">${e.status === 'mastered' ? '✓' : ''}</span></td><td class="c"><span class="box">${e.status === 'mastered' ? '✓' : ''}</span></td></tr>`
        : `<tr><td></td><td></td><td></td><td></td><td></td>${box}${box}</tr>`,
    )
  }
  return page(
    `${kit.header}<div class="body">
      <div class="sub" style="color:${S.colour}">Area of Study ${a.n}<span class="bar"></span><span class="n">${esc(a.short)}</span></div>
      <div class="subt">Entry log</div>
      <table class="log"><thead><tr><th style="width:84px">Entry</th><th>Topic</th><th style="width:84px">Logged</th><th style="width:52px;text-align:center">Level</th><th style="width:76px;text-align:center">Status</th><th style="width:72px;text-align:center">Redone</th><th style="width:72px;text-align:center">Correct</th></tr></thead><tbody>${rows.join('')}</tbody></table>
      <div class="notes" style="min-height:0">Space for notes</div>
    </div>${kit.footer(kit.areaFoot(a), pg)}`,
  )
}

function stemHtml(e: LogbookEntry, assets: BookAssets, withPhoto: boolean): string {
  const photo = withPhoto && e.stemImg ? assets.images[e.stemImg] : undefined
  if (photo) return `<img class="qimg" src="${photo}">`
  return e.stem
    .split(/\n{2,}/)
    .map((p) => `<p>${t(p)}</p>`)
    .join('')
}

function qcard(e: LogbookEntry, assets: BookAssets, kit: ReturnType<typeof makeKit>): string {
  const photo = Boolean(e.stemImg && assets.images[e.stemImg])
  // With the photo printed, the parts are already on it; only list them when typed out.
  const parts = photo
    ? ''
    : e.parts
        .map(
          (p) =>
            `<div class="part"><span class="l">${esc(p.l)}.</span><span>${t(p.q)}</span><span class="mk">${marksLabel(p.m)}</span></div>`,
        )
        .join('')
  return `<div class="card"><div class="ic">${kit.chilli(e.chilli)}</div>
  <div class="qh"><span class="q">Question ${esc(e.qno)}</span><span class="m">(${e.of} marks)</span></div>
  <div class="stem">${stemHtml(e, assets, true)}</div>${parts}</div>`
}

function front(
  S: LogbookSubject,
  spec: PageSpec,
  assets: BookAssets,
  kit: ReturnType<typeof makeKit>,
): string {
  const { entry: e, area: a, number } = spec
  if (!e || !a || !number) return ''
  const wrote = e.wrote.length
    ? e.wrote
        .map(
          (w) =>
            `<div class="wl"><span class="l" style="font-weight:600">${esc(w.l)}${w.l ? '.' : ''}</span><span class="hw">${t(w.hw)}</span><span class="pen ${w.ok ? 'ok' : ''}">${t(w.pen)}</span></div>`,
        )
        .join('')
    : '<div class="wl"><span></span><span class="hw">(left blank)</span><span class="pen"></span></div>'
  const re = e.parts
    .map(
      (p) =>
        `<div class="rp ${p.space === 'grid' ? 'g' : ''}" style="flex:${Math.max(0.6, Math.min(2, p.m / 2))}"><div class="ph"><span class="l" style="font-weight:600">${esc(p.l)}.</span><span class="q">${t(p.short || p.q)}</span><span class="mk" style="font-size:12.5px">${marksLabel(p.m)}</span></div><div class="sp ${p.space}" style="flex:1"></div></div>`,
    )
    .join('')
  const scoreColour =
    e.status === 'slip' ? '#007aff' : e.status === 'mastered' ? '#419b6d' : '#e0201b'
  return page(
    `${kit.header}<div class="body">
      <div class="sub" style="color:${S.colour}">Entry ${entryCode(S, number)}<span class="bar"></span><span class="n">${esc(e.source || 'Logged')} · Logged ${logged(e)}</span></div>
      <div class="subt"><span>${esc(e.topic)}</span><span class="chips"><span class="score" style="color:${scoreColour}">${e.got}<small> / ${e.of}</small></span>${status(e.status)}</span></div>
      ${e.status === 'slip' && e.slip ? `<div class="co slip"><div style="width:30px;height:30px;flex:none">${mark('#007aff', '#f8fbff', 7)}</div><div><b>Slip.</b> ${t(e.slip)}</div></div>` : ''}
      ${qcard(e, assets, kit)}
      <div class="co wr" style="padding-bottom:12px"><div class="ic">${kit.art('ic-chef.png', 58, markIcon('#e25e82', 50))}</div><span class="pill">What I wrote</span>${wrote}</div>
      <div class="banner"><span>Your Turn!</span>${kit.art('ic-arrow.png', 40, ARROW)}</div>
      <div class="card re"><div class="rparts">${re}</div></div>
    </div>${kit.footer(kit.areaFoot(a), spec.pg)}`,
  )
}

function back(S: LogbookSubject, spec: PageSpec, kit: ReturnType<typeof makeKit>): string {
  const { entry: e, area: a, number } = spec
  if (!e || !a || !number) return ''
  const sol = e.sol
    .map((s) => {
      const p = e.parts.find((x) => x.l === s.l)
      const rows = s.steps
        .map(([c, m]) => {
          const disp = c.startsWith('$$') && c.endsWith('$$')
          return `<div class="row ${disp ? 'c' : ''}"><span>${disp ? tex(c.slice(2, -2)) : t(c)}</span>${m ? `<span class="mm">${esc(m)}</span>` : ''}</div>`
        })
        .join('')
      const head = p
        ? `<div class="part" style="margin-top:12px"><span class="l">${esc(p.l)}.</span><span>${t(p.short || p.q)}</span><span class="mk">${marksLabel(p.m)}</span></div>`
        : ''
      return `${head}<div class="sol"><p><b>Trigger:</b> ${t(s.trig)}</p><p style="margin-bottom:2px"><b>Solve:</b></p>${rows}</div>`
    })
    .join('')
  return page(
    `${kit.header}<div class="body">
      <div class="sub" style="color:${S.colour}">Entry ${entryCode(S, number)}<span class="bar"></span><span class="n">Solutions</span></div>
      <div class="card" style="padding-bottom:18px"><div class="ic">${kit.chilli(e.chilli)}</div><div class="qh"><span class="q">Question ${esc(e.qno)}</span><span class="m">(${e.of} marks)</span></div><div class="stem" style="padding-right:64px">${stemHtml(e, { art: {}, images: {} }, false)}</div>${sol}</div>
      ${e.mis.q ? kit.callout('mc', 'Misconception', e.mis.q, `<p class="truth"><b>TRUTH:</b> ${t(e.mis.truth)}</p>`, kit.art('ic-misconception.png', 58, markIcon('#ff0000', 52, '#fffafa'))) : ''}
      ${e.kt.length ? kit.callout('kt', 'Key takeaways', '', bullets(e.kt, '#419b6d', '#f8fcf9'), kit.art('ic-takeaways.png', 52, markIcon('#419b6d', 46, '#f8fcf9'))) : ''}
      <div class="notes">Space for notes</div>
    </div>${kit.footer(kit.areaFoot(a), spec.pg, 'Solutions')}`,
  )
}

/** Every picture name the pages could use, to fetch from the artwork folder in one call. */
export function artNames(S: LogbookSubject): string[] {
  return [
    S.cover,
    ...S.areas.map((a) => a.icon),
    'ic-chilli1.png',
    'ic-chilli2.png',
    'ic-chilli3.png',
    'ic-note.png',
    'ic-takeaways.png',
    'ic-misconception.png',
    'ic-chef.png',
    'ic-arrow.png',
  ]
}

/** The HTML for the chosen pages, in book order. */
export function renderPages(
  S: LogbookSubject,
  entries: LogbookEntry[],
  all: PageSpec[],
  chosen: PageSpec[],
  assets: BookAssets,
): string {
  const kit = makeKit(S, assets)
  return chosen
    .map((p) => {
      switch (p.kind) {
        case 'cover':
          return cover(S, kit)
        case 'contents':
          return contents(S, entries, all, p.pg, kit)
        case 'divider':
          return p.area ? divider(S, p.area, entries, p.pg, kit) : ''
        case 'log':
          return p.area ? entryLog(S, p.area, entries, p.pg, kit) : ''
        case 'front':
          return front(S, p, assets, kit)
        case 'back':
          return back(S, p, kit)
      }
    })
    .join('\n')
}

/**
 * Shrinks a page's cards a step at a time until the content clears the footer, so every page
 * stays one sheet (the template's FIT script).
 */
export function fitPages(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('.body').forEach((b) => {
    let z = 1
    const els = [...b.children].filter(
      (e) => !['notes', 're', 'sub', 'subt'].some((c) => e.classList.contains(c)),
    ) as HTMLElement[]
    while (b.scrollHeight > b.clientHeight + 1 && z > 0.72) {
      z -= 0.02
      els.forEach((e) => (e.style.zoom = String(z)))
    }
  })
}
