import { execFile } from 'node:child_process'
import { powerSaveBlocker, shell } from 'electron'
import type { MusicState, MusicTrack } from '@shared/ipc'

/**
 * Reads what Spotify and Apple Music are playing, the way macOS lets any app: by asking them.
 * No sign-in, no key; macOS asks once for "Automation" permission. Nothing here touches a token.
 * The script is fixed text with no user input in it.
 */
const SCRIPT = `
set outText to ""
if application "Spotify" is running then
  set lineText to "spotify" & tab & "stopped"
  tell application "Spotify"
    try
      set pState to (player state as text)
      set trk to current track
      set lineText to "spotify" & tab & pState & tab & (name of trk) & tab & (artist of trk) & tab & (album of trk) & tab & (duration of trk) & tab & (player position as text)
    end try
  end tell
  set outText to outText & lineText & linefeed
end if
if application "Music" is running then
  set lineText to "music" & tab & "stopped"
  tell application "Music"
    try
      set pState to (player state as text)
      set trk to current track
      set lineText to "music" & tab & pState & tab & (name of trk) & tab & (artist of trk) & tab & (album of trk) & tab & (duration of trk) & tab & (player position as text)
    end try
  end tell
  set outText to outText & lineText & linefeed
end if
return outText
`

const NOT_SUPPORTED: MusicState = {
  supported: false,
  denied: false,
  error: null,
  players: [],
  track: null,
}

const num = (value: string | undefined): number => {
  const n = Number((value ?? '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

/** Turns the script's tab-separated rows into a state. Exported for tests. */
export function parsePlayers(output: string): MusicState {
  const players: MusicState['players'] = []
  const candidates: MusicTrack[] = []
  for (const row of output.split('\n')) {
    const cells = row.split('\t')
    const app = cells[0]
    if (app !== 'spotify' && app !== 'music') continue
    const raw = (cells[1] ?? '').trim()
    const state = raw === 'playing' ? 'playing' : raw === 'paused' ? 'paused' : 'stopped'
    players.push({ app, running: true, state })
    if (state === 'stopped' || cells.length < 7) continue
    const title = (cells[2] ?? '').trim()
    if (!title) continue
    // Spotify reports milliseconds, Music reports seconds.
    const duration = app === 'spotify' ? num(cells[5]) / 1000 : num(cells[5])
    candidates.push({
      app,
      title,
      artist: (cells[3] ?? '').trim(),
      album: (cells[4] ?? '').trim(),
      duration,
      position: num(cells[6]),
      playing: state === 'playing',
    })
  }
  for (const app of ['spotify', 'music'] as const)
    if (!players.some((p) => p.app === app)) players.push({ app, running: false, state: 'stopped' })
  const track = candidates.find((c) => c.playing) ?? candidates[0] ?? null
  return { supported: true, denied: false, error: null, players, track }
}

let inFlight: Promise<MusicState> | null = null

function runScript(): Promise<MusicState> {
  return new Promise((resolve) => {
    // Long enough to sit through the one-time macOS permission question.
    execFile('osascript', ['-e', SCRIPT], { timeout: 20000 }, (error, stdout, stderr) => {
      if (error) {
        // -1743: the user has not allowed (or has turned off) Atlas controlling the players.
        const detail = `${stderr} ${error.message}`
        const denied = /-1743|not authori[sz]ed/i.test(detail)
        const reason = detail
          .replace(/\s+/g, ' ')
          .replace(/^Command failed:.*?osascript[^ ]* /, '')
          .trim()
        resolve({
          ...NOT_SUPPORTED,
          supported: true,
          denied,
          error: denied ? null : reason.slice(0, 200),
        })
        return
      }
      resolve(parsePlayers(stdout))
    })
  })
}

/** Current state of both players. Calls overlap safely: a second caller shares the first's run. */
export function readNowPlaying(): Promise<MusicState> {
  if (process.platform !== 'darwin') return Promise.resolve(NOT_SUPPORTED)
  inFlight ??= runScript().finally(() => {
    inFlight = null
  })
  return inFlight
}

/* ---------- Lyrics from LRCLIB (free, open, no key) ---------- */

export interface LyricsResult {
  synced: string | null
  plain: string | null
}

interface LrclibRecord {
  syncedLyrics?: unknown
  plainLyrics?: unknown
  duration?: unknown
}

const cache = new Map<string, LyricsResult>()
const API = 'https://lrclib.net/api'
const HEADERS = { 'User-Agent': 'Atlas study app (local, no account)' }

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value : null

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(8000) })
  if (!response.ok) return null
  return response.json()
}

/**
 * Finds timed lyrics for a track by title, artist, album and length. Only those four things are
 * sent. Results are kept in memory for the session.
 */
export async function findLyrics(query: {
  title: string
  artist: string
  album: string
  duration: number
}): Promise<LyricsResult> {
  const key = [query.title, query.artist, query.album, Math.round(query.duration)]
    .join('|')
    .toLowerCase()
  const hit = cache.get(key)
  if (hit) return hit
  const miss: LyricsResult = { synced: null, plain: null }
  let result = miss
  try {
    const exact = new URLSearchParams({
      track_name: query.title,
      artist_name: query.artist,
      album_name: query.album,
      duration: String(Math.round(query.duration)),
    })
    const direct = (await getJson(`${API}/get?${exact}`)) as LrclibRecord | null
    if (direct && (text(direct.syncedLyrics) || text(direct.plainLyrics))) {
      result = { synced: text(direct.syncedLyrics), plain: text(direct.plainLyrics) }
    } else {
      const search = new URLSearchParams({ track_name: query.title, artist_name: query.artist })
      const list = (await getJson(`${API}/search?${search}`)) as LrclibRecord[] | null
      const close = (Array.isArray(list) ? list : [])
        .filter((r) => text(r.syncedLyrics) || text(r.plainLyrics))
        .map((r) => ({
          r,
          gap: Math.abs((typeof r.duration === 'number' ? r.duration : 1e9) - query.duration),
        }))
        .filter((x) => query.duration === 0 || x.gap <= 4)
        .sort((a, b) => a.gap - b.gap)[0]
      if (close) result = { synced: text(close.r.syncedLyrics), plain: text(close.r.plainLyrics) }
    }
  } catch {
    // Offline or timed out: show nothing now and let the next song, or a retry, try again.
    return miss
  }
  if (result !== miss) cache.set(key, result)
  return result
}

/* ---------- Play, pause, skip; open Spotify's own search ---------- */

const APP_NAMES = { spotify: 'Spotify', music: 'Music' } as const
const VERBS = { toggle: 'playpause', next: 'next track', previous: 'previous track' } as const

/** Sends one transport command to a player, only if it is running. Fixed text, no user input. */
export function controlPlayer(
  app: keyof typeof APP_NAMES,
  action: keyof typeof VERBS,
): Promise<void> {
  if (process.platform !== 'darwin') return Promise.resolve()
  const name = APP_NAMES[app]
  const script = `if application "${name}" is running then tell application "${name}" to ${VERBS[action]}`
  return new Promise((resolve) => {
    execFile('osascript', ['-e', script], { timeout: 8000 }, () => resolve())
  })
}

/** Opens Spotify's search for a phrase (the app does the searching and playing). */
export async function searchInSpotify(query: string): Promise<void> {
  await shell.openExternal(`spotify:search:${encodeURIComponent(query)}`)
}

const videos = new Map<string, string | null>()

/**
 * Finds the music video for a song: the first result of an ordinary YouTube search. Only the
 * title and artist are sent. Best effort: null when offline or when YouTube changes its page.
 */
export async function findMusicVideo(title: string, artist: string): Promise<string | null> {
  const key = `${title}|${artist}`.toLowerCase()
  if (videos.has(key)) return videos.get(key) ?? null
  let id: string | null = null
  try {
    const query = encodeURIComponent(`${artist} ${title} official music video`)
    const response = await fetch(
      `https://www.youtube.com/results?search_query=${query}&sp=EgIQAQ%253D%253D`,
      {
        headers: { ...HEADERS, 'Accept-Language': 'en' },
        signal: AbortSignal.timeout(8000),
      },
    )
    if (response.ok) {
      const match = /"videoId":"([\w-]{11})"/.exec(await response.text())
      id = match?.[1] ?? null
    }
  } catch {
    return null
  }
  videos.set(key, id)
  return id
}

/* ---------- Map pictures for the Messages style's map card ---------- */

const tiles = new Map<string, string>()

/**
 * One map tile (OpenStreetMap, © OpenStreetMap contributors; darkened on the page) as a data URL. Fetched here
 * because the page may not reach the network. Only the tile numbers leave the machine, never the
 * song. Cached for the session; null when offline.
 */
export async function fetchMapTile(z: number, x: number, y: number): Promise<string | null> {
  const limit = 2 ** z
  if (x >= limit || y >= limit) return null
  const key = `${z}/${x}/${y}`
  const hit = tiles.get(key)
  if (hit) return hit
  try {
    const response = await fetch(`https://tile.openstreetmap.org/${key}.png`, {
      headers: HEADERS,
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return null
    const url = `data:image/png;base64,${Buffer.from(await response.arrayBuffer()).toString('base64')}`
    if (tiles.size > 300) tiles.clear()
    tiles.set(key, url)
    return url
  } catch {
    return null
  }
}

/* ---------- Keep the screen awake while lyrics are up ---------- */

let blocker: number | null = null

export function setKeepAwake(on: boolean): void {
  if (on && blocker === null) blocker = powerSaveBlocker.start('prevent-display-sleep')
  if (!on && blocker !== null) {
    powerSaveBlocker.stop(blocker)
    blocker = null
  }
}
