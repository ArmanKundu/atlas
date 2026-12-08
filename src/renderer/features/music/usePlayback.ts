import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DEMO_TRACK, parseLrc, type Lyrics } from '@shared/lyrics'
import type { MusicState } from '@shared/ipc'
import { call } from '@/lib/ipc'

export type LyricsStatus = 'none' | 'loading' | 'timed' | 'plain-only' | 'missing'
export type Mode = 'preview' | 'live' | 'idle' | 'denied' | 'unsupported'

export interface Playback {
  mode: Mode
  track: { title: string; artist: string; app: 'spotify' | 'music' | null } | null
  lyrics: Lyrics | null
  lyricsStatus: LyricsStatus
  players: MusicState['players']
  /** Why reading the music apps failed, when it did (not for a missing permission). */
  error: string | null
  playing: boolean
  /** Song time in seconds, nudge included. Read it inside an animation frame. */
  getTime: () => number
  nudge: number
  setNudge: (seconds: number) => void
}

interface Anchor {
  position: number
  at: number
  playing: boolean
}

const key = (track: NonNullable<MusicState['track']>): string =>
  `${track.app}|${track.title}|${track.artist}|${Math.round(track.duration)}`

/**
 * What is playing, its lyrics, and a clock that follows it. Position is read about once a second
 * and counted forward between reads, so the words stay smooth; a jump over a quarter second
 * (a seek, or a drift) moves the clock.
 */
export function usePlayback(source: 'live' | 'preview'): Playback {
  const [state, setState] = useState<MusicState | null>(null)
  const [found, setFound] = useState<{
    key: string
    lyrics: Lyrics | null
    status: LyricsStatus
  } | null>(null)
  const [nudgeFor, setNudgeFor] = useState<{ key: string | null; value: number }>({
    key: null,
    value: 0,
  })
  const anchor = useRef<Anchor>({ position: 0, at: 0, playing: false })
  const previewStart = useRef<number | null>(null)
  const nudgeRef = useRef(0)
  const trackKey = useRef<string | null>(null)

  useEffect(() => {
    if (source !== 'live') return
    let stopped = false
    const poll = async (): Promise<void> => {
      if (document.hidden) return
      const asked = performance.now()
      try {
        const next = await call('music:nowPlaying')
        if (stopped) return
        const done = performance.now()
        setState((prev) => (sameState(prev, next) ? prev : next))
        const track = next.track
        if (!track) {
          anchor.current = { position: 0, at: done, playing: false }
          trackKey.current = null
          nudgeRef.current = 0
          return
        }
        // The read took time; the song was at this position about halfway through it.
        const at = (asked + done) / 2
        const expected = anchor.current.playing
          ? anchor.current.position + (at - anchor.current.at) / 1000
          : anchor.current.position
        const changed = key(track) !== trackKey.current
        if (changed) {
          // The nudge belongs to one song, so one song being off does not throw out the next.
          trackKey.current = key(track)
          nudgeRef.current = 0
        }
        if (
          changed ||
          anchor.current.playing !== track.playing ||
          Math.abs(expected - track.position) > 0.25
        ) {
          anchor.current = { position: track.position, at, playing: track.playing }
        }
      } catch {
        // A failed read leaves the clock running on its last position.
      }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 1000)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [source])

  const track = source === 'live' ? (state?.track ?? null) : null
  const currentKey = track ? key(track) : null

  useEffect(() => {
    if (!track || !currentKey) return
    let cancelled = false
    void call('music:lyrics', {
      title: track.title,
      artist: track.artist,
      album: track.album,
      duration: track.duration,
    })
      .then((result) => {
        if (cancelled) return
        const timed = result.synced ? parseLrc(result.synced) : null
        if (timed && timed.lines.length > 0) {
          setFound({ key: currentKey, lyrics: timed, status: 'timed' })
        } else {
          setFound({
            key: currentKey,
            lyrics: null,
            status: result.plain ? 'plain-only' : 'missing',
          })
        }
      })
      .catch(() => {
        if (!cancelled) setFound({ key: currentKey, lyrics: null, status: 'missing' })
      })
    return () => {
      cancelled = true
    }
    // Only a different song should fetch again, not each position update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentKey])

  const here = currentKey !== null && found?.key === currentKey ? found : null
  const lyrics = here?.lyrics ?? null
  const lyricsStatus: LyricsStatus = !currentKey ? 'none' : (here?.status ?? 'loading')
  const nudge = nudgeFor.key === currentKey ? nudgeFor.value : 0

  const getTime = useCallback((): number => {
    const now = performance.now()
    if (source === 'preview') {
      previewStart.current ??= now
      return (((now - previewStart.current) / 1000) % DEMO_TRACK.duration) + nudgeRef.current
    }
    const a = anchor.current
    const position = a.playing ? a.position + (now - a.at) / 1000 : a.position
    return position + nudgeRef.current
  }, [source])

  const setNudge = useCallback(
    (seconds: number) => {
      const clamped = Math.max(-5, Math.min(5, Math.round(seconds * 10) / 10))
      nudgeRef.current = clamped
      setNudgeFor({ key: currentKey, value: clamped })
    },
    [currentKey],
  )

  const mode: Mode =
    source === 'preview'
      ? 'preview'
      : !state
        ? 'idle'
        : !state.supported
          ? 'unsupported'
          : state.denied
            ? 'denied'
            : track
              ? 'live'
              : 'idle'

  return useMemo(
    () => ({
      mode,
      track:
        source === 'preview'
          ? { title: DEMO_TRACK.title, artist: DEMO_TRACK.artist, app: null }
          : track
            ? { title: track.title, artist: track.artist, app: track.app }
            : null,
      lyrics: source === 'preview' ? DEMO_TRACK.lyrics : lyrics,
      lyricsStatus: source === 'preview' ? 'timed' : lyricsStatus,
      players: state?.players ?? [],
      error: state?.error ?? null,
      playing: source === 'preview' ? true : (track?.playing ?? false),
      getTime,
      nudge,
      setNudge,
    }),
    [mode, source, track, lyrics, lyricsStatus, state, getTime, nudge, setNudge],
  )
}

function sameState(a: MusicState | null, b: MusicState): boolean {
  if (!a) return false
  // Position changes every read; only the parts the page shows decide a re-render.
  return (
    a.supported === b.supported &&
    a.denied === b.denied &&
    a.error === b.error &&
    a.track?.title === b.track?.title &&
    a.track?.artist === b.track?.artist &&
    a.track?.album === b.track?.album &&
    a.track?.app === b.track?.app &&
    a.track?.playing === b.track?.playing &&
    Math.round(a.track?.duration ?? 0) === Math.round(b.track?.duration ?? 0) &&
    JSON.stringify(a.players) === JSON.stringify(b.players)
  )
}

/** Re-renders every animation frame with the song time while `running`. */
export function useClock(getTime: () => number, running: boolean): number {
  const [t, setT] = useState(() => getTime())
  useEffect(() => {
    if (!running) return
    let frame = 0
    const tick = (): void => {
      setT(getTime())
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [getTime, running])
  return t
}
