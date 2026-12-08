import { useMemo, type CSSProperties } from 'react'
import { PALETTE } from './prefs'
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
              {word.text}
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
                color: PALETTE[(index + 3) % PALETTE.length]?.hl,
                fontSize: now ? '1.25em' : '1em',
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
