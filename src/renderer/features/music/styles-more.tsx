import { useMemo, type CSSProperties } from 'react'
import type { StyleProps } from './styles'
import { hasGlyph } from './glyph'
import { Glyph } from './WordIcon'

/** A small repeatable random number generator, so a word always lays out the same way. */
function rng(seed: number): () => number {
  let a = seed + 0x6d2b79f5
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let x = Math.imul(a ^ (a >>> 15), 1 | a)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

const hash = (text: string): number => {
  let h = 7
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0
  return h
}

const inLine = (lyrics: StyleProps['lyrics'], t: number, line: number, grace: number): boolean => {
  const l = lyrics.lines[line]
  return !!l && t >= l.start && t <= l.end + grace
}

/* -------------------------------------------------------------------- Reel */

/** The word before it small above, the word now large and thin, rolling up like a reel. */
export function ReelStyle({ lyrics, t, pos }: StyleProps) {
  if (!inLine(lyrics, t, pos.line, 1)) return null
  const line = lyrics.lines[pos.line]
  const word = line?.words[Math.max(pos.word, 0)]
  if (!line || !word) return null
  const before = line.words[Math.max(pos.word, 0) - 1]
  return (
    <div className="mx-fill mx-reel">
      <div className="mx-reel-col" key={`${pos.line}-${pos.word}`}>
        <span className="mx-reel-prev">{before?.text ?? ''}</span>
        <span className="mx-reel-now">{word.text}</span>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ Mosaic */

/** One huge word, every letter tipped and shifted, bleeding off the edges, with its picture. */
export function MosaicStyle({ lyrics, t, pos, icons }: StyleProps) {
  if (!inLine(lyrics, t, pos.line, 0.8)) return null
  const word = lyrics.lines[pos.line]?.words[Math.max(pos.word, 0)]
  if (!word) return null
  const letters = [...word.text.replace(/[^\p{L}\p{N}'’!?]/gu, '')]
  const r = rng(hash(word.text) + pos.line)
  const size = Math.min(4.4, 15 / Math.max(letters.length, 2.4))
  const icon = hasGlyph(word.text, icons)
  return (
    <div className="mx-fill mx-mosaic" key={`${pos.line}-${pos.word}`}>
      <div className="mx-mosaic-word" style={{ fontSize: `${size}em` }}>
        {letters.map((ch, i) => (
          <span
            key={i}
            style={
              {
                '--tilt': `${(r() - 0.5) * 22}deg`,
                '--lift': `${(r() - 0.5) * 0.34}em`,
                '--delay': `${i * 28}ms`,
              } as CSSProperties
            }
          >
            {ch}
          </span>
        ))}
      </div>
      {icon ? (
        <span className="mx-mosaic-icon">
          <Glyph word={word.text} mode={icons} />
        </span>
      ) : null}
    </div>
  )
}

/* ------------------------------------------------------------ Follow Focus */

/** The camera racks focus: the word being sung snaps sharp while its neighbours blur away. */
export function FocusStyle({ lyrics, t, pos }: StyleProps) {
  if (!inLine(lyrics, t, pos.line, 1)) return null
  const line = lyrics.lines[pos.line]
  if (!line) return null
  const at = Math.max(pos.word, 0)
  const rows = [line.words[at - 1], line.words[at], line.words[at + 1]]
  return (
    <div className="mx-fill mx-focus" key={pos.line}>
      <div className="mx-focus-col">
        {rows.map((word, r) => (
          <span
            key={`${at}-${r}`}
            className="mx-focus-word"
            data-depth={r === 1 ? 'on' : r === 0 ? 'near' : 'far'}
          >
            {word?.text ?? ' '}
          </span>
        ))}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------- Highlighter */

/** A page of lyrics in small type with a marker pen running over each word as it is sung. */
export function HighlighterStyle({ lyrics, t, pos }: StyleProps) {
  if (pos.line < 0) return null
  const from = Math.max(0, pos.line - 3)
  const lines = lyrics.lines.slice(from, pos.line + 6)
  return (
    <div className="mx-fill mx-hl">
      <p className="mx-hl-page">
        {lines.map((line, k) => {
          const i = from + k
          return (
            <span key={i} className="mx-hl-line" data-past={i < pos.line || undefined}>
              {line.words.map((word, w) => {
                const marked = i < pos.line || (i === pos.line && w <= pos.word)
                const live = i === pos.line && w === pos.word
                return (
                  <span
                    key={w}
                    className="mx-hl-word"
                    data-marked={marked || undefined}
                    data-live={live || undefined}
                  >
                    {word.text}{' '}
                  </span>
                )
              })}
            </span>
          )
        })}
      </p>
      <span hidden>{t}</span>
    </div>
  )
}

/* ------------------------------------------------------------------ Script */

/** Big serif italics, one word at a time, rising into place with the line above it small. */
export function ScriptStyle({ lyrics, t, pos }: StyleProps) {
  if (!inLine(lyrics, t, pos.line, 1)) return null
  const line = lyrics.lines[pos.line]
  const word = line?.words[Math.max(pos.word, 0)]
  if (!line || !word) return null
  const spoken = line.words.slice(0, Math.max(pos.word, 0)).map((w) => w.text)
  return (
    <div className="mx-fill mx-script">
      <div className="mx-script-col">
        <span className="mx-script-trail">{spoken.slice(-4).join(' ')}</span>
        <span className="mx-script-now" key={`${pos.line}-${pos.word}`}>
          {word.text}
        </span>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ Poster */

/** A flat block of colour with one word set huge and slanted, like a gig poster. */
export function PosterStyle({ lyrics, t, pos }: StyleProps) {
  const word = useMemo(() => lyrics.lines[pos.line]?.words[Math.max(pos.word, 0)], [lyrics, pos])
  if (!inLine(lyrics, t, pos.line, 0.8) || !word) return null
  const r = rng(hash(word.text) + pos.word * 13)
  const tilt = -4 - r() * 7
  const size = Math.min(3, 10 / Math.max(word.text.length, 3))
  return (
    <div className="mx-fill mx-poster">
      <span
        className="mx-poster-word"
        key={`${pos.line}-${pos.word}`}
        style={{ fontSize: `${size}em`, '--tilt': `${tilt}deg` } as CSSProperties}
      >
        {word.text}
      </span>
    </div>
  )
}

/* ----------------------------------------------------------------- Fisheye */

/**
 * The words sung so far pile up above the one being sung, each smaller and tipped back as if
 * seen through a lens; the current word sits large and heavy at the bottom.
 */
export function FisheyeStyle({ lyrics, t, pos, icons }: StyleProps) {
  if (!inLine(lyrics, t, pos.line, 1)) return null
  const line = lyrics.lines[pos.line]
  if (!line) return null
  const at = Math.max(pos.word, 0)
  const from = Math.max(0, at - 2)
  const shown = line.words.slice(from, at + 1)
  return (
    <div className="mx-fill mx-fisheye" key={pos.line}>
      <div className="mx-fisheye-lens">
        {shown.map((word, k) => {
          const index = from + k
          const back = at - index
          return (
            <span
              key={index}
              className="mx-fisheye-word"
              data-on={back === 0 || undefined}
              style={
                {
                  fontSize: `${[3.1, 1.3, 0.72][back] ?? 0.5}em`,
                  opacity: [1, 0.72, 0.42][back] ?? 0.3,
                  transform: `rotateX(${back * 22}deg) scaleX(${1 - back * 0.12})`,
                } as CSSProperties
              }
            >
              {back === 0 ? (
                <span className="mx-fisheye-echo" aria-hidden>
                  {word.text}
                </span>
              ) : null}
              {back === 0 ? <Bowed text={word.text} /> : word.text}
              {back === 0 && hasGlyph(word.text, icons) ? (
                <span className="mx-fisheye-glyph">
                  <Glyph word={word.text} mode={icons} />
                </span>
              ) : null}
            </span>
          )
        })}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------- Stack */

/** Words stacked in a different colour each, with the word being sung as a giant ghost behind. */
export function StackStyle({ lyrics, t, pos, icons }: StyleProps) {
  if (!inLine(lyrics, t, pos.line, 1)) return null
  const line = lyrics.lines[pos.line]
  const at = Math.max(pos.word, 0)
  const word = line?.words[at]
  if (!line || !word) return null
  const start = Math.max(0, at - 3)
  const stacked = line.words.slice(start, at + 1)
  return (
    <div className="mx-fill mx-stack" key={pos.line}>
      <span className="mx-stack-ghost" key={`g${at}`}>
        {word.text.replace(/[^\p{L}\p{N}'’]/gu, '')}
      </span>
      <div className="mx-stack-col">
        {stacked.map((w, k) => {
          const index = start + k
          const now = index === at
          return (
            <span
              key={index}
              className="mx-stack-word"
              data-now={now || undefined}
              style={{
                color: now ? 'var(--hl)' : 'var(--sec)',
                fontSize: now ? '1.35em' : `${0.95 - (at - index) * 0.06}em`,
                opacity: now ? 1 : 0.95 - (at - index) * 0.14,
              }}
            >
              {w.text}
              {now && hasGlyph(w.text, icons) ? (
                <span className="mx-stack-glyph">
                  <Glyph word={w.text} mode={icons} />
                </span>
              ) : null}
            </span>
          )
        })}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------- Iris */

/** The word being sung sits in a ring; the words around it orbit on the tilted ellipse. */
export function IrisStyle({ lyrics, t, pos }: StyleProps) {
  if (!inLine(lyrics, t, pos.line, 1)) return null
  const line = lyrics.lines[pos.line]
  if (!line) return null
  const at = Math.max(pos.word, 0)
  const ring = [-2, -1, 1, 2].map((d) => ({ d, word: line.words[at + d] })).filter((x) => x.word)
  return (
    <div className="mx-fill mx-iris" key={pos.line}>
      <div className="mx-iris-ring" />
      {ring.map(({ d, word }) => (
        <span
          key={`${at}-${d}`}
          className="mx-iris-orbit"
          style={{ '--a': `${d * 38 - 90}deg` } as CSSProperties}
        >
          {word?.text}
        </span>
      ))}
      <span className="mx-iris-now" key={`n${at}`}>
        {line.words[at]?.text}
      </span>
    </div>
  )
}

/* ----------------------------------------------------------------- Typeset */

/** The whole verse as a blurred page, with the sung word boxed in the highlight colour. */
export function TypesetStyle({ lyrics, t, pos }: StyleProps) {
  if (pos.line < 0) return null
  const from = Math.max(0, pos.line - 2)
  const text = lyrics.lines
    .slice(from, pos.line + 4)
    .map((l) => l.words.map((w) => w.text).join(' '))
  const word = lyrics.lines[pos.line]?.words[Math.max(pos.word, 0)]
  return (
    <div className="mx-fill mx-typeset">
      <p className="mx-typeset-page">{text.join('  ')}</p>
      {word && inLine(lyrics, t, pos.line, 0.6) ? (
        <span className="mx-typeset-now" key={`${pos.line}-${pos.word}`}>
          {word.text}
        </span>
      ) : null}
    </div>
  )
}

/* -------------------------------------------------------------------- Warp */

/** Big plain words that glitch in; every third word lands on a flat card of the highlight colour. */
export function WarpStyle({ lyrics, t, pos }: StyleProps) {
  if (!inLine(lyrics, t, pos.line, 0.8)) return null
  const word = lyrics.lines[pos.line]?.words[Math.max(pos.word, 0)]
  if (!word) return null
  const r = rng(hash(word.text) + pos.word)
  const card = (pos.word + pos.line) % 3 === 2
  const size = Math.min(4.2, 11 / Math.max(word.text.length, 3))
  return (
    <div className="mx-fill mx-warp" key={`${pos.line}-${pos.word}`}>
      <span
        className="mx-warp-word"
        data-card={card || undefined}
        style={
          {
            fontSize: `${card ? Math.min(size, 2) : size}em`,
            '--tilt': `${(r() - 0.5) * 6}deg`,
          } as CSSProperties
        }
      >
        {word.text}
      </span>
    </div>
  )
}

/* -------------------------------------------------------------------- Rush */

/** Small words in the middle of the dark, the last few tiny around it, streaks shooting up on a change. */
export function RushStyle({ lyrics, t, pos }: StyleProps) {
  if (!inLine(lyrics, t, pos.line, 1)) return null
  const line = lyrics.lines[pos.line]
  const at = Math.max(pos.word, 0)
  const word = line?.words[at]
  if (!line || !word) return null
  return (
    <div className="mx-fill mx-rush" key={`${pos.line}-${at}`}>
      <span className="mx-rush-near">{line.words[at - 1]?.text}</span>
      <span className="mx-rush-far">{line.words[at - 2]?.text}</span>
      <span className="mx-rush-now">{word.text}</span>
      <span className="mx-rush-streaks" aria-hidden>
        <i />
        <i />
        <i />
        <i />
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------ Torque */

/** Each word tips over in 3D onto a mirrored copy of itself, the one before still turning away above. */
export function TorqueStyle({ lyrics, t, pos }: StyleProps) {
  if (!inLine(lyrics, t, pos.line, 1)) return null
  const line = lyrics.lines[pos.line]
  const at = Math.max(pos.word, 0)
  const word = line?.words[at]
  if (!line || !word) return null
  return (
    <div className="mx-fill mx-torque" key={`${pos.line}-${at}`}>
      <span className="mx-torque-prev">{line.words[at - 1]?.text}</span>
      <span className="mx-torque-now">{word.text}</span>
      <span className="mx-torque-mirror" aria-hidden>
        {word.text}
      </span>
    </div>
  )
}

/* -------------------------------------------------------------------- Flex */

/** The sentence laid out in one row; the sung word lights up, and every few go giant and italic. */
export function FlexStyle({ lyrics, t, pos }: StyleProps) {
  if (!inLine(lyrics, t, pos.line, 1)) return null
  const line = lyrics.lines[pos.line]
  const at = Math.max(pos.word, 0)
  if (!line) return null
  const giant = line.words.length <= 2 || (pos.line + at) % 7 === 3
  const word = line.words[at]
  if (giant && word) {
    return (
      <div className="mx-fill mx-flex">
        <span className="mx-flex-giant" key={`${pos.line}-${at}`}>
          {word.text}
        </span>
      </div>
    )
  }
  return (
    <div className="mx-fill mx-flex">
      <p className="mx-flex-line">
        {line.words.map((w, i) => (
          <span key={i} data-now={i === at || undefined} data-sung={i < at || undefined}>
            {w.text}{' '}
          </span>
        ))}
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ Recoil */

/** The line builds up word by word, each bouncing in at its own tilt, the newest in the highlight. */
export function RecoilStyle({ lyrics, t, pos }: StyleProps) {
  if (!inLine(lyrics, t, pos.line, 1)) return null
  const line = lyrics.lines[pos.line]
  const at = Math.max(pos.word, 0)
  if (!line) return null
  return (
    <div className="mx-fill mx-recoil" key={pos.line}>
      <p className="mx-recoil-line">
        {line.words.slice(0, at + 1).map((w, i) => {
          const r = rng(hash(w.text) + i)
          return (
            <span
              key={i}
              data-now={i === at || undefined}
              style={{ '--tilt': `${(r() - 0.5) * 12}deg` } as CSSProperties}
            >
              {w.text}{' '}
            </span>
          )
        })}
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------- Stomp */

/** Each word is thrown to a different spot at a different angle; the older ones shrink to the corners. */
export function StompStyle({ lyrics, t, pos }: StyleProps) {
  if (!inLine(lyrics, t, pos.line, 1)) return null
  const line = lyrics.lines[pos.line]
  const at = Math.max(pos.word, 0)
  if (!line?.words[at]) return null
  const place = (i: number) => {
    const r = rng(hash(line.words[i]?.text ?? '') + i * 7 + pos.line)
    return { x: (r() - 0.5) * 46, y: (r() - 0.5) * 40, tilt: (r() - 0.5) * 24 }
  }
  return (
    <div className="mx-fill mx-stomp" key={pos.line}>
      {[at - 2, at - 1, at].map((i) => {
        const w = line.words[i]
        if (!w) return null
        const p = place(i)
        return (
          <span
            key={i}
            className="mx-stomp-word"
            data-now={i === at || undefined}
            style={
              {
                '--x': `${p.x}%`,
                '--y': `${p.y}%`,
                '--tilt': `${p.tilt}deg`,
                fontSize: i === at ? '2.6em' : '0.7em',
              } as CSSProperties
            }
          >
            {w.text}
          </span>
        )
      })}
    </div>
  )
}

/* --------------------------------------------------------------- Clippings */

/** A pale paper page of lyrics with a marker box on the sung word. */
export function ClippingsStyle(props: StyleProps) {
  return (
    <div className="mx-fill mx-clip">
      <HighlighterStyle {...props} />
    </div>
  )
}

/** Letters bowed like a lens: the middle larger and lifted, the ends smaller, dropped and turned. */
function Bowed({ text }: { text: string }) {
  const letters = [...text]
  const n = letters.length
  return (
    <>
      {letters.map((ch, i) => {
        const d = n > 1 ? (i - (n - 1) / 2) / (n / 2) : 0
        return (
          <span
            key={i}
            style={{
              display: 'inline-block',
              transform: `translateY(${(d * d * 0.1).toFixed(3)}em) rotate(${(d * 7).toFixed(1)}deg) scale(${(1.1 - Math.abs(d) * 0.16).toFixed(3)})`,
            }}
          >
            {ch}
          </span>
        )
      })}
    </>
  )
}

/* ----------------------------------------------------------------- Collage */

/** Mixed sizes: the sung word bold, the last one small above, and now and then a giant or boxed one. */
export function CollageStyle({ lyrics, t, pos, icons }: StyleProps) {
  if (!inLine(lyrics, t, pos.line, 1)) return null
  const line = lyrics.lines[pos.line]
  const at = Math.max(pos.word, 0)
  const word = line?.words[at]
  if (!line || !word) return null
  const prev = line.words[at - 1]
  const clean = word.text.replace(/[^\p{L}\p{N}'’-]/gu, '')
  const boxed = at > 0 && /^\p{Lu}/u.test(clean) && clean.length > 3
  const giant = !boxed && (pos.line * 3 + at) % 6 === 0 && clean.length <= 7
  const r = rng(hash(word.text) + pos.line)
  const kind = boxed ? 'box' : giant ? 'giant' : 'plain'
  const size = giant ? Math.min(4.6, 14 / Math.max(clean.length, 2.5)) : boxed ? 1.7 : 1.9
  return (
    <div className="mx-fill mx-collage" key={`${pos.line}-${at}`}>
      {prev ? <span className="mx-collage-prev">{prev.text}</span> : null}
      <span
        className="mx-collage-word"
        data-kind={kind}
        style={
          {
            fontSize: `${size}em`,
            '--tilt': `${(r() - 0.5) * (giant ? 3 : 8)}deg`,
            '--shift': `${(r() - 0.5) * 18}%`,
          } as CSSProperties
        }
      >
        {word.text}
        {hasGlyph(word.text, icons) ? (
          <span className="mx-collage-glyph">
            <Glyph word={word.text} mode={icons} />
          </span>
        ) : null}
      </span>
    </div>
  )
}
