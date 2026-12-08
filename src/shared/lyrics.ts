/**
 * Lyrics engine for the Music section. Pure and dependency-free so it can be lifted out of Atlas
 * unchanged (see docs/plan-2026-12-08-music.md).
 *
 * One timeline of words and a clock: every style is only a different way of drawing it.
 */

export interface LyricWord {
  text: string
  /** Seconds from the start of the song. */
  start: number
  end: number
}

export interface LyricLine {
  text: string
  start: number
  end: number
  words: LyricWord[]
}

export interface Lyrics {
  lines: LyricLine[]
  /** True when the source carried a time for every word, false when words were estimated. */
  wordSynced: boolean
}

export interface Position {
  /** Index into `lines`, or -1 before the first line. */
  line: number
  /** Index into that line's words of the word being sung (or last sung), or -1 before it. */
  word: number
}

interface RawEntry {
  start: number
  text: string
  /** Word times from an enhanced `.lrc` (`<00:12.30>word`), when present. */
  words: { start: number; text: string }[] | null
}

const STAMP = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g
const WORD_STAMP = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g

function seconds(min: string, sec: string, frac: string | undefined): number {
  const f = frac ? Number(`0.${frac}`) : 0
  return Number(min) * 60 + Number(sec) + f
}

/** Rough syllable count for an English-looking word; never less than one. */
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '')
  if (!w) return 1
  if (w.length <= 3) return 1
  let count = (w.replace(/e$/, '').match(/[aeiouy]+/g) ?? []).length
  if (/[^aeiou]le$/.test(w)) count += 1
  return Math.max(1, count)
}

/**
 * Reads `.lrc` text: `[mm:ss.xx]line`, several stamps on one line, and the enhanced form with
 * `<mm:ss.xx>` before each word. Tags like `[ar:Artist]` are ignored.
 */
export function parseLrc(raw: string): Lyrics {
  const entries: RawEntry[] = []
  for (const source of raw.split(/\r?\n/)) {
    const stamps = [...source.matchAll(STAMP)]
    if (stamps.length === 0) continue
    const body = source.slice(source.lastIndexOf(']') + 1)
    let words: RawEntry['words'] = null
    let text = body.trim()
    if (/<\d{1,3}:\d{2}/.test(body)) {
      const marks = [...body.matchAll(WORD_STAMP)]
      words = marks
        .map((mark, i) => {
          const from = (mark.index ?? 0) + mark[0].length
          const to = marks[i + 1]?.index ?? body.length
          return {
            start: seconds(mark[1] ?? '0', mark[2] ?? '0', mark[3]),
            text: body.slice(from, to).trim(),
          }
        })
        .filter((w) => w.text !== '')
      text = words.map((w) => w.text).join(' ')
    }
    for (const stamp of stamps) {
      entries.push({ start: seconds(stamp[1] ?? '0', stamp[2] ?? '0', stamp[3]), text, words })
    }
  }
  return fromEntries(entries)
}

/** Longest a line may stay on screen when the next line is far away. */
const MAX_HOLD = 9
/** Slowest believable singing pace, used so a long gap does not stretch the words. */
const SECONDS_PER_SYLLABLE = 0.42

function fromEntries(entries: RawEntry[]): Lyrics {
  const sorted = [...entries].sort((a, b) => a.start - b.start)
  const lines: LyricLine[] = []
  let allWordSynced = true
  sorted.forEach((entry, i) => {
    if (entry.text === '') return
    const next = sorted[i + 1]
    const end = Math.min(next ? next.start : entry.start + 5, entry.start + MAX_HOLD)
    const words = entry.words
      ? wordsFromTimes(entry.words, end)
      : estimateWords(entry.text, entry.start, end)
    if (!entry.words) allWordSynced = false
    lines.push({ text: entry.text, start: entry.start, end, words })
  })
  return { lines, wordSynced: lines.length > 0 && allWordSynced }
}

function wordsFromTimes(marks: { start: number; text: string }[], lineEnd: number): LyricWord[] {
  return marks.map((mark, i) => ({
    text: mark.text,
    start: mark.start,
    end: Math.max(mark.start + 0.05, marks[i + 1]?.start ?? lineEnd),
  }))
}

/**
 * Spreads a line's singing time over its words by syllable count, with a small pause after
 * commas and full stops. Singing is capped at a natural pace so long gaps leave the line lit.
 */
export function estimateWords(text: string, start: number, end: number): LyricWord[] {
  const tokens = text.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return []
  const weights = tokens.map((t) => syllables(t) + (/[,;:.!?—-]$/.test(t) ? 0.5 : 0))
  const total = weights.reduce((a, b) => a + b, 0)
  const room = Math.max(0.3, end - start)
  const span = Math.min(room * 0.92, total * SECONDS_PER_SYLLABLE)
  let at = start
  return tokens.map((token, i) => {
    const length = (span * (weights[i] ?? 1)) / total
    const word = { text: token, start: at, end: at + length }
    at += length
    return word
  })
}

/** Where the song is at time `t` (seconds): the current line and the word being sung. */
export function positionAt(lyrics: Lyrics, t: number): Position {
  const { lines } = lyrics
  let lo = 0
  let hi = lines.length - 1
  let line = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if ((lines[mid]?.start ?? Infinity) <= t) {
      line = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  if (line < 0) return { line: -1, word: -1 }
  const words = lines[line]?.words ?? []
  let word = -1
  for (let i = 0; i < words.length; i++) if ((words[i]?.start ?? Infinity) <= t) word = i
  return { line, word }
}

/* ---------- Words that draw a picture ---------- */

/** Keys the renderer maps to drawn icons. */
export type IconKey =
  | 'hourglass'
  | 'clock'
  | 'flame'
  | 'moon'
  | 'sun'
  | 'star'
  | 'rain'
  | 'waves'
  | 'heart'
  | 'wind'
  | 'cloud'
  | 'snow'
  | 'music'
  | 'eye'
  | 'home'
  | 'car'
  | 'phone'
  | 'money'
  | 'crown'
  | 'bolt'
  | 'flower'
  | 'tree'
  | 'key'
  | 'plane'
  | 'smile'
  | 'skull'
  | 'lock'
  | 'bell'
  | 'camera'
  | 'dance'
  | 'road'
  | 'diamond'
  | 'ghost'
  | 'coffee'

const ICON_WORDS: Record<IconKey, string[]> = {
  hourglass: ['wait', 'waiting', 'waited', 'patience', 'slow', 'slows', 'slowly', 'forever'],
  clock: ['minute', 'minutes', 'clock', 'clocks', 'time', 'hour', 'hours', 'late', 'o’clock'],
  flame: ['fire', 'fires', 'burn', 'burning', 'burned', 'flame', 'flames', 'hot', 'smoke'],
  moon: ['moon', 'moonlight', 'midnight', 'night', 'nights', 'tonight'],
  sun: ['sun', 'sunshine', 'sunrise', 'sunset', 'sunny', 'summer', 'day', 'morning', 'gold'],
  star: ['star', 'stars', 'starlight', 'sky', 'heaven', 'shine', 'shining'],
  rain: ['rain', 'raining', 'storm', 'tears', 'drown', 'drowning'],
  waves: ['water', 'ocean', 'sea', 'wave', 'waves', 'river', 'tide', 'swim', 'blue'],
  heart: ['heart', 'hearts', 'love', 'loved', 'loving', 'lover', 'kiss', 'baby'],
  wind: ['wind', 'breeze', 'blow', 'blowing', 'air', 'breath'],
  cloud: ['cloud', 'clouds', 'fog', 'grey', 'gray'],
  snow: ['snow', 'winter', 'cold', 'ice', 'freeze', 'frozen', 'christmas'],
  music: ['song', 'songs', 'sing', 'singing', 'music', 'melody', 'radio', 'play', 'beat'],
  eye: ['eye', 'eyes', 'see', 'seen', 'look', 'looking', 'watch', 'watching'],
  home: ['home', 'house', 'door', 'room', 'bed'],
  car: ['car', 'drive', 'driving', 'drove', 'ride', 'riding'],
  phone: ['phone', 'call', 'calling', 'text', 'number'],
  money: ['money', 'cash', 'dollar', 'dollars', 'pay', 'paid', 'rich', 'coin', 'coins'],
  crown: ['king', 'queen', 'crown', 'royal', 'majesty'],
  bolt: ['lightning', 'thunder', 'electric', 'spark', 'power'],
  flower: ['flower', 'flowers', 'rose', 'roses', 'garden', 'bloom', 'spring'],
  tree: ['tree', 'trees', 'forest', 'leaves', 'woods'],
  key: ['key', 'keys', 'unlock'],
  plane: ['plane', 'fly', 'flying', 'flew', 'wings', 'airport', 'flight'],
  smile: ['smile', 'smiling', 'laugh', 'laughing', 'happy', 'joy'],
  skull: ['dead', 'death', 'die', 'dying', 'grave'],
  lock: ['lock', 'locked', 'trapped', 'cage'],
  bell: ['bell', 'bells', 'ring', 'ringing'],
  camera: ['camera', 'picture', 'pictures', 'photo', 'photograph', 'flash'],
  dance: ['dance', 'dancing', 'danced', 'move', 'moving'],
  road: ['road', 'roads', 'street', 'streets', 'highway', 'city', 'town'],
  diamond: ['diamond', 'diamonds', 'jewel', 'gem', 'ring'],
  ghost: ['ghost', 'ghosts', 'haunt', 'haunted'],
  coffee: ['coffee', 'tea', 'cup', 'drink'],
}

const WORD_TO_ICON: Map<string, IconKey> = (() => {
  const map = new Map<string, IconKey>()
  for (const [icon, words] of Object.entries(ICON_WORDS) as [IconKey, string[]][])
    for (const word of words) if (!map.has(word)) map.set(word, icon)
  return map
})()

/** The icon for a lyric word, or null. Matches whole words only, ignoring punctuation. */
export function iconFor(word: string): IconKey | null {
  const clean = word
    .toLowerCase()
    .replace(/^[^a-z0-9’']+|[^a-z0-9’']+$/g, '')
    .replace(/'s$/, '')
  return WORD_TO_ICON.get(clean) ?? null
}

/* ---------- Emoji for lyric words ---------- */

const EMOJI_WORDS: Record<string, string[]> = {
  '🔥': ['fire', 'fires', 'burn', 'burning', 'flame', 'flames', 'hot', 'lit', 'smoke'],
  '❤️': ['heart', 'hearts', 'love', 'loved', 'loving', 'lover', 'baby', 'darling'],
  '💔': ['heartbreak', 'broken', 'goodbye', 'cry', 'crying', 'hurt', 'hurts', 'pain'],
  '😭': ['tears', 'cried', 'sad'],
  '🌙': ['moon', 'moonlight', 'midnight', 'night', 'nights', 'tonight'],
  '☀️': ['sun', 'sunshine', 'sunrise', 'sunset', 'summer', 'morning', 'day'],
  '⭐': ['star', 'stars', 'starlight', 'shine', 'shining'],
  '🌧️': ['rain', 'raining', 'storm', 'drown', 'drowning'],
  '🌊': ['water', 'ocean', 'sea', 'wave', 'waves', 'tide', 'swim', 'river'],
  '💨': ['wind', 'breeze', 'blow', 'blowing', 'breath', 'fast'],
  '☁️': ['cloud', 'clouds', 'fog', 'heaven'],
  '❄️': ['snow', 'winter', 'cold', 'ice', 'freeze', 'frozen'],
  '🎵': ['song', 'songs', 'sing', 'singing', 'music', 'melody', 'radio', 'beat', 'tune'],
  '🎤': ['mic', 'microphone', 'rap', 'rapper', 'verse'],
  '👀': ['eye', 'eyes', 'see', 'seen', 'look', 'looking', 'watch', 'watching'],
  '🏠': ['home', 'house', 'door', 'room'],
  '🚗': ['car', 'cars', 'drive', 'driving', 'drove', 'ride', 'riding', 'whip'],
  '📞': ['phone', 'call', 'calling', 'number'],
  '💰': ['money', 'cash', 'dollar', 'dollars', 'rich', 'paid', 'coin', 'coins', 'bands'],
  '👑': ['king', 'queen', 'crown', 'royal', 'majesty', 'boss'],
  '⚡': ['lightning', 'thunder', 'electric', 'spark', 'power'],
  '🌹': ['rose', 'roses', 'flower', 'flowers', 'garden', 'bloom'],
  '🌳': ['tree', 'trees', 'forest', 'leaves', 'woods'],
  '🔑': ['key', 'keys', 'unlock'],
  '✈️': ['plane', 'fly', 'flying', 'flew', 'wings', 'airport', 'flight'],
  '😊': ['smile', 'smiling', 'happy', 'joy'],
  '😂': ['laugh', 'laughing', 'funny'],
  '💀': ['dead', 'death', 'die', 'dying', 'grave', 'kill'],
  '🔒': ['lock', 'locked', 'trapped', 'cage'],
  '🔔': ['bell', 'bells', 'ring', 'ringing'],
  '📸': ['camera', 'picture', 'pictures', 'photo', 'flash'],
  '💃': ['dance', 'dancing', 'danced', 'floor', 'club', 'party', 'move'],
  '🛣️': ['road', 'roads', 'street', 'streets', 'highway'],
  '🏙️': ['city', 'town', 'downtown'],
  '💎': ['diamond', 'diamonds', 'jewel', 'gem', 'ice'],
  '👻': ['ghost', 'ghosts', 'haunt', 'haunted'],
  '☕': ['coffee', 'tea', 'cup'],
  '🍷': ['drink', 'drinks', 'wine', 'champagne', 'bottle', 'bottles', 'drunk'],
  '🔫': ['gun', 'guns', 'shoot', 'shot', 'trigger'],
  '👊': ['fight', 'fighting', 'punch', 'war'],
  '🙏': ['pray', 'prayer', 'god', 'lord', 'bless'],
  '👣': ['walk', 'walking', 'walked', 'step', 'steps', 'footsteps'],
  '🏃': ['run', 'running', 'ran', 'runs', 'chase'],
  '🌍': ['world', 'earth', 'planet'],
  '🌅': ['dawn', 'horizon'],
  '🎉': ['celebrate', 'celebration', 'birthday', 'tonight’s'],
  '💋': ['kiss', 'kisses', 'lips'],
  '🧠': ['mind', 'think', 'thinking', 'thought', 'brain', 'head'],
  '✋': ['hand', 'hands', 'touch', 'hold', 'holding'],
  '🦋': ['butterfly', 'butterflies'],
  '🐍': ['snake', 'snakes'],
  '🐺': ['wolf', 'wolves'],
  '🎸': ['guitar'],
  '🥀': ['wilt', 'withered', 'fade', 'faded', 'fading'],
  '🌈': ['rainbow', 'colors', 'colours'],
  '🪞': ['mirror'],
  '🕯️': ['candle', 'candles'],
  '💫': ['dream', 'dreams', 'dreaming', 'dizzy'],
  '🏆': ['win', 'winning', 'won', 'champion', 'victory'],
  '🕰️': [
    'clock',
    'clocks',
    'time',
    'hour',
    'hours',
    'minute',
    'minutes',
    'late',
    'wait',
    'waiting',
    'forever',
  ],
}

const WORD_TO_EMOJI: Map<string, string> = (() => {
  const map = new Map<string, string>()
  for (const [emoji, words] of Object.entries(EMOJI_WORDS))
    for (const word of words) if (!map.has(word)) map.set(word, emoji)
  return map
})()

/** An emoji for a lyric word, or null. Whole words only, ignoring punctuation. */
export function emojiFor(word: string): string | null {
  const clean = word
    .toLowerCase()
    .replace(/^[^a-z0-9’']+|[^a-z0-9’']+$/g, '')
    .replace(/'s$/, '')
  return WORD_TO_EMOJI.get(clean) ?? null
}

/* ---------- Places named in a lyric ---------- */

const PLACES: [string, string, number, number][] = [
  ['shibuya', 'Shibuya Crossing, Tokyo', 35.6595, 139.7005],
  ['tokyo', 'Tokyo, Japan', 35.6762, 139.6503],
  ['kyoto', 'Kyoto, Japan', 35.0116, 135.7681],
  ['seoul', 'Seoul, South Korea', 37.5665, 126.978],
  ['singapore', 'Marina Bay, Singapore', 1.2834, 103.8607],
  ['hong kong', 'Victoria Harbour, Hong Kong', 22.293, 114.1694],
  ['bangkok', 'Bangkok, Thailand', 13.7563, 100.5018],
  ['bali', 'Bali, Indonesia', -8.4095, 115.1889],
  ['dubai', 'Downtown Dubai', 25.1972, 55.2744],
  ['paris', 'Eiffel Tower, Paris', 48.8584, 2.2945],
  ['london', 'Westminster, London', 51.4995, -0.1248],
  ['rome', 'Colosseum, Rome', 41.8902, 12.4922],
  ['venice', 'Grand Canal, Venice', 45.4408, 12.3155],
  ['barcelona', 'Barcelona, Spain', 41.3874, 2.1686],
  ['madrid', 'Madrid, Spain', 40.4168, -3.7038],
  ['berlin', 'Berlin, Germany', 52.52, 13.405],
  ['amsterdam', 'Amsterdam, Netherlands', 52.3676, 4.9041],
  ['sydney', 'Sydney Harbour', -33.8568, 151.2153],
  ['melbourne', 'Melbourne, Victoria', -37.8136, 144.9631],
  ['new york', 'Times Square, New York', 40.758, -73.9855],
  ['manhattan', 'Manhattan, New York', 40.7831, -73.9712],
  ['brooklyn', 'Brooklyn Bridge, New York', 40.7061, -73.9969],
  ['liberty', 'Statue of Liberty, New York', 40.6892, -74.0445],
  ['los angeles', 'Hollywood, Los Angeles', 34.0928, -118.3287],
  ['hollywood', 'Hollywood, Los Angeles', 34.0928, -118.3287],
  ['san francisco', 'Golden Gate, San Francisco', 37.8199, -122.4783],
  ['las vegas', 'The Strip, Las Vegas', 36.1147, -115.1728],
  ['vegas', 'The Strip, Las Vegas', 36.1147, -115.1728],
  ['miami', 'South Beach, Miami', 25.7826, -80.1341],
  ['chicago', 'Chicago, Illinois', 41.8781, -87.6298],
  ['texas', 'Texas, USA', 30.2672, -97.7431],
  ['california', 'California, USA', 36.7783, -119.4179],
  ['malibu', 'Malibu, California', 34.0259, -118.7798],
  ['hawaii', 'Honolulu, Hawaii', 21.3069, -157.8583],
  ['mexico', 'Mexico City', 19.4326, -99.1332],
  ['rio', 'Copacabana, Rio de Janeiro', -22.9711, -43.1822],
  ['cairo', 'Cairo, Egypt', 30.0444, 31.2357],
  ['mumbai', 'Mumbai, India', 19.076, 72.8777],
  ['delhi', 'Delhi, India', 28.6139, 77.209],
  ['new orleans', 'French Quarter, New Orleans', 29.9584, -90.0644],
  ['nashville', 'Broadway, Nashville', 36.1612, -86.7785],
  ['atlanta', 'Midtown, Atlanta', 33.7814, -84.3833],
  ['houston', 'Downtown Houston', 29.7604, -95.3698],
  ['detroit', 'Downtown Detroit', 42.3314, -83.0458],
  ['toronto', 'Downtown Toronto', 43.6426, -79.3871],
  ['vancouver', 'Gastown, Vancouver', 49.2844, -123.1089],
  ['havana', 'Old Havana, Cuba', 23.1383, -82.3586],
  ['lisbon', 'Alfama, Lisbon', 38.711, -9.1303],
  ['prague', 'Old Town, Prague', 50.0875, 14.4213],
  ['vienna', 'Innere Stadt, Vienna', 48.2082, 16.3738],
  ['istanbul', 'Sultanahmet, Istanbul', 41.0054, 28.9768],
  ['moscow', 'Red Square, Moscow', 55.7539, 37.6208],
  ['beijing', 'Forbidden City, Beijing', 39.9163, 116.3972],
  ['shanghai', 'The Bund, Shanghai', 31.24, 121.49],
  ['osaka', 'Dotonbori, Osaka', 34.6687, 135.5013],
  ['jakarta', 'Central Jakarta', -6.1754, 106.8272],
  ['lagos', 'Victoria Island, Lagos', 6.4281, 3.4219],
  ['nairobi', 'Nairobi, Kenya', -1.2864, 36.8172],
  ['cape town', 'Table Mountain, Cape Town', -33.9628, 18.4098],
  ['dublin', 'Temple Bar, Dublin', 53.3454, -6.2646],
  ['edinburgh', 'Royal Mile, Edinburgh', 55.9503, -3.1883],
  ['stockholm', 'Gamla Stan, Stockholm', 59.3251, 18.0711],
  ['santorini', 'Oia, Santorini', 36.4618, 25.3753],
  ['monaco', 'Monte Carlo, Monaco', 43.7384, 7.4246],
  ['compton', 'Compton, California', 33.8958, -118.2201],
  ['harlem', 'Harlem, New York', 40.8116, -73.9465],
  ['queens', 'Queens, New York', 40.7282, -73.7949],
  ['bronx', 'The Bronx, New York', 40.8448, -73.8648],
  ['memphis', 'Beale Street, Memphis', 35.1397, -90.0526],
  ['orlando', 'Orlando, Florida', 28.5383, -81.3792],
]

/** A place named in the line, as a label for a map card, or null. */
export function placeIn(text: string): string | null {
  return placeInfo(text)?.label ?? null
}

export interface PlaceInfo {
  label: string
  lat: number
  lon: number
}

/** The same place with its position on the globe, for drawing a real map. */
export function placeInfo(text: string): PlaceInfo | null {
  const lower = ` ${text
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')} `
  for (const [needle, label, lat, lon] of PLACES)
    if (lower.includes(` ${needle} `)) return { label, lat, lon }
  return null
}

/* ---------- A built-in track so every style can be watched with nothing playing ---------- */

const DEMO_LRC = `
[00:01.20]Wait for me by the water
[00:04.60]The moon is a clock that never runs late
[00:08.40]We drove through Tokyo with the windows down
[00:12.40]Fire in the sky and rain on the road
[00:16.20]I keep your number like a lucky key
[00:20.00]Paris was a dream we borrowed for a night
[00:24.20]Every star is a promise we could hold
[00:28.20]Hold my heart and dance with me
[00:32.00]Sun comes up and the city sings
[00:36.00]Say it once and say it slow
[00:40.00]
`

export const DEMO_TRACK = {
  title: 'Preview track',
  artist: 'Atlas',
  duration: 40,
  lyrics: parseLrc(DEMO_LRC),
} as const
