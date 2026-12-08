import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  Maximize2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  SkipBack,
  SkipForward,
} from 'lucide-react'
import { Switch } from 'radix-ui'
import { Button } from '@/design/Button'
import { Select } from '@/design/Form'
import { Card, Page, PageHeader, Section } from '@/design/Page'
import { Segmented } from '@/design/Segmented'
import { DEMO_TRACK } from '@shared/lyrics'
import { Stage } from '@/features/music/Stage'
import {
  BACKGROUNDS,
  DEFAULT_PREFS,
  FONTS,
  STYLES,
  mergePrefs,
  youtubeId,
  type MusicPrefs,
} from '@/features/music/prefs'
import { useClock, usePlayback, type Playback } from '@/features/music/usePlayback'
import { cn } from '@/lib/cn'
import { call } from '@/lib/ipc'
import { useSetting } from '@/lib/settings'

const PLAYER_NAMES = { spotify: 'Spotify', music: 'Apple Music' } as const

/** What to say in the middle of the stage when there are no lyrics to draw. */
function messageFor(playback: Playback): { heading: string; detail?: string } | null {
  switch (playback.mode) {
    case 'unsupported':
      return {
        heading: 'Following your music works on a Mac for now',
        detail: 'Use the preview to try the styles.',
      }
    case 'denied':
      return {
        heading: 'Allow Atlas to read your music app',
        detail:
          'Open System Settings, Privacy & Security, Automation, and turn on Spotify and Music under Atlas. Then play a song.',
      }
    case 'idle':
      if (playback.error)
        return {
          heading: 'Atlas could not read your music app',
          detail: playback.error,
        }
      return {
        heading: 'Play a song in Spotify or Apple Music',
        detail: 'The lyrics appear here, lit one word at a time.',
      }
    default:
  }
  if (playback.lyricsStatus === 'loading') return { heading: 'Finding the lyrics…' }
  if (playback.lyricsStatus === 'plain-only')
    return {
      heading: 'This song has lyrics but no timing yet',
      detail: 'New songs can take a while to be timed by the community.',
    }
  if (playback.lyricsStatus === 'missing')
    return {
      heading: 'No lyrics found for this song',
      detail: 'Very new or very niche songs may not have them yet.',
    }
  return null
}

function Dot({ on, label }: { on: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-2xs text-ink-2">
      <span className={cn('size-2 rounded-full', on ? 'bg-[#34c759]' : 'bg-line-strong')} />
      {label}
    </span>
  )
}

export function MusicRoute() {
  const [stored, setStored] = useSetting<unknown>('music.prefs', DEFAULT_PREFS)
  const prefs = mergePrefs(stored)
  const update = useCallback(
    (patch: Partial<MusicPrefs>) => setStored({ ...mergePrefs(stored), ...patch }),
    [stored, setStored],
  )
  const playback = usePlayback(prefs.source)
  const message = messageFor(playback)
  const running = !message && playback.lyrics !== null
  const t = useClock(playback.getTime, running)
  const stageBox = useRef<HTMLDivElement>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [videoFile, setVideoFile] = useState<string | null>(null)
  const [videoText, setVideoText] = useState(prefs.videoId)
  const [calm, setCalm] = useState(false)

  // Hold the display awake while lyrics are on screen, if asked.
  const wantAwake = prefs.keepAwake && playback.playing && playback.lyrics !== null
  useEffect(() => {
    void call('music:keepAwake', { on: wantAwake }).catch(() => undefined)
    return () => {
      void call('music:keepAwake', { on: false }).catch(() => undefined)
    }
  }, [wantAwake])

  // The screen glow is switched off for now (it did not look right); make sure no window is left.
  useEffect(() => {
    void call('music:glow', {
      on: false,
      a: '#a855f7',
      b: '#22d3ee',
      size: 1,
      mode: 'still',
    }).catch(() => undefined)
  }, [])

  // Find the song's music video when asked to, to play muted behind the words.
  const trackKey = playback.track ? `${playback.track.title}|${playback.track.artist}` : ''
  const [found, setFound] = useState<{ key: string; id: string | null }>({ key: '', id: null })
  useEffect(() => {
    if (!prefs.autoVideo || !playback.track || prefs.source !== 'live') return
    let live = true
    const { title, artist } = playback.track
    void call('music:video', { title, artist })
      .then((r) => live && setFound({ key: `${title}|${artist}`, id: r.id }))
      .catch(() => undefined)
    return () => {
      live = false
    }
    // Only a new song should look again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.autoVideo, prefs.source, trackKey])
  const autoId = prefs.autoVideo && found.key === trackKey && found.id ? found.id : undefined
  const [query, setQuery] = useState('')
  const control = (action: 'toggle' | 'next' | 'previous'): void => {
    const app = playback.track?.app ?? 'spotify'
    void call('music:control', { app, action }).catch(() => undefined)
  }

  useEffect(() => {
    const onChange = (): void => setFullscreen(document.fullscreenElement === stageBox.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  // In fullscreen the pointer and controls hide after a moment, so only the lyrics remain.
  useEffect(() => {
    if (!fullscreen) return
    let timer = 0
    const wake = (): void => {
      setCalm(false)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setCalm(true), 2500)
    }
    wake()
    window.addEventListener('mousemove', wake)
    window.addEventListener('keydown', wake)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('mousemove', wake)
      window.removeEventListener('keydown', wake)
      setCalm(false)
    }
  }, [fullscreen])

  const goFullscreen = (): void => {
    void stageBox.current?.requestFullscreen().catch(() => undefined)
  }

  const title = playback.track && playback.mode !== 'preview' ? playback.track : null

  return (
    <Page>
      <PageHeader
        eyebrow="Music"
        title="Lyrics, lit one word at a time"
        description="Follows whatever you are playing in Spotify or Apple Music. Nothing is searched, played or sent anywhere except the song name, to find its lyrics."
        actions={
          <>
            <Segmented
              label="Source"
              value={prefs.source}
              onChange={(source) => update({ source })}
              options={[
                { value: 'live', label: 'Follow my music' },
                { value: 'preview', label: 'Preview' },
              ]}
            />
            <Button icon={<Maximize2 className="size-4" />} onClick={goFullscreen}>
              Full screen
            </Button>
          </>
        }
      />

      <div
        ref={stageBox}
        className={cn('relative overflow-hidden rounded-xl bg-black', fullscreen && 'rounded-none')}
        style={fullscreen && calm ? { cursor: 'none' } : undefined}
      >
        <Stage
          videoFile={videoFile}
          videoId={autoId}
          lyrics={playback.lyrics}
          t={t}
          prefs={prefs}
          message={message}
          title={title}
          className={fullscreen ? 'h-screen w-screen' : 'aspect-video w-full'}
        />
        {fullscreen ? (
          <div
            className={cn(
              'absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 p-4 transition-opacity duration-500',
              calm && 'pointer-events-none opacity-0',
            )}
          >
            <span className="rounded-full bg-black/45 px-3 py-1.5 text-2xs text-white/80 backdrop-blur">
              {playback.track
                ? `${playback.track.title} · ${playback.track.artist}`
                : 'Esc to leave'}
            </span>
          </div>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-4">
          <div className="min-w-0">
            <p className="truncate font-medium text-ink">
              {playback.track ? playback.track.title : 'Nothing playing'}
            </p>
            <p className="truncate text-2xs text-ink-3">
              {playback.track
                ? `${playback.track.artist}${playback.track.app ? ` · ${PLAYER_NAMES[playback.track.app]}` : ''}`
                : 'Spotify and Apple Music are followed on a Mac'}
            </p>
          </div>
          {prefs.source === 'live' ? (
            <div className="flex items-center gap-3">
              {(['spotify', 'music'] as const).map((app) => {
                const player = playback.players.find((p) => p.app === app)
                return <Dot key={app} label={PLAYER_NAMES[app]} on={player?.state === 'playing'} />
              })}
            </div>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            aria-label="Previous song"
            icon={<SkipBack className="size-3.5" />}
            onClick={() => control('previous')}
          />
          <Button
            size="sm"
            aria-label="Play or pause"
            icon={playback.playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            onClick={() => control('toggle')}
          />
          <Button
            size="sm"
            aria-label="Next song"
            icon={<SkipForward className="size-3.5" />}
            onClick={() => control('next')}
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-2xs text-ink-3">Lyrics early or late?</span>
          <Button
            size="sm"
            aria-label="Show lyrics half a second later"
            icon={<Minus className="size-3.5" />}
            onClick={() => playback.setNudge(playback.nudge - 0.5)}
          />
          <span className="w-12 text-center text-2xs text-ink tabular-nums">
            {playback.nudge > 0 ? '+' : ''}
            {playback.nudge.toFixed(1)} s
          </span>
          <Button
            size="sm"
            aria-label="Show lyrics half a second sooner"
            icon={<Plus className="size-3.5" />}
            onClick={() => playback.setNudge(playback.nudge + 0.5)}
          />
          <Button
            size="sm"
            variant="ghost"
            aria-label="Reset the shift"
            icon={<RotateCcw className="size-3.5" />}
            onClick={() => playback.setNudge(0)}
          />
        </div>
      </div>

      <Section
        title="Style"
        description="The timing underneath never changes; only the way the words arrive."
        className="mt-8"
      >
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {STYLES.map((style) => {
            const selected = prefs.style === style.id
            return (
              <button
                key={style.id}
                type="button"
                onClick={() => update({ style: style.id })}
                className={cn(
                  'group overflow-hidden rounded-lg text-left ring-1 ring-inset transition-shadow',
                  selected ? 'ring-2 ring-accent' : 'ring-line hover:ring-line-strong',
                )}
              >
                <Stage
                  lyrics={DEMO_TRACK.lyrics}
                  t={style.previewAt}
                  prefs={prefs}
                  style={style.id}
                  className="aspect-video w-full"
                />
                <div className="flex items-start justify-between gap-2 bg-surface p-3">
                  <div className="min-w-0">
                    <p className="text-2xs text-ink-3">{style.group}</p>
                    <p className="font-medium text-ink">{style.name}</p>
                    <p className="mt-0.5 text-2xs text-ink-2">{style.blurb}</p>
                  </div>
                  {selected ? <Check className="mt-1 size-4 shrink-0 text-ink" /> : null}
                </div>
              </button>
            )
          })}
        </div>
      </Section>

      <Section title="Make it yours">
        <Card>
          <div className="grid gap-5 p-5 md:grid-cols-2">
            <label className="grid gap-1.5">
              <span className="text-2xs text-ink-3">Size</span>
              <input
                type="range"
                min={0.6}
                max={1.6}
                step={0.05}
                value={prefs.size}
                onChange={(e) => update({ size: Number(e.target.value) })}
                aria-label="Lyric size"
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-2xs text-ink-3">Font</span>
              <Select
                value={prefs.font}
                onChange={(e) => update({ font: e.target.value as MusicPrefs['font'] })}
              >
                {FONTS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </Select>
            </label>
            <div className="grid gap-1.5 md:col-span-2">
              <span className="text-2xs text-ink-3">Background</span>
              <div className="flex flex-wrap gap-2">
                {BACKGROUNDS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    aria-label={b.label}
                    aria-pressed={prefs.background === b.id}
                    onClick={() => update({ background: b.id, highlight: b.highlight })}
                    className={cn(
                      'flex h-10 w-20 items-end rounded-md p-1.5 text-2xs text-white ring-1 ring-inset',
                      prefs.background === b.id ? 'ring-2 ring-accent' : 'ring-line',
                    )}
                    style={{ background: b.css }}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>
            {(
              [
                ['lyric', 'Lyric text'],
                ['highlight', 'Highlight'],
                ['secondary', 'Secondary text'],
              ] as const
            ).map(([field, label]) => (
              <label key={field} className="flex items-center justify-between gap-3">
                <span className="text-ui text-ink">{label}</span>
                <input
                  type="color"
                  value={prefs[field]}
                  onChange={(e) => update({ [field]: e.target.value })}
                  aria-label={label}
                  className="h-8 w-12 cursor-pointer rounded-md border border-line bg-surface p-0.5"
                />
              </label>
            ))}
            <label className="flex items-center justify-between gap-3 md:col-span-2">
              <span>
                <span className="block text-ui text-ink">Keep the screen awake</span>
                <span className="block text-2xs text-ink-3">
                  While lyrics are showing and music is playing.
                </span>
              </span>
              <Switch.Root
                checked={prefs.keepAwake}
                onCheckedChange={(keepAwake) => update({ keepAwake })}
                className="relative h-6 w-10 shrink-0 rounded-full bg-line-strong transition-colors data-[state=checked]:bg-accent"
              >
                <Switch.Thumb className="block size-5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[18px]" />
              </Switch.Root>
            </label>
          </div>
        </Card>
      </Section>

      <Section
        title="Song and picture"
        description="Find a song in Spotify, and choose the colours, emoji and video."
      >
        <Card>
          <div className="grid gap-5 p-5 md:grid-cols-2">
            <form
              className="flex items-center gap-2 md:col-span-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (query.trim()) void call('music:search', { query }).catch(() => undefined)
              }}
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search a song or artist in Spotify"
                  aria-label="Search in Spotify"
                  className="w-full rounded-md border border-line bg-surface py-2 pr-3 pl-9 text-ui text-ink"
                />
              </div>
              <Button type="submit">Search in Spotify</Button>
            </form>
            <label className="grid gap-1.5">
              <span className="text-2xs text-ink-3">Highlight colours</span>
              <Select
                value={prefs.colours}
                onChange={(e) => update({ colours: e.target.value as MusicPrefs['colours'] })}
              >
                <option value="auto">Change with every line</option>
                <option value="fixed">One colour</option>
              </Select>
            </label>
            <label className="grid gap-1.5">
              <span className="text-2xs text-ink-3">Pictures beside words</span>
              <Select
                value={prefs.icons}
                onChange={(e) => update({ icons: e.target.value as MusicPrefs['icons'] })}
              >
                <option value="emoji">Emoji</option>
                <option value="icons">Line icons</option>
                <option value="off">None</option>
              </Select>
            </label>
            {(
              [
                [
                  'autoVideo',
                  'Play the music video behind the words',
                  'Looks the song up on YouTube by its name. Muted, and not in time with the song.',
                ],
              ] as const
            ).map(([field, label, hint]) => (
              <label key={field} className="flex items-center justify-between gap-3">
                <span>
                  <span className="block text-ui text-ink">{label}</span>
                  <span className="block text-2xs text-ink-3">{hint}</span>
                </span>
                <Switch.Root
                  checked={prefs[field]}
                  onCheckedChange={(on) => update({ [field]: on })}
                  className="relative h-6 w-10 shrink-0 rounded-full bg-line-strong transition-colors data-[state=checked]:bg-accent"
                >
                  <Switch.Thumb className="block size-5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[18px]" />
                </Switch.Root>
              </label>
            ))}
            <div className="grid gap-1.5 md:col-span-2">
              <span className="text-2xs text-ink-3">Or choose the video yourself</span>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={videoText}
                  onChange={(e) => {
                    setVideoText(e.target.value)
                    const id = youtubeId(e.target.value)
                    if (id || e.target.value === '') {
                      setVideoFile(null)
                      update({ videoId: id })
                    }
                  }}
                  placeholder="Paste a YouTube link"
                  aria-label="YouTube link"
                  className="min-w-64 flex-1 rounded-md border border-line bg-surface px-3 py-2 text-ui text-ink"
                />
                <label className="inline-flex cursor-pointer items-center rounded-md border border-line bg-surface px-3 py-2 text-ui text-ink hover:bg-surface-2">
                  Pick a video file
                  <input
                    type="file"
                    accept="video/*"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      setVideoFile((old) => {
                        if (old) URL.revokeObjectURL(old)
                        return URL.createObjectURL(file)
                      })
                    }}
                  />
                </label>
                {videoFile || prefs.videoId ? (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setVideoFile(null)
                      setVideoText('')
                      update({ videoId: '' })
                    }}
                  >
                    Remove
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </Card>
      </Section>
    </Page>
  )
}
