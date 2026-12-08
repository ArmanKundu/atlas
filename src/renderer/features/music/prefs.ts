export type StyleId =
  | 'visual'
  | 'messages'
  | 'constellation'
  | 'ship'
  | 'reel'
  | 'mosaic'
  | 'focus'
  | 'highlighter'
  | 'script'
  | 'poster'
  | 'fisheye'
  | 'stack'

export const STYLES: {
  id: StyleId
  group: string
  name: string
  blurb: string
  previewAt: number
}[] = [
  {
    id: 'visual',
    group: 'Kinetic type',
    name: 'Visual',
    blurb: 'A centred stack of three words, an icon beside every word that has one.',
    previewAt: 13.3,
  },
  {
    id: 'ship',
    group: 'Kinetic type',
    name: 'Ship',
    blurb: 'Words land one by one on a wall that drifts in 3D.',
    previewAt: 22.4,
  },
  {
    id: 'constellation',
    group: 'Motion scenes',
    name: 'Constellation',
    blurb: 'Each line traced as a constellation, star by star.',
    previewAt: 26.6,
  },
  {
    id: 'messages',
    group: 'Native design',
    name: 'Messages',
    blurb: 'The song as a message thread, a bubble for every line.',
    previewAt: 10.6,
  },
  {
    id: 'reel',
    group: 'Kinetic type',
    name: 'Reel',
    blurb: 'The last word small above, the word now large and thin, rolling up.',
    previewAt: 13.3,
  },
  {
    id: 'mosaic',
    group: 'Kinetic type',
    name: 'Mosaic',
    blurb: 'One huge word, every letter tipped and shifted, bleeding off the edges.',
    previewAt: 22.4,
  },
  {
    id: 'focus',
    group: 'Motion scenes',
    name: 'Follow Focus',
    blurb: 'A camera racks focus: the sung word snaps sharp, its neighbours blur.',
    previewAt: 13.3,
  },
  {
    id: 'highlighter',
    group: 'Page',
    name: 'Highlighter',
    blurb: 'A page of lyrics with a marker pen following the singer.',
    previewAt: 22.4,
  },
  {
    id: 'script',
    group: 'Kinetic type',
    name: 'Script',
    blurb: 'Serif italics rising into place, one word at a time.',
    previewAt: 13.3,
  },
  {
    id: 'fisheye',
    group: 'Motion scenes',
    name: 'Fisheye Visual',
    blurb: 'A glass lens: the middle word huge and heavy, the others curling away.',
    previewAt: 22.4,
  },
  {
    id: 'stack',
    group: 'Kinetic type',
    name: 'Stack',
    blurb: 'Words stacked in changing colours over a giant ghost word.',
    previewAt: 13.3,
  },
  {
    id: 'poster',
    group: 'Kinetic type',
    name: 'Poster',
    blurb: 'A flat block of colour with one slanted word, like a gig poster.',
    previewAt: 22.4,
  },
]

export type FontId =
  'sf' | 'rounded' | 'serif' | 'helvetica' | 'avenir' | 'futura' | 'didot' | 'cooper' | 'black'

export const FONTS: { id: FontId; label: string; stack: string }[] = [
  {
    id: 'sf',
    label: 'SF Pro',
    stack: '-apple-system, "SF Pro Display", "Segoe UI", Inter, sans-serif',
  },
  {
    id: 'rounded',
    label: 'SF Rounded',
    stack: 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif',
  },
  {
    id: 'serif',
    label: 'New York',
    stack: 'ui-serif, "New York", "Iowan Old Style", Georgia, serif',
  },
  {
    id: 'helvetica',
    label: 'Helvetica Neue',
    stack: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  },
  { id: 'avenir', label: 'Avenir Next', stack: '"Avenir Next", Avenir, "Segoe UI", sans-serif' },
  { id: 'futura', label: 'Futura', stack: 'Futura, "Century Gothic", "Trebuchet MS", sans-serif' },
  {
    id: 'cooper',
    label: 'Cooper',
    stack:
      '"Cooper Black", "Cooper Std Black", "Bookman Old Style", "Rockwell Extra Bold", Georgia, serif',
  },
  {
    id: 'black',
    label: 'Arial Black',
    stack: '"Arial Black", "Helvetica Neue", Impact, sans-serif',
  },
  {
    id: 'didot',
    label: 'Didot',
    stack: 'Didot, "Bodoni 72", "Bodoni MT", "Times New Roman", serif',
  },
]

export type BackgroundId = 'black' | 'ocean' | 'dusk' | 'forest' | 'ember'

export const BACKGROUNDS: {
  id: BackgroundId
  label: string
  css: string
  /** Highlight colour that suits it. */
  highlight: string
}[] = [
  { id: 'black', label: 'Black', css: '#050505', highlight: '#e8577b' },
  {
    id: 'ocean',
    label: 'Ocean',
    css: 'radial-gradient(90% 80% at 100% 100%, #d9843f 0%, rgba(217,132,63,0) 62%), radial-gradient(110% 100% at 0% 0%, #2a78b5 0%, #0d3358 48%, #050b15 100%)',
    highlight: '#f0a35a',
  },
  {
    id: 'dusk',
    label: 'Dusk',
    css: 'radial-gradient(90% 80% at 100% 100%, #e0527f 0%, rgba(224,82,127,0) 62%), radial-gradient(110% 100% at 0% 0%, #6a2a8c 0%, #2c1049 52%, #0c0616 100%)',
    highlight: '#ff6f9e',
  },
  {
    id: 'forest',
    label: 'Forest',
    css: 'radial-gradient(90% 80% at 100% 100%, #d8c24a 0%, rgba(216,194,74,0) 62%), radial-gradient(110% 100% at 0% 0%, #1f9a78 0%, #0c4a3e 50%, #04130f 100%)',
    highlight: '#e9d95f',
  },
  {
    id: 'ember',
    label: 'Ember',
    css: 'radial-gradient(90% 80% at 100% 100%, #f08b3a 0%, rgba(240,139,58,0) 62%), radial-gradient(110% 100% at 0% 0%, #b8323f 0%, #571426 52%, #14060a 100%)',
    highlight: '#ffb067',
  },
]

export interface MusicPrefs {
  /** Follow Spotify / Apple Music, or play the built-in preview track. */
  source: 'live' | 'preview'
  style: StyleId
  font: FontId
  background: BackgroundId
  /** 0.6 to 1.6. */
  size: number
  lyric: string
  highlight: string
  secondary: string
  /** Hold the display awake while lyrics are up. */
  keepAwake: boolean
  /** A soft light round the edge of the lyric picture. */
  edgeGlow: boolean
  /** The same light round the whole screen, in a see-through window over every app. */
  desktopGlow: boolean
  glowA: string
  glowB: string
  /** 0.4 to 2.5. */
  glowSize: number
  glowMode: 'sync' | 'idle' | 'still'
  /** A YouTube video id played muted behind the lyrics, or empty. */
  videoId: string
  /** Look up the music video of the song that is playing and play it behind the words. */
  autoVideo: boolean
  /** The highlight and secondary colours change with every line. */
  colours: 'auto' | 'fixed'
  /** Line icons, emoji, or nothing beside words that have a picture. */
  icons: 'icons' | 'emoji' | 'off'
}

/** Highlight and secondary colour pairs that the lines walk through in turn. */
export const PALETTE: { hl: string; sec: string }[] = [
  { hl: '#ff6f9e', sec: '#ffd1e0' },
  { hl: '#f0a35a', sec: '#ffe0b8' },
  { hl: '#e9d95f', sec: '#fff5b0' },
  { hl: '#6ee7b7', sec: '#c9fbe6' },
  { hl: '#7dd3fc', sec: '#d4efff' },
  { hl: '#c4a1ff', sec: '#e6d8ff' },
  { hl: '#ff8a5b', sec: '#ffd2bf' },
  { hl: '#a3e635', sec: '#e2fbb0' },
]

/** The 11-character id in a YouTube link (or the id itself); empty when it is not one. */
export function youtubeId(input: string): string {
  const text = input.trim()
  if (/^[\w-]{11}$/.test(text)) return text
  try {
    const url = new URL(text)
    const host = url.hostname.replace(/^www\./, '')
    const id =
      host === 'youtu.be'
        ? url.pathname.slice(1)
        : host.endsWith('youtube.com')
          ? (url.searchParams.get('v') ?? url.pathname.split('/').pop() ?? '')
          : ''
    return /^[\w-]{11}$/.test(id) ? id : ''
  } catch {
    return ''
  }
}

export const DEFAULT_PREFS: MusicPrefs = {
  source: 'live',
  style: 'visual',
  font: 'sf',
  background: 'ocean',
  size: 1,
  lyric: '#ffffff',
  highlight: '#f0a35a',
  secondary: '#a9b7c9',
  keepAwake: true,
  edgeGlow: false,
  desktopGlow: false,
  glowA: '#a855f7',
  glowB: '#22d3ee',
  glowSize: 1,
  glowMode: 'sync',
  videoId: '',
  autoVideo: false,
  colours: 'auto',
  icons: 'emoji',
}

const COLOUR = /^#[0-9a-fA-F]{6}$/

/** Reads stored preferences, falling back per field so an old or odd value never breaks the page. */
export function mergePrefs(stored: unknown): MusicPrefs {
  const s = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>
  const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.includes(value as T) ? (value as T) : fallback
  const colour = (value: unknown, fallback: string): string =>
    typeof value === 'string' && COLOUR.test(value) ? value : fallback
  const size = typeof s['size'] === 'number' ? Math.min(1.6, Math.max(0.6, s['size'])) : 1
  return {
    source: pick(s['source'], ['live', 'preview'], DEFAULT_PREFS.source),
    style: pick(
      s['style'],
      STYLES.map((x) => x.id),
      DEFAULT_PREFS.style,
    ),
    font: pick(
      s['font'],
      FONTS.map((x) => x.id),
      DEFAULT_PREFS.font,
    ),
    background: pick(
      s['background'],
      BACKGROUNDS.map((x) => x.id),
      DEFAULT_PREFS.background,
    ),
    size,
    lyric: colour(s['lyric'], DEFAULT_PREFS.lyric),
    highlight: colour(s['highlight'], DEFAULT_PREFS.highlight),
    secondary: colour(s['secondary'], DEFAULT_PREFS.secondary),
    keepAwake: typeof s['keepAwake'] === 'boolean' ? s['keepAwake'] : DEFAULT_PREFS.keepAwake,
    edgeGlow: s['edgeGlow'] === true,
    desktopGlow: s['desktopGlow'] === true,
    glowA: colour(s['glowA'], DEFAULT_PREFS.glowA),
    glowB: colour(s['glowB'], DEFAULT_PREFS.glowB),
    glowSize: typeof s['glowSize'] === 'number' ? Math.min(2.5, Math.max(0.4, s['glowSize'])) : 1,
    glowMode: pick(s['glowMode'], ['sync', 'idle', 'still'], DEFAULT_PREFS.glowMode),
    videoId: typeof s['videoId'] === 'string' ? youtubeId(s['videoId']) : '',
    autoVideo: s['autoVideo'] === true,
    colours: pick(s['colours'], ['auto', 'fixed'], DEFAULT_PREFS.colours),
    icons: pick(s['icons'], ['icons', 'emoji', 'off'], DEFAULT_PREFS.icons),
  }
}
