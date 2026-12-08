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
  | 'iris'
  | 'warp'
  | 'stomp'
  | 'clippings'
  | 'collage'
  | 'rush'

export const STYLES: {
  id: StyleId
  group: string
  name: string
  blurb: string
  previewAt: number
}[] = [
  {
    id: 'rush',
    group: 'Kinetic type',
    name: 'Rush',
    blurb: 'Each word rushes in on rays of light, the next two tiny above it.',
    previewAt: 13.3,
  },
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
    id: 'iris',
    group: 'Kinetic type',
    name: 'Iris',
    blurb: 'Words orbit the one being sung on a tilted ring.',
    previewAt: 13.3,
  },
  {
    id: 'warp',
    group: 'Kinetic type',
    name: 'Warp',
    blurb: 'Big words that glitch in, with a flat colour card flashing on some.',
    previewAt: 13.3,
  },
  {
    id: 'stomp',
    group: 'Kinetic type',
    name: 'Stomp',
    blurb: 'Words slam into random spots at random angles; earlier ones fade small.',
    previewAt: 13.3,
  },
  {
    id: 'clippings',
    group: 'Kinetic type',
    name: 'Clippings',
    blurb: 'A pale paper page with a marker box on the sung word.',
    previewAt: 13.3,
  },
  {
    id: 'collage',
    group: 'Kinetic type',
    name: 'Collage',
    blurb: 'Mixed sizes: the sung word bold, the last one small above, some giant or boxed.',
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

export type BackgroundId =
  'black' | 'gold' | 'rose' | 'violet' | 'cyan' | 'lime' | 'jade' | 'ember' | 'ocean' | 'mono'

export const BACKGROUNDS: {
  id: BackgroundId
  label: string
  /** The two colours that glow in from the edges. */
  a: string
  b: string
  /** Highlight colour that suits it. */
  highlight: string
}[] = [
  { id: 'black', label: 'Black', a: 'transparent', b: 'transparent', highlight: '#e8577b' },
  { id: 'gold', label: 'Gold', a: '#ffb857', b: '#c69354', highlight: '#ffb857' },
  { id: 'rose', label: 'Rose', a: '#ff54ca', b: '#8fc9c4', highlight: '#ff54ca' },
  { id: 'violet', label: 'Violet', a: '#bf7aff', b: '#c2b57a', highlight: '#bf7aff' },
  { id: 'cyan', label: 'Cyan', a: '#52dcff', b: '#f298cc', highlight: '#52dcff' },
  { id: 'lime', label: 'Lime', a: '#b9f857', b: '#9b9ff2', highlight: '#b9f857' },
  { id: 'jade', label: 'Jade', a: '#2fe3a0', b: '#e58be0', highlight: '#2fe3a0' },
  { id: 'ember', label: 'Ember', a: '#ff6a3d', b: '#ffb067', highlight: '#ff8a5c' },
  { id: 'ocean', label: 'Ocean', a: '#4aa8ff', b: '#d9843f', highlight: '#7fabff' },
  { id: 'mono', label: 'Mono', a: '#d5dbe8', b: '#6b7280', highlight: '#ffffff' },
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
