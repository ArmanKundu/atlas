import { useMemo, type CSSProperties } from 'react'
import { iconFor } from '@shared/lyrics'
import type { StyleProps } from './styles'
import { WordIcon } from './WordIcon'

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
export function MosaicStyle({ lyrics, t, pos }: StyleProps) {
  if (!inLine(lyrics, t, pos.line, 0.8)) return null
  const word = lyrics.lines[pos.line]?.words[Math.max(pos.word, 0)]
  if (!word) return null
  const letters = [...word.text.replace(/[^\p{L}\p{N}'’!?]/gu, '')]
  const r = rng(hash(word.text) + pos.line)
  const size = Math.min(4.4, 15 / Math.max(letters.length, 2.4))
  const icon = iconFor(word.text)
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
          <WordIcon name={icon} />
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
