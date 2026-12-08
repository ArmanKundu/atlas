import { useMemo, useState, type CSSProperties } from 'react'
import { motion } from 'framer-motion'
import { Map as MapIcon, Navigation } from 'lucide-react'
import { placeInfo, type Lyrics, type PlaceInfo, type Position } from '@shared/lyrics'
import { RealMap } from './RealMap'
import { hasGlyph, type IconMode } from './glyph'
import { Glyph } from './WordIcon'

export interface StyleProps {
  lyrics: Lyrics
  /** Song time, seconds. */
  t: number
  pos: Position
  /** Whether words get a line icon, an emoji, or nothing. */
  icons: IconMode
}

const STAMP = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

const clamp = (n: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, n))

/** A small repeatable random number generator, so a line always lays out the same way. */
function rng(seed: number): () => number {
  let a = seed + 0x6d2b79f5
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let x = Math.imul(a ^ (a >>> 15), 1 | a)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

/** True while a line should still be on screen: from its start to a moment after it ends. */
const lingering = (lyrics: Lyrics, i: number, t: number, grace: number): boolean => {
  const line = lyrics.lines[i]
  return !!line && t >= line.start && t <= line.end + grace
}

/* ------------------------------------------------------------------ Visual */

/**
 * Three words at a time, stacked and bulging toward the middle like a lens. The word being sung
 * sits on a filled bar; words with a picture get an icon.
 */
export function VisualStyle({ lyrics, t, pos, icons }: StyleProps) {
  if (!lingering(lyrics, pos.line, t, 0.9)) return null
  const line = lyrics.lines[pos.line]
  if (!line) return null
  const active = Math.max(pos.word, 0)
  const page = Math.floor(active / 3)
  const rows = line.words.slice(page * 3, page * 3 + 3)
  const scales = rows.length === 3 ? [0.6, 1, 0.68] : rows.length === 2 ? [1, 0.68] : [1]
  const skews = rows.length === 3 ? [-7, 0, 4] : rows.length === 2 ? [-3, 4] : [0]
  return (
    <div className="mx-visual" key={`${pos.line}-${page}`}>
      {rows.map((word, r) => {
        const index = page * 3 + r
        const state = index === pos.word ? 'on' : index < pos.word ? 'sung' : 'next'
        const icon = hasGlyph(word.text, icons)
        return (
          <div
            key={index}
            className="mx-visual-row"
            data-state={state}
            style={
              {
                fontSize: `${scales[r] ?? 1}em`,
                transform: `perspective(700px) rotateX(${r === 0 && rows.length > 1 ? 16 : r === rows.length - 1 && rows.length > 1 ? -12 : 0}deg) skewX(${skews[r] ?? 0}deg)`,
              } as CSSProperties
            }
          >
            <span className="mx-visual-word">{word.text}</span>
            {icon ? (
              <span className="mx-visual-icon">
                <Glyph word={word.text} mode={icons} />
              </span>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

/* ---------------------------------------------------------------- Messages */

/** A map card: a real street map with a route, then the line and the place under it. */
function MapCard({ text, place, progress }: { text: string; place: PlaceInfo; progress: number }) {
  return (
    <div className="mx-card">
      <div className="mx-card-top">
        <RealMap lat={place.lat} lon={place.lon} progress={progress} />
        <span className="mx-card-tag">
          <MapIcon aria-hidden style={{ width: '0.95em', height: '0.95em' }} />
          Maps
        </span>
      </div>
      <div className="mx-card-body">
        <p className="mx-card-text">{text}</p>
        <p className="mx-card-place">
          <Navigation aria-hidden style={{ width: '0.9em', height: '0.9em' }} />
          {place.label}
        </p>
      </div>
    </div>
  )
}

/** One message in the thread. Older messages slide up on a spring, smeared a little as they go. */
function Message({
  side,
  age,
  isNow,
  tail,
  place,
  words,
  progress,
}: {
  side: 'them' | 'me'
  age: number
  isNow: boolean
  tail: boolean
  place: PlaceInfo | null
  words: { text: string }[]
  progress: number
}) {
  const [moving, setMoving] = useState(false)
  return (
    <motion.div
      layout="position"
      transition={{ type: 'spring', stiffness: 210, damping: 24, mass: 0.9 }}
      onLayoutAnimationStart={() => setMoving(true)}
      onLayoutAnimationComplete={() => setMoving(false)}
      className="mx-msg"
      data-side={side}
      data-age={Math.min(age, 4)}
      data-moving={moving || undefined}
      style={{ opacity: [1, 0.78, 0.55, 0.32, 0.14][age] ?? 0 } as CSSProperties}
    >
      {place ? (
        <div className="mx-arrive" data-now={isNow || undefined}>
          <MapCard text={words.map((w) => w.text).join(' ')} place={place} progress={progress} />
        </div>
      ) : (
        <div className="mx-arrive" data-now={isNow || undefined}>
          <div
            className="mx-bubble"
            data-tail={tail || undefined}
            data-now={isNow || undefined}
            data-step={isNow ? words.length % 2 : undefined}
          >
            {words.map((word, w) => {
              const fresh = isNow && w === words.length - 1
              return (
                <span key={w} className={fresh ? 'mx-newword' : undefined}>
                  {fresh
                    ? [...word.text].map((ch, c) => (
                        <span
                          key={c}
                          className="mx-step"
                          style={{ animationDelay: `${c * 38}ms` } as CSSProperties}
                        >
                          {ch}
                        </span>
                      ))
                    : word.text}
                  {w < words.length - 1 ? ' ' : ''}
                </span>
              )
            })}
          </div>
        </div>
      )}
    </motion.div>
  )
}

/**
 * The song as a message thread. Lines arrive as a smeared streak that springs into a bubble with
 * a ring, grow word by word, and push the older ones up; a line that names a place brings a map
 * card with a route and a dot that travels it as the line is sung.
 */
export function MessagesStyle({ lyrics, t, pos }: StyleProps) {
  const layout = useMemo(() => {
    // Alternate who is "speaking" after a pause or three lines, so the thread reads like a chat.
    const side: ('them' | 'me')[] = []
    const last: boolean[] = []
    let current: 'them' | 'me' = 'them'
    let run = 0
    lyrics.lines.forEach((line, i) => {
      const prev = lyrics.lines[i - 1]
      if (prev && (line.start - prev.end > 2.5 || run >= 3)) {
        current = current === 'them' ? 'me' : 'them'
        run = 0
      }
      side.push(current)
      run++
    })
    lyrics.lines.forEach((_, i) => last.push(side[i + 1] !== side[i]))
    const place = lyrics.lines.map((l) => placeInfo(l.text))
    return { side, last, place }
  }, [lyrics])

  if (pos.line < 0) return null
  const from = Math.max(0, pos.line - 3)
  const shown = lyrics.lines.slice(from, pos.line + 1)
  const quiet = !lingering(lyrics, pos.line, t, 3)
  return (
    <div className="mx-thread" data-quiet={quiet || undefined}>
      <svg width="0" height="0" className="mx-defs" aria-hidden>
        <filter id="mx-hblur" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="9 0.6" />
        </filter>
        <filter id="mx-vblur" x="-10%" y="-30%" width="120%" height="160%">
          <feGaussianBlur stdDeviation="0 3.2" />
        </filter>
      </svg>
      {from === 0 ? <div className="mx-stamp">Today {STAMP}</div> : null}
      {shown.map((line, k) => {
        const i = from + k
        const age = pos.line - i
        const isNow = age === 0
        const words = isNow ? line.words.slice(0, Math.max(pos.word + 1, 1)) : line.words
        const progress = isNow ? (Math.max(pos.word, 0) + 1) / Math.max(line.words.length, 1) : 1
        return (
          <Message
            key={i}
            side={layout.side[i] ?? 'them'}
            age={age}
            isNow={isNow}
            tail={isNow || (layout.last[i] ?? false)}
            place={layout.place[i] ?? null}
            words={words}
            progress={progress}
          />
        )
      })}
    </div>
  )
}

/* ----------------------------------------------------------- Constellation */

const STAR = 'M12 0 L14.6 9.4 L24 12 L14.6 14.6 L12 24 L9.4 14.6 L0 12 L9.4 9.4 Z'

/** Star positions for one line: left to right, wandering up and down, the same every time. */
function starsFor(lineIndex: number, count: number): { x: number; y: number }[] {
  const r = rng(lineIndex * 7919 + 13)
  let y = 28 + r() * 42
  const drift = (r() - 0.5) * 22
  return Array.from({ length: count }, (_, i) => {
    const x = count === 1 ? 50 : 10 + (80 * i) / (count - 1) + (r() - 0.5) * 3
    y = clamp(y + drift / Math.max(count, 2) + (r() - 0.5) * 20, 20, 76)
    return { x, y }
  })
}

const DUST = Array.from({ length: 46 }, (_, i) => {
  const r = rng(i * 131 + 7)
  return { x: r() * 100, y: r() * 100, s: 1 + r() * 2.2, d: r() * 6 }
})

/** Each line traced as a constellation: a star per word joined by a thin line. */
export function ConstellationStyle({ lyrics, t, pos }: StyleProps) {
  const prev = lyrics.lines[pos.line - 1]
  const cur = lyrics.lines[pos.line]
  const prevFade =
    prev && cur ? Math.min(1 - clamp((t - prev.end) / 1.2), 1 - clamp((t - cur.start) / 0.9)) : 0
  const curFade = cur ? 1 - clamp((t - cur.end - 0.4) / 1.2) : 0
  return (
    <div className="mx-const">
      {DUST.map((d, i) => (
        <i
          key={i}
          className="mx-dust"
          style={{
            left: `${d.x}%`,
            top: `${d.y}%`,
            width: d.s,
            height: d.s,
            animationDelay: `${d.d}s`,
          }}
        />
      ))}
      {prev && prevFade > 0.01 ? (
        <Trace
          lyrics={lyrics}
          index={pos.line - 1}
          sung={prev.words.length}
          word={-1}
          opacity={prevFade}
        />
      ) : null}
      {cur && curFade > 0.01 ? (
        <Trace
          lyrics={lyrics}
          index={pos.line}
          sung={pos.word + 1}
          word={pos.word}
          opacity={curFade}
        />
      ) : null}
    </div>
  )
}

function Trace({
  lyrics,
  index,
  sung,
  word,
  opacity,
}: {
  lyrics: Lyrics
  index: number
  sung: number
  word: number
  opacity: number
}) {
  const line = lyrics.lines[index]
  const spots = useMemo(() => starsFor(index, line?.words.length ?? 0), [index, line])
  if (!line) return null
  const visible = spots.slice(0, Math.max(sung, 0))
  return (
    <div className="mx-trace" style={{ opacity }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="mx-trace-lines" aria-hidden>
        {visible.slice(1).map((p, i) => {
          const q = visible[i]
          return q ? (
            <line
              key={i}
              x1={q.x}
              y1={q.y}
              x2={p.x}
              y2={p.y}
              vectorEffect="non-scaling-stroke"
              stroke="var(--sec)"
              strokeOpacity="0.55"
              strokeWidth="1.2"
            />
          ) : null
        })}
      </svg>
      {visible.map((p, i) => {
        const on = i === word
        return (
          <div
            key={i}
            className="mx-star"
            data-on={on || undefined}
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
          >
            <svg viewBox="0 0 24 24" aria-hidden className="mx-star-shape">
              <path d={STAR} fill="currentColor" />
            </svg>
            <span className="mx-star-label" style={i === word - 1 ? { opacity: 0 } : undefined}>
              {line.words[i]?.text}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/* -------------------------------------------------------------------- Ship */

/**
 * Words land one by one in a column that drifts in 3D. The word being sung is a pasted paper
 * label; the rest wait in the lyric colour.
 */
export function ShipStyle({ lyrics, t, pos }: StyleProps) {
  if (!lingering(lyrics, pos.line, t, 1)) return null
  const line = lyrics.lines[pos.line]
  if (!line) return null
  const shown = line.words.slice(0, Math.max(pos.word + 1, 1))
  const fit = Math.min(1, 5.6 / Math.max(line.words.length, 1))
  const r = rng(pos.line * 31 + 5)
  const looks = line.words.map(() => ({
    x: (r() - 0.5) * 16,
    size: 0.78 + r() * 0.5,
    tilt: (r() - 0.5) * 5,
  }))
  return (
    <div className="mx-ship" key={pos.line}>
      <div className="mx-ship-wall">
        {shown.map((word, i) => {
          const look = looks[i]
          const on = i === pos.word
          return (
            <div
              key={i}
              className="mx-ship-row"
              style={{
                fontSize: `${(look?.size ?? 1) * fit}em`,
                transform: `translateX(${look?.x ?? 0}%) rotate(${look?.tilt ?? 0}deg)`,
              }}
            >
              <span className="mx-ship-word" data-on={on || undefined}>
                {word.text}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
