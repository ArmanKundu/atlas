import { positionAt, type Lyrics } from '@shared/lyrics'

/** 0 to 1: a bright flash on each word as it starts, easing back to a resting glow. */
export function pulseAt(lyrics: Lyrics | null, t: number): number {
  if (!lyrics) return 0.4
  const pos = positionAt(lyrics, t)
  const word = lyrics.lines[pos.line]?.words[pos.word]
  if (!word) return 0.25
  const since = Math.max(0, t - word.start)
  const sung = t <= (lyrics.lines[pos.line]?.end ?? 0) + 0.6
  return sung ? 0.4 + 0.6 * Math.exp(-since * 4.5) : 0.2
}
