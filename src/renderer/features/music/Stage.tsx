import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { positionAt, type Lyrics } from '@shared/lyrics'
import { BACKGROUNDS, FONTS, PALETTE, type MusicPrefs, type StyleId } from './prefs'
import {
  ConstellationStyle,
  MessagesStyle,
  ShipStyle,
  VisualStyle,
  type StyleProps,
} from './styles'
import {
  FisheyeStyle,
  FocusStyle,
  HighlighterStyle,
  MosaicStyle,
  PosterStyle,
  ReelStyle,
  ScriptStyle,
  StackStyle,
  IrisStyle,
  WarpStyle,
  StompStyle,
  ClippingsStyle,
  CollageStyle,
  RushStyle,
} from './styles-more'
import { GlowEdge } from './GlowEdge'
import { pulseAt } from './pulse'
import './music.css'

const RENDERERS: Record<StyleId, (props: StyleProps) => React.JSX.Element | null> = {
  visual: VisualStyle,
  messages: MessagesStyle,
  constellation: ConstellationStyle,
  ship: ShipStyle,
  reel: ReelStyle,
  mosaic: MosaicStyle,
  focus: FocusStyle,
  highlighter: HighlighterStyle,
  script: ScriptStyle,
  poster: PosterStyle,
  fisheye: FisheyeStyle,
  stack: StackStyle,
  iris: IrisStyle,
  warp: WarpStyle,
  stomp: StompStyle,
  clippings: ClippingsStyle,
  collage: CollageStyle,
  rush: RushStyle,
}

/**
 * The picture itself: background with grain, then one style drawing `lyrics` at time `t`.
 * Text sizes are in `em` from a base set by the stage height, so everything scales together.
 */
export function Stage({
  lyrics,
  t,
  prefs,
  style = prefs.style,
  className,
  message,
  title,
  videoFile,
  videoId,
}: {
  lyrics: Lyrics | null
  t: number
  prefs: MusicPrefs
  style?: StyleId
  className?: string
  /** Shown in the middle instead of lyrics (nothing playing, no lyrics found, and so on). */
  message?: { heading: string; detail?: string } | null
  /** Song name and artist, shown softly before the first line. */
  title?: { title: string; artist: string } | null
  /** A video file the student picked this session, played muted behind the lyrics. */
  videoFile?: string | null
  /** A YouTube video id to play behind the words (found for the song, or pasted). */
  videoId?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(480)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setHeight(entry.contentRect.height)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const background = BACKGROUNDS.find((b) => b.id === prefs.background) ?? BACKGROUNDS[0]
  const font = FONTS.find((f) => f.id === prefs.font) ?? FONTS[0]
  const pos = useMemo(() => (lyrics ? positionAt(lyrics, t) : { line: -1, word: -1 }), [lyrics, t])
  const Render = RENDERERS[style]
  const palette =
    prefs.colours === 'auto'
      ? PALETTE[(Math.max(pos.line, 0) + PALETTE.length * 4) % PALETTE.length]
      : null
  const video = videoId ?? prefs.videoId
  const vars = {
    '--lyric': prefs.lyric,
    '--hl': palette?.hl ?? prefs.highlight,
    '--sec': palette?.sec ?? prefs.secondary,
    '--font': font?.stack,
    '--glow': background && background.id !== 'black' ? background.a : '#f3efe8',
    '--edge-a': background?.a ?? 'transparent',
    '--edge-b': background?.b ?? 'transparent',
    fontSize: `${(height / 8.5) * prefs.size}px`,
  } as CSSProperties

  return (
    <div ref={ref} className={`mx-stage ${className ?? ''}`} style={vars}>
      <div
        className={`mx-bg ${prefs.background === 'black' ? '' : 'mx-bg-live'}`}
        style={{ background: '#050505' }}
      />
      {videoFile || video ? null : <div className="mx-blobs" />}
      {videoFile ? (
        <video className="mx-video" src={videoFile} autoPlay muted loop playsInline />
      ) : video ? (
        <iframe
          className="mx-video mx-video-frame"
          title="Background video"
          src={`https://www.youtube-nocookie.com/embed/${video}?autoplay=1&mute=1&controls=0&fs=0&iv_load_policy=3&modestbranding=1&playsinline=1&disablekb=1&rel=0&cc_load_policy=0`}
          allow="autoplay; encrypted-media"
          referrerPolicy="strict-origin-when-cross-origin"
          tabIndex={-1}
        />
      ) : null}
      {videoFile || video ? <div className="mx-video-dim" /> : null}
      <div className="mx-grain" />
      {prefs.edgeGlow ? (
        <GlowEdge
          a={prefs.glowA}
          b={prefs.glowB}
          size={prefs.glowSize}
          mode={prefs.glowMode}
          pulse={pulseAt(lyrics, t)}
        />
      ) : null}
      {message ? (
        <div
          className="mx-center"
          style={{ fontSize: '0.34em', textAlign: 'center', padding: '0 12%' }}
        >
          <div>
            <p style={{ margin: 0, fontWeight: 700, letterSpacing: '-0.02em' }}>
              {message.heading}
            </p>
            {message.detail ? (
              <p
                style={{ margin: '0.5em 0 0', opacity: 0.65, fontSize: '0.62em', lineHeight: 1.4 }}
              >
                {message.detail}
              </p>
            ) : null}
          </div>
        </div>
      ) : lyrics ? (
        <>
          {pos.line < 0 && title ? (
            <div
              className="mx-center"
              style={{ fontSize: '0.4em', textAlign: 'center', opacity: 0.7 }}
            >
              <div>
                <p style={{ margin: 0, fontWeight: 700 }}>{title.title}</p>
                <p style={{ margin: '0.3em 0 0', opacity: 0.7, fontSize: '0.7em' }}>
                  {title.artist}
                </p>
              </div>
            </div>
          ) : null}
          <div className={style === 'visual' || style === 'ship' ? 'mx-center' : 'contents'}>
            <Render lyrics={lyrics} t={t} pos={pos} icons={prefs.icons} />
          </div>
        </>
      ) : null}
    </div>
  )
}
